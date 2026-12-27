import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, PARCEL_STATUSES, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";
import { calculateParcelPriceSuggestion } from "../services/parcelPricingService.js";
import { getOwnerDashboard, getOwnerDailyReport } from "../services/ownerDashboardService.js";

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

const pricingTariffSchema = z.object({
  baseFeePaise: z.number().int().nonnegative().max(100000000),
  perKmPaise: z.number().int().nonnegative().max(10000000),
  perKgPaise: z.number().int().nonnegative().max(10000000),
  handlingFeePaise: z.number().int().nonnegative().max(100000000),
  packagingFeePaise: z.number().int().nonnegative().max(100000000),
  companyCommissionBps: z.number().int().min(0).max(10000),
}).strict();

const pricingSuggestionSchema = z.object({
  distanceKm: z.number().finite().min(0).max(10000),
}).strict();

const payoutAllocationSchema = z.object({
  sellerEarningPaise: z.number().int().nonnegative().max(100000000),
  deliveryEarningPaise: z.number().int().positive().max(100000000),
  note: z.string().trim().min(5).max(300),
}).strict();

const payoutSettlementSchema = z.object({
  transferReference: z.string().trim().min(6).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9/_-]{5,99}$/),
}).strict();

const approvalStatusSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
  note: z.string().trim().max(300).optional(),
}).strict();

const approvalListSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).default("PENDING"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

const ownerExpenseSchema = z.object({
  category: z.enum(["FUEL", "PACKAGING", "RENT", "SALARY", "MAINTENANCE", "COMMUNICATION", "GENERAL", "OTHER"]),
  amountPaise: z.number().int().positive().max(100000000),
  description: z.string().trim().min(3).max(300),
  paymentMethod: z.enum(["CASH", "UPI", "OTHER"]),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  receiptReference: z.string().trim().max(100).optional(),
}).strict();

const expenseListSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

function isValidCalendarDate(value) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const assignmentSchema = z.object({
  deliveryPartnerId: z.number().int().positive(),
}).strict();

router.get(
  "/dashboard",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (_req, res) => {
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      dashboard: getOwnerDashboard(db),
    });
  },
);

router.get(
  "/daily-report",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).strict().safeParse(req.query);
    const requestedDate = parsed.success ? new Date(`${parsed.data.date}T00:00:00.000Z`) : null;
    if (!parsed.success || Number.isNaN(requestedDate.getTime()) || requestedDate.toISOString().slice(0, 10) !== parsed.data.date) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Date must be a valid calendar date in YYYY-MM-DD format.",
      });
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      report: getOwnerDailyReport(db, parsed.data.date),
    });
  },
);

router.post(
  "/expenses",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = ownerExpenseSchema.safeParse(req.body);
    if (!parsed.success || !isValidCalendarDate(parsed.data?.expenseDate)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "खर्च की तारीख, श्रेणी, रकम और विवरण सही भरें।",
      });
    }
    const expense = parsed.data;
    // Keep the financial record and its audit trail indivisible: if either write
    // fails, SQLite rolls back both so reports never contain an unaudited expense.
    const id = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO owner_expenses
          (category, amount_paise, description, payment_method, expense_date, receipt_reference, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        expense.category,
        expense.amountPaise,
        expense.description,
        expense.paymentMethod,
        expense.expenseDate,
        expense.receiptReference || null,
        req.auth.userId,
      );
      const expenseId = Number(result.lastInsertRowid);
      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'OWNER_EXPENSE_RECORDED', 'OWNER_EXPENSE', ?, ?, ?)
      `).run(req.auth.userId, String(expenseId), JSON.stringify({
        category: expense.category,
        amountPaise: expense.amountPaise,
        paymentMethod: expense.paymentMethod,
        expenseDate: expense.expenseDate,
      }), req.ip || null);
      return expenseId;
    })();
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      expense: { id, ...expense },
      message: "खर्च दर्ज हुआ। कोई भुगतान अपने-आप नहीं किया गया।",
    });
  },
);

router.get(
  "/expenses",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = expenseListSchema.safeParse(req.query);
    if (!parsed.success || (parsed.data.date && !isValidCalendarDate(parsed.data.date))) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "खर्च रिपोर्ट के फ़िल्टर सही नहीं हैं।",
      });
    }
    const { date, limit, offset } = parsed.data;
    const rows = date
      ? db.prepare(`
          SELECT id, category, amount_paise, description, payment_method, expense_date,
            receipt_reference, created_by, created_at
          FROM owner_expenses WHERE expense_date = ?
          ORDER BY id DESC LIMIT ? OFFSET ?
        `).all(date, limit, offset)
      : db.prepare(`
          SELECT id, category, amount_paise, description, payment_method, expense_date,
            receipt_reference, created_by, created_at
          FROM owner_expenses
          ORDER BY id DESC LIMIT ? OFFSET ?
        `).all(limit, offset);
    const totals = date
      ? db.prepare("SELECT COALESCE(SUM(amount_paise), 0) AS amount, COUNT(*) AS count FROM owner_expenses WHERE expense_date = ?").get(date)
      : db.prepare("SELECT COALESCE(SUM(amount_paise), 0) AS amount, COUNT(*) AS count FROM owner_expenses").get();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      expenses: rows,
      totals: { amountPaise: Number(totals.amount || 0), count: Number(totals.count || 0) },
      pagination: { limit, offset, total: Number(totals.count || 0), hasMore: offset + rows.length < Number(totals.count || 0) },
    });
  },
);

router.get(
  "/ai-manager/status",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (_req, res) => {
    // Fail closed until a provider, privacy review, and cost controls are approved.
    // This endpoint deliberately performs no external request and exposes no business data.
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      aiManager: {
        available: false,
        providerConfigured: false,
        mode: "DISABLED",
        message: "AI सेवा अभी जुड़ी नहीं है।",
        externalRequestsEnabled: false,
        writeActionsEnabled: false,
      },
    });
  },
);

router.get(
  "/audit-logs",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const querySchema = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(25),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
      action: z.string().trim().min(1).max(100).optional(),
    }).strict();
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid audit log filters. Limit must be 1-100 and offset must be non-negative.",
      });
    }

    const { limit, offset, action } = parsed.data;
    const rows = action
      ? db.prepare(`
          SELECT id, actor_user_id, action, entity_type, entity_id, details_json, created_at
          FROM audit_logs
          WHERE action = ?
          ORDER BY id DESC
          LIMIT ? OFFSET ?
        `).all(action, limit, offset)
      : db.prepare(`
          SELECT id, actor_user_id, action, entity_type, entity_id, details_json, created_at
          FROM audit_logs
          ORDER BY id DESC
          LIMIT ? OFFSET ?
        `).all(limit, offset);

    const total = action
      ? db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = ?").get(action).count
      : db.prepare("SELECT COUNT(*) AS count FROM audit_logs").get().count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
      auditLogs: rows.map((row) => {
        let details = null;
        if (row.details_json) {
          try {
            details = JSON.parse(row.details_json);
          } catch {
            details = { unavailable: true };
          }
        }
        return {
          id: row.id,
          actorUserId: row.actor_user_id,
          action: row.action,
          entityType: row.entity_type,
          entityId: row.entity_id,
          details,
          createdAt: row.created_at,
        };
      }),
    });
  },
);

function writeAudit({ actorId, action, parcelId, details, ip }) {
  db.prepare(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PARCEL', ?, ?, ?)",
  ).run(actorId, action, String(parcelId), JSON.stringify(details), ip);
}

router.get(
  "/approvals",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = approvalListSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid approval filters.",
      });
    }

    const { status, limit, offset } = parsed.data;
    const sellers = db.prepare(`
      SELECT u.id AS user_id, u.full_name, u.phone, u.is_active,
             p.business_name, p.pickup_address, p.service_area,
             p.approval_status, p.created_at
      FROM seller_profiles p
      JOIN users u ON u.id = p.user_id
      WHERE p.approval_status = ?
      ORDER BY p.id ASC
      LIMIT ? OFFSET ?
    `).all(status, limit, offset);
    const deliveryPartners = db.prepare(`
      SELECT u.id AS user_id, u.full_name, u.phone, u.is_active,
             p.vehicle_type, p.vehicle_number, p.service_area,
             p.approval_status, p.created_at
      FROM delivery_profiles p
      JOIN users u ON u.id = p.user_id
      WHERE p.approval_status = ?
      ORDER BY p.id ASC
      LIMIT ? OFFSET ?
    `).all(status, limit, offset);

    const sellerTotal = db.prepare(
      "SELECT COUNT(*) AS count FROM seller_profiles WHERE approval_status = ?",
    ).get(status).count;
    const deliveryTotal = db.prepare(
      "SELECT COUNT(*) AS count FROM delivery_profiles WHERE approval_status = ?",
    ).get(status).count;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      filter: { status },
      sellers,
      deliveryPartners,
      pagination: {
        limit,
        offset,
        sellersTotal: sellerTotal,
        deliveryPartnersTotal: deliveryTotal,
      },
    });
  },
);

function setProfileApproval({ profileTable, entityType, userId, status, note, actorId, ip }) {
  const update = db.transaction(() => {
    const profile = db.prepare(
      `SELECT id FROM ${profileTable} WHERE user_id = ?`,
    ).get(userId);
    if (!profile) return false;

    db.prepare(`
      UPDATE ${profileTable}
      SET approval_status = ?,
          approved_by = CASE WHEN ? = 'APPROVED' THEN ? ELSE NULL END,
          approved_at = CASE WHEN ? = 'APPROVED' THEN datetime('now') ELSE NULL END,
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(status, status, actorId, status, userId);

    // Pending, rejected and suspended accounts remain unable to sign in.
    db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?")
      .run(status === "APPROVED" ? 1 : 0, userId);

    db.prepare(
      "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      actorId,
      `${entityType}_${status}`,
      entityType,
      String(userId),
      JSON.stringify({ status, note: note || null }),
      ip,
    );
    return true;
  });
  return update();
}

router.patch(
  "/sellers/:userId/approval",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const userId = z.coerce.number().int().positive().safeParse(req.params.userId);
    const parsed = approvalStatusSchema.safeParse(req.body);
    if (!userId.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "A valid Seller ID and approval status are required.",
      });
    }
    const exists = db.prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'SELLER'",
    ).get(userId.data);
    if (!exists || !setProfileApproval({
      profileTable: "seller_profiles",
      entityType: "SELLER",
      userId: userId.data,
      status: parsed.data.status,
      note: parsed.data.note,
      actorId: req.auth.userId,
      ip: req.ip,
    })) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Seller profile not found.",
      });
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      userId: userId.data,
      approvalStatus: parsed.data.status,
    });
  },
);

router.patch(
  "/delivery-partners/:userId/approval",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const userId = z.coerce.number().int().positive().safeParse(req.params.userId);
    const parsed = approvalStatusSchema.safeParse(req.body);
    if (!userId.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "A valid Delivery Partner ID and approval status are required.",
      });
    }
    const exists = db.prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'DELIVERY'",
    ).get(userId.data);
    if (!exists || !setProfileApproval({
      profileTable: "delivery_profiles",
      entityType: "DELIVERY_PARTNER",
      userId: userId.data,
      status: parsed.data.status,
      note: parsed.data.note,
      actorId: req.auth.userId,
      ip: req.ip,
    })) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Delivery Partner profile not found.",
      });
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      userId: userId.data,
      approvalStatus: parsed.data.status,
    });
  },
);

router.get(
  "/packing-reviews",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      status: z.enum(["PENDING", "REVIEWED", "RECHECK_REQUIRED"]).default("PENDING"),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid packing review filters." });
    }
    const { status, limit, offset } = parsed.data;
    const rows = db.prepare(`
      SELECT p.tracking_id, p.weight_kg AS booked_weight_kg, p.status AS parcel_status,
        r.actual_weight_kg, r.length_cm, r.width_cm, r.height_cm,
        r.review_status, r.review_note, r.created_at, r.updated_at,
        u.id AS seller_id, u.full_name AS seller_name
      FROM seller_packing_records r
      JOIN parcels p ON p.id = r.parcel_id
      JOIN users u ON u.id = r.seller_id
      WHERE r.review_status = ?
        AND ABS(r.actual_weight_kg - p.weight_kg) > 0.01
      ORDER BY r.updated_at ASC
      LIMIT ? OFFSET ?
    `).all(status, limit, offset);
    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM seller_packing_records r JOIN parcels p ON p.id = r.parcel_id
      WHERE r.review_status = ? AND ABS(r.actual_weight_kg - p.weight_kg) > 0.01
    `).get(status).count;
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      packingReviews: rows,
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
      pricingChanged: false,
    });
  },
);

router.patch(
  "/parcels/:trackingId/packing-review",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = z.object({
      status: z.enum(["REVIEWED", "RECHECK_REQUIRED"]),
      note: z.string().trim().min(5).max(300),
    }).strict().safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid NRK tracking ID, review decision and a note of at least 5 characters are required.",
      });
    }
    const record = db.prepare(`
      SELECT r.id, r.parcel_id, r.actual_weight_kg, r.review_status,
        p.tracking_id, p.weight_kg AS booked_weight_kg
      FROM seller_packing_records r JOIN parcels p ON p.id = r.parcel_id
      WHERE p.tracking_id = ?
    `).get(tracking.data);
    if (!record) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Packing record not found." });
    if (Math.abs(record.actual_weight_kg - record.booked_weight_kg) <= 0.01) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "There is no weight difference to review." });
    }
    if (record.review_status !== "PENDING") {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Packing record has already been reviewed. Refresh the list." });
    }
    const review = db.transaction(() => {
      const changed = db.prepare(`
        UPDATE seller_packing_records
        SET review_status = ?, reviewed_by = ?, reviewed_at = datetime('now'),
            review_note = ?, updated_at = datetime('now')
        WHERE id = ? AND review_status = 'PENDING'
      `).run(parsed.data.status, req.auth.userId, parsed.data.note, record.id);
      if (changed.changes !== 1) return false;
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'OWNER_SELLER_PACKING_REVIEWED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(record.parcel_id), JSON.stringify({
        trackingId: record.tracking_id,
        bookedWeightKg: record.booked_weight_kg,
        actualWeightKg: record.actual_weight_kg,
        decision: parsed.data.status,
        note: parsed.data.note,
        pricingChanged: false,
      }), req.ip);
      return true;
    });
    if (!review()) return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Packing review was updated by another request. Refresh and try again." });
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      trackingId: record.tracking_id,
      reviewStatus: parsed.data.status,
      pricingChanged: false,
      bookedWeightChanged: false,
      message: parsed.data.status === "REVIEWED"
        ? "Packing discrepancy marked as reviewed. Price and booked weight remain unchanged."
        : "Seller re-check requested. Price and booked weight remain unchanged.",
    });
  },
);

router.get(
  "/pricing-tariff",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (_req, res) => {
    const tariff = db.prepare(
      "SELECT base_fee_paise, per_km_paise, per_kg_paise, handling_fee_paise, packaging_fee_paise, company_commission_bps, updated_at FROM parcel_pricing_tariff WHERE id = 1",
    ).get();

    if (!tariff) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        configured: false,
        message: "Owner must configure every pricing rate before price suggestions can be calculated.",
        requiredFields: [
          "baseFeePaise",
          "perKmPaise",
          "perKgPaise",
          "handlingFeePaise",
          "packagingFeePaise",
          "companyCommissionBps",
        ],
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      configured: true,
      tariff: {
        baseFeePaise: tariff.base_fee_paise,
        perKmPaise: tariff.per_km_paise,
        perKgPaise: tariff.per_kg_paise,
        handlingFeePaise: tariff.handling_fee_paise,
        packagingFeePaise: tariff.packaging_fee_paise,
        companyCommissionBps: tariff.company_commission_bps,
        updatedAt: tariff.updated_at,
      },
    });
  },
);

router.put(
  "/pricing-tariff",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = pricingTariffSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "All pricing rates must be valid non-negative amounts in paise. Commission must be between 0 and 10000 basis points.",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const tariff = parsed.data;
    const saveTariff = db.transaction(() => {
      db.prepare(`
        INSERT INTO parcel_pricing_tariff (
          id, base_fee_paise, per_km_paise, per_kg_paise,
          handling_fee_paise, packaging_fee_paise, company_commission_bps,
          updated_by, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO UPDATE SET
          base_fee_paise = excluded.base_fee_paise,
          per_km_paise = excluded.per_km_paise,
          per_kg_paise = excluded.per_kg_paise,
          handling_fee_paise = excluded.handling_fee_paise,
          packaging_fee_paise = excluded.packaging_fee_paise,
          company_commission_bps = excluded.company_commission_bps,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')
      `).run(
        tariff.baseFeePaise,
        tariff.perKmPaise,
        tariff.perKgPaise,
        tariff.handlingFeePaise,
        tariff.packagingFeePaise,
        tariff.companyCommissionBps,
        req.auth.userId,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PRICING_TARIFF_UPDATED', 'PRICING_TARIFF', '1', ?, ?)",
      ).run(req.auth.userId, JSON.stringify(tariff), req.ip);
    });
    saveTariff();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      configured: true,
      message: "Owner pricing rates saved. They will be used only for internal price suggestions until Owner confirms the final customer price.",
      tariff,
    });
  },
);

router.post(
  "/pricing-suggestion/:trackingId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = pricingSuggestionSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "A valid NRK tracking ID and verified distance in kilometres are required.",
      });
    }

    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.QUOTE_PENDING) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "A price suggestion can be calculated only while the parcel is awaiting a quote.",
      });
    }

    const configured = db.prepare(
      "SELECT base_fee_paise, per_km_paise, per_kg_paise, handling_fee_paise, packaging_fee_paise, company_commission_bps FROM parcel_pricing_tariff WHERE id = 1",
    ).get();

    const suggestion = calculateParcelPriceSuggestion({
      weightKg: parcel.weight_kg,
      distanceKm: parsed.data.distanceKm,
      tariff: configured ? {
        baseFeePaise: configured.base_fee_paise,
        perKmPaise: configured.per_km_paise,
        perKgPaise: configured.per_kg_paise,
        handlingFeePaise: configured.handling_fee_paise,
        packagingFeePaise: configured.packaging_fee_paise,
        companyCommissionBps: configured.company_commission_bps,
      } : null,
    });

    db.prepare(
      "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_PRICE_SUGGESTION_CALCULATED', 'PARCEL', ?, ?, ?)",
    ).run(
      req.auth.userId,
      String(parcel.id),
      JSON.stringify({ trackingId: parcel.tracking_id, distanceKm: parsed.data.distanceKm, suggestion }),
      req.ip,
    );

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      trackingId: parcel.tracking_id,
      weightKg: parcel.weight_kg,
      ...suggestion,
    });
  },
);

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

    const update = db.transaction(() => {
      const latestReview = db.prepare(
        "SELECT approved_amount_paise FROM parcel_price_reviews WHERE parcel_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
      ).get(parcel.id);
      if (!latestReview || latestReview.approved_amount_paise !== parsed.data.amountPaise) {
        const error = new Error("The latest Owner price review does not match this quote.");
        error.code = "PARCEL_PRICE_REVIEW_CONFLICT";
        throw error;
      }

      // Compare-and-set protects against stale or simultaneous quote requests.
      // The quote, parcel event and audit record commit or roll back together.
      const changed = db.prepare(
        "UPDATE parcels SET quoted_amount_paise = ?, final_amount_paise = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND status = ? AND quoted_amount_paise IS NULL AND final_amount_paise IS NULL",
      ).run(
        parsed.data.amountPaise,
        parsed.data.amountPaise,
        PARCEL_STATUSES.BOOKED,
        parcel.id,
        PARCEL_STATUSES.QUOTE_PENDING,
      );
      if (changed.changes !== 1) {
        const error = new Error("Parcel quote state changed before confirmation.");
        error.code = "PARCEL_QUOTE_CONFLICT";
        throw error;
      }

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
    try {
      update();
    } catch (error) {
      if (error.code === "PARCEL_QUOTE_CONFLICT" || error.code === "PARCEL_PRICE_REVIEW_CONFLICT") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: error.code === "PARCEL_PRICE_REVIEW_CONFLICT"
            ? "Latest approved price does not match. Refresh the parcel and confirm the current approved price."
            : "Parcel price was already confirmed or its status changed. Refresh and try again.",
        });
      }
      throw error;
    }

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
      SELECT u.id, u.full_name, d.service_area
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

    // New bookings store a canonical block code. Match it against the partner's
    // approved Purnia service area before assigning; legacy parcels without a
    // pickup_area retain the existing Owner-controlled assignment behavior.
    const pickupBlockNames = {
      PURNIA_EAST: "Purnia East",
      KASBA: "Kasba",
      AMOUR: "Amour",
      BAISA: "Baisa",
      BAISI: "Baisi",
      BANMANKHI: "Banmankhi",
      BARHARA_KOTHI: "Barhara Kothi",
      BHAWANIPUR: "Bhawanipur",
      DAGARUA: "Dagarua",
      DHAMDAHA: "Dhamdaha",
      JALALGARH: "Jalalgarh",
      KRITYANAND_NAGAR: "Krityanand Nagar",
      RUPAULI: "Rupauli",
      SRINAGAR: "Srinagar",
    };
    if (parcel.pickup_area) {
      const expectedServiceArea = pickupBlockNames[parcel.pickup_area];
      const partnerArea = String(partner.service_area || "").trim().toLowerCase();
      const acceptedPartnerAreas = expectedServiceArea
        ? [expectedServiceArea.toLowerCase(), `${expectedServiceArea}, purnia`.toLowerCase()]
        : [];
      if (!acceptedPartnerAreas.includes(partnerArea)) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Delivery Partner's approved service area does not match the parcel pickup block.",
          pickupArea: parcel.pickup_area,
          partnerServiceArea: partner.service_area,
        });
      }
    }

    const update = db.transaction(() => {
      // Revalidate both sides under the write lock. Approval or service-area
      // eligibility may have changed since the initial UI read.
      const currentParcel = db.prepare(
        "SELECT status, payment_status, final_amount_paise, delivery_partner_id, pickup_area FROM parcels WHERE id = ?",
      ).get(parcel.id);
      const currentPartner = db.prepare(`
        SELECT u.id, u.full_name, u.is_active, d.service_area, d.approval_status
        FROM users u
        INNER JOIN delivery_profiles d ON d.user_id = u.id
        WHERE u.id = ? AND u.role = 'DELIVERY'
      `).get(partner.id);
      const currentPartnerArea = String(currentPartner?.service_area || "").trim().toLowerCase();
      const currentAcceptedAreas = expectedServiceArea
        ? [expectedServiceArea.toLowerCase(), `${expectedServiceArea}, purnia`.toLowerCase()]
        : [];
      if (
        !currentParcel ||
        currentParcel.status !== PARCEL_STATUSES.BOOKED ||
        currentParcel.payment_status !== "PAID" ||
        currentParcel.final_amount_paise === null ||
        currentParcel.delivery_partner_id !== null ||
        currentParcel.pickup_area !== parcel.pickup_area ||
        !currentPartner ||
        currentPartner.is_active !== 1 ||
        currentPartner.approval_status !== "APPROVED" ||
        (currentParcel.pickup_area && !currentAcceptedAreas.includes(currentPartnerArea))
      ) return false;

      const assigned = db.prepare(
        "UPDATE parcels SET delivery_partner_id = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND status = ? AND delivery_partner_id IS NULL AND payment_status = 'PAID' AND final_amount_paise IS NOT NULL",
      ).run(currentPartner.id, PARCEL_STATUSES.PICKUP_ASSIGNED, parcel.id, PARCEL_STATUSES.BOOKED);
      if (assigned.changes !== 1) return false;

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
        details: { trackingId: parcel.tracking_id, deliveryPartnerId: currentPartner.id },
        ip: req.ip,
      });
      return true;
    });
    if (!update.immediate()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Parcel assignment was already changed. Refresh the parcel before trying again.",
      });
    }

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
      // Claim the pending payment first. The conditional update is the
      // concurrency guard: only one Owner request can change PENDING to PAID.
      const claimed = db.prepare(
        "UPDATE parcels SET payment_status = 'PAID', updated_at = datetime('now') WHERE id = ? AND payment_status = 'PENDING' AND payment_method = 'CASH' AND final_amount_paise = ? AND status NOT IN ('CANCELLED', 'RETURNED')",
      ).run(parcel.id, parcel.final_amount_paise);

      if (claimed.changes !== 1) return false;

      db.prepare(
        "INSERT INTO payments (parcel_id, amount_paise, method, status, verified_by, verified_at) VALUES (?, ?, 'CASH', 'PAID', ?, datetime('now'))",
      ).run(parcel.id, parcel.final_amount_paise, req.auth.userId);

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
      return true;
    });

    if (!confirmCashPayment()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payment was already confirmed or the parcel changed. Refresh the parcel before retrying.",
      });
    }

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


router.post(
  "/parcels/:trackingId/payout-allocation",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = payoutAllocationSchema.safeParse(req.body);
    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Valid tracking ID, Seller earning, Delivery earning and allocation note are required.",
        errors: parsed.success ? undefined : parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const parcel = db.prepare(
      "SELECT id, tracking_id, seller_id, delivery_partner_id, final_amount_paise, payment_status, status FROM parcels WHERE tracking_id = ?",
    ).get(tracking.data);
    if (!parcel) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    if (parcel.status !== PARCEL_STATUSES.DELIVERED || parcel.payment_status !== "PAID" || !parcel.final_amount_paise) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payout allocation is allowed only after a paid parcel is delivered.",
      });
    }
    if (!parcel.delivery_partner_id) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "No Delivery Partner is assigned to this parcel." });
    }
    if ((parcel.seller_id && parsed.data.sellerEarningPaise <= 0) ||
        (!parcel.seller_id && parsed.data.sellerEarningPaise !== 0)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: parcel.seller_id
          ? "Enter a positive Seller earning for a Seller-originated parcel."
          : "Seller earning must be zero for a Customer-originated parcel.",
      });
    }
    if (parsed.data.sellerEarningPaise + parsed.data.deliveryEarningPaise > parcel.final_amount_paise) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Seller and Delivery earnings cannot exceed the collected parcel amount.",
      });
    }

    const existing = db.prepare(
      "SELECT entry_type FROM payout_ledger WHERE parcel_id = ? AND entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING')",
    ).all(parcel.id);
    if (existing.length) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payout allocation already exists for this parcel. Duplicate entries were not created.",
      });
    }

    const seller = parcel.seller_id
      ? db.prepare("SELECT id, role FROM users WHERE id = ?").get(parcel.seller_id)
      : null;
    const delivery = db.prepare("SELECT id, role FROM users WHERE id = ?").get(parcel.delivery_partner_id);
    if ((parcel.seller_id && (!seller || seller.role !== USER_ROLES.SELLER)) ||
        !delivery || delivery.role !== USER_ROLES.DELIVERY) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Parcel Seller or Delivery Partner account is invalid." });
    }

    const createAllocation = db.transaction(() => {
      // Revalidate the parcel and its assigned accounts while holding SQLite's
      // write lock. A stale preflight read must never allocate earnings to a
      // partner after the parcel was reassigned, refunded, or moved out of DELIVERED.
      const currentParcel = db.prepare(
        "SELECT seller_id, delivery_partner_id, final_amount_paise, payment_status, status FROM parcels WHERE id = ?",
      ).get(parcel.id);
      if (
        !currentParcel ||
        currentParcel.status !== PARCEL_STATUSES.DELIVERED ||
        currentParcel.payment_status !== "PAID" ||
        currentParcel.final_amount_paise !== parcel.final_amount_paise ||
        currentParcel.seller_id !== parcel.seller_id ||
        currentParcel.delivery_partner_id !== parcel.delivery_partner_id
      ) {
        const conflict = new Error("Parcel payment, delivery, or assignment changed before payout allocation.");
        conflict.code = "PAYOUT_PARCEL_CHANGED";
        throw conflict;
      }

      const duplicate = db.prepare(
        "SELECT 1 FROM payout_ledger WHERE parcel_id = ? AND entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING', 'COMPANY_COMMISSION') LIMIT 1",
      ).get(parcel.id);
      if (duplicate) {
        const conflict = new Error("Payout allocation already exists for this parcel.");
        conflict.code = "PAYOUT_ALREADY_ALLOCATED";
        throw conflict;
      }

      const currentDelivery = db.prepare(
        "SELECT id, role FROM users WHERE id = ?",
      ).get(currentParcel.delivery_partner_id);
      const currentSeller = currentParcel.seller_id
        ? db.prepare("SELECT id, role FROM users WHERE id = ?").get(currentParcel.seller_id)
        : null;
      if (
        !currentDelivery || currentDelivery.role !== USER_ROLES.DELIVERY ||
        (currentParcel.seller_id && (!currentSeller || currentSeller.role !== USER_ROLES.SELLER))
      ) {
        const conflict = new Error("Parcel Seller or Delivery Partner account changed before payout allocation.");
        conflict.code = "PAYOUT_ACCOUNT_CHANGED";
        throw conflict;
      }

      const entries = [];
      if (currentSeller) {
        const result = db.prepare(
          "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status, reference_note) VALUES (?, ?, 'SELLER_EARNING', ?, 'PENDING', ?)",
        ).run(currentSeller.id, parcel.id, parsed.data.sellerEarningPaise, parsed.data.note);
        entries.push({ id: Number(result.lastInsertRowid), entryType: "SELLER_EARNING", amountPaise: parsed.data.sellerEarningPaise });
      }
      const deliveryResult = db.prepare(
        "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status, reference_note) VALUES (?, ?, 'DELIVERY_EARNING', ?, 'PENDING', ?)",
      ).run(currentDelivery.id, parcel.id, parsed.data.deliveryEarningPaise, parsed.data.note);
      entries.push({ id: Number(deliveryResult.lastInsertRowid), entryType: "DELIVERY_EARNING", amountPaise: parsed.data.deliveryEarningPaise });

      // Record the remainder as company commission so the collected parcel amount
      // is fully reconciled between Seller, Delivery Partner, and NAJAKAT EXPRESS.
      const companyCommissionPaise = currentParcel.final_amount_paise
        - parsed.data.sellerEarningPaise
        - parsed.data.deliveryEarningPaise;
      const commissionResult = db.prepare(
        "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status, reference_note) VALUES (?, ?, 'COMPANY_COMMISSION', ?, 'APPROVED', ?)",
      ).run(req.auth.userId, parcel.id, companyCommissionPaise, parsed.data.note);
      entries.push({ id: Number(commissionResult.lastInsertRowid), entryType: "COMPANY_COMMISSION", amountPaise: companyCommissionPaise });

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_PAYOUT_ALLOCATION_CREATED', 'PARCEL', ?, ?, ?)",
      ).run(req.auth.userId, String(parcel.id), JSON.stringify({
        trackingId: parcel.tracking_id,
        sellerUserId: parcel.seller_id,
        deliveryPartnerId: parcel.delivery_partner_id,
        sellerEarningPaise: parsed.data.sellerEarningPaise,
        deliveryEarningPaise: parsed.data.deliveryEarningPaise,
        companyCommissionPaise,
        collectedAmountPaise: parcel.final_amount_paise,
        note: parsed.data.note,
      }), req.ip);
      return entries;
    });

    try {
      const entries = createAllocation.immediate();
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        trackingId: parcel.tracking_id,
        entries,
        message: "Owner-entered payout amounts were recorded as PENDING. No money was transferred.",
      });
    } catch (error) {
      if (["PAYOUT_PARCEL_CHANGED", "PAYOUT_ACCOUNT_CHANGED"].includes(error?.code)) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel payment, delivery status, or partner assignment changed. Refresh before allocating payouts.",
        });
      }
      if (error?.code === "PAYOUT_ALREADY_ALLOCATED" || String(error?.message || "").includes("UNIQUE")) {
        return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Payout allocation already exists for this parcel." });
      }
      throw error;
    }
  },
);

router.get(
  "/payout-ledger",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      status: z.enum(["PENDING", "APPROVED", "PAID", "REVERSED"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid payout ledger filters." });
    }
    const { status, limit, offset } = parsed.data;
    const statusClause = status ? "AND l.status = ?" : "";
    const filterValues = status ? [status] : [];
    const rows = db.prepare(`
      SELECT l.id, l.user_id, u.full_name, u.role, l.parcel_id, p.tracking_id,
        l.entry_type, l.amount_paise, l.status, l.reference_note, l.created_at, l.settled_at,
        l.settlement_reference, l.settled_by
      FROM payout_ledger l
      JOIN users u ON u.id = l.user_id
      LEFT JOIN parcels p ON p.id = l.parcel_id
      WHERE l.entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING') ${statusClause}
      ORDER BY l.id DESC LIMIT ? OFFSET ?
    `).all(...filterValues, limit, offset);
    const total = db.prepare(`
      SELECT COUNT(*) AS count FROM payout_ledger l
      WHERE l.entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING') ${statusClause}
    `).get(...filterValues).count;
    const totals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
        COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
        COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise
      FROM payout_ledger
      WHERE entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING')
    `).get();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      entries: rows,
      totals: {
        pendingPaise: Number(totals.pending_paise || 0),
        approvedPaise: Number(totals.approved_paise || 0),
        paidPaise: Number(totals.paid_paise || 0),
      },
      pagination: { limit, offset, total, hasMore: offset + rows.length < total },
    });
  },
);

router.get(
  "/company-revenue",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const parsed = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(100000).default(0),
    }).strict().safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid company revenue filters." });
    }

    const { limit, offset } = parsed.data;
    const totals = db.prepare(`
      SELECT COALESCE(SUM(amount_paise), 0) AS total_commission_paise,
        COUNT(*) AS entry_count
      FROM payout_ledger
      WHERE entry_type = 'COMPANY_COMMISSION'
    `).get();
    const rows = db.prepare(`
      SELECT l.id, l.parcel_id, p.tracking_id, l.amount_paise, l.status,
        l.reference_note, l.created_at, l.settled_at
      FROM payout_ledger l
      LEFT JOIN parcels p ON p.id = l.parcel_id
      WHERE l.entry_type = 'COMPANY_COMMISSION'
      ORDER BY l.id DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      totals: {
        totalCommissionPaise: totals.total_commission_paise,
        entryCount: totals.entry_count,
      },
      pagination: { limit, offset, total: totals.entry_count, hasMore: offset + rows.length < totals.entry_count },
      entries: rows,
    });
  },
);

router.patch(
  "/payout-ledger/:id/approval",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid payout ledger ID." });
    const entry = db.prepare(
      "SELECT id, user_id, entry_type, amount_paise, status FROM payout_ledger WHERE id = ?",
    ).get(id.data);
    if (!entry) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Payout ledger entry not found." });
    if (!["SELLER_EARNING", "DELIVERY_EARNING"].includes(entry.entry_type)) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only Seller and Delivery Partner earning entries can be approved here.",
      });
    }
    if (entry.status !== "PENDING") {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Only pending ledger entries can be approved.", currentStatus: entry.status });
    }
    const approve = db.transaction(() => {
      const changed = db.prepare(
        "UPDATE payout_ledger SET status = 'APPROVED' WHERE id = ? AND status = 'PENDING'",
      ).run(id.data);
      if (changed.changes !== 1) return false;
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PAYOUT_LEDGER_APPROVED', 'PAYOUT_LEDGER', ?, ?, ?)",
      ).run(req.auth.userId, String(entry.id), JSON.stringify({
        userId: entry.user_id, entryType: entry.entry_type, amountPaise: entry.amount_paise,
      }), req.ip);
      return true;
    });
    if (!approve()) return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Payout ledger entry was changed. Refresh and try again." });
    return res.status(HTTP_STATUS.OK).json({
      success: true, entryId: entry.id, status: "APPROVED",
      message: "Ledger entry approved. This does not mean money has been transferred.",
    });
  },
);


router.patch(
  "/payout-ledger/:id/settlement",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsed = payoutSettlementSchema.safeParse(req.body);
    if (!id.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid payout settlement details. Enter a valid transfer reference.",
      });
    }

    const entry = db.prepare(
      "SELECT id, user_id, entry_type, amount_paise, status FROM payout_ledger WHERE id = ?",
    ).get(id.data);
    if (!entry) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Payout ledger entry not found.",
      });
    }
    if (!["SELLER_EARNING", "DELIVERY_EARNING"].includes(entry.entry_type)) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only Seller and Delivery Partner earning entries can be settled here.",
      });
    }
    if (entry.status !== "APPROVED") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only approved payout entries can be marked paid.",
        currentStatus: entry.status,
      });
    }

    const settle = db.transaction(() => {
      const duplicate = db.prepare(
        "SELECT id FROM payout_ledger WHERE settlement_reference = ? AND id <> ?",
      ).get(parsed.data.transferReference, entry.id);
      if (duplicate) return "DUPLICATE_REFERENCE";

      const changed = db.prepare(`
        UPDATE payout_ledger
        SET status = 'PAID', settled_at = datetime('now'),
            settlement_reference = ?, settled_by = ?
        WHERE id = ? AND status = 'APPROVED'
          AND settlement_reference IS NULL AND settled_at IS NULL
      `).run(parsed.data.transferReference, req.auth.userId, entry.id);
      if (changed.changes !== 1) return "CHANGED";

      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'PAYOUT_LEDGER_SETTLED', 'PAYOUT_LEDGER', ?, ?, ?)
      `).run(
        req.auth.userId,
        String(entry.id),
        JSON.stringify({
          userId: entry.user_id,
          entryType: entry.entry_type,
          amountPaise: entry.amount_paise,
          transferReference: parsed.data.transferReference,
        }),
        req.ip || null,
      );
      return "SETTLED";
    });

    const result = settle();
    if (result === "DUPLICATE_REFERENCE") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "This transfer reference is already recorded against another payout.",
      });
    }
    if (result !== "SETTLED") {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Payout entry changed. Refresh the ledger and try again.",
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      entryId: entry.id,
      status: "PAID",
      settlementReference: parsed.data.transferReference,
      message: "External transfer reference recorded and audited. This API does not send money.",
    });
  },
);

export default router;
