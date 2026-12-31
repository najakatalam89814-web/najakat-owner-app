import { Router } from "express";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.js";
import { hashPassword, verifyPassword } from "../services/passwordService.js";

const router = Router();
// Unknown or inactive accounts still pay one bcrypt comparison, reducing phone-number timing leaks.
const dummyPasswordHash = hashPassword("NAJAKAT-EXPRESS-INVALID-LOGIN-DUMMY-ONLY");

// Apply a stricter per-IP limit to password login attempts in addition to the API-wide limit.
const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Please try again in 15 minutes.",
  },
});

// Share one registration bucket across customer, seller, and delivery sign-up endpoints.
const registrationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many registration attempts. Please try again in 15 minutes.",
  },
});

const phoneSchema = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number.");
const serviceAreaSchema = z.enum([
  "Purnia East, Purnia", "Kasba, Purnia", "Amour, Purnia", "Baisa, Purnia",
  "Baisi, Purnia", "Banmankhi, Purnia", "Barhara Kothi, Purnia", "Bhawanipur, Purnia",
  "Dagarua, Purnia", "Dhamdaha, Purnia", "Jalalgarh, Purnia", "Krityanand Nagar, Purnia",
  "Rupauli, Purnia", "Srinagar, Purnia",
]);
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  password: z.string().min(8).max(72),
}).strict();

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
// Seller and delivery accounts require owner review and are created through controlled onboarding.
router.post("/register", registrationRateLimit, async (req, res, next) => {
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
    // Concurrent requests can both pass the pre-insert lookup; SQLite remains authoritative.
    if (error?.code === "SQLITE_CONSTRAINT_UNIQUE" && error?.message?.includes("users.phone")) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "An account with this mobile number already exists.",
      });
    }
    return next(error);
  }
});

// Seller self-registration creates an inactive account until Owner approval.
router.post("/register-seller", registrationRateLimit, async (req, res, next) => {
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
    // Concurrent requests can both pass the pre-insert lookup; SQLite remains authoritative.
    if (error?.code === "SQLITE_CONSTRAINT_UNIQUE" && error?.message?.includes("users.phone")) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "An account with this mobile number already exists.",
      });
    }
    return next(error);
  }
});

// Delivery Partner self-registration creates an inactive account until Owner approval.
router.post("/register-delivery", registrationRateLimit, async (req, res, next) => {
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
    // Concurrent requests can both pass the pre-insert lookup; SQLite remains authoritative.
    if (error?.code === "SQLITE_CONSTRAINT_UNIQUE" && error?.message?.includes("users.phone")) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "An account with this mobile number already exists.",
      });
    }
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

    // Always perform one bcrypt comparison, including for unknown, inactive, or legacy accounts.
    // This keeps the response and the dominant password-check cost independent of account existence.
    const candidateHash = user?.password_hash?.startsWith("$2")
      ? user.password_hash
      : await dummyPasswordHash;
    const passwordMatches = await verifyPassword(password, candidateHash);
    if (!user || !user.is_active || !passwordMatches) {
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

export default router;
