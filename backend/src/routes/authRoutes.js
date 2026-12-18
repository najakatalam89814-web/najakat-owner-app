import { Router } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.js";
import { hashPassword, verifyPassword } from "../services/passwordService.js";

const router = Router();

// Apply a dedicated failed-login limit in addition to the global API limit.
// Successful logins do not consume the failure budget.
const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: "Too many failed login attempts. Please wait 15 minutes before trying again.",
  },
});

const phoneSchema = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number.");
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  password: z.string().min(8).max(72),
}).strict();

// Launch coverage is limited to Amour, Jalalgarh, Kasba and Purnia East.
const PURNIA_LAUNCH_SERVICE_AREAS = [
  "AMOUR",
  "JALALGARH",
  "KASBA",
  "PURNIA_EAST",
];
const serviceAreaSchema = z.enum(PURNIA_LAUNCH_SERVICE_AREAS);

const sellerRegistrationSchema = registerSchema.extend({
  businessName: z.string().trim().min(2).max(120),
  pickupAddress: z.string().trim().min(8).max(500),
  serviceArea: serviceAreaSchema,
}).strict();

const deliveryRegistrationSchema = registerSchema.extend({
  vehicleType: z.enum(["TWO_WHEELER", "THREE_WHEELER", "FOUR_WHEELER"]),
  vehicleNumber: z.string().trim().max(20).optional(),
  serviceArea: serviceAreaSchema,
}).strict();

const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1).max(72),
}).strict();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET || "";
  if (secret.length < 32 || secret === "REPLACE_WITH_A_LONG_RANDOM_SECRET") {
    throw new Error("JWT_SECRET is not configured with a strong secret.");
  }
  return secret;
}

function createAccessToken(user) {
  return jwt.sign(
    { role: user.role },
    getJwtSecret(),
    {
      subject: String(user.id),
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
      issuer: "najakat-express",
      audience: "najakat-express-apps",
      algorithm: "HS256",
    },
  );
}

function publicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
    isActive: Boolean(user.is_active),
  };
}

// Public self-registration is CUSTOMER only.
// Seller and delivery applicants may self-register, but their accounts remain inactive until Owner review and approval.
router.post("/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please check the registration details.",
        errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
      });
    }

    const { fullName, phone, password } = parsed.data;
    const existing = db.prepare("SELECT id FROM users WHERE phone = ?").get(phone);
    if (existing) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "An account with this mobile number already exists.",
      });
    }

    const passwordHash = await hashPassword(password);
    const result = db.prepare(
      "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
    ).run(fullName, phone, passwordHash);

    const user = db.prepare(
      "SELECT id, full_name, phone, role, is_active FROM users WHERE id = ?",
    ).get(result.lastInsertRowid);

    const accessToken = createAccessToken(user);
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Customer account created.",
      user: publicUser(user),
      accessToken,
      tokenType: "Bearer",
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    });
  } catch (error) {
    return next(error);
  }
});

// Seller self-registration creates an inactive account until Owner approval.
router.post("/register-seller", async (req, res, next) => {
  try {
    const parsed = sellerRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please check the Seller registration details.",
        errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
      });
    }
    const { fullName, phone, password, businessName, pickupAddress, serviceArea } = parsed.data;
    if (db.prepare("SELECT id FROM users WHERE phone = ?").get(phone)) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "An account with this mobile number already exists." });
    }
    const passwordHash = await hashPassword(password);
    const create = db.transaction(() => {
      const user = db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES (?, ?, ?, 'SELLER', 0)",
      ).run(fullName, phone, passwordHash);
      db.prepare(
        "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, ?, ?, ?, 'PENDING')",
      ).run(user.lastInsertRowid, businessName, pickupAddress, serviceArea);
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (NULL, 'SELLER_REGISTRATION_SUBMITTED', 'SELLER', ?, ?)",
      ).run(String(user.lastInsertRowid), JSON.stringify({ serviceArea }));
      return Number(user.lastInsertRowid);
    });
    const userId = create();
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Seller registration submitted. Login will be available after NAJAKAT EXPRESS Owner approval.",
      userId,
      role: "SELLER",
      approvalStatus: "PENDING",
      loginEnabled: false,
    });
  } catch (error) {
    return next(error);
  }
});

// Delivery Partner self-registration creates an inactive account until Owner approval.
router.post("/register-delivery", async (req, res, next) => {
  try {
    const parsed = deliveryRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please check the Delivery Partner registration details.",
        errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
      });
    }
    const { fullName, phone, password, vehicleType, vehicleNumber, serviceArea } = parsed.data;
    if (db.prepare("SELECT id FROM users WHERE phone = ?").get(phone)) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "An account with this mobile number already exists." });
    }
    const passwordHash = await hashPassword(password);
    const create = db.transaction(() => {
      const user = db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES (?, ?, ?, 'DELIVERY', 0)",
      ).run(fullName, phone, passwordHash);
      db.prepare(
        "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, ?, ?, ?, 'PENDING')",
      ).run(user.lastInsertRowid, vehicleType, vehicleNumber || null, serviceArea);
      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (NULL, 'DELIVERY_REGISTRATION_SUBMITTED', 'DELIVERY_PARTNER', ?, ?)",
      ).run(String(user.lastInsertRowid), JSON.stringify({ serviceArea, vehicleType }));
      return Number(user.lastInsertRowid);
    });
    const userId = create();
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Delivery Partner registration submitted. Login will be available after NAJAKAT EXPRESS Owner approval.",
      userId,
      role: "DELIVERY",
      approvalStatus: "PENDING",
      loginEnabled: false,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/login", loginRateLimit, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Enter a valid mobile number and password.",
      });
    }

    const { phone, password } = parsed.data;
    const user = db.prepare(
      "SELECT id, full_name, phone, password_hash, role, is_active FROM users WHERE phone = ?",
    ).get(phone);

    // Use the same response for unknown phone numbers and wrong passwords.
    if (!user || !user.password_hash || !user.is_active) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Mobile number or password is incorrect.",
      });
    }

    const passwordMatches = await verifyPassword(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Mobile number or password is incorrect.",
      });
    }

    const accessToken = createAccessToken(user);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Login successful.",
      user: publicUser(user),
      accessToken,
      tokenType: "Bearer",
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/approval-status", loginRateLimit, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Enter a valid mobile number and password." });
    const user = db.prepare("SELECT id, role FROM users WHERE phone = ?").get(parsed.data.phone);
    if (!user || !["SELLER", "DELIVERY"].includes(user.role)) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Mobile number or password is incorrect." });
    }
    const credential = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id);
    if (!credential?.password_hash || !(await verifyPassword(parsed.data.password, credential.password_hash))) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: "Mobile number or password is incorrect." });
    }
    const profile = user.role === "SELLER"
      ? db.prepare("SELECT approval_status FROM seller_profiles WHERE user_id = ?").get(user.id)
      : db.prepare("SELECT approval_status FROM delivery_profiles WHERE user_id = ?").get(user.id);
    if (!profile) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Approval profile not found." });
    const action = user.role === "SELLER" ? "SELLER_INFO_REQUESTED" : "DELIVERY_PARTNER_INFO_REQUESTED";
    const request = profile.approval_status === "PENDING"
      ? db.prepare("SELECT details_json, created_at FROM audit_logs WHERE entity_id = ? AND action = ? ORDER BY id DESC LIMIT 1").get(String(user.id), action)
      : null;
    let requestedInformation = null;
    if (request?.details_json) {
      try { requestedInformation = JSON.parse(request.details_json).message || null; } catch { requestedInformation = null; }
    }
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      role: user.role,
      approvalStatus: profile.approval_status,
      loginEnabled: profile.approval_status === "APPROVED",
      requestedInformation,
      requestCreatedAt: request?.created_at || null,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  const user = db.prepare(
    "SELECT id, full_name, phone, role, is_active FROM users WHERE id = ?",
  ).get(req.auth.userId);

  if (!user || !user.is_active) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: "Account is unavailable.",
    });
  }

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    user: publicUser(user),
  });
});


// Sellers can view their own pickup profile. Changing a verified pickup address
// automatically pauses the account until the Owner re-checks the new location.
router.get("/seller/profile", requireAuth, (req, res) => {
  if (req.auth.role !== "SELLER") {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "Seller account required." });
  }
  const profile = db.prepare(`
    SELECT business_name, pickup_address, service_area, approval_status
    FROM seller_profiles WHERE user_id = ?
  `).get(req.auth.userId);
  if (!profile) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    profile: {
      businessName: profile.business_name,
      pickupAddress: profile.pickup_address,
      serviceArea: profile.service_area,
      approvalStatus: profile.approval_status,
    },
  });
});

router.patch("/seller/pickup-address", requireAuth, (req, res) => {
  if (req.auth.role !== "SELLER") {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "Seller account required." });
  }
  const parsed = z.object({
    pickupAddress: z.string().trim().min(8).max(500),
  }).strict().safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "पूरा Pickup पता लिखें (कम से कम 8 अक्षर)।",
      errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
    });
  }

  const result = db.transaction(() => {
    const profile = db.prepare(
      "SELECT pickup_address FROM seller_profiles WHERE user_id = ?",
    ).get(req.auth.userId);
    if (!profile) return "NOT_FOUND";
    if (profile.pickup_address === parsed.data.pickupAddress) return "UNCHANGED";

    db.prepare(`
      UPDATE seller_profiles
      SET pickup_address = ?, approval_status = 'PENDING',
          approved_by = NULL, approved_at = NULL, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(parsed.data.pickupAddress, req.auth.userId);
    db.prepare(
      "UPDATE users SET is_active = 0, updated_at = datetime('now') WHERE id = ? AND role = 'SELLER'",
    ).run(req.auth.userId);
    db.prepare(
      "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'SELLER_PICKUP_ADDRESS_CHANGED', 'SELLER', ?, ?, ?)",
    ).run(
      req.auth.userId,
      String(req.auth.userId),
      JSON.stringify({ approvalStatus: "PENDING" }),
      req.ip,
    );
    return "PENDING";
  })();

  if (result === "NOT_FOUND") {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Seller profile not found." });
  }
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    changed: result === "PENDING",
    approvalStatus: result === "PENDING" ? "PENDING" : "APPROVED",
    loginEnabled: result !== "PENDING",
    message: result === "PENDING"
      ? "Pickup पता बदल गया है। सुरक्षा के लिए Seller अकाउंट रोक दिया गया है; नए पते की Owner जाँच और मंजूरी के बाद ही लॉगिन फिर चालू होगा।"
      : "Pickup पता पहले से यही है। कोई बदलाव नहीं किया गया।",
  });
});

export default router;
