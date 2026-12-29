import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const LAUNCH_BLOCKS = new Map([
  "purnia east", "kasba", "amour", "baisa", "baisi", "banmankhi",
  "barhara kothi", "bhawanipur", "dagarua", "dhamdaha", "jalalgarh",
  "krityanand nagar", "rupauli", "srinagar",
].map((name) => [name, name.replace(/\b\w/g, (letter) => letter.toUpperCase())]));

function normalizeBlockName(value) {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

const partnerFilters = z.object({
  serviceArea: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();


router.get("/serviceable-localities", requireAuth, allowRoles(USER_ROLES.OWNER), (_req, res) => {
  const localities = db.prepare(`SELECT id, locality_name AS localityName, block_name AS blockName,
    post_office_name AS postOfficeName, pincode, verification_source AS verificationSource,
    verified_at AS verifiedAt, status, approved_by AS approvedBy, approved_at AS approvedAt
    FROM serviceable_localities ORDER BY block_name, locality_name`).all();
  return res.status(HTTP_STATUS.OK).json({ success: true, localities });
});

router.post("/serviceable-localities", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const parsed = z.object({
    localityName: z.string().trim().min(2).max(120),
    blockName: z.string().trim().min(2).max(80).transform(normalizeBlockName).refine((name) => LAUNCH_BLOCKS.has(name), { message: "यह प्रखंड NAJAKAT EXPRESS के पूर्णिया लॉन्च क्षेत्र में शामिल नहीं है।" }).transform((name) => LAUNCH_BLOCKS.get(name)),
    postOfficeName: z.string().trim().min(2).max(120),
    pincode: z.string().regex(/^[0-9]{6}$/),
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "इलाके, ब्लॉक, पोस्ट ऑफिस और PIN की जानकारी सही भरें।" });
  try {
    const id = db.transaction(() => {
      const result = db.prepare(`INSERT INTO serviceable_localities
        (locality_name, block_name, post_office_name, pincode, created_by)
        VALUES (?, ?, ?, ?, ?)`).run(parsed.data.localityName, parsed.data.blockName,
          parsed.data.postOfficeName, parsed.data.pincode, req.auth.userId);
      const localityId = Number(result.lastInsertRowid);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'SERVICEABILITY_LOCALITY_CREATED', 'SERVICEABLE_LOCALITY', ?, ?, ?)`)
        .run(req.auth.userId, String(localityId), JSON.stringify(parsed.data), req.ip || null);
      return localityId;
    })();
    return res.status(HTTP_STATUS.CREATED).json({ success: true, localityId: id, status: "PENDING_VERIFICATION" });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "यह इलाका पहले से दर्ज है।" });
    throw error;
  }
});

router.patch("/serviceable-localities/:id/status", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const body = z.object({
    status: z.enum(["ACTIVE", "PAUSED", "PENDING_VERIFICATION"]),
    verificationSource: z.string().trim().min(5).max(300).optional(),
    verifiedAt: z.string().datetime({ offset: true }).optional(),
    note: z.string().trim().max(300).optional(),
  }).strict().safeParse(req.body);
  if (!id.success || !body.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "स्थिति या सत्यापन विवरण सही नहीं है।" });
  if (body.data.status === "ACTIVE" && (!body.data.verificationSource || !body.data.verifiedAt)) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "इलाका चालू करने के लिए सत्यापन स्रोत और तारीख जरूरी है।" });
  }
  const changed = db.transaction(() => {
    const current = db.prepare("SELECT * FROM serviceable_localities WHERE id = ?").get(id.data);
    if (!current) return "MISSING";
    const source = body.data.verificationSource || current.verification_source;
    const verifiedAt = body.data.verifiedAt || current.verified_at;
    if (body.data.status === "ACTIVE" && (!source || !verifiedAt)) return "UNVERIFIED";
    db.prepare(`UPDATE serviceable_localities SET status = ?, verification_source = ?, verified_at = ?,
      approved_by = CASE WHEN ? = 'ACTIVE' THEN ? ELSE NULL END,
      approved_at = CASE WHEN ? = 'ACTIVE' THEN datetime('now') ELSE NULL END,
      updated_at = datetime('now') WHERE id = ?`).run(body.data.status, source, verifiedAt,
        body.data.status, req.auth.userId, body.data.status, id.data);
    db.prepare(`INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, 'SERVICEABILITY_STATUS_CHANGED', 'SERVICEABLE_LOCALITY', ?, ?, ?)`)
      .run(req.auth.userId, String(id.data), JSON.stringify({ from: current.status, to: body.data.status, note: body.data.note || null, verificationSource: source, verifiedAt }), req.ip || null);
    return "UPDATED";
  })();
  if (changed === "MISSING") return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "इलाका नहीं मिला।" });
  if (changed === "UNVERIFIED") return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "सत्यापन के बिना इलाका चालू नहीं हो सकता।" });
  return res.status(HTTP_STATUS.OK).json({ success: true, localityId: id.data, status: body.data.status });
});

router.get(
  "/delivery-partners",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = partnerFilters.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid delivery partner filters.",
      });
    }

    const sql = `
      SELECT u.id, u.full_name, u.phone, d.vehicle_type, d.vehicle_number,
             d.service_area,
             (SELECT COUNT(*) FROM parcels p
              WHERE p.delivery_partner_id = u.id
                AND p.status NOT IN ('DELIVERED', 'CANCELLED', 'RETURNED')) AS active_parcels
      FROM users u
      INNER JOIN delivery_profiles d ON d.user_id = u.id
      WHERE u.role = 'DELIVERY' AND u.is_active = 1
        AND d.approval_status = 'APPROVED'
        ${parsed.data.serviceArea ? "AND lower(trim(d.service_area)) = lower(trim(?))" : ""}
      ORDER BY active_parcels ASC, u.full_name COLLATE NOCASE ASC, u.id ASC
      LIMIT ? OFFSET ?
    `;
    const { serviceArea, limit, offset } = parsed.data;
    const partners = serviceArea
      ? db.prepare(sql).all(serviceArea, limit, offset)
      : db.prepare(sql).all(limit, offset);
    const total = serviceArea
      ? db.prepare("SELECT COUNT(*) AS count FROM users u JOIN delivery_profiles d ON d.user_id = u.id WHERE u.role = 'DELIVERY' AND u.is_active = 1 AND d.approval_status = 'APPROVED' AND lower(trim(d.service_area)) = lower(trim(?))").get(serviceArea).count
      : db.prepare("SELECT COUNT(*) AS count FROM users u JOIN delivery_profiles d ON d.user_id = u.id WHERE u.role = 'DELIVERY' AND u.is_active = 1 AND d.approval_status = 'APPROVED'").get().count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      deliveryPartners: partners,
      pagination: { limit, offset, total, hasMore: offset + partners.length < total },
    });
  },
);

router.get(
  "/parcels/:trackingId/financial-summary",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const trackingId = z.string().regex(PARCEL.TRACKING_ID_PATTERN).safeParse(req.params.trackingId);
    if (!trackingId.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID format.",
      });
    }

    const parcel = db.prepare(
      "SELECT id, tracking_id, final_amount_paise, payment_method, payment_status FROM parcels WHERE tracking_id = ?",
    ).get(trackingId.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found.",
      });
    }

    const payments = db.prepare(`
      SELECT id, amount_paise, method, status, transaction_reference, verified_at, created_at
      FROM payments WHERE parcel_id = ? ORDER BY id DESC
    `).all(parcel.id);

    const earningsLedger = db.prepare(`
      SELECT entry_type, status, SUM(amount_paise) AS amount_paise, COUNT(*) AS entries
      FROM payout_ledger WHERE parcel_id = ?
      GROUP BY entry_type, status ORDER BY entry_type, status
    `).all(parcel.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      parcel: {
        trackingId: parcel.tracking_id,
        finalAmountPaise: parcel.final_amount_paise,
        paymentMethod: parcel.payment_method,
        paymentStatus: parcel.payment_status,
      },
      payments,
      earningsLedger,
      note: "UPI is considered paid only after verified payment-gateway confirmation.",
    });
  },
);

export default router;
