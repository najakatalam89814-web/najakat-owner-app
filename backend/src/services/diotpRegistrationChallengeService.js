import { createHmac, randomUUID } from "node:crypto";
import { decryptRegistrationPayload, encryptRegistrationPayload } from "./registrationPayloadCrypto.js";

const PURPOSES = new Set([
  "CUSTOMER_REGISTRATION",
  "SELLER_REGISTRATION",
  "DELIVERY_REGISTRATION",
]);
const MAX_ATTEMPTS = 5;
const TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function hashIp(ipAddress) {
  const secret = process.env.PHONE_OTP_HMAC_SECRET || "";
  if (secret.length < 32) throw new Error("PHONE_OTP_HMAC_SECRET must contain at least 32 characters.");
  return createHmac("sha256", secret).update("NAJAKAT-DIOTP-IP:v1:" + ipAddress).digest("hex");
}

function validContext({ db, phone, purpose, ipAddress, now }) {
  return Boolean(db && /^[6-9]\d{9}$/.test(phone) && PURPOSES.has(purpose) &&
    typeof ipAddress === "string" && ipAddress.length > 0 &&
    Number.isFinite(now) && Number.isFinite(new Date(now).getTime()));
}

/**
 * Run before contacting the paid SMS provider. This catches missing or invalid
 * encryption/HMAC secrets before an OTP can be sent but not persisted.
 */
export function assertDiOtpRegistrationChallengeReady({ ipAddress }) {
  if (typeof ipAddress !== "string" || ipAddress.length < 1) {
    throw new TypeError("A trusted client IP address is required.");
  }
  hashIp(ipAddress);
  encryptRegistrationPayload({}, {
    challengeId: "diotp-preflight-check",
    phone: "9000000000",
    purpose: "CUSTOMER_REGISTRATION",
  });
  return true;
}

/**
 * Persist the provider request ID only after DiOTP accepts the send request.
 * The encrypted pending registration payload is bound to the new challenge ID.
 */
export function createDiOtpRegistrationChallenge({
  db, phone, purpose, payload, passwordHash, ipAddress, providerRequestId,
  providerExpiresAt, now = Date.now(),
}) {
  if (!validContext({ db, phone, purpose, ipAddress, now }) ||
      typeof passwordHash !== "string" || !passwordHash ||
      typeof providerRequestId !== "string" || providerRequestId.length < 1 || providerRequestId.length > 200) {
    throw new TypeError("Invalid DiOTP registration challenge.");
  }
  const providerExpiry = providerExpiresAt ? Date.parse(providerExpiresAt) : now + TTL_MS;
  if (!Number.isFinite(providerExpiry) || providerExpiry <= now) {
    throw new TypeError("Invalid DiOTP provider expiry.");
  }
  const challengeId = randomUUID();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(Math.min(providerExpiry, now + TTL_MS)).toISOString();
  const resendAfter = new Date(now + RESEND_COOLDOWN_MS).toISOString();
  const safePayload = payload === undefined ? {} : payload;
  if (!safePayload || typeof safePayload !== "object" || Array.isArray(safePayload) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(safePayload))) {
    throw new TypeError("Registration payload must be a plain object.");
  }
  const serialized = JSON.stringify(safePayload);
  if (typeof serialized !== "string" || Buffer.byteLength(serialized, "utf8") > 16 * 1024) {
    throw new TypeError("Registration payload exceeds the 16 KB limit.");
  }
  const encrypted = encryptRegistrationPayload(JSON.parse(serialized), { challengeId, phone, purpose });
  const ipHash = hashIp(ipAddress);
  const create = db.transaction(() => {
    db.prepare(
      "UPDATE diotp_registration_challenges SET invalidated_at = ? WHERE phone = ? AND purpose = ? AND consumed_at IS NULL AND invalidated_at IS NULL",
    ).run(createdAt, phone, purpose);
    db.prepare(`
      INSERT INTO diotp_registration_challenges
        (id, provider_request_id, phone, purpose, payload_json, password_hash,
         expires_at, resend_after, created_ip_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(challengeId, providerRequestId, phone, purpose, encrypted, passwordHash,
      expiresAt, resendAfter, ipHash, createdAt);
  });
  create.immediate();
  return Object.freeze({ challengeId, expiresAt, resendAfter });
}

/**
 * Reads a live challenge without exposing the provider request ID to clients.
 * The request ID is returned only to trusted server-side callers.
 */
export function getDiOtpRegistrationChallenge({ db, challengeId, phone, purpose, now = Date.now() }) {
  if (!db || typeof challengeId !== "string" || challengeId.length > 80 ||
      !/^\d{10}$/.test(phone) || !PURPOSES.has(purpose) || !Number.isFinite(now)) return null;
  const row = db.prepare(
    "SELECT * FROM diotp_registration_challenges WHERE id = ? AND phone = ? AND purpose = ?",
  ).get(challengeId, phone, purpose);
  const expiry = row ? Date.parse(row.expires_at) : NaN;
  if (!row || row.consumed_at || row.invalidated_at || !Number.isFinite(expiry) || expiry <= now ||
      row.attempts >= MAX_ATTEMPTS) return null;
  return Object.freeze({
    challengeId: row.id,
    providerRequestId: row.provider_request_id,
    phone: row.phone,
    purpose: row.purpose,
    expiresAt: row.expires_at,
    resendAfter: row.resend_after,
    attempts: row.attempts,
    passwordHash: row.password_hash,
    payload: decryptRegistrationPayload(row.payload_json, {
      challengeId: row.id, phone: row.phone, purpose: row.purpose,
    }),
  });
}

/**
 * Atomically records one failed provider verification attempt, or consumes a
 * previously provider-verified challenge together with synchronous account writes.
 */
export function finishDiOtpRegistrationVerification({
  db, challengeId, phone, purpose, verified, now = Date.now(), complete,
}) {
  if (!db || typeof challengeId !== "string" || challengeId.length > 80 ||
      !/^\d{10}$/.test(phone) || !PURPOSES.has(purpose) ||
      typeof verified !== "boolean" || !Number.isFinite(now) ||
      (complete !== undefined && (typeof complete !== "function" || complete.constructor?.name === "AsyncFunction"))) {
    return { verified: false, reason: "INVALID_OR_EXPIRED" };
  }
  const finish = db.transaction(() => {
    const row = db.prepare(
      "SELECT * FROM diotp_registration_challenges WHERE id = ? AND phone = ? AND purpose = ?",
    ).get(challengeId, phone, purpose);
    const expiry = row ? Date.parse(row.expires_at) : NaN;
    if (!row || row.consumed_at || row.invalidated_at || !Number.isFinite(expiry) || expiry <= now ||
        row.attempts >= MAX_ATTEMPTS) return { verified: false, reason: "INVALID_OR_EXPIRED" };

    if (!verified) {
      db.prepare(
        "UPDATE diotp_registration_challenges SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND consumed_at IS NULL AND invalidated_at IS NULL",
      ).run(challengeId, MAX_ATTEMPTS);
      return { verified: false, reason: "INVALID_OR_EXPIRED" };
    }

    const payload = decryptRegistrationPayload(row.payload_json, {
      challengeId: row.id, phone: row.phone, purpose: row.purpose,
    });
    const consumedAt = new Date(now).toISOString();
    const changed = db.prepare(
      "UPDATE diotp_registration_challenges SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND invalidated_at IS NULL AND attempts < ?",
    ).run(consumedAt, challengeId, MAX_ATTEMPTS);
    if (changed.changes !== 1) return { verified: false, reason: "INVALID_OR_EXPIRED" };
    const completion = complete ? complete({ payload, passwordHash: row.password_hash }) : undefined;
    if (completion && typeof completion.then === "function") {
      throw new TypeError("Challenge completion must be synchronous.");
    }
    return { verified: true, payload, passwordHash: row.password_hash, ...(complete ? { completion } : {}) };
  });
  return finish.immediate();
}
