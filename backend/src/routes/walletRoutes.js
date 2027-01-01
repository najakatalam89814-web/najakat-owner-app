import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

function customerWallet(userId, limit, offset) {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN py.status = 'PAID' THEN py.amount_paise ELSE 0 END), 0) AS paid_paise,
      COALESCE(SUM(CASE WHEN py.status = 'PENDING' THEN py.amount_paise ELSE 0 END), 0) AS pending_paise
    FROM payments py JOIN parcels p ON p.id = py.parcel_id
    WHERE p.customer_id = ?
  `).get(userId);
  const refunds = db.prepare(`
    SELECT COALESCE(SUM(r.amount_paise), 0) AS refunded_paise
    FROM payment_refunds r JOIN payments py ON py.id = r.payment_id
    JOIN parcels p ON p.id = py.parcel_id
    WHERE p.customer_id = ? AND r.status = 'SUCCEEDED'
  `).get(userId);
  const rows = db.prepare(`
    SELECT entry_type, entry_id, amount_paise, reference_type, status, tracking_id, created_at
    FROM (
      SELECT 'PAYMENT' AS entry_type, py.id AS entry_id, py.amount_paise,
        py.method AS reference_type, py.status, p.tracking_id, py.created_at
      FROM payments py JOIN parcels p ON p.id = py.parcel_id
      WHERE p.customer_id = ?
      UNION ALL
      SELECT 'REFUND' AS entry_type, r.id AS entry_id, r.amount_paise,
        'REFUND' AS reference_type, r.status, p.tracking_id, r.created_at
      FROM payment_refunds r JOIN payments py ON py.id = r.payment_id
      JOIN parcels p ON p.id = py.parcel_id
      WHERE p.customer_id = ?
    )
    ORDER BY created_at DESC, entry_id DESC LIMIT ? OFFSET ?
  `).all(userId, userId, limit, offset);
  return {
    walletType: "PARCEL_PAYMENT_HISTORY",
    spendableBalancePaise: null,
    paidAmountPaise: Number(totals.paid_paise || 0),
    pendingAmountPaise: Number(totals.pending_paise || 0),
    verifiedRefundAmountPaise: Number(refunds.refunded_paise || 0),
    entries: rows,
    message: "यह भुगतान और रिफंड का हिसाब है, जमा करने या खर्च करने योग्य वॉलेट बैलेंस नहीं।",
  };
}

function partnerWallet(userId, limit, offset) {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise,
      COALESCE(SUM(CASE WHEN status = 'REVERSED' THEN amount_paise ELSE 0 END), 0) AS reversed_paise
    FROM payout_ledger WHERE user_id = ?
  `).get(userId);
  const rows = db.prepare(`
    SELECT id, parcel_id, entry_type, amount_paise, status, reference_note,
      created_at, settled_at, settlement_reference
    FROM payout_ledger WHERE user_id = ?
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(userId, limit, offset);
  return {
    walletType: "EARNINGS_AND_SETTLEMENT_LEDGER",
    spendableBalancePaise: null,
    pendingEarningsPaise: Number(totals.pending_paise || 0),
    approvedEarningsPaise: Number(totals.approved_paise || 0),
    settledAmountPaise: Number(totals.paid_paise || 0),
    reversedAmountPaise: Number(totals.reversed_paise || 0),
    entries: rows,
    message: "यह कमाई और सेटलमेंट का हिसाब है; इससे अपने-आप बैंक भुगतान या निकासी नहीं होती।",
  };
}

router.get(
  "/",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = listSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Wallet history filters are invalid.",
      });
    }
    const { limit, offset } = parsed.data;
    if (req.auth.role === USER_ROLES.CUSTOMER) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        role: req.auth.role,
        wallet: customerWallet(req.auth.userId, limit, offset),
        pagination: { limit, offset },
      });
    }
    if ([USER_ROLES.SELLER, USER_ROLES.DELIVERY].includes(req.auth.role)) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        role: req.auth.role,
        wallet: partnerWallet(req.auth.userId, limit, offset),
        pagination: { limit, offset },
      });
    }

    const totals = db.prepare(`
      SELECT status, entry_type, COUNT(*) AS entries,
        COALESCE(SUM(amount_paise), 0) AS amount_paise
      FROM payout_ledger GROUP BY status, entry_type ORDER BY status, entry_type
    `).all();
    const rows = db.prepare(`
      SELECT pl.id, pl.user_id, u.full_name, u.role, pl.parcel_id, pl.entry_type,
        pl.amount_paise, pl.status, pl.reference_note, pl.created_at,
        pl.settled_at, pl.settlement_reference
      FROM payout_ledger pl JOIN users u ON u.id = pl.user_id
      ORDER BY pl.id DESC LIMIT ? OFFSET ?
    `).all(limit, offset);
    const count = db.prepare("SELECT COUNT(*) AS total FROM payout_ledger").get().total;
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      role: req.auth.role,
      wallet: {
        walletType: "OWNER_FINANCIAL_OVERVIEW",
        spendableBalancePaise: null,
        totalsByStatusAndType: totals,
        entries: rows,
        message: "Owner का समेकित payout ledger; यह बैंक बैलेंस नहीं है और कोई भुगतान शुरू नहीं करता।",
      },
      pagination: { limit, offset, total: count, hasMore: offset + rows.length < count },
    });
  },
);

export default router;
