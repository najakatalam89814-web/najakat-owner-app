import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const addressSchema = z.object({
  pickupAddress: z.string().trim().min(8).max(500),
  serviceArea: z.enum(["KASBA", "AMOUR", "JALALGARH"]),
}).strict();

router.get("/profile", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const profile = db.prepare(
    "SELECT business_name, pickup_address, service_area, approval_status, approved_at FROM seller_profiles WHERE user_id = ?",
  ).get(req.auth.userId);
  if (!profile) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, profile });
});

router.patch("/profile/pickup-address", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false, message: "Enter a valid pickup address and supported service area.",
      errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
    });
  }
  const profile = db.prepare("SELECT pickup_address, service_area FROM seller_profiles WHERE user_id = ?").get(req.auth.userId);
  if (!profile) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
  const changed = profile.pickup_address !== parsed.data.pickupAddress || profile.service_area !== parsed.data.serviceArea;
  if (!changed) return res.status(HTTP_STATUS.OK).json({ success: true, changed: false, approvalStatus: "APPROVED", message: "Pickup address is unchanged." });

  const update = db.transaction(() => {
    db.prepare("UPDATE seller_profiles SET pickup_address = ?, service_area = ?, approval_status = 'PENDING', approved_by = NULL, approved_at = NULL, updated_at = datetime('now') WHERE user_id = ?")
      .run(parsed.data.pickupAddress, parsed.data.serviceArea, req.auth.userId);
    db.prepare("UPDATE users SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(req.auth.userId);
    db.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'SELLER_PICKUP_ADDRESS_CHANGED', 'SELLER', ?, ?, ?)")
      .run(req.auth.userId, String(req.auth.userId), JSON.stringify({ serviceArea: parsed.data.serviceArea }), req.ip);
  });
  update();
  return res.status(HTTP_STATUS.OK).json({
    success: true, changed: true, approvalStatus: "PENDING", loginEnabled: false,
    message: "Pickup address submitted. Seller access will resume after Owner re-approval.",
  });
});

export default router;