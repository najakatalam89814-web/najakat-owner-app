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
const priceReviewSchema = z.object({
  aiSuggestedAmountPaise: z.number().int().positive().max(100000000),
  ownerProposedAmountPaise: z.number().int().positive().max(100000000),
  approvedAmountPaise: z.number().int().positive().max(100000000),
  aiBasis: z.object({
    weightKg: z.number().positive().max(1000),
    distanceKm: z.number().nonnegative().max(10000).optional(),
    factors: z.array(z.string().trim().min(1).max(120)).max(12),
  }).strict(),
  ownerNote: z.string().trim().max(300).optional(),
}).strict();

const assignmentSchema = z.object({
  deliveryPartnerId: z.number().int().positive(),
}).strict();

function writeAudit({ actorId, action, parcelId, details, ip }) {
  db.prepare(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PARCEL', ?, ?, ?)",
  ).run(actorId, action, String(parcelId), JSON.stringify(details), ip);
}

router.post(
  "/parcels/:trackingId/price-review",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = priceReviewSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "AI suggestion, your proposed price, your approved price and pricing basis are required.",
        errors: parsed.success ? undefined : parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.QUOTE_PENDING) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Price review is allowed only while the parcel is awaiting a price.",
      });
    }
    if (Math.abs(parsed.data.aiBasis.weightKg - parcel.weight_kg) > 0.001) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Pricing weight must match the weight submitted with the parcel booking.",
      });
    }

    const saveReview = db.transaction(() => {
      db.prepare(`
        INSERT INTO parcel_price_reviews (
          parcel_id, ai_suggested_amount_paise, owner_proposed_amount_paise,
          approved_amount_paise, ai_basis_json, owner_note, approved_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        parcel.id,
        parsed.data.aiSuggestedAmountPaise,
        parsed.data.ownerProposedAmountPaise,
        parsed.data.approvedAmountPaise,
        JSON.stringify(parsed.data.aiBasis),
        parsed.data.ownerNote || null,
        req.auth.userId,
      );

      writeAudit({
        actorId: req.auth.userId,
        action: "PARCEL_PRICE_REVIEWED",
        parcelId: parcel.id,
        details: {
          trackingId: parcel.tracking_id,
          aiSuggestedAmountPaise: parsed.data.aiSuggestedAmountPaise,
          ownerProposedAmountPaise: parsed.data.ownerProposedAmountPaise,
          approvedAmountPaise: parsed.data.approvedAmountPaise,
          aiBasis: parsed.data.aiBasis,
        },
        ip: req.ip,
      });
    });
    saveReview();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "AI suggestion and Owner price have been recorded. Submit the approved amount to confirm the customer quote.",
      trackingId: parcel.tracking_id,
      aiSuggestedAmountPaise: parsed.data.aiSuggestedAmountPaise,
      ownerProposedAmountPaise: parsed.data.ownerProposedAmountPaise,
      approvedAmountPaise: parsed.data.approvedAmountPaise,
      customerQuoteConfirmed: false,
    });
  },
);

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

    const latestReview = db.prepare(
      "SELECT approved_amount_paise FROM parcel_price_reviews WHERE parcel_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
    ).get(parcel.id);
    if (!latestReview || latestReview.approved_amount_paise !== parsed.data.amountPaise) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Record the AI suggestion, your proposed price and your approved final price before confirming the customer quote.",
        priceReviewRequired: true,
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

    if (parcel.payment_status !== "PAID") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payment must be verified and marked PAID before pickup assignment is allowed.",
        paymentStatus: parcel.payment_status,
        permissionGranted: false,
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


router.patch(
  "/parcels/:trackingId/cash-payment-confirmation",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    if (!tracking.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID format.",
      });
    }

    const parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ?",
    ).get(tracking.data);

    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found.",
      });
    }

    if (parcel.payment_method !== "CASH") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "This parcel is not configured for cash payment. UPI must be verified by the payment gateway.",
      });
    }

    if (parcel.payment_status !== "PENDING") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a pending payment can be confirmed.",
      });
    }

    if (parcel.final_amount_paise === null || parcel.final_amount_paise <= 0) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "A confirmed parcel price is required before recording payment.",
      });
    }

    if ([PARCEL_STATUSES.CANCELLED, PARCEL_STATUSES.RETURNED].includes(parcel.status)) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payment cannot be confirmed for a cancelled or returned parcel.",
      });
    }

    const confirmCashPayment = db.transaction(() => {
      db.prepare(
        "INSERT INTO payments (parcel_id, amount_paise, method, status, verified_by, verified_at) VALUES (?, ?, 'CASH', 'PAID', ?, datetime('now'))",
      ).run(parcel.id, parcel.final_amount_paise, req.auth.userId);

      db.prepare(
        "UPDATE parcels SET payment_status = 'PAID', updated_at = datetime('now') WHERE id = ? AND payment_status = 'PENDING'",
      ).run(parcel.id);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, 'PAYMENT_RECEIVED', 'Cash payment received and confirmed by NAJAKAT EXPRESS Owner.', NULL, ?)",
      ).run(parcel.id, req.auth.userId);

      writeAudit({
        actorId: req.auth.userId,
        action: "CASH_PAYMENT_CONFIRMED",
        parcelId: parcel.id,
        details: {
          trackingId: parcel.tracking_id,
          amountPaise: parcel.final_amount_paise,
          method: "CASH",
        },
        ip: req.ip,
      });
    });

    confirmCashPayment();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Cash payment recorded as received.",
      trackingId: parcel.tracking_id,
      amountPaise: parcel.final_amount_paise,
      paymentMethod: "CASH",
      paymentStatus: "PAID",
    });
  },
);

export default router;
