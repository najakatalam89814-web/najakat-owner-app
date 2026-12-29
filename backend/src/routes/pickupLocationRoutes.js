import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const submissionSchema = z.object({
  serviceableLocalityId: z.number().int().positive(),
  addressLine: z.string().trim().min(8).max(500),
  landmark: z.string().trim().max(160).optional(),
}).strict();

const reviewSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().min(5).max(300),
}).strict();

router.post("/seller/pickup-location", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const parsed = submissionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false, message: "सही पिकअप पता और सक्रिय सत्यापित locality चुनें।",
    });
  }

  const locality = db.prepare(`
    SELECT id, locality_name, block_name, post_office_name, pincode
    FROM serviceable_localities WHERE id = ? AND status = 'ACTIVE'
  `).get(parsed.data.serviceableLocalityId);
  if (!locality) {
    return res.status(HTTP_STATUS.UNPROCESSABLE_ENTITY).json({
      success: false, message: "यह locality अभी सक्रिय और सत्यापित सेवा क्षेत्र में नहीं है।",
    });
  }

  const seller = db.prepare(
    "SELECT id FROM users WHERE id = ? AND role = 'SELLER'"
  ).get(req.auth.userId);
  if (!seller) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller account not found." });

  const create = db.transaction(() => {
    db.prepare(`
      UPDATE seller_pickup_locations SET is_current = 0, status = 'SUPERSEDED'
      WHERE seller_id = ? AND is_current = 1
    `).run(seller.id);
    const result = db.prepare(`
      INSERT INTO seller_pickup_locations
        (seller_id, serviceable_locality_id, address_line, landmark, status, is_current)
      VALUES (?, ?, ?, ?, 'PENDING', 1)
    `).run(seller.id, locality.id, parsed.data.addressLine, parsed.data.landmark || null);
    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, 'SELLER_PICKUP_LOCALITY_SUBMITTED', 'SELLER_PICKUP_LOCATION', ?, ?, ?)
    `).run(req.auth.userId, String(result.lastInsertRowid), JSON.stringify({
      serviceableLocalityId: locality.id, locality: locality.locality_name,
      block: locality.block_name, postOffice: locality.post_office_name, pincode: locality.pincode,
    }), req.ip || null);
    return Number(result.lastInsertRowid);
  });

  const id = create();
  return res.status(HTTP_STATUS.CREATED).json({
    success: true, pickupLocationId: id, status: "PENDING",
    message: "पिकअप पता Owner की जाँच के लिए भेजा गया है। मंजूरी से पहले यह Checkout के लिए मान्य नहीं होगा।",
  });
});

router.get("/seller/pickup-localities", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const parsed = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  }).strict().safeParse(req.query);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid locality list filters." });
  }

  const { limit, offset } = parsed.data;
  const localities = db.prepare(`
    SELECT id, locality_name, block_name, post_office_name, pincode
    FROM serviceable_localities
    WHERE status = 'ACTIVE'
    ORDER BY block_name COLLATE NOCASE, locality_name COLLATE NOCASE, post_office_name COLLATE NOCASE, pincode
    LIMIT ? OFFSET ?
  `).all(limit, offset);
  const total = db.prepare(
    "SELECT COUNT(*) AS count FROM serviceable_localities WHERE status = 'ACTIVE'"
  ).get().count;

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    localities,
    pagination: { limit, offset, total, hasMore: offset + localities.length < total },
    message: "केवल Owner द्वारा सक्रिय की गई सत्यापित localities दिखाई गई हैं।",
  });
});

router.get("/owner/seller-pickup-locations", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const parsed = z.object({
    status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  }).strict().safeParse(req.query);
  if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid pickup review filters." });

  const { status, limit, offset } = parsed.data;
  const rows = db.prepare(`
    SELECT l.id, l.seller_id, u.full_name AS seller_name, u.phone AS seller_phone,
      p.business_name, l.address_line, l.landmark, l.status, l.submitted_at,
      s.id AS locality_id, s.locality_name, s.block_name, s.post_office_name, s.pincode
    FROM seller_pickup_locations l
    JOIN users u ON u.id = l.seller_id
    JOIN seller_profiles p ON p.user_id = l.seller_id
    JOIN serviceable_localities s ON s.id = l.serviceable_locality_id
    WHERE l.status = ? AND l.is_current = 1
    ORDER BY l.submitted_at ASC LIMIT ? OFFSET ?
  `).all(status, limit, offset);
  const total = db.prepare(
    "SELECT COUNT(*) AS count FROM seller_pickup_locations WHERE status = ? AND is_current = 1"
  ).get(status).count;
  return res.status(HTTP_STATUS.OK).json({
    success: true, pickupLocations: rows,
    pagination: { limit, offset, total, hasMore: offset + rows.length < total },
  });
});

router.patch("/owner/seller-pickup-locations/:id/review", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const parsed = reviewSchema.safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Valid review decision and a note of at least 5 characters are required." });
  }

  const result = db.transaction(() => {
    const row = db.prepare(`
      SELECT l.id, l.seller_id, l.status, l.is_current, l.serviceable_locality_id,
        s.status AS locality_status
      FROM seller_pickup_locations l
      JOIN serviceable_localities s ON s.id = l.serviceable_locality_id
      WHERE l.id = ?
    `).get(id.data);
    if (!row || row.is_current !== 1) return "NOT_FOUND";
    if (row.status !== "PENDING") return "CONFLICT";
    if (parsed.data.status === "APPROVED" && row.locality_status !== "ACTIVE") return "LOCALITY_INACTIVE";
    if (parsed.data.status === "APPROVED" && !db.prepare(
      "SELECT user_id FROM seller_profiles WHERE user_id = ?",
    ).get(row.seller_id)) return "PROFILE_MISSING";

    const changed = db.prepare(`
      UPDATE seller_pickup_locations
      SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), review_note = ?
      WHERE id = ? AND status = 'PENDING' AND is_current = 1
    `).run(parsed.data.status, req.auth.userId, parsed.data.note, id.data);
    if (changed.changes !== 1) return "CONFLICT";

    // Seller checkout validates the canonical seller_profiles address and area.
    // Sync the approved location there so the address shown as approved by
    // Owner is also accepted by the parcel booking endpoint.
    if (parsed.data.status === "APPROVED") {
      const approvedLocation = db.prepare(`
        SELECT l.seller_id, l.address_line, s.block_name
        FROM seller_pickup_locations l
        JOIN serviceable_localities s ON s.id = l.serviceable_locality_id
        WHERE l.id = ?
      `).get(id.data);
      if (!approvedLocation) return "NOT_FOUND";
      const profileUpdate = db.prepare(`
        UPDATE seller_profiles
        SET pickup_address = ?, service_area = ?, approval_status = 'APPROVED',
            approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
        WHERE user_id = ?
      `).run(
        approvedLocation.address_line,
        `${approvedLocation.block_name}, Purnia`,
        req.auth.userId,
        approvedLocation.seller_id,
      );
    }

    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, ?, 'SELLER_PICKUP_LOCATION', ?, ?, ?)
    `).run(req.auth.userId, `SELLER_PICKUP_LOCATION_${parsed.data.status}`, String(id.data),
      JSON.stringify({ sellerId: row.seller_id, localityId: row.serviceable_locality_id, note: parsed.data.note }), req.ip || null);
    return "UPDATED";
  });

  const outcome = result();
  if (outcome === "NOT_FOUND") return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Current pickup location not found." });
  if (outcome === "CONFLICT") return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "This pickup request has already been reviewed or replaced." });
  if (outcome === "LOCALITY_INACTIVE") return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Locality is no longer active; approval is blocked." });
  if (outcome === "PROFILE_MISSING") return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Seller profile is missing; pickup approval was not applied." });
  return res.status(HTTP_STATUS.OK).json({
    success: true, pickupLocationId: id.data, status: parsed.data.status,
    checkoutEligible: parsed.data.status === "APPROVED",
    message: parsed.data.status === "APPROVED" ? "Pickup locality approved and audited." : "Pickup locality rejected and audited.",
  });
});

export default router;
