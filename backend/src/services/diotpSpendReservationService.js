import { reserveRegistrationOtpSpend } from "./phoneVerificationService.js";

const PURPOSES = new Set([
  "CUSTOMER_REGISTRATION",
  "SELLER_REGISTRATION",
  "DELIVERY_REGISTRATION",
]);

/**
 * Adapts the canonical registration spend ledger to the DiOTP transport's
 * boolean reservation callback. All hashing, idempotency, transaction and cap
 * policy remains in reserveRegistrationOtpSpend().
 */
export function createDiOtpSpendReservation({ db, ipAddress, now = () => new Date().toISOString() } = {}) {
  if (!db || typeof db.prepare !== "function" || typeof db.transaction !== "function") {
    throw new TypeError("A database connection is required for OTP spend reservations.");
  }
  if (typeof ipAddress !== "string" || !ipAddress) {
    throw new TypeError("A valid IP address is required for OTP spend reservations.");
  }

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

    let timestamp;
    try {
      timestamp = Date.parse(now());
    } catch {
      return false;
    }
    if (!Number.isFinite(timestamp)) return false;

    const result = reserveRegistrationOtpSpend({
      db,
      requestKey: idempotencyKey,
      phone,
      purpose,
      ipAddress,
      estimatedCostPaise: costPerSmsPaise,
      totalLimitPaise: maxSpendPaise,
      now: timestamp,
    });
    return result.allowed === true;
  };
}
