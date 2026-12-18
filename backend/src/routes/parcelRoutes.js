import { Router } from "express";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { db } from "../config/database.js";
import {
  DEFAULT_PAGINATION,
  HTTP_STATUS,
  PARCEL,
  PARCEL_STATUSES,
  USER_ROLES,
} from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const trackingSchema = z.string().regex(PARCEL.TRACKING_ID_PATTERN);
const deliveryOtpSchema = z.object({ otp: z.string().regex(/^\d{6}$/) }).strict();

// Owner creates a short-lived OTP for the receiver and shares it through an approved
// offline channel until SMS/WhatsApp delivery is integrated. The plaintext is returned
// only to the authenticated Owner once; it is never included in tracking or delivery APIs.
router.post(
  "/:trackingId/delivery-otp",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    if (!tracking.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid tracking ID format." });
    }
    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    if (parcel.status !== PARCEL_STATUSES.OUT_FOR_DELIVERY || !parcel.delivery_partner_id) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "OTP can be issued only for an assigned parcel out for delivery." });
    }

    const otp = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString("hex");
    const otpHash = createHmac("sha256", process.env.JWT_SECRET).update(`${salt}:${otp}`).digest("hex");
    const save = db.transaction(() => {
      db.prepare(`
        INSERT INTO delivery_otp_challenges (parcel_id, otp_salt, otp_hash, expires_at, attempts, consumed_at)
        VALUES (?, ?, ?, datetime('now', '+10 minutes'), 0, NULL)
        ON CONFLICT(parcel_id) DO UPDATE SET otp_salt = excluded.otp_salt,
          otp_hash = excluded.otp_hash, expires_at = excluded.expires_at,
          attempts = 0, consumed_at = NULL, created_at = datetime('now')
      `).run(parcel.id, salt, otpHash);
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'DELIVERY_OTP_ISSUED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id, expiresInMinutes: 10 }), req.ip);
    });
    save();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      trackingId: parcel.tracking_id,
      otp,
      expiresInMinutes: 10,
      message: "Share this OTP with the receiver. It is shown only to the Owner and expires in 10 minutes.",
    });
  },
);

router.post(
  "/:trackingId/delivery-confirmation",
  requireAuth,
  allowRoles(USER_ROLES.DELIVERY),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = deliveryOtpSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Enter a valid six-digit delivery OTP." });
    }
    const parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?",
    ).get(tracking.data, req.auth.userId);
    if (!parcel) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Assigned parcel not found." });
    if (parcel.status !== PARCEL_STATUSES.OUT_FOR_DELIVERY) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Parcel is not awaiting delivery confirmation." });
    }

    const challenge = db.prepare(
      "SELECT * FROM delivery_otp_challenges WHERE parcel_id = ?",
    ).get(parcel.id);
    if (!challenge || challenge.consumed_at || challenge.expires_at <= new Date().toISOString().slice(0, 19).replace("T", " ")) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Delivery OTP is missing or expired. Ask the Owner to issue a new OTP." });
    }
    if (challenge.attempts >= 5) {
      return res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({ success: false, message: "Too many incorrect OTP attempts. Ask the Owner to issue a new OTP." });
    }

    const suppliedHash = createHmac("sha256", process.env.JWT_SECRET).update(`${challenge.otp_salt}:${parsed.data.otp}`).digest();
    const expectedHash = Buffer.from(challenge.otp_hash, "hex");
    const valid = suppliedHash.length === expectedHash.length && timingSafeEqual(suppliedHash, expectedHash);

    if (!valid) {
      // Increment in SQL, not from the earlier read, so simultaneous wrong
      // OTP submissions cannot overwrite one another and bypass the attempt cap.
      const failedAttempt = db.transaction(() => {
        const updated = db.prepare(`
          UPDATE delivery_otp_challenges
          SET attempts = attempts + 1,
              consumed_at = CASE WHEN attempts + 1 >= 5 THEN datetime('now') ELSE consumed_at END
          WHERE parcel_id = ? AND consumed_at IS NULL AND expires_at > datetime('now') AND attempts < 5
        `).run(parcel.id);
        if (updated.changes !== 1) return null;
        const current = db.prepare(
          "SELECT attempts FROM delivery_otp_challenges WHERE parcel_id = ?",
        ).get(parcel.id);
        db.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'DELIVERY_OTP_FAILED', 'PARCEL', ?, ?, ?)",
        ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id, attempts: current.attempts }), req.ip);
        return current.attempts;
      });
      const attempts = failedAttempt();
      if (attempts === null) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "OTP expired, already used, or attempt limit reached. Ask the Owner to issue a new OTP.",
        });
      }
      return res.status(attempts >= 5 ? HTTP_STATUS.TOO_MANY_REQUESTS : HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: attempts >= 5 ? "Too many incorrect OTP attempts. Ask the Owner to issue a new OTP." : "Incorrect delivery OTP.",
        attemptsRemaining: Math.max(0, 5 - attempts),
      });
    }

    const confirm = db.transaction(() => {
      const consumed = db.prepare(
        "UPDATE delivery_otp_challenges SET consumed_at = datetime('now') WHERE parcel_id = ? AND consumed_at IS NULL AND expires_at > datetime('now') AND attempts < 5",
      ).run(parcel.id);
      if (consumed.changes !== 1) return false;
      const updated = db.prepare(
        "UPDATE parcels SET status = ?, delivered_at = datetime('now'), delivery_otp_hash = NULL, updated_at = datetime('now') WHERE id = ? AND delivery_partner_id = ? AND status = ?",
      ).run(PARCEL_STATUSES.DELIVERED, parcel.id, req.auth.userId, PARCEL_STATUSES.OUT_FOR_DELIVERY);
      if (updated.changes !== 1) throw new Error("Parcel delivery state changed during OTP confirmation.");
      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(parcel.id, PARCEL_STATUSES.DELIVERED, "Receiver delivery OTP verified. Parcel delivered.", null, req.auth.userId);
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_DELIVERED_OTP_VERIFIED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id }), req.ip);
      return true;
    });
    if (!confirm()) return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "OTP expired or already used. Ask the Owner to issue a new OTP." });
    return res.status(HTTP_STATUS.OK).json({ success: true, trackingId: parcel.tracking_id, status: PARCEL_STATUSES.DELIVERED, message: "Delivery confirmed successfully." });
  },
);


const hubScanSchema = z.object({
  scanType: z.enum(["HUB_RECEIVED", "HUB_DISPATCHED"]),
  hubName: z.string().trim().min(2).max(100),
  weightKg: z.number().positive().max(1000),
  packageCondition: z.enum(["GOOD", "DAMAGED", "REPACK_REQUIRED"]),
}).strict();

function getParcelForRole(trackingId, auth) {
  // Owner is the only role allowed to inspect the complete operational record.
  if (auth.role === USER_ROLES.OWNER) {
    return db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(trackingId);
  }

  // Customers need progress and price/payment status, not private contact or street-address fields.
  if (auth.role === USER_ROLES.CUSTOMER) {
    return db.prepare(`
      SELECT id, tracking_id, item_category, weight_kg,
             final_amount_paise, payment_status, status, created_at, updated_at, delivered_at
      FROM parcels
      WHERE tracking_id = ? AND customer_id = ?
    `).get(trackingId, auth.userId);
  }

  // Sellers see the parcel they are fulfilling, without either party's phone or address.
  if (auth.role === USER_ROLES.SELLER) {
    return db.prepare(`
      SELECT id, tracking_id, seller_id, sender_name, receiver_name,
             item_category, item_description, weight_kg, final_amount_paise,
             payment_status, status, created_at, updated_at, delivered_at
      FROM parcels
      WHERE tracking_id = ? AND seller_id = ?
    `).get(trackingId, auth.userId);
  }

  // Assigned delivery partners receive only the operational contact/address details needed to complete delivery.
  if (auth.role === USER_ROLES.DELIVERY) {
    return db.prepare(`
      SELECT id, tracking_id, delivery_partner_id, sender_name, sender_phone,
             pickup_address, receiver_name, receiver_phone, delivery_address,
             item_category, item_description, weight_kg, final_amount_paise,
             payment_method, payment_status, status, created_at, updated_at, delivered_at
      FROM parcels
      WHERE tracking_id = ? AND delivery_partner_id = ?
    `).get(trackingId, auth.userId);
  }

  return undefined;
}

// Tracking IDs are sequential, so public lookups need a dedicated brute-force limit.
// Public responses intentionally omit item details and hub locations.
const publicTrackingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक tracking खोज की गई हैं। कृपया 15 मिनट बाद फिर कोशिश करें।",
  },
});

router.get("/track/:trackingId", publicTrackingLimiter, (req, res) => {
  const parsed = trackingSchema.safeParse(req.params.trackingId);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid tracking ID format.",
    });
  }

  const parcel = db.prepare(
    "SELECT tracking_id, status, created_at, updated_at, delivered_at FROM parcels WHERE tracking_id = ?",
  ).get(parsed.data);

  if (!parcel) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: "Parcel not found.",
    });
  }

  const events = db.prepare(
    "SELECT event_type, description, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
  ).all(db.prepare("SELECT id FROM parcels WHERE tracking_id = ?").get(parsed.data).id);

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    parcel,
    events,
  });
});

router.get(
  "/",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || DEFAULT_PAGINATION.PAGE);
    const requestedLimit = Number.parseInt(req.query.limit, 10) || DEFAULT_PAGINATION.LIMIT;
    const limit = Math.min(Math.max(1, requestedLimit), DEFAULT_PAGINATION.MAX_LIMIT);
    const offset = (page - 1) * limit;

    let rows;
    if (req.auth.role === USER_ROLES.OWNER) {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, sender_phone, pickup_area, pickup_pincode, pickup_address, receiver_name, receiver_phone, delivery_area, delivery_pincode, delivery_address, item_category, weight_kg, status, payment_status, created_at FROM parcels ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(limit, offset);
    } else if (req.auth.role === USER_ROLES.CUSTOMER) {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    } else if (req.auth.role === USER_ROLES.SELLER) {
      rows = db.prepare(`
        SELECT p.tracking_id, p.sender_name, p.receiver_name, p.item_category,
               p.weight_kg, p.status, p.payment_status, p.final_amount_paise, p.created_at,
               COALESCE((SELECT SUM(l.amount_paise) FROM payout_ledger l
                         WHERE l.parcel_id = p.id AND l.user_id = ? AND l.entry_type = 'SELLER_EARNING' AND l.status IN ('PENDING', 'APPROVED', 'PAID')), 0)
                 AS seller_earning_total_paise,
               COALESCE((SELECT SUM(l.amount_paise) FROM payout_ledger l
                         WHERE l.parcel_id = p.id AND l.user_id = ? AND l.entry_type = 'SELLER_EARNING'
                           AND l.status = 'PAID'), 0)
                 AS seller_earning_paid_paise
        FROM parcels p
        WHERE p.seller_id = ?
        ORDER BY p.id DESC
        LIMIT ? OFFSET ?
      `).all(req.auth.userId, req.auth.userId, req.auth.userId, limit, offset);
    } else {
      rows = db.prepare(`
        SELECT p.tracking_id, p.sender_name, p.receiver_name, p.item_category,
               p.weight_kg, p.status, p.payment_status, p.created_at,
               COALESCE((SELECT SUM(l.amount_paise) FROM payout_ledger l
                         WHERE l.parcel_id = p.id AND l.user_id = ? AND l.entry_type = 'DELIVERY_EARNING'
                           AND l.status IN ('PENDING', 'APPROVED', 'PAID')), 0)
                 AS delivery_earning_total_paise,
               COALESCE((SELECT SUM(l.amount_paise) FROM payout_ledger l
                         WHERE l.parcel_id = p.id AND l.user_id = ? AND l.entry_type = 'DELIVERY_EARNING'
                           AND l.status = 'PAID'), 0)
                 AS delivery_earning_paid_paise
        FROM parcels p
        WHERE p.delivery_partner_id = ?
        ORDER BY p.id DESC
        LIMIT ? OFFSET ?
      `).all(req.auth.userId, req.auth.userId, req.auth.userId, limit, offset);
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      page,
      limit,
      parcels: rows,
    });
  },
);

router.post(
  "/:trackingId/pickup-confirmation",
  requireAuth,
  allowRoles(USER_ROLES.DELIVERY),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    if (!tracking.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid tracking ID format." });
    }

    const parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?",
    ).get(tracking.data, req.auth.userId);

    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Assigned parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.PICKUP_ASSIGNED) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only an assigned pickup can be confirmed.",
      });
    }

    const confirmPickup = db.transaction(() => {
      // Claim the assigned pickup atomically so concurrent/replayed requests
      // cannot create duplicate pickup events or advance an already changed parcel.
      const claimed = db.prepare(
        "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND delivery_partner_id = ? AND status = ?",
      ).run(PARCEL_STATUSES.PICKED_UP, parcel.id, req.auth.userId, PARCEL_STATUSES.PICKUP_ASSIGNED);
      if (claimed.changes !== 1) return false;

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        PARCEL_STATUSES.PICKED_UP,
        "Delivery partner confirmed parcel pickup.",
        null,
        req.auth.userId,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_PICKED_UP', 'PARCEL', ?, ?, ?)",
      ).run(
        req.auth.userId,
        String(parcel.id),
        JSON.stringify({ trackingId: parcel.tracking_id }),
        req.ip,
      );
    });

    if (!confirmPickup()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Pickup was already confirmed or the parcel changed. Refresh the assigned parcel before retrying.",
      });
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Parcel pickup confirmed. It must now be scanned at the hub.",
      trackingId: parcel.tracking_id,
      status: PARCEL_STATUSES.PICKED_UP,
    });
  },
);

router.post(
  "/:trackingId/hub-scan",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.DELIVERY),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = hubScanSchema.safeParse(req.body);

    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID or hub scan details.",
        errors: parsed.success ? undefined : parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const parcel = req.auth.role === USER_ROLES.DELIVERY
      ? db.prepare("SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?").get(tracking.data, req.auth.userId)
      : db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found or not assigned to this Delivery Partner.",
      });
    }

    const { scanType, hubName, weightKg, packageCondition } = parsed.data;
    const latestScan = db.prepare(
      "SELECT scan_type FROM hub_scans WHERE parcel_id = ? ORDER BY id DESC LIMIT 1",
    ).get(parcel.id);

    if (scanType === "HUB_RECEIVED" && parcel.status !== PARCEL_STATUSES.PICKED_UP) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a picked-up parcel can be received at the hub.",
      });
    }

    if (scanType === "HUB_DISPATCHED") {
      if (parcel.status !== PARCEL_STATUSES.HUB_RECEIVED || !latestScan || latestScan.scan_type !== "HUB_RECEIVED") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel must be received and scanned at the hub before dispatch.",
        });
      }
      if (packageCondition !== "GOOD") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "A damaged or repack-required parcel cannot be dispatched.",
        });
      }
    }

    const nextStatus = scanType === "HUB_RECEIVED"
      ? PARCEL_STATUSES.HUB_RECEIVED
      : PARCEL_STATUSES.OUT_FOR_DELIVERY;

    const saveScan = db.transaction(() => {
      // Re-check and claim the expected state inside the transaction. This
      // prevents replayed or concurrent hub scans from creating duplicate events.
      const expectedStatus = scanType === "HUB_RECEIVED"
        ? PARCEL_STATUSES.PICKED_UP
        : PARCEL_STATUSES.HUB_RECEIVED;
      const currentParcel = db.prepare(
        "SELECT status FROM parcels WHERE id = ?",
      ).get(parcel.id);
      if (!currentParcel || currentParcel.status !== expectedStatus) return false;

      if (scanType === "HUB_DISPATCHED") {
        const currentLatestScan = db.prepare(
          "SELECT scan_type FROM hub_scans WHERE parcel_id = ? ORDER BY id DESC LIMIT 1",
        ).get(parcel.id);
        if (!currentLatestScan || currentLatestScan.scan_type !== "HUB_RECEIVED" || packageCondition !== "GOOD") {
          return false;
        }
      }

      const claimed = db.prepare(
        "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?",
      ).run(nextStatus, parcel.id, expectedStatus);
      if (claimed.changes !== 1) return false;

      db.prepare(
        "INSERT INTO hub_scans (parcel_id, scan_type, hub_name, scanned_by, weight_kg, package_condition) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(parcel.id, scanType, hubName, req.auth.userId, weightKg, packageCondition);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        nextStatus,
        scanType === "HUB_RECEIVED" ? "Parcel received and checked at hub." : "Parcel dispatched from hub for delivery.",
        hubName,
        req.auth.userId,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PARCEL', ?, ?, ?)",
      ).run(
        req.auth.userId,
        scanType,
        String(parcel.id),
        JSON.stringify({ trackingId: parcel.tracking_id, weightKg, packageCondition, hubName }),
        req.ip,
      );
      return true;
    });

    if (!saveScan()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Parcel status changed or this hub scan was already recorded. Refresh the parcel before retrying.",
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: scanType === "HUB_RECEIVED" ? "Parcel hub receipt recorded." : "Parcel hub dispatch recorded.",
      trackingId: parcel.tracking_id,
      status: nextStatus,
    });
  },
);

router.get(
  "/delivery-tasks",
  requireAuth,
  allowRoles(USER_ROLES.DELIVERY),
  (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || DEFAULT_PAGINATION.PAGE);
    const requestedLimit = Number.parseInt(req.query.limit, 10) || DEFAULT_PAGINATION.LIMIT;
    const limit = Math.min(Math.max(1, requestedLimit), DEFAULT_PAGINATION.MAX_LIMIT);
    const offset = (page - 1) * limit;
    const rows = db.prepare(`
      SELECT tracking_id, sender_name, sender_phone, pickup_address,
             receiver_name, receiver_phone, delivery_address,
             item_category, item_description, weight_kg, status, payment_status, created_at
      FROM parcels
      WHERE delivery_partner_id = ?
        AND status IN (?, ?, ?, ?)
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `).all(
      req.auth.userId,
      PARCEL_STATUSES.PICKUP_ASSIGNED,
      PARCEL_STATUSES.PICKED_UP,
      PARCEL_STATUSES.HUB_RECEIVED,
      PARCEL_STATUSES.OUT_FOR_DELIVERY,
      limit,
      offset,
    );
    return res.status(HTTP_STATUS.OK).json({ success: true, page, limit, parcels: rows });
  },
);

router.get(
  "/:trackingId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = trackingSchema.safeParse(req.params.trackingId);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID format.",
      });
    }

    const parcel = getParcelForRole(parsed.data, req.auth);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found.",
      });
    }

    // Customer and Seller need the parcel timeline, but not internal hub locations.
    const eventProjection = [USER_ROLES.OWNER, USER_ROLES.DELIVERY].includes(req.auth.role)
      ? "event_type, description, location, created_at"
      : "event_type, description, created_at";
    const events = db.prepare(
      `SELECT ${eventProjection} FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC`,
    ).all(parcel.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      parcel,
      events,
    });
  },
);

export default router;
