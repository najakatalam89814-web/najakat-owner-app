import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const trackingSchema = z.string().regex(PARCEL.TRACKING_ID_PATTERN);


const payoutListSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "PAID", "REVERSED"]).optional(),
  entryType: z.enum(["SELLER_EARNING", "DELIVERY_EARNING", "COMPANY_COMMISSION", "ADJUSTMENT"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();
const payoutStatusSchema = z.object({
  status: z.enum(["APPROVED", "PAID", "REVERSED"]),
  referenceNote: z.string().trim().min(3).max(200).optional(),
}).strict();

router.get("/payout-ledger", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const parsed = payoutListSchema.safeParse(req.query);
  if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid payout filters." });
  const { status, entryType, limit, offset } = parsed.data;
  const filters = [];
  const params = [];
  if (status) { filters.push("l.status = ?"); params.push(status); }
  if (entryType) { filters.push("l.entry_type = ?"); params.push(entryType); }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const rows = db.prepare(`
    SELECT l.id, l.user_id, u.full_name AS recipient_name, u.phone AS recipient_phone,
           l.parcel_id, p.tracking_id, l.entry_type, l.amount_paise, l.status,
           l.reference_note, l.created_at, l.settled_at
    FROM payout_ledger l JOIN users u ON u.id = l.user_id
    LEFT JOIN parcels p ON p.id = l.parcel_id
    ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return res.status(HTTP_STATUS.OK).json({ success: true, limit, offset, payouts: rows });
});

router.post("/payout-ledger/:entryId/status", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.entryId);
  const parsed = payoutStatusSchema.safeParse(req.body);
  if (!id.success || !parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid payout update." });
  if (parsed.data.status === "PAID" && !parsed.data.referenceNote) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Payment reference or transfer confirmation note is required before recording a payout as paid." });
  }
  const result = db.transaction(() => {
    const current = db.prepare("SELECT * FROM payout_ledger WHERE id = ?").get(id.data);
    if (!current) return { outcome: "NOT_FOUND" };
    const allowed = current.status === "PENDING" ? ["APPROVED", "REVERSED"] : current.status === "APPROVED" ? ["PAID", "REVERSED"] : [];
    if (!allowed.includes(parsed.data.status)) return { outcome: "CONFLICT" };
    const note = parsed.data.referenceNote || current.reference_note;
    const changed = db.prepare(`
      UPDATE payout_ledger SET status = ?, reference_note = ?,
        settled_at = CASE WHEN ? = 'PAID' THEN datetime('now') ELSE settled_at END
      WHERE id = ? AND status = ?
    `).run(parsed.data.status, note, parsed.data.status, id.data, current.status);
    if (changed.changes !== 1) return { outcome: "CONFLICT" };
    db.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PAYOUT_LEDGER', ?, ?, ?)").run(
      req.auth.userId, `PAYOUT_${parsed.data.status}`, String(id.data),
      JSON.stringify({ previousStatus: current.status, status: parsed.data.status, referenceNote: note || null }), req.ip,
    );
    return { outcome: "UPDATED", status: parsed.data.status };
  })();
  if (result.outcome === "NOT_FOUND") return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Payout entry not found." });
  if (result.outcome === "CONFLICT") return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Payout status cannot make that transition." });
  return res.status(HTTP_STATUS.OK).json({ success: true, payoutId: id.data, status: result.status });
});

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
