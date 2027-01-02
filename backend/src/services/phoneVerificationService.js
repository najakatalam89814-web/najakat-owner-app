import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { decryptRegistrationPayload, encryptRegistrationPayload } from "./registrationPayloadCrypto.js";

const OTP_DIGITS = 6;
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const PHONE_HOURLY_LIMIT = 3;
const IP_HOURLY_LIMIT = 10;
const PURPOSES = new Set(["CUSTOMER_REGISTRATION", "SELLER_REGISTRATION", "DELIVERY_REGISTRATION", "PHONE_CHANGE"]);

function getPepper() {
  const pepper = process.env.PHONE_OTP_HMAC_SECRET || "";
  if (pepper.length < 32) throw new Error("PHONE_OTP_HMAC_SECRET must contain at least 32 characters.");
  return pepper;
}

function hmac(value) {
  return createHmac("sha256", getPepper()).update(value).digest("hex");
}

function usageHash(value) {
  return hmac(`NAJAKAT-OTP-USAGE:v1:${value}`);
}

export function createRegistrationOtp() {
  return String(randomInt(0, 10 ** OTP_DIGITS)).padStart(OTP_DIGITS, "0");
}

export function hashRegistrationOtp(challengeId, phone, code) {
  if (typeof challengeId !== "string" || challengeId.length < 1 || challengeId.length > 80 ||
      !/^[0-9]{10}$/.test(phone) || !/^[0-9]{6}$/.test(code)) {
    throw new TypeError("Invalid OTP challenge identity or code.");
  }
  return hmac(`NAJAKAT-REGISTRATION-OTP:v1:${challengeId}:${phone}:${code}`);
}

export function verifyRegistrationOtp(challengeId, phone, code, expectedHmac) {
  if (typeof challengeId !== "string" || challengeId.length < 1 || challengeId.length > 80 ||
      !/^[0-9]{10}$/.test(phone) || !/^[0-9]{6}$/.test(code) ||
      typeof expectedHmac !== "string" || !/^[a-f0-9]{64}$/i.test(expectedHmac)) return false;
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
    phoneHourlyLimit: PHONE_HOURLY_LIMIT,
    ipHourlyLimit: IP_HOURLY_LIMIT,
  });
}

/**
 * Atomically validates and consumes a challenge. When supplied, the synchronous
 * complete callback runs inside the same SQLite transaction as challenge
 * consumption. Use it for account/profile creation so any failure rolls back
 * both the account writes and challenge consumption.
 */
export function consumeRegistrationChallenge({
  db, challengeId, phone, purpose, code, now = Date.now(), complete,
}) {
  if (!db || !Number.isFinite(now) || !Number.isFinite(new Date(now).getTime()) ||
      typeof challengeId !== "string" || challengeId.length < 1 || challengeId.length > 80 || !/^\d{10}$/.test(phone) ||
      !PURPOSES.has(purpose) || !/^\d{6}$/.test(code) ||
      (complete !== undefined && (typeof complete !== "function" || complete.constructor?.name === "AsyncFunction"))) {
    return { verified: false, reason: "INVALID_OR_EXPIRED" };
  }

  const consume = db.transaction(() => {
    const challenge = db.prepare(
      "SELECT * FROM phone_verification_challenges WHERE id = ? AND phone = ? AND purpose = ?",
    ).get(challengeId, phone, purpose);
    if (!challenge || challenge.consumed_at || challenge.invalidated_at ||
        Date.parse(challenge.expires_at) <= now || challenge.attempts >= MAX_ATTEMPTS) {
      return { verified: false, reason: "INVALID_OR_EXPIRED" };
    }

    if (!verifyRegistrationOtp(challengeId, phone, code, challenge.code_hmac)) {
      db.prepare(
        "UPDATE phone_verification_challenges SET attempts = attempts + 1 WHERE id = ? AND consumed_at IS NULL AND invalidated_at IS NULL",
      ).run(challengeId);
      return { verified: false, reason: "INVALID_OR_EXPIRED" };
    }

    const payload = decryptRegistrationPayload(challenge.payload_json, { challengeId, phone, purpose });
    const updated = db.prepare(
      "UPDATE phone_verification_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND invalidated_at IS NULL AND attempts < ?",
    ).run(new Date(now).toISOString(), challengeId, MAX_ATTEMPTS);
    if (updated.changes !== 1) return { verified: false, reason: "INVALID_OR_EXPIRED" };

    const completion = complete ? complete({ payload, passwordHash: challenge.password_hash }) : undefined;
    if (completion && typeof completion.then === "function") {
      throw new TypeError("Registration challenge completion must be synchronous.");
    }
    return {
      verified: true,
      payload,
      passwordHash: challenge.password_hash,
      ...(complete ? { completion } : {}),
    };
  });
  return consume.immediate();
}

/**
 * Durable usage accounting and throttle check for the API layer. Hashes prevent
 * raw phone numbers and IP addresses from entering the audit table.
 */
export function recordRegistrationOtpAttempt({ db, phone, purpose, ipAddress, eventType, now = Date.now() }) {
  if (!db || !Number.isFinite(now) || !Number.isFinite(new Date(now).getTime()) ||
      !/^\d{10}$/.test(phone) || !PURPOSES.has(purpose) ||
      typeof ipAddress !== "string" || !ipAddress ||
      !["CHALLENGE_CREATED", "OTP_SENT", "OTP_RESENT", "VERIFY_FAILED", "VERIFY_SUCCEEDED", "PROVIDER_FAILED", "RATE_LIMITED"].includes(eventType)) {
    throw new TypeError("Invalid registration OTP usage event.");
  }
  const phoneHash = usageHash(`phone:${phone}`);
  const ipHash = usageHash(`ip:${ipAddress}`);
  // The count and append must be one write transaction; otherwise concurrent
  // requests can all observe the same count and exceed the configured limit.
  const record = db.transaction(() => {
    const count = db.prepare(
      "SELECT SUM(CASE WHEN phone_hash = ? THEN 1 ELSE 0 END) AS phone_count, SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS ip_count FROM phone_verification_usage WHERE created_at >= datetime(?, '-1 hour') AND event_type IN ('CHALLENGE_CREATED', 'OTP_SENT', 'OTP_RESENT')",
    ).get(phoneHash, ipHash, new Date(now).toISOString());
    const limited = (count.phone_count || 0) >= PHONE_HOURLY_LIMIT || (count.ip_count || 0) >= IP_HOURLY_LIMIT;
    const recordedType = limited ? "RATE_LIMITED" : eventType;
    db.prepare(
      "INSERT INTO phone_verification_usage (phone_hash, ip_hash, purpose, event_type, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(phoneHash, ipHash, purpose, recordedType, new Date(now).toISOString());
    return { allowed: !limited, phoneCount: count.phone_count || 0, ipCount: count.ip_count || 0 };
  });
  return record.immediate();
}


/**
 * Conservatively reserves an estimated OTP provider cost before any provider
 * call. A zero/invalid cap blocks reservations. Reservations are append-only
 * and count against the configured lifetime cap even if delivery later fails.
 */
export function reserveRegistrationOtpSpend({
  db, requestKey, phone, purpose, ipAddress, estimatedCostPaise,
  totalLimitPaise, now = Date.now(),
}) {
  if (!db || typeof requestKey !== "string" || requestKey.length < 16 || requestKey.length > 120 ||
      !/^\d{10}$/.test(phone) || !PURPOSES.has(purpose) ||
      typeof ipAddress !== "string" || !ipAddress ||
      !Number.isSafeInteger(estimatedCostPaise) || estimatedCostPaise <= 0 ||
      !Number.isSafeInteger(totalLimitPaise) || totalLimitPaise <= 0 ||
      !Number.isFinite(now)) {
    return { allowed: false, reason: "SPEND_LIMIT_NOT_CONFIGURED" };
  }

  const timestamp = new Date(now);
  if (!Number.isFinite(timestamp.getTime())) {
    return { allowed: false, reason: "SPEND_LIMIT_NOT_CONFIGURED" };
  }

  const phoneHash = usageHash(`phone:${phone}`);
  const ipHash = usageHash(`ip:${ipAddress}`);
  const createdAt = timestamp.toISOString();
  const reserve = db.transaction(() => {
    const existing = db.prepare(
      "SELECT phone_hash, ip_hash, purpose, estimated_cost_paise FROM phone_verification_spend_reservations WHERE request_key = ?",
    ).get(requestKey);
    if (existing) {
      const sameRequest = existing.phone_hash === phoneHash &&
        existing.ip_hash === ipHash &&
        existing.purpose === purpose &&
        existing.estimated_cost_paise === estimatedCostPaise;
      if (!sameRequest) return { allowed: false, reason: "REQUEST_KEY_CONFLICT" };
      return { allowed: true, reserved: true, duplicate: true, reservedCostPaise: existing.estimated_cost_paise };
    }

    const spent = db.prepare(
      "SELECT COALESCE(SUM(estimated_cost_paise), 0) AS total FROM phone_verification_spend_reservations",
    ).get().total;
    if (spent + estimatedCostPaise > totalLimitPaise) {
      return { allowed: false, reason: "TOTAL_SPEND_LIMIT_REACHED", spentPaise: spent, limitPaise: totalLimitPaise };
    }
    db.prepare(
      "INSERT INTO phone_verification_spend_reservations (request_key, phone_hash, ip_hash, purpose, estimated_cost_paise, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(requestKey, phoneHash, ipHash, purpose, estimatedCostPaise, createdAt);
    return { allowed: true, reserved: true, duplicate: false, spentPaise: spent + estimatedCostPaise, limitPaise: totalLimitPaise };
  });
  return reserve.immediate();
}

export function createRegistrationChallengeRecord({ db, phone, purpose, payload, passwordHash, ipAddress, code, now = Date.now() }) {
  if (!db || !/^\d{10}$/.test(phone) || !PURPOSES.has(purpose) ||
      typeof passwordHash !== "string" || !passwordHash || typeof ipAddress !== "string" || !ipAddress ||
      !/^\d{6}$/.test(code)) throw new TypeError("Invalid registration challenge.");

  // Registration payloads are expected to be plain JSON objects. Bound their
  // serialized size before encryption so malformed or oversized requests never
  // create a durable challenge that cannot safely be completed later.
  const safePayload = payload === undefined ? {} : payload;
  if (!safePayload || typeof safePayload !== "object" || Array.isArray(safePayload) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(safePayload))) {
    throw new TypeError("Registration challenge payload must be a plain object.");
  }
  let serializedPayload;
  let normalizedPayload;
  try {
    serializedPayload = JSON.stringify(safePayload);
    if (typeof serializedPayload === "string") normalizedPayload = JSON.parse(serializedPayload);
  } catch {
    throw new TypeError("Registration challenge payload must be valid JSON.");
  }
  if (typeof serializedPayload !== "string" || Buffer.byteLength(serializedPayload, "utf8") > 16 * 1024) {
    throw new TypeError("Registration challenge payload exceeds the 16 KB limit.");
  }
  // toJSON hooks can turn an object into a string, array or null. Persist only
  // the parsed plain-object representation that was actually size-checked.
  if (!normalizedPayload || typeof normalizedPayload !== "object" || Array.isArray(normalizedPayload)) {
    throw new TypeError("Registration challenge payload must serialize to a JSON object.");
  }

  if (!Number.isFinite(now) || !Number.isFinite(new Date(now).getTime()) ||
      !Number.isFinite(new Date(now + OTP_TTL_MS).getTime()) ||
      !Number.isFinite(new Date(now + RESEND_COOLDOWN_MS).getTime())) {
    throw new TypeError("Invalid registration challenge timestamp.");
  }
  const challengeId = randomUUID();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
  const resendAfter = new Date(now + RESEND_COOLDOWN_MS).toISOString();
  const ipHash = usageHash(`ip:${ipAddress}`);
  const create = db.transaction(() => {
    db.prepare(
      "UPDATE phone_verification_challenges SET invalidated_at = ? WHERE phone = ? AND purpose = ? AND consumed_at IS NULL AND invalidated_at IS NULL",
    ).run(createdAt, phone, purpose);
    db.prepare(
      "INSERT INTO phone_verification_challenges (id, phone, purpose, payload_json, password_hash, code_hmac, expires_at, resend_after, created_ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(challengeId, phone, purpose, encryptRegistrationPayload(normalizedPayload, { challengeId, phone, purpose }), passwordHash,
      hashRegistrationOtp(challengeId, phone, code), expiresAt, resendAfter, ipHash, createdAt);
  });
  create.immediate();
  return { challengeId, expiresAt, resendAfter };
}

export function resendRegistrationChallenge({ db, challengeId, phone, purpose, ipAddress, code, now = Date.now() }) {
  if (!db || !Number.isFinite(now) || !Number.isFinite(new Date(now).getTime()) ||
      typeof challengeId !== "string" || challengeId.length < 1 || challengeId.length > 80 || !/^\d{10}$/.test(phone) ||
      !PURPOSES.has(purpose) || typeof ipAddress !== "string" || !ipAddress ||
      !/^\d{6}$/.test(code)) throw new TypeError("Invalid OTP resend request.");

  // Serialize lookup, cooldown, throttle and replacement so two simultaneous
  // resend requests cannot both replace the same active challenge.
  const resend = db.transaction(() => {
    const current = db.prepare(
      "SELECT * FROM phone_verification_challenges WHERE id = ? AND phone = ? AND purpose = ?",
    ).get(challengeId, phone, purpose);
    if (!current || current.consumed_at || current.invalidated_at ||
        Date.parse(current.expires_at) <= now || current.attempts >= MAX_ATTEMPTS) {
      return { resent: false, reason: "INVALID_OR_EXPIRED" };
    }
    if (Date.parse(current.resend_after) > now) {
      return { resent: false, reason: "RESEND_COOLDOWN" };
    }

    const throttle = recordRegistrationOtpAttempt({
      db, phone, purpose, ipAddress, eventType: "OTP_RESENT", now,
    });
    if (!throttle.allowed) return { resent: false, reason: "RATE_LIMITED" };

    const replacement = createRegistrationChallengeRecord({
      db, phone, purpose,
      payload: decryptRegistrationPayload(current.payload_json, { challengeId, phone, purpose }),
      passwordHash: current.password_hash,
      ipAddress, code, now,
    });
    return { resent: true, ...replacement };
  });
  return resend.immediate();
}

export async function sendRegistrationOtp({ phone, code, purpose }) {
  if (process.env.REGISTRATION_OTP_SEND_ENABLED !== "true") return { sent: false, reason: "PROVIDER_DISABLED" };
  if (!process.env.REGISTRATION_OTP_PROVIDER || !process.env.REGISTRATION_OTP_PROVIDER_API_KEY) {
    return { sent: false, reason: "PROVIDER_NOT_CONFIGURED" };
  }
  // A reviewed provider-specific adapter must replace this fail-closed branch.
  return { sent: false, reason: "PROVIDER_ADAPTER_UNAVAILABLE" };
}
