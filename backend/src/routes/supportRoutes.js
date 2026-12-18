import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const categories = ["BOOKING", "PICKUP", "DELIVERY", "PAYMENT", "DAMAGED_PARCEL", "OTHER"];
const statuses = ["OPEN", "IN_REVIEW", "RESOLVED", "REJECTED"];

const createSchema = z.object({
  trackingId: z.string().regex(/^NRK-\d{4}-\d{6}$/).optional(),
  category: z.enum(categories),
  message: z.string().trim().min(10).max(1000),
}).strict();

const listSchema = z.object({
  status: z.enum(statuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

const updateSchema = z.object({
  status: z.enum(statuses),
  resolutionNote: z.string().trim().min(3).max(500).optional(),
}).strict().superRefine((value, context) => {
  if (["RESOLVED", "REJECTED"].includes(value.status) && !value.resolutionNote) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["resolutionNote"],
      message: "A resolution note is required to close a complaint.",
    });
  }
});

function canAccessParcel(parcel, auth) {
  if (!parcel) return false;
  if (auth.role === USER_ROLES.OWNER) return true;
  if (auth.role === USER_ROLES.CUSTOMER) return parcel.customer_id === auth.userId;
  if (auth.role === USER_ROLES.SELLER) return parcel.seller_id === auth.userId;
  if (auth.role === USER_ROLES.DELIVERY) return parcel.delivery_partner_id === auth.userId;
  return false;
}

router.post(
  "/complaints",
  requireAuth,
  allowRoles(USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "श्रेणी, कम-से-कम 10 अक्षरों का विवरण और सही NRK Tracking ID (यदि लागू हो) दर्ज करें।",
      });
    }

    let parcelId = null;
    if (parsed.data.trackingId) {
      const parcel = db.prepare(
        "SELECT id, customer_id, seller_id, delivery_partner_id FROM parcels WHERE tracking_id = ?",
      ).get(parsed.data.trackingId);
      if (!canAccessParcel(parcel, req.auth)) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: "यह Tracking ID नहीं मिली या आपके खाते से जुड़ी नहीं है।",
        });
      }
      parcelId = parcel.id;
    }

    const result = db.transaction(() => {
      const inserted = db.prepare(`
        INSERT INTO support_tickets (user_id, parcel_id, category, message)
        VALUES (?, ?, ?, ?)
      `).run(req.auth.userId, parcelId, parsed.data.category, parsed.data.message);

      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'SUPPORT_TICKET_CREATED', 'SUPPORT_TICKET', ?, ?, ?)
      `).run(
        req.auth.userId,
        String(inserted.lastInsertRowid),
        JSON.stringify({ category: parsed.data.category, trackingId: parsed.data.trackingId || null }),
        req.ip,
      );
      return Number(inserted.lastInsertRowid);
    })();

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      ticketId: result,
      status: "OPEN",
      message: "आपकी शिकायत दर्ज हो गई है। इस Ticket ID से सहायता की स्थिति पूछ सकते हैं।",
    });
  },
);

router.get(
  "/complaints",
  requireAuth,
  allowRoles(USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid complaint filters." });
    }
    const { status, limit, offset } = parsed.data;
    const rows = status
      ? db.prepare(`
          SELECT t.id, t.category, t.message, t.status, t.resolution_note,
                 t.created_at, t.updated_at, p.tracking_id
          FROM support_tickets t
          LEFT JOIN parcels p ON p.id = t.parcel_id
          WHERE t.user_id = ? AND t.status = ?
          ORDER BY t.id DESC LIMIT ? OFFSET ?
        `).all(req.auth.userId, status, limit, offset)
      : db.prepare(`
          SELECT t.id, t.category, t.message, t.status, t.resolution_note,
                 t.created_at, t.updated_at, p.tracking_id
          FROM support_tickets t
          LEFT JOIN parcels p ON p.id = t.parcel_id
          WHERE t.user_id = ?
          ORDER BY t.id DESC LIMIT ? OFFSET ?
        `).all(req.auth.userId, limit, offset);

    const total = status
      ? db.prepare("SELECT COUNT(*) AS count FROM support_tickets WHERE user_id = ? AND status = ?").get(req.auth.userId, status).count
      : db.prepare("SELECT COUNT(*) AS count FROM support_tickets WHERE user_id = ?").get(req.auth.userId).count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      complaints: rows,
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
    });
  },
);

router.get(
  "/owner/complaints",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid complaint filters." });
    }
    const { status, limit, offset } = parsed.data;
    const rows = status
      ? db.prepare(`
          SELECT t.id, t.user_id, u.full_name, u.role, t.category, t.message,
                 t.status, t.resolution_note, t.created_at, t.updated_at, p.tracking_id
          FROM support_tickets t
          JOIN users u ON u.id = t.user_id
          LEFT JOIN parcels p ON p.id = t.parcel_id
          WHERE t.status = ? ORDER BY t.id DESC LIMIT ? OFFSET ?
        `).all(status, limit, offset)
      : db.prepare(`
          SELECT t.id, t.user_id, u.full_name, u.role, t.category, t.message,
                 t.status, t.resolution_note, t.created_at, t.updated_at, p.tracking_id
          FROM support_tickets t
          JOIN users u ON u.id = t.user_id
          LEFT JOIN parcels p ON p.id = t.parcel_id
          ORDER BY t.id DESC LIMIT ? OFFSET ?
        `).all(limit, offset);

    const total = status
      ? db.prepare("SELECT COUNT(*) AS count FROM support_tickets WHERE status = ?").get(status).count
      : db.prepare("SELECT COUNT(*) AS count FROM support_tickets").get().count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      complaints: rows,
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
    });
  },
);

router.patch(
  "/owner/complaints/:ticketId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const ticketId = z.coerce.number().int().positive().safeParse(req.params.ticketId);
    const parsed = updateSchema.safeParse(req.body);
    if (!ticketId.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Valid Ticket ID and status are required." });
    }

    const ticket = db.prepare("SELECT id, status FROM support_tickets WHERE id = ?").get(ticketId.data);
    if (!ticket) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Support ticket not found." });
    }
    if (["RESOLVED", "REJECTED"].includes(ticket.status)) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "यह शिकायत पहले ही बंद हो चुकी है; बंद शिकायत का स्टेटस दोबारा नहीं बदला जा सकता।",
      });
    }

    const resolutionNote = parsed.data.resolutionNote || null;
    db.transaction(() => {
      db.prepare(`
        UPDATE support_tickets
        SET status = ?, resolution_note = ?, handled_by = ?,
            handled_at = CASE WHEN ? IN ('RESOLVED', 'REJECTED') THEN datetime('now') ELSE NULL END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(parsed.data.status, resolutionNote, req.auth.userId, parsed.data.status, ticketId.data);

      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'SUPPORT_TICKET_UPDATED', 'SUPPORT_TICKET', ?, ?, ?)
      `).run(
        req.auth.userId,
        String(ticketId.data),
        JSON.stringify({ previousStatus: ticket.status, status: parsed.data.status, resolutionNote }),
        req.ip,
      );
    })();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      ticketId: ticketId.data,
      status: parsed.data.status,
      message: "शिकायत की स्थिति अपडेट हो गई है।",
    });
  },
);

export default router;
