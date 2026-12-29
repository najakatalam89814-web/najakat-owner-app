import { Router } from "express";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import rateLimit from "express-rate-limit";

import { db } from "../config/database.js";
import { sendDeliveryOtpSms } from "../services/smsNotificationService.js";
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

// Random 256-bit tokens are resistant to guessing; keep a normal per-IP limit
// to protect the public token lookup from accidental or abusive request floods.
const publicTrackingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक Tracking अनुरोध हुए हैं। कृपया 15 मिनट बाद फिर प्रयास करें।",
  },
});

// NRK tracking IDs are sequential and must not be treated as secrets. Until the
// documented customer migration and sunset are complete, retain compatibility but
// sharply restrict this legacy public lookup. Authenticated operational NRK routes
// are unaffected by this limiter.
const legacyPublicTrackingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "पुराना Tracking तरीका सीमित है। कृपया सुरक्षित Tracking QR या लिंक का उपयोग करें।",
  },
});

// Token rotation invalidates the previous public link immediately. Limit it per
// authenticated account so repeated taps or a compromised session cannot keep
// replacing a customer's shared link. The account ID is available only after auth.
const trackingTokenIssueLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => String(req.auth.userId),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक Secure Tracking Token अनुरोध हुए हैं। कृपया 15 मिनट बाद फिर प्रयास करें।",
  },
});

// OTP issuance can trigger a paid SMS when a provider is configured. Limit
// requests per IP so repeated taps or a compromised Owner session cannot create
// an uncontrolled burst of OTP messages.
const deliveryOtpIssueLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => String(req.auth.userId),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक Delivery OTP अनुरोध हुए हैं। कृपया 15 मिनट बाद फिर प्रयास करें।",
  },
});

// Owner creates a short-lived OTP for the receiver and shares it through an approved
// offline channel until SMS/WhatsApp delivery is integrated. The plaintext is returned
// only to the authenticated Owner once; it is never included in tracking or delivery APIs.
router.post(
  "/:trackingId/delivery-otp",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  deliveryOtpIssueLimiter,
  async (req, res) => {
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
      // Recheck the delivery state and assigned partner while holding the write
      // lock. The parcel may have been reassigned or moved on since the initial read.
      const currentParcel = db.prepare(
        "SELECT status, delivery_partner_id FROM parcels WHERE id = ?",
      ).get(parcel.id);
      if (
        !currentParcel ||
        currentParcel.status !== PARCEL_STATUSES.OUT_FOR_DELIVERY ||
        currentParcel.delivery_partner_id !== parcel.delivery_partner_id
      ) return false;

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
      return true;
    });
    if (!save.immediate()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Parcel assignment or delivery status changed. Refresh the parcel before issuing a delivery OTP.",
      });
    }
    let sms;
    try {
      sms = await sendDeliveryOtpSms({ phone: parcel.receiver_phone, otp });
    } catch {
      sms = { status: "NOT_CONFIGURED" };
    }
    if (sms.status === "SUBMITTED" && sms.providerMessageId) {
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'DELIVERY_OTP_SMS_SUBMITTED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id, provider: "MSG91", providerMessageId: sms.providerMessageId }), req.ip);
    } else if (sms.status === "FAILED" || sms.status === "NOT_SENT") {
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'DELIVERY_OTP_SMS_FAILED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id, reason: sms.reason || sms.status }), req.ip);
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      trackingId: parcel.tracking_id,
      otp,
      expiresInMinutes: 10,
      smsStatus: sms.status,
      message: sms.status === "SUBMITTED"
        ? "OTP SMS was accepted by the messaging provider. Delivery to the handset is not yet confirmed."
        : "OTP is ready for the Owner. SMS was not sent; share it securely with the receiver.",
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
      // Increment attempts atomically and bind the update to the exact challenge that
      // was checked above. This prevents concurrent requests from overwriting counts
      // and prevents a stale request from incrementing a newly reissued OTP.
      const failedAttempt = db.transaction(() => {
        const updated = db.prepare(`
          UPDATE delivery_otp_challenges
          SET attempts = attempts + 1,
              consumed_at = CASE WHEN attempts + 1 >= 5 THEN datetime('now') ELSE consumed_at END
          WHERE parcel_id = ? AND otp_salt = ? AND otp_hash = ?
            AND consumed_at IS NULL AND expires_at > datetime('now') AND attempts < 5
        `).run(parcel.id, challenge.otp_salt, challenge.otp_hash);
        if (updated.changes !== 1) return null;

        const current = db.prepare(
          "SELECT attempts FROM delivery_otp_challenges WHERE parcel_id = ? AND otp_salt = ? AND otp_hash = ?",
        ).get(parcel.id, challenge.otp_salt, challenge.otp_hash);
        db.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'DELIVERY_OTP_FAILED', 'PARCEL', ?, ?, ?)",
        ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id, attempts: current.attempts }), req.ip);
        return current;
      })();

      if (!failedAttempt) {
        const latest = db.prepare(
          "SELECT attempts, consumed_at, expires_at FROM delivery_otp_challenges WHERE parcel_id = ?",
        ).get(parcel.id);
        if (latest?.attempts >= 5) {
          return res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
            success: false,
            message: "Too many incorrect OTP attempts. Ask the Owner to issue a new OTP.",
            attemptsRemaining: 0,
          });
        }
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Delivery OTP changed, expired, or was already used. Ask the Owner to issue a new OTP.",
        });
      }

      const attempts = failedAttempt.attempts;
      return res.status(attempts >= 5 ? HTTP_STATUS.TOO_MANY_REQUESTS : HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: attempts >= 5 ? "Too many incorrect OTP attempts. Ask the Owner to issue a new OTP." : "Incorrect delivery OTP.",
        attemptsRemaining: Math.max(0, 5 - attempts),
      });
    }

    const confirm = db.transaction(() => {
      const consumed = db.prepare(
        "UPDATE delivery_otp_challenges SET consumed_at = datetime('now') WHERE parcel_id = ? AND otp_salt = ? AND otp_hash = ? AND consumed_at IS NULL AND expires_at > datetime('now') AND attempts < 5",
      ).run(parcel.id, challenge.otp_salt, challenge.otp_hash);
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
  let parcel;
  if (auth.role === USER_ROLES.OWNER) {
    parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(trackingId);
  } else if (auth.role === USER_ROLES.CUSTOMER) {
    parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND customer_id = ?",
    ).get(trackingId, auth.userId);
  } else if (auth.role === USER_ROLES.SELLER) {
    parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND seller_id = ?",
    ).get(trackingId, auth.userId);
  } else if (auth.role === USER_ROLES.DELIVERY) {
    parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?",
    ).get(trackingId, auth.userId);
  }

  // The hash is an internal lookup value and must never be returned by detail APIs.
  if (parcel) delete parcel.public_tracking_token_hash;
  return parcel;
}

// An authenticated parcel owner can issue or rotate the secure public tracking token.
// This also lets older parcels receive a token without exposing stored hashes.
router.post(
  "/:trackingId/tracking-token",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER),
  trackingTokenIssueLimiter,
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    if (!tracking.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid tracking ID format." });
    }

    const parcel = getParcelForRole(tracking.data, req.auth);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }

    const publicTrackingToken = randomBytes(32).toString("base64url");
    const publicTrackingTokenHash = createHash("sha256").update(publicTrackingToken).digest("hex");
    const issueToken = db.transaction(() => {
      db.prepare("UPDATE parcels SET public_tracking_token_hash = ?, updated_at = datetime('now') WHERE id = ?")
        .run(publicTrackingTokenHash, parcel.id);
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PUBLIC_TRACKING_TOKEN_ISSUED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({ trackingId: parcel.tracking_id }), req.ip);
    });
    issueToken();

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      trackingId: parcel.tracking_id,
      publicTrackingToken,
      message: "A new secure tracking token was issued. Save or share it now; it cannot be retrieved again.",
    });
  },
);

// Public tracking returns parcel progress only; it never exposes phone numbers or full addresses.
// Secure customer tracking uses a 256-bit random token. Only its SHA-256 hash is stored.
const publicTrackingTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

router.get("/track/token/:token", publicTrackingLimiter, (req, res) => {
  const parsed = publicTrackingTokenSchema.safeParse(req.params.token);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
  }

  const tokenHash = createHash("sha256").update(parsed.data).digest("hex");
  const parcel = db.prepare(
    "SELECT id, tracking_id, status, item_category, created_at, updated_at, delivered_at FROM parcels WHERE public_tracking_token_hash = ?",
  ).get(tokenHash);

  if (!parcel) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
  }

  const events = db.prepare(
    "SELECT event_type, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
  ).all(parcel.id);
  delete parcel.id;

  return res.status(HTTP_STATUS.OK).json({ success: true, parcel, events });
});

router.get("/track/:trackingId", legacyPublicTrackingLimiter, (req, res) => {
  const parsed = trackingSchema.safeParse(req.params.trackingId);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid tracking ID format.",
    });
  }

  const parcel = db.prepare(
    "SELECT tracking_id, status, item_category, created_at, updated_at, delivered_at FROM parcels WHERE tracking_id = ?",
  ).get(parsed.data);

  if (!parcel) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: "Parcel not found.",
    });
  }

  const events = db.prepare(
    "SELECT event_type, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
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
    const pagination = z.object({
      page: z.coerce.number().int().min(1).max(1_000_000).default(DEFAULT_PAGINATION.PAGE),
      limit: z.coerce.number().int().min(1).max(DEFAULT_PAGINATION.MAX_LIMIT).default(DEFAULT_PAGINATION.LIMIT),
      hubQueue: z.enum(["true", "false"]).optional(),
    }).strict().safeParse(req.query);
    if (!pagination.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid parcel list pagination or filter.",
      });
    }
    const { page, limit, hubQueue } = pagination.data;
    const offset = (page - 1) * limit;

    const hubQueueRequested = hubQueue === "true";
    if (hubQueueRequested && req.auth.role !== USER_ROLES.OWNER) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "Only Owner can view the hub action queue." });
    }

    let rows;
    let total;
    let hubQueueTotal;
    if (req.auth.role === USER_ROLES.OWNER && hubQueueRequested) {
      const hubStatuses = [
        PARCEL_STATUSES.PICKED_UP,
        PARCEL_STATUSES.HUB_RECEIVED,
        PARCEL_STATUSES.OUT_FOR_DELIVERY,
      ];
      const placeholders = hubStatuses.map(() => "?").join(", ");
      hubQueueTotal = db.prepare(
        `SELECT COUNT(*) AS total FROM parcels WHERE status IN (${placeholders})`,
      ).get(...hubStatuses).total;
      total = hubQueueTotal;
      rows = db.prepare(
        `SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_method, payment_status, final_amount_paise, seller_id, delivery_partner_id, created_at FROM parcels WHERE status IN (${placeholders}) ORDER BY id DESC LIMIT ? OFFSET ?`,
      ).all(...hubStatuses, limit, offset);
    } else if (req.auth.role === USER_ROLES.OWNER) {
      total = db.prepare("SELECT COUNT(*) AS total FROM parcels").get().total;
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_method, payment_status, final_amount_paise, seller_id, delivery_partner_id, created_at FROM parcels ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(limit, offset);
    } else if (req.auth.role === USER_ROLES.CUSTOMER) {
      total = db.prepare("SELECT COUNT(*) AS total FROM parcels WHERE customer_id = ?").get(req.auth.userId).total;
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_method, payment_status, final_amount_paise, created_at FROM parcels WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    } else if (req.auth.role === USER_ROLES.SELLER) {
      total = db.prepare("SELECT COUNT(*) AS total FROM parcels WHERE seller_id = ?").get(req.auth.userId).total;
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE seller_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    } else {
      total = db.prepare("SELECT COUNT(*) AS total FROM parcels WHERE delivery_partner_id = ?").get(req.auth.userId).total;
      rows = db.prepare(
        "SELECT tracking_id, sender_name, sender_phone, pickup_address, receiver_name, receiver_phone, delivery_address, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE delivery_partner_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      page,
      limit,
      pagination: {
        total,
        hasMore: offset + rows.length < total,
        totalPages: Math.ceil(total / limit),
      },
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
      const updated = db.prepare(
        "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND delivery_partner_id = ? AND status = ?",
      ).run(PARCEL_STATUSES.PICKED_UP, parcel.id, req.auth.userId, PARCEL_STATUSES.PICKUP_ASSIGNED);
      if (updated.changes !== 1) {
        const conflict = new Error("Parcel pickup state changed during confirmation.");
        conflict.code = "PICKUP_CONFIRMATION_CONFLICT";
        throw conflict;
      }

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

    try {
      confirmPickup();
    } catch (error) {
      if (error.code === "PICKUP_CONFIRMATION_CONFLICT") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel pickup was already confirmed. Refresh the parcel list.",
        });
      }
      throw error;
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
      "SELECT scan_type, package_condition FROM hub_scans WHERE parcel_id = ? ORDER BY id DESC LIMIT 1",
    ).get(parcel.id);

    if (scanType === "HUB_RECEIVED" && parcel.status !== PARCEL_STATUSES.PICKED_UP) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a picked-up parcel can be received at the hub.",
      });
    }

    if (scanType === "HUB_DISPATCHED") {
      if (!parcel.delivery_partner_id) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Assign a Delivery Partner before dispatching this parcel from the hub.",
        });
      }
      if (parcel.status !== PARCEL_STATUSES.HUB_RECEIVED || !latestScan || latestScan.scan_type !== "HUB_RECEIVED") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel must be received and scanned at the hub before dispatch.",
        });
      }
      if (latestScan.package_condition !== "GOOD" || packageCondition !== "GOOD") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "A parcel recorded as damaged or repack-required at hub receipt is on hold and cannot be dispatched. Escalate it to the Owner for inspection; dispatch remains blocked until an approved repair and reinspection workflow is implemented.",
        });
      }
    }

    const nextStatus = scanType === "HUB_RECEIVED"
      ? PARCEL_STATUSES.HUB_RECEIVED
      : PARCEL_STATUSES.OUT_FOR_DELIVERY;

    const saveScan = db.transaction(() => {
      // Re-read dispatch prerequisites while holding SQLite's write lock. A prior
      // read outside this transaction must never authorize dispatch after the
      // latest hub inspection or delivery assignment has changed.
      if (scanType === "HUB_DISPATCHED") {
        const currentParcel = req.auth.role === USER_ROLES.DELIVERY
          ? db.prepare("SELECT status, delivery_partner_id FROM parcels WHERE id = ? AND delivery_partner_id = ?")
            .get(parcel.id, req.auth.userId)
          : db.prepare("SELECT status, delivery_partner_id FROM parcels WHERE id = ?")
            .get(parcel.id);
        const currentScan = db.prepare(
          "SELECT scan_type, package_condition FROM hub_scans WHERE parcel_id = ? ORDER BY id DESC LIMIT 1",
        ).get(parcel.id);
        if (
          !currentParcel ||
          !currentParcel.delivery_partner_id ||
          currentParcel.status !== PARCEL_STATUSES.HUB_RECEIVED ||
          !currentScan ||
          currentScan.scan_type !== "HUB_RECEIVED" ||
          currentScan.package_condition !== "GOOD" ||
          packageCondition !== "GOOD"
        ) {
          const hold = new Error("Latest hub inspection or parcel assignment does not permit dispatch.");
          hold.code = "HUB_DISPATCH_HOLD";
          throw hold;
        }
      }

      // Compare-and-set the expected status inside the transaction. This prevents
      // two simultaneous scans from both advancing the same parcel.
      const expectedStatus = scanType === "HUB_RECEIVED"
        ? PARCEL_STATUSES.PICKED_UP
        : PARCEL_STATUSES.HUB_RECEIVED;
      const statusUpdate = req.auth.role === USER_ROLES.DELIVERY
        ? db.prepare(
          "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ? AND delivery_partner_id = ?",
        ).run(nextStatus, parcel.id, expectedStatus, req.auth.userId)
        : db.prepare(
          "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?",
        ).run(nextStatus, parcel.id, expectedStatus);

      if (statusUpdate.changes !== 1) {
        const conflict = new Error("Parcel status changed while this scan was being saved.");
        conflict.code = "HUB_SCAN_CONFLICT";
        throw conflict;
      }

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
    });

    try {
      saveScan();
    } catch (error) {
      if (error.code === "HUB_SCAN_CONFLICT") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel status changed during this scan. Refresh the parcel and try again.",
        });
      }
      if (error.code === "HUB_DISPATCH_HOLD") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Latest hub inspection or parcel assignment does not permit dispatch. Keep the parcel on hold for Owner review.",
        });
      }
      throw error;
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
  "/hub-scans",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).max(1000000).default(0),
      q: z.string().trim().max(80).default(""),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid Hub Scan History filters.",
      });
    }

    const { limit, offset, q } = parsed.data;
    const search = q ? "AND (p.tracking_id LIKE ? OR hs.hub_name LIKE ?)" : "";
    const searchTerm = `%${q}%`;
    const parameters = q ? [searchTerm, searchTerm] : [];
    const scans = db.prepare(`
      SELECT
        hs.id,
        p.tracking_id,
        hs.scan_type,
        hs.hub_name,
        hs.weight_kg,
        hs.package_condition,
        hs.created_at,
        u.full_name AS scanned_by_name
      FROM hub_scans hs
      INNER JOIN parcels p ON p.id = hs.parcel_id
      INNER JOIN users u ON u.id = hs.scanned_by
      WHERE 1 = 1 ${search}
      ORDER BY hs.id DESC
      LIMIT ? OFFSET ?
    `).all(...parameters, limit, offset);

    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM hub_scans hs
      INNER JOIN parcels p ON p.id = hs.parcel_id
      WHERE 1 = 1 ${search}
    `).get(...parameters).count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      scans,
      pagination: {
        limit,
        offset,
        total,
        hasMore: offset + scans.length < total,
      },
      message: scans.length
        ? "Hub scan history loaded."
        : "अभी इस खोज में Hub Scan History का कोई रिकॉर्ड नहीं है।",
    });
  },
);

function getPartnerEarnings(req, res, entryType, emptyMessage, successMessage) {
  const parsed = z.object({
    status: z.enum(["PENDING", "APPROVED", "PAID"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
  }).strict().safeParse(req.query);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid earnings filters. Use PENDING, APPROVED or PAID and a limit from 1 to 100.",
    });
  }

  const { status, limit, offset } = parsed.data;
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise
    FROM payout_ledger
    WHERE user_id = ? AND entry_type = ?
  `).get(req.auth.userId, entryType);

  const statusClause = status ? "AND l.status = ?" : "";
  const values = status
    ? [req.auth.userId, entryType, status]
    : [req.auth.userId, entryType];
  const entries = db.prepare(`
    SELECT l.id, l.parcel_id, p.tracking_id, l.entry_type, l.amount_paise,
      l.status, l.reference_note, l.created_at, l.settled_at
    FROM payout_ledger l
    LEFT JOIN parcels p ON p.id = l.parcel_id
    WHERE l.user_id = ? AND l.entry_type = ? ${statusClause}
    ORDER BY l.id DESC
    LIMIT ? OFFSET ?
  `).all(...values, limit, offset);
  const total = db.prepare(`
    SELECT COUNT(*) AS count FROM payout_ledger l
    WHERE l.user_id = ? AND l.entry_type = ? ${statusClause}
  `).get(...values).count;

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    currency: "INR",
    totals: {
      pendingPaise: Number(totals.pending_paise || 0),
      approvedPaise: Number(totals.approved_paise || 0),
      paidPaise: Number(totals.paid_paise || 0),
    },
    entries,
    pagination: { limit, offset, total, hasMore: offset + entries.length < total },
    message: entries.length ? successMessage : emptyMessage,
  });
}

router.get(
  "/delivery-earnings",
  requireAuth,
  allowRoles(USER_ROLES.DELIVERY),
  (req, res) => getPartnerEarnings(
    req, res, "DELIVERY_EARNING",
    "अभी Delivery Partner की कोई सत्यापित ledger entry दर्ज नहीं है।",
    "Delivery Partner ledger entries recorded in NAJAKAT EXPRESS.",
  ),
);

router.get(
  "/seller-payments",
  requireAuth,
  allowRoles(USER_ROLES.SELLER),
  (req, res) => getPartnerEarnings(
    req, res, "SELLER_EARNING",
    "अभी Seller कमाई की कोई सत्यापित ledger entry दर्ज नहीं है।",
    "Seller ledger entries recorded in NAJAKAT EXPRESS.",
  ),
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

    const events = db.prepare(
      "SELECT event_type, description, location, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
    ).all(parcel.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      parcel,
      events,
    });
  },
);



export default router;