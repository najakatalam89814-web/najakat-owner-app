import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const trackingSchema = z.string().regex(/^NRK-\d{4}-\d{6}$/);

const paymentView = (row) => ({
  id: row.id,
  trackingId: row.tracking_id,
  amountPaise: row.amount_paise,
  method: row.method,
  status: row.status,
  transactionReference: row.transaction_reference || null,
  verifiedAt: row.verified_at || null,
  receiptNumber: row.receipt_number || null,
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
      payments: payments.map((row) => paymentView({ ...row, tracking_id: parcel.tracking_id })),
      attempts: attempts.map((row) => ({
        id: row.id, amountPaise: row.amount_paise, method: row.method, provider: row.provider || null,
        status: row.status, failureCode: row.failure_code || null,
        failureMessage: row.failure_message || null, createdAt: row.created_at,
        updatedAt: row.updated_at, completedAt: row.completed_at || null,
      })),
      refunds: refunds.map((row) => ({
        id: row.id, amountPaise: row.amount_paise, reason: row.reason, status: row.status,
        failureCode: row.failure_code || null, transactionReference: row.transaction_reference || null,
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
      ${where}
    `).get(...values);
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

export default router;
