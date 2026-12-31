import jwt from "jsonwebtoken";

import { HTTP_STATUS } from "../config/constants.js";
import { db } from "../config/database.js";

function unauthorized(res, message = "Authentication required.") {
  return res.status(HTTP_STATUS.UNAUTHORIZED).json({
    success: false,
    message,
  });
}

export function requireAuth(req, res, next) {
  const authorization = typeof req.headers.authorization === "string"
    ? req.headers.authorization.trim()
    : "";
  // Bearer is case-insensitive, but reject extra token segments or malformed headers.
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);

  if (!match) {
    return unauthorized(res);
  }
  const token = match[1];

  const secret = process.env.JWT_SECRET || "";
  if (!secret || secret === "REPLACE_WITH_A_LONG_RANDOM_SECRET") {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Authentication is not configured on the server.",
    });
  }

  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: "najakat-express",
      audience: "najakat-express-apps",
    });

    const userId = typeof payload?.sub === "string" && /^\d+$/.test(payload.sub)
      ? Number(payload.sub)
      : payload?.sub;

    if (
      !payload ||
      typeof payload !== "object" ||
      !Number.isSafeInteger(userId) ||
      userId <= 0 ||
      typeof payload.role !== "string"
    ) {
      return unauthorized(res, "Invalid authentication token.");
    }

    const account = db.prepare(
      "SELECT id, role, is_active FROM users WHERE id = ?",
    ).get(userId);

    if (!account || account.is_active !== 1 || account.role !== payload.role) {
      return unauthorized(res, "Account is unavailable or authentication is no longer valid.");
    }

    req.auth = {
      userId: account.id,
      role: account.role,
    };

    return next();
  } catch {
    return unauthorized(res, "Invalid or expired authentication token.");
  }
}

export function allowRoles(...roles) {
  const permittedRoles = new Set(roles);

  return (req, res, next) => {
    if (!req.auth) {
      return unauthorized(res);
    }

    if (!permittedRoles.has(req.auth.role)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "You do not have permission to access this resource.",
      });
    }

    return next();
  };
}
