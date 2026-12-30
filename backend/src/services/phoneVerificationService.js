import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Registration OTP primitives. The provider deliberately fails closed until a
 * reviewed SMS adapter and credentials are configured. Never log or return codes.
 */
const OTP_DIGITS = 6;
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function getPepper() {
  const pepper = process.env.PHONE_OTP_HMAC_SECRET || "";
  if (pepper.length < 32) {
    throw new Error("PHONE_OTP_HMAC_SECRET must contain at least 32 characters.");
  }
  return pepper;
}

export function createRegistrationOtp() {
  return String(randomInt(0, 10 ** OTP_DIGITS)).padStart(OTP_DIGITS, "0");
}

export function hashRegistrationOtp(challengeId, phone, code) {
  if (!/^[0-9]{6}$/.test(code)) throw new TypeError("OTP must be six digits.");
  return createHmac("sha256", getPepper())
    .update(`NAJAKAT-REGISTRATION-OTP:v1:${challengeId}:${phone}:${code}`)
    .digest("hex");
}

export function verifyRegistrationOtp(challengeId, phone, code, expectedHmac) {
  if (!/^[0-9]{6}$/.test(code) || typeof expectedHmac !== "string" || !/^[a-f0-9]{64}$/i.test(expectedHmac)) {
    return false;
  }
  const actual = Buffer.from(hashRegistrationOtp(challengeId, phone, code), "hex");
  const expected = Buffer.from(expectedHmac, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function registrationOtpPolicy() {
  return Object.freeze({
    digits: OTP_DIGITS,
    ttlMs: OTP_TTL_MS,
    resendCooldownMs: RESEND_COOLDOWN_MS,
    maxAttempts: MAX_ATTEMPTS,
  });
}

export async function sendRegistrationOtp({ phone, code, purpose }) {
  // No provider is selected or authorized. Do not fall back to console output,
  // development responses, or any channel that exposes the secret code.
  if (process.env.REGISTRATION_OTP_SEND_ENABLED !== "true") {
    return { sent: false, reason: "PROVIDER_DISABLED" };
  }
  if (!process.env.REGISTRATION_OTP_PROVIDER || !process.env.REGISTRATION_OTP_PROVIDER_API_KEY) {
    return { sent: false, reason: "PROVIDER_NOT_CONFIGURED" };
  }
  // A provider-specific adapter must be reviewed and implemented before this
  // switch can send messages. Unknown provider names always fail closed.
  return { sent: false, reason: "PROVIDER_ADAPTER_UNAVAILABLE" };
}
