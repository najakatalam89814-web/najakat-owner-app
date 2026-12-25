import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const addressSchema = z.object({
  pickupAddress: z.string().trim().min(8).max(500),
  serviceArea: z.string().trim().min(2).max(120),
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
  const profile = db.prepare("SELECT pickup_address, service_area, approval_status FROM seller_profiles WHERE user_id = ?").get(req.auth.userId);
  if (!profile) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
  const serviceAreaLabels = {
  PURNIA_EAST: "Purnia East, Purnia",
  KASBA: "Kasba, Purnia",
  AMOUR: "Amour, Purnia",
  BAISA: "Baisa, Purnia",
  BAISI: "Baisi, Purnia",
  BANMANKHI: "Banmankhi, Purnia",
  BARHARA_KOTHI: "Barhara Kothi, Purnia",
  BHAWANIPUR: "Bhawanipur, Purnia",
  DAGARUA: "Dagarua, Purnia",
  DHAMDAHA: "Dhamdaha, Purnia",
  JALALGARH: "Jalalgarh, Purnia",
  KRITYANAND_NAGAR: "Krityanand Nagar, Purnia",
  RUPAULI: "Rupauli, Purnia",
  SRINAGAR: "Srinagar, Purnia",
  };
  const areaKey = parsed.data.serviceArea.toUpperCase().replace(/[_-]+/g, " ").replace(/\\s+/g, " ").replace(/\\s*,\\s*/g, ", ").trim();
  const serviceArea = serviceAreaLabels[areaKey.replace(/, PURNIA$/, "")] || serviceAreaLabels[areaKey.replace(/, PURNIA$/, "").replace(/ /g, "_")];
  if (!serviceArea) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Choose one of the 14 supported Purnia district blocks." });
  const changed = profile.pickup_address !== parsed.data.pickupAddress || profile.service_area !== serviceArea;
  if (!changed) return res.status(HTTP_STATUS.OK).json({ success: true, changed: false, approvalStatus: profile.approval_status, message: "Pickup address is unchanged." });

  const update = db.transaction(() => {
    db.prepare("UPDATE seller_profiles SET pickup_address = ?, service_area = ?, approval_status = 'PENDING', approved_by = NULL, approved_at = NULL, updated_at = datetime('now') WHERE user_id = ?")
      .run(parsed.data.pickupAddress, serviceArea, req.auth.userId);
    db.prepare("UPDATE users SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(req.auth.userId);
    db.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'SELLER_PICKUP_ADDRESS_CHANGED', 'SELLER', ?, ?, ?)")
      .run(req.auth.userId, String(req.auth.userId), JSON.stringify({ serviceArea }), req.ip);
  });
  update();
  return res.status(HTTP_STATUS.OK).json({
    success: true, changed: true, approvalStatus: "PENDING", loginEnabled: false,
    message: "Pickup address submitted. Seller access will resume after Owner re-approval.",
  });
});



const packingChecklistSchema = z.object({
  itemAndQuantityChecked: z.literal(true),
  fragileItemCushioned: z.literal(true),
  securePackagingUsed: z.literal(true),
  packageSealedAndNoLeak: z.literal(true),
  customerAndPickupDetailsChecked: z.literal(true),
  restrictedAndPerishableItemsExcluded: z.literal(true),
}).strict();

const packingSchema = z.object({
  actualWeightKg: z.number().positive().max(1000),
  lengthCm: z.number().positive().max(2000),
  widthCm: z.number().positive().max(2000),
  heightCm: z.number().positive().max(2000),
  checklist: packingChecklistSchema,
}).strict();

router.put("/parcels/:trackingId/packing", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const trackingId = req.params.trackingId;
  if (!/^NRK-\d{4}-\d{6}$/.test(trackingId)) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Enter a valid NRK tracking ID." });
  }
  const parsed = packingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Complete all six packing checks and enter valid weight and dimensions.",
      errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
    });
  }

  const seller = db.prepare(
    "SELECT u.id, sp.approval_status FROM users u JOIN seller_profiles sp ON sp.user_id = u.id WHERE u.id = ? AND u.role = 'SELLER' AND u.is_active = 1",
  ).get(req.auth.userId);
  if (!seller || seller.approval_status !== "APPROVED") {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "An active Owner-approved Seller account is required." });
  }

  const parcel = db.prepare(
    "SELECT id, weight_kg, status FROM parcels WHERE tracking_id = ? AND seller_id = ?",
  ).get(trackingId, seller.id);
  if (!parcel) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller parcel not found." });
  }
  if (!["QUOTE_PENDING", "BOOKED"].includes(parcel.status)) {
    return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Packing details can only be saved before pickup is assigned." });
  }

  const data = parsed.data;
  const requiresOwnerReview = Math.abs(data.actualWeightKg - parcel.weight_kg) > 0.01;
  const save = db.transaction(() => {
    db.prepare(`
      INSERT INTO seller_packing_records (
        parcel_id, seller_id, actual_weight_kg, length_cm, width_cm, height_cm, checklist_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(parcel_id) DO UPDATE SET
        actual_weight_kg = excluded.actual_weight_kg,
        length_cm = excluded.length_cm,
        width_cm = excluded.width_cm,
        height_cm = excluded.height_cm,
        checklist_json = excluded.checklist_json,
        review_status = 'PENDING',
        reviewed_by = NULL,
        reviewed_at = NULL,
        review_note = NULL,
        updated_at = datetime('now')
    `).run(parcel.id, seller.id, data.actualWeightKg, data.lengthCm, data.widthCm, data.heightCm, JSON.stringify(data.checklist));

    db.prepare(
      "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'SELLER_PACKING_RECORD_SAVED', 'PARCEL', ?, ?, ?)",
    ).run(seller.id, String(parcel.id), JSON.stringify({
      trackingId,
      actualWeightKg: data.actualWeightKg,
      bookedWeightKg: parcel.weight_kg,
      lengthCm: data.lengthCm,
      widthCm: data.widthCm,
      heightCm: data.heightCm,
      requiresOwnerReview,
      pricingChanged: false,
    }), req.ip);
  });
  save();

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    saved: true,
    trackingId,
    requiresOwnerReview,
    pricingChanged: false,
    message: requiresOwnerReview
      ? "Packing record saved. Weight differs from booking; Owner review is required. No price or booked weight was changed."
      : "Packing record saved. No price or booked weight was changed.",
  });
});

export default router;