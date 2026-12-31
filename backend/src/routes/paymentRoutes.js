import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const trackingSchema = z.string().regex(/^NRK-\d{4}-\d{6}$/);

// Refund requests are customer-initiated financial actions. Apply an account-based
// limit after authentication so repeated requests cannot flood the Owner review queue.
const refundRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => String(req.auth.userId),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक Refund अनुरोध हुए हैं। कृपया 15 मिनट बाद फिर प्रयास करें।",
  },
});

const paymentView = (row, includeReconciliationDetails = true) => ({
  id: row.id,
  trackingId: row.tracking_id,
  amountPaise: row.amount_paise,
  method: row.method,
  status: row.status,
  ...(includeReconciliationDetails ? {
    transactionReference: row.transaction_reference || null,
    receiptNumber: row.receipt_number || null,
  } : {}),
  verifiedAt: row.verified_at || null,
  createdAt: row.created_at,
});

function parcelForUser(trackingId, auth) {
  if (auth.role === USER_ROLES.OWNER) {
    return db.prepare("SELECT id, tracking_id, customer_id, seller_id, delivery_partner_id, payment_method, payment_status, final_amount_paise FROM parcels WHERE tracking_id = ?").get(trackingId);
  }
  if (auth.role === USER_ROLES.CUSTOMER) {
    return db.prepare("SELECT id, tracking_id, customer_id, seller_id, delivery_partner_id, payment_method, payment_status, final_amount_paise FROM parcels WHERE tracking_id = ? AND customer_id = ?").get(trackingId, auth.userId);
  }
  if (auth.role === USER_ROLES.SELLER) {
    return db.prepare("SELECT id, tracking_id, customer_id, seller_id, delivery_partner_id, payment_method, payment_status, final_amount_paise FROM parcels WHERE tracking_id = ? AND seller_id = ?").get(trackingId, auth.userId);
  }
  if (auth.role === USER_ROLES.DELIVERY) {
    return db.prepare("SELECT id, tracking_id, customer_id, seller_id, delivery_partner_id, payment_method, payment_status, final_amount_paise FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?").get(trackingId, auth.userId);
  }
  return null;
}

// A customer, Seller, assigned Delivery Partner, or Owner can inspect only
// the payment status of a parcel they are authorized to access.
router.get(
  "/parcel/:trackingId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = trackingSchema.safeParse(req.params.trackingId);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid tracking ID format." });
    }
    const parcel = parcelForUser(parsed.data, req.auth);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    // Owner and the paying Customer may inspect reconciliation details. Seller and
    // Delivery Partner need only operational payment status, not customer refund
    // reasons, provider failure diagnostics, or transaction references.
    const canViewPaymentDetails = [USER_ROLES.OWNER, USER_ROLES.CUSTOMER].includes(req.auth.role);
    const payments = db.prepare(
      `SELECT py.id, py.amount_paise, py.method, py.status, py.transaction_reference,
        py.verified_at, py.created_at, pr.receipt_number
       FROM payments py LEFT JOIN payment_receipts pr ON pr.payment_id = py.id
       WHERE py.parcel_id = ? ORDER BY py.id DESC`,
    ).all(parcel.id);
    const attempts = db.prepare(
      `SELECT id, amount_paise, method, provider, status, failure_code, failure_message,
        created_at, updated_at, completed_at
       FROM payment_attempts WHERE parcel_id = ? ORDER BY id DESC`,
    ).all(parcel.id);
    const refunds = db.prepare(
      `SELECT r.id, r.amount_paise, r.reason, r.status, r.failure_code, r.created_at,
        r.updated_at, r.completed_at, py.transaction_reference
       FROM payment_refunds r JOIN payments py ON py.id = r.payment_id
       WHERE py.parcel_id = ? ORDER BY r.id DESC`,
    ).all(parcel.id);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      trackingId: parcel.tracking_id,
      paymentMethod: parcel.payment_method,
      paymentStatus: parcel.payment_status,
      amountPaise: parcel.final_amount_paise,
      payments: payments.map((row) => paymentView(
        { ...row, tracking_id: parcel.tracking_id },
        canViewPaymentDetails,
      )),
      attempts: attempts.map((row) => ({
        id: row.id, amountPaise: row.amount_paise, method: row.method, provider: row.provider || null,
        status: row.status,
        ...(canViewPaymentDetails ? {
          failureCode: row.failure_code || null,
          failureMessage: row.failure_message || null,
        } : {}),
        createdAt: row.created_at, updatedAt: row.updated_at, completedAt: row.completed_at || null,
      })),
      refunds: refunds.map((row) => ({
        id: row.id, amountPaise: row.amount_paise, status: row.status,
        ...(canViewPaymentDetails ? {
          reason: row.reason,
          failureCode: row.failure_code || null,
          transactionReference: row.transaction_reference || null,
        } : {}),
        createdAt: row.created_at, updatedAt: row.updated_at, completedAt: row.completed_at || null,
      })),
      message: parcel.payment_status === "PAID"
        ? "Payment is recorded as paid."
        : "Payment is not yet confirmed. Do not treat a screenshot or customer claim as proof of payment.",
    });
  },
);

// Owner-only payment register with filters and totals. It is a read-only
// reconciliation view: it never marks a payment paid or initiates a transfer.
router.get(
  "/",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      status: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED", "PARTIALLY_REFUNDED"]).optional(),
      method: z.enum(["CASH", "UPI"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid payment register filters." });
    }
    const { status, method, limit, offset } = parsed.data;
    const clauses = [];
    const values = [];
    if (status) { clauses.push("py.status = ?"); values.push(status); }
    if (method) { clauses.push("py.method = ?"); values.push(method); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const total = db.prepare(`SELECT COUNT(*) AS total FROM payments py ${where}`).get(...values).total;
    const rows = db.prepare(`
      SELECT py.id, py.amount_paise, py.method, py.status, py.transaction_reference,
        py.verified_at, py.created_at, p.tracking_id
      FROM payments py JOIN parcels p ON p.id = py.parcel_id
      ${where}
      ORDER BY py.id DESC LIMIT ? OFFSET ?
    `).all(...values, limit, offset);
    const totals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN py.status = 'PAID' THEN py.amount_paise ELSE 0 END), 0) AS paid_amount_paise,
        COALESCE(SUM(CASE WHEN py.status = 'PENDING' THEN py.amount_paise ELSE 0 END), 0) AS pending_amount_paise,
        COALESCE(SUM(CASE WHEN py.status = 'REFUNDED' THEN py.amount_paise ELSE 0 END), 0) AS refunded_amount_paise,
        COUNT(CASE WHEN py.status = 'PAID' THEN 1 END) AS paid_count,
        COUNT(CASE WHEN py.status = 'PENDING' THEN 1 END) AS pending_count
      FROM payments py
    `).get();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      payments: rows.map(paymentView),
      totals: {
        paidAmountPaise: totals.paid_amount_paise,
        pendingAmountPaise: totals.pending_amount_paise,
        refundedAmountPaise: totals.refunded_amount_paise,
        paidCount: totals.paid_count,
        pendingCount: totals.pending_count,
      },
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
      message: "Read-only payment register. No money is collected, refunded, or transferred by this endpoint.",
    });
  },
);

 
// Customer refund requests are recorded for Owner review only. This endpoint
// never sends money or changes a payment to REFUNDED.
router.post(
  "/parcel/:trackingId/refunds",
  requireAuth,
  allowRoles(USER_ROLES.CUSTOMER),
  refundRequestLimiter,
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const body = z.object({
      paymentId: z.number().int().positive(),
      amountPaise: z.number().int().positive().max(100000000),
      reason: z.string().trim().min(4).max(500),
    }).strict().safeParse(req.body);
    if (!tracking.success || !body.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid tracking ID, payment, refund amount and reason are required.",
      });
    }
    const parcel = parcelForUser(tracking.data, req.auth);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    const payment = db.prepare(
      "SELECT id, amount_paise, status FROM payments WHERE id = ? AND parcel_id = ?",
    ).get(body.data.paymentId, parcel.id);
    if (!payment || !["PAID", "PARTIALLY_REFUNDED"].includes(payment.status)) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a verified paid payment can be submitted for refund review.",
      });
    }

    try {
      const createRequest = db.transaction(() => {
        // Re-read payment state inside the write transaction. The earlier
        // authorization lookup is not sufficient if payment status changes
        // before this refund request is persisted.
        const currentPayment = db.prepare(
          "SELECT id, amount_paise, status FROM payments WHERE id = ? AND parcel_id = ?",
        ).get(payment.id, parcel.id);
        if (!currentPayment || !["PAID", "PARTIALLY_REFUNDED"].includes(currentPayment.status)) {
          return { paymentUnavailable: true };
        }
        const reserved = db.prepare(
          `SELECT COALESCE(SUM(amount_paise), 0) AS amount FROM payment_refunds
           WHERE payment_id = ? AND status IN ('REQUESTED', 'APPROVED', 'PROCESSING', 'SUCCEEDED')`,
        ).get(currentPayment.id).amount;
        const remaining = currentPayment.amount_paise - reserved;
        if (body.data.amountPaise > remaining) {
          return { conflict: true, remaining };
        }
        const duplicate = db.prepare(
          `SELECT id FROM payment_refunds
           WHERE payment_id = ? AND requested_by = ?
             AND status IN ('REQUESTED', 'APPROVED', 'PROCESSING')
           LIMIT 1`,
        ).get(payment.id, req.auth.userId);
        if (duplicate) return { duplicate: duplicate.id };

        const result = db.prepare(
          `INSERT INTO payment_refunds (payment_id, amount_paise, reason, requested_by)
           VALUES (?, ?, ?, ?)`,
        ).run(payment.id, body.data.amountPaise, body.data.reason, req.auth.userId);
        const refundId = Number(result.lastInsertRowid);
        db.prepare(
          `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
           VALUES (?, 'REFUND_REQUESTED', 'PAYMENT_REFUND', ?, ?, ?)`,
        ).run(
          req.auth.userId,
          String(refundId),
          JSON.stringify({ trackingId: parcel.tracking_id, paymentId: payment.id, amountPaise: body.data.amountPaise }),
          req.ip || null,
        );
        return { refundId };
      });

      const outcome = createRequest();
      if (outcome.paymentUnavailable) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Payment is no longer eligible for a refund request.",
        });
      }
      if (outcome.conflict) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Refund amount is higher than the remaining refundable amount.",
          remainingAmountPaise: outcome.remaining,
        });
      }
      if (outcome.duplicate) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "A refund request for this payment is already awaiting review.",
          refundId: outcome.duplicate,
        });
      }
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        refundId: outcome.refundId,
        status: "REQUESTED",
        message: "Refund request recorded for Owner review. No money has been transferred.",
      });
    } catch {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: "Refund request could not be saved. Please try again.",
      });
    }
  },
);

// Owner-only queue for refund decisions. Decisions and transfers are separate
// guarded actions and are intentionally not performed by this read endpoint.
router.get(
  "/refunds/pending",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const rows = db.prepare(
      `SELECT r.id, r.amount_paise, r.reason, r.status, r.created_at,
        py.id AS payment_id, py.method, py.transaction_reference,
        p.tracking_id, p.customer_id
       FROM payment_refunds r
       JOIN payments py ON py.id = r.payment_id
       JOIN parcels p ON p.id = py.parcel_id
       WHERE r.status = 'REQUESTED'
       ORDER BY r.created_at ASC, r.id ASC
       LIMIT 100`,
    ).all();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      refunds: rows.map((row) => ({
        id: row.id,
        trackingId: row.tracking_id,
        paymentId: row.payment_id,
        customerId: row.customer_id,
        amountPaise: row.amount_paise,
        reason: row.reason,
        paymentMethod: row.method,
        transactionReference: row.transaction_reference || null,
        status: row.status,
        createdAt: row.created_at,
      })),
      message: "Pending refund requests for Owner review. No refunds are executed here.",
    });
  },
);


// Owner review is a recorded decision only. It never contacts a payment provider.
router.post(
  "/refunds/:refundId/review",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const params = z.object({ refundId: z.coerce.number().int().positive() }).safeParse(req.params);
    const body = z.object({
      decision: z.enum(["APPROVE", "REJECT"]),
      note: z.string().trim().max(500).optional().default(""),
    }).strict().safeParse(req.body);
    if (!params.success || !body.success || (body.data.decision === "REJECT" && body.data.note.length < 4)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid refund ID and decision are required. Rejection needs a reason of at least 4 characters.",
      });
    }
    try {
      const outcome = db.transaction(() => {
        const refund = db.prepare(
          `SELECT r.id, r.status, r.amount_paise, r.payment_id,
             py.amount_paise AS payment_amount_paise, py.status AS payment_status
           FROM payment_refunds r JOIN payments py ON py.id = r.payment_id
           WHERE r.id = ?`,
        ).get(params.data.refundId);
        if (!refund) return { missing: true };
        if (refund.status !== "REQUESTED") return { conflict: true, status: refund.status };
        if (body.data.decision === "APPROVE") {
          if (!["PAID", "PARTIALLY_REFUNDED"].includes(refund.payment_status)) {
            return { conflict: true, status: "PAYMENT_NOT_REFUNDABLE" };
          }
          const otherReserved = db.prepare(
            `SELECT COALESCE(SUM(amount_paise), 0) AS amount FROM payment_refunds
             WHERE payment_id = ? AND id <> ?
               AND status IN ('APPROVED', 'PROCESSING', 'SUCCEEDED')`,
          ).get(refund.payment_id, refund.id).amount;
          if (otherReserved + refund.amount_paise > refund.payment_amount_paise) {
            return { conflict: true, status: "REFUND_LIMIT_EXCEEDED" };
          }
        }
        const nextStatus = body.data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
        const updated = db.prepare(
          `UPDATE payment_refunds SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP, failure_code = ?
           WHERE id = ? AND status = 'REQUESTED'`,
        ).run(nextStatus, req.auth.userId,
          body.data.decision === "REJECT" ? "OWNER_REJECTED" : null, refund.id);
        if (updated.changes !== 1) return { conflict: true, status: "ALREADY_REVIEWED" };
        db.prepare(
          `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
           VALUES (?, ?, 'PAYMENT_REFUND', ?, ?, ?)`,
        ).run(
          req.auth.userId,
          body.data.decision === "APPROVE" ? "REFUND_APPROVED" : "REFUND_REJECTED",
          String(refund.id),
          JSON.stringify({ amountPaise: refund.amount_paise, note: body.data.note, moneyTransferred: false }),
          req.ip || null,
        );
        return { status: nextStatus };
      })();
      if (outcome.missing) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Refund request not found." });
      }
      if (outcome.conflict) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false, status: outcome.status,
          message: "This refund cannot be reviewed in its current state.",
        });
      }
      return res.status(HTTP_STATUS.OK).json({
        success: true, status: outcome.status,
        message: outcome.status === "APPROVED"
          ? "Refund approved for later processing. No money has been transferred."
          : "Refund request rejected and recorded. No money has been transferred.",
      });
    } catch {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false, message: "Refund review could not be saved. Please try again.",
      });
    }
  },
);

export default router;
