import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const trackingSchema = z.string().regex(PARCEL.TRACKING_ID_PATTERN);

router.get(
  "/delivery-partners",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const querySchema = z.object({
      serviceArea: z.string().trim().min(1).max(120).optional(),
    }).strict();
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid delivery partner filters.",
      });
    }

    const partners = parsed.data.serviceArea
      ? db.prepare(`
          SELECT u.id, u.full_name, u.phone, d.vehicle_type, d.vehicle_number,
                 d.service_area,
                 (SELECT COUNT(*) FROM parcels p
                  WHERE p.delivery_partner_id = u.id
                    AND p.status NOT IN ('DELIVERED', 'CANCELLED', 'RETURNED')) AS active_parcels
          FROM users u
          JOIN delivery_profiles d ON d.user_id = u.id
          WHERE u.role = 'DELIVERY' AND u.is_active = 1
            AND d.approval_status = 'APPROVED' AND d.service_area = ?
          ORDER BY active_parcels ASC, u.full_name COLLATE NOCASE ASC
        `).all(parsed.data.serviceArea)
      : db.prepare(`
          SELECT u.id, u.full_name, u.phone, d.vehicle_type, d.vehicle_number,
                 d.service_area,
                 (SELECT COUNT(*) FROM parcels p
                  WHERE p.delivery_partner_id = u.id
                    AND p.status NOT IN ('DELIVERED', 'CANCELLED', 'RETURNED')) AS active_parcels
          FROM users u
          JOIN delivery_profiles d ON d.user_id = u.id
          WHERE u.role = 'DELIVERY' AND u.is_active = 1
            AND d.approval_status = 'APPROVED'
          ORDER BY active_parcels ASC, u.full_name COLLATE NOCASE ASC
        `).all();

    return res.status(HTTP_STATUS.OK).json({ success: true, deliveryPartners: partners });
  },
);

router.get(
  "/parcels/:trackingId/financial-summary",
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
      "SELECT id, tracking_id, final_amount_paise, payment_method, payment_status FROM parcels WHERE tracking_id = ?",
    ).get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Parcel not found." });
    }

    const payments = db.prepare(`
      SELECT id, amount_paise, method, status, transaction_reference, verified_at, created_at
      FROM payments WHERE parcel_id = ? ORDER BY id DESC
    `).all(parcel.id);

    const ledger = db.prepare(`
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
      earningsLedger: ledger,
      note: "UPI is considered paid only after verified payment-gateway confirmation.",
    });
  },
);

export default router;
