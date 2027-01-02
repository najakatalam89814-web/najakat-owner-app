import { createHmac } from "node:crypto";

const PURPOSES = new Set([
  "CUSTOMER_REGISTRATION",
  "SELLER_REGISTRATION",
  "DELIVERY_REGISTRATION",
]);

function digest(value, label) {
  const secret = process.env.PHONE_OTP_HMAC_SECRET || "";
  if (secret.length < 32) {
    throw new Error("PHONE_OTP_HMAC_SECRET must contain at least 32 characters.");
  }
  if (typeof value !== "string" || value.length < 1 || value.length > 200) {
    throw new TypeError(`Invalid ${label} for OTP spend reservation.`);
  }
  return createHmac("sha256", secret)
    .update(`NAJAKAT-DIOTP-SPEND:v1:${label}:${value}`)
    .digest("hex");
}

/**
 * Builds the fail-closed spend reservation callback required by the DiOTP
 * transport adapter. Reservations are durable, append-only and charged against
 * a lifetime cap. Failed/ambiguous provider calls are deliberately not refunded:
 * this prevents retries or uncertain outcomes from exceeding the approved cap.
 *
 * The provider adapter must remain disabled until the owner approves the exact
 * per-SMS tariff and maximum spend. This function itself never contacts DiOTP.
 */
export function createDiOtpSpendReservation({ db, ipAddress, now = () => new Date().toISOString() } = {}) {
  if (!db || typeof db.prepare !== "function" || typeof db.transaction !== "function") {
    throw new TypeError("A database connection is required for OTP spend reservations.");
  }
  const ipHash = digest(ipAddress, "ip");

  return function reserveDiOtpSpend({
    costPerSmsPaise, maxSpendPaise, phone, purpose, idempotencyKey,
  } = {}) {
    if (!Number.isSafeInteger(costPerSmsPaise) || costPerSmsPaise <= 0 ||
        !Number.isSafeInteger(maxSpendPaise) || maxSpendPaise <= 0 ||
        costPerSmsPaise > maxSpendPaise ||
        typeof phone !== "string" || !/^[6-9]\\d{9}$/.test(phone) ||
        !PURPOSES.has(purpose) ||
        typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 120) {
      return false;
    }

    const phoneHash = digest(phone, "phone");
    const timestamp = now();
    if (typeof timestamp !== "string" || !Number.isFinite(Date.parse(timestamp))) return false;

    const reserve = db.transaction(() => {
      const existing = db.prepare(`
        SELECT phone_hash, ip_hash, purpose, estimated_cost_paise
        FROM phone_verification_spend_reservations
        WHERE request_key = ?
      `).get(idempotencyKey);

      if (existing) {
        return existing.phone_hash === phoneHash &&
          existing.ip_hash === ipHash &&
          existing.purpose === purpose &&
          existing.estimated_cost_paise === costPerSmsPaise;
      }

      const spent = db.prepare(`
        SELECT COALESCE(SUM(estimated_cost_paise), 0) AS total
        FROM phone_verification_spend_reservations
      `).get().total;

      if (!Number.isSafeInteger(spent) || spent + costPerSmsPaise > maxSpendPaise) {
        return false;
      }

      db.prepare(`
        INSERT INTO phone_verification_spend_reservations
          (request_key, phone_hash, ip_hash, purpose, estimated_cost_paise, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(idempotencyKey, phoneHash, ipHash, purpose, costPerSmsPaise, timestamp);
      return true;
    });

    return reserve.immediate();
  };
}
