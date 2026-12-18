import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, PARCEL_STATUSES, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";
import { calculateParcelPriceSuggestion } from "../services/parcelPricingService.js";
import { getOwnerDashboard } from "../services/ownerDashboardService.js";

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
    distanceKm: z.number().finite().nonnegative().max(10000),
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

const approvalStatusSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
  note: z.string().trim().max(300).optional(),
}).strict();

const requestInfoSchema = z.object({
  message: z.string().trim().min(5).max(500),
}).strict();

const approvalListSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).default("PENDING"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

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

function requestProfileInfo({ profileTable, entityType, action, userId, message, actorId, ip }) {
  const profile = db.prepare(`SELECT id, approval_status FROM ${profileTable} WHERE user_id = ?`).get(userId);
  if (!profile) return false;
  if (profile.approval_status !== "PENDING") return null;

  db.prepare(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(actorId, action, entityType, String(userId), JSON.stringify({ message }), ip);
  return true;
}

router.post(
  "/sellers/:userId/request-info",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const userId = z.coerce.number().int().positive().safeParse(req.params.userId);
    const parsed = requestInfoSchema.safeParse(req.body);
    if (!userId.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Valid Seller ID and a request message of 5-500 characters are required." });
    }
    const result = requestProfileInfo({
      profileTable: "seller_profiles", entityType: "SELLER",
      action: "SELLER_INFO_REQUESTED", userId: userId.data,
      message: parsed.data.message, actorId: req.auth.userId, ip: req.ip,
    });
    if (result === false) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
    if (result === null) return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "More information can be requested only while approval is pending." });
    return res.status(HTTP_STATUS.OK).json({ success: true, userId: userId.data, approvalStatus: "PENDING", message: "Information request recorded. Seller account remains inactive." });
  },
);

router.post(
  "/delivery-partners/:userId/request-info",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const userId = z.coerce.number().int().positive().safeParse(req.params.userId);
    const parsed = requestInfoSchema.safeParse(req.body);
    if (!userId.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Valid Delivery Partner ID and a request message of 5-500 characters are required." });
    }
    const result = requestProfileInfo({
      profileTable: "delivery_profiles", entityType: "DELIVERY_PARTNER",
      action: "DELIVERY_PARTNER_INFO_REQUESTED", userId: userId.data,
      message: parsed.data.message, actorId: req.auth.userId, ip: req.ip,
    });
    if (result === false) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Delivery Partner profile not found." });
    if (result === null) return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "More information can be requested only while approval is pending." });
    return res.status(HTTP_STATUS.OK).json({ success: true, userId: userId.data, approvalStatus: "PENDING", message: "Information request recorded. Delivery Partner account remains inactive." });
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

    // Never trust a client-supplied "AI" amount or pricing basis. Recalculate
    // on the server from the current Owner tariff and verified parcel weight.
    const configured = db.prepare(
      "SELECT base_fee_paise, per_km_paise, per_kg_paise, handling_fee_paise, packaging_fee_paise, company_commission_bps FROM parcel_pricing_tariff WHERE id = 1",
    ).get();
    if (!configured) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Owner pricing tariff is not configured. No price review can be recorded.",
      });
    }

    const verifiedBasis = {
      weightKg: parcel.weight_kg,
      distanceKm: parsed.data.aiBasis.distanceKm,
      tariff: {
        baseFeePaise: configured.base_fee_paise,
        perKmPaise: configured.per_km_paise,
        perKgPaise: configured.per_kg_paise,
        handlingFeePaise: configured.handling_fee_paise,
        packagingFeePaise: configured.packaging_fee_paise,
        companyCommissionBps: configured.company_commission_bps,
      },
    };
    const verifiedSuggestion = calculateParcelPriceSuggestion(verifiedBasis);
    if (
      verifiedSuggestion.suggestionStatus !== "READY_FOR_OWNER_REVIEW" ||
      verifiedSuggestion.suggestedAmountPaise !== parsed.data.aiSuggestedAmountPaise
    ) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "The suggested amount does not match the server-calculated amount from the current Owner tariff and verified distance. Recalculate the suggestion before review.",
        priceSuggestionMismatch: true,
        recalculatedSuggestedAmountPaise: verifiedSuggestion.suggestedAmountPaise ?? null,
      });
    }

    const verifiedAiBasis = {
      weightKg: parcel.weight_kg,
      distanceKm: parsed.data.aiBasis.distanceKm,
      factors: ["Owner-configured tariff", "Owner-verified distance"],
    };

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
        JSON.stringify(verifiedAiBasis),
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
          aiBasis: verifiedAiBasis,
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
      const claimed = db.prepare(
        "UPDATE parcels SET quoted_amount_paise = ?, final_amount_paise = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?",
      ).run(parsed.data.amountPaise, parsed.data.amountPaise, PARCEL_STATUSES.BOOKED, parcel.id, PARCEL_STATUSES.QUOTE_PENDING);
      if (claimed.changes !== 1) return false;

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
      return true;
    });
    if (!update()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "The parcel quote was already confirmed or its status changed. Refresh before trying again.",
      });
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
      const claimed = db.prepare(`
        UPDATE parcels
        SET delivery_partner_id = ?, status = ?, updated_at = datetime('now')
        WHERE id = ? AND status = ? AND payment_status = 'PAID'
          AND final_amount_paise IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM users u
            INNER JOIN delivery_profiles d ON d.user_id = u.id
            WHERE u.id = ? AND u.role = 'DELIVERY' AND u.is_active = 1
              AND d.approval_status = 'APPROVED'
          )
      `).run(partner.id, PARCEL_STATUSES.PICKUP_ASSIGNED, parcel.id, PARCEL_STATUSES.BOOKED, partner.id);
      if (claimed.changes !== 1) return false;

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
      return true;
    });
    if (!update()) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Parcel or Delivery Partner status changed. Refresh and verify payment and approval before assigning again.",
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
      // Claim the pending payment first. The conditional update makes this operation
      // single-use even if two Owner requests arrive at nearly the same time.
      const claimed = db.prepare(
        "UPDATE parcels SET payment_status = 'PAID', updated_at = datetime('now') WHERE id = ? AND payment_status = 'PENDING' AND payment_method = 'CASH' AND final_amount_paise = ? AND status NOT IN (?, ?)",
      ).run(
        parcel.id,
        parcel.final_amount_paise,
        PARCEL_STATUSES.CANCELLED,
        PARCEL_STATUSES.RETURNED,
      );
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

export default router;
