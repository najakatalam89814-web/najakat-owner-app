import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, PARCEL_STATUSES, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const trackingSchema = z.string().regex(PARCEL.TRACKING_ID_PATTERN);
const quoteSchema = z.object({
  amountPaise: z.number().int().positive().max(100000000),
  note: z.string().trim().max(300).optional(),
}).strict();
const assignmentSchema = z.object({
  deliveryPartnerId: z.number().int().positive(),
}).strict();

function writeAudit({ actorId, action, parcelId, details, ip }) {
  db.prepare(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PARCEL', ?, ?, ?)",
  ).run(actorId, action, String(parcelId), JSON.stringify(details), ip);
}

router.patch(
  "/parcels/:trackingId/quote",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = quoteSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid tracking ID and final price in paise are required.",
      });
    }

    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.QUOTE_PENDING) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a parcel awaiting quotation can receive its first price quote.",
      });
    }

    const update = db.transaction(() => {
      db.prepare(
        "UPDATE parcels SET quoted_amount_paise = ?, final_amount_paise = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
      ).run(parsed.data.amountPaise, parsed.data.amountPaise, PARCEL_STATUSES.BOOKED, parcel.id);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        PARCEL_STATUSES.BOOKED,
        parsed.data.note || "NAJAKAT EXPRESS confirmed the delivery price.",
        null,
        req.auth.userId,
      );

      writeAudit({
        actorId: req.auth.userId,
        action: "PARCEL_PRICE_CONFIRMED",
        parcelId: parcel.id,
        details: { trackingId: parcel.tracking_id, amountPaise: parsed.data.amountPaise },
        ip: req.ip,
      });
    });
    update();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Price confirmed. Customer can now be asked to proceed with payment.",
      trackingId: parcel.tracking_id,
      amountPaise: parsed.data.amountPaise,
      status: PARCEL_STATUSES.BOOKED,
    });
  },
);

router.patch(
  "/parcels/:trackingId/assign-delivery",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = assignmentSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid tracking ID and delivery partner ID are required.",
      });
    }

    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.BOOKED || parcel.final_amount_paise === null) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Confirm the parcel price before assigning pickup.",
      });
    }

    const partner = db.prepare(`
      SELECT u.id, u.full_name
      FROM users u
      INNER JOIN delivery_profiles d ON d.user_id = u.id
      WHERE u.id = ? AND u.role = 'DELIVERY' AND u.is_active = 1
        AND d.approval_status = 'APPROVED'
    `).get(parsed.data.deliveryPartnerId);

    if (!partner) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Delivery partner is not active and Owner-approved.",
      });
    }

    const update = db.transaction(() => {
      db.prepare(
        "UPDATE parcels SET delivery_partner_id = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
      ).run(partner.id, PARCEL_STATUSES.PICKUP_ASSIGNED, parcel.id);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        PARCEL_STATUSES.PICKUP_ASSIGNED,
        "Pickup assigned to an approved NAJAKAT EXPRESS delivery partner.",
        null,
        req.auth.userId,
      );

      writeAudit({
        actorId: req.auth.userId,
        action: "PARCEL_PICKUP_ASSIGNED",
        parcelId: parcel.id,
        details: { trackingId: parcel.tracking_id, deliveryPartnerId: partner.id },
        ip: req.ip,
      });
    });
    update();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Pickup assigned.",
      trackingId: parcel.tracking_id,
      deliveryPartner: { id: partner.id, name: partner.full_name },
      status: PARCEL_STATUSES.PICKUP_ASSIGNED,
    });
  },
);

export default router;
