import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS } from "../config/constants.js";
import { requireAuth } from "../middleware/auth.js";
import { hashPassword, verifyPassword } from "../services/passwordService.js";

const router = Router();

const phoneSchema = z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number.");
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  password: z.string().min(8).max(72),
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

router.post("/login", async (req, res, next) => {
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
