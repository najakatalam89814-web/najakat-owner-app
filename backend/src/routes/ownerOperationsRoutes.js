import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const partnerFilters = z.object({
  serviceArea: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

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
        ${parsed.data.serviceArea ? "AND d.service_area = ?" : ""}
      ORDER BY active_parcels ASC, u.full_name COLLATE NOCASE ASC
      LIMIT ? OFFSET ?
    `;
    const { serviceArea, limit, offset } = parsed.data;
    const partners = serviceArea
      ? db.prepare(sql).all(serviceArea, limit, offset)
      : db.prepare(sql).all(limit, offset);
    const total = serviceArea
      ? db.prepare("SELECT COUNT(*) AS count FROM users u JOIN delivery_profiles d ON d.user_id = u.id WHERE u.role = 'DELIVERY' AND u.is_active = 1 AND d.approval_status = 'APPROVED' AND d.service_area = ?").get(serviceArea).count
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
