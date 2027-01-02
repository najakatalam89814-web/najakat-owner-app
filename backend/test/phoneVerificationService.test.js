import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createRegistrationOtp,
  hashRegistrationOtp,
  verifyRegistrationOtp,
  registrationOtpPolicy,
  sendRegistrationOtp,
  createRegistrationChallengeRecord,
  resendRegistrationChallenge,
  consumeRegistrationChallenge,
  recordRegistrationOtpAttempt,
  reserveRegistrationOtpSpend,
} from "../src/services/phoneVerificationService.js";

process.env.PHONE_OTP_HMAC_SECRET = "test-only-secret-with-at-least-32-characters";
process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = Buffer.from("test-only-registration-payload-key-32").subarray(0, 32).toString("base64");
const testDirectory = mkdtempSync(join(tmpdir(), "najakat-phone-otp-"));
process.env.DATABASE_PATH = join(testDirectory, "phone-otp.sqlite");
const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
initializeDatabase();

test("registration OTP is a six-digit cryptographically generated decimal string", () => {
  for (let index = 0; index < 100; index += 1) assert.match(createRegistrationOtp(), /^[0-9]{6}$/);
});

test("registration OTP HMAC is bound to challenge and phone and verifies safely", () => {
  const challengeId = "test-challenge-id-1234567890123456";
  const phone = "9876543210";
  const code = "004271";
  const digest = hashRegistrationOtp(challengeId, phone, code);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(verifyRegistrationOtp(challengeId, phone, code, digest), true);
  assert.equal(verifyRegistrationOtp(challengeId, phone, "004272", digest), false);
  assert.equal(verifyRegistrationOtp("other-challenge-id-123456789012", phone, code, digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, "9876543211", code, digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, phone, "not-six", digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, phone, code, "not-a-hash"), false);
  assert.equal(verifyRegistrationOtp("", phone, code, digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, "12345", code, digest), false);
  assert.throws(() => hashRegistrationOtp("", phone, code), /Invalid OTP challenge identity or code/);
  assert.throws(() => hashRegistrationOtp(challengeId, "12345", code), /Invalid OTP challenge identity or code/);
});

test("registration OTP policy defines expiry, cooldown, attempt and hourly limits", () => {
  assert.deepEqual(registrationOtpPolicy(), {
    digits: 6,
    ttlMs: 300000,
    resendCooldownMs: 60000,
    maxAttempts: 5,
    phoneHourlyLimit: 3,
    ipHourlyLimit: 10,
  });
});

test("OTP verification rejects invalid timestamps without consuming a challenge", () => {
  const now = Date.now();
  const phone = "9876543277";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION", payload: {},
    passwordHash: "timestamp-test-hash", ipAddress: "192.0.2.177",
    code: "777777", now,
  });
  for (const invalidNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_VALUE]) {
    assert.deepEqual(consumeRegistrationChallenge({
      db, challengeId: challenge.challengeId, phone,
      purpose: "CUSTOMER_REGISTRATION", code: "777777", now: invalidNow,
    }), { verified: false, reason: "INVALID_OR_EXPIRED" });
  }
  assert.equal(db.prepare(
    "SELECT consumed_at FROM phone_verification_challenges WHERE id = ?",
  ).get(challenge.challengeId).consumed_at, null);
});

test("OTP usage accounting rejects invalid timestamps before writing", () => {
  const base = {
    db, phone: "9876543276", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.176", eventType: "CHALLENGE_CREATED",
  };
  const before = db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_usage",
  ).get().count;
  for (const now of [Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_VALUE]) {
    assert.throws(
      () => recordRegistrationOtpAttempt({ ...base, now }),
      /Invalid registration OTP usage event/,
    );
  }
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_usage",
  ).get().count, before);
});

test("OTP resend rejects invalid timestamps without changing the active challenge", () => {
  const now = Date.now();
  const phone = "9876543275";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION", payload: {},
    passwordHash: "resend-timestamp-test-hash", ipAddress: "192.0.2.175",
    code: "757575", now,
  });
  for (const invalidNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_VALUE]) {
    assert.throws(() => resendRegistrationChallenge({
      db, challengeId: challenge.challengeId, phone,
      purpose: "CUSTOMER_REGISTRATION", ipAddress: "192.0.2.175",
      code: "757576", now: invalidNow,
    }), /Invalid OTP resend request/);
  }
  const current = db.prepare(
    "SELECT invalidated_at, consumed_at FROM phone_verification_challenges WHERE id = ?",
  ).get(challenge.challengeId);
  assert.equal(current.invalidated_at, null);
  assert.equal(current.consumed_at, null);
});

test("challenge creation rejects non-object, circular and oversized payloads before writing", () => {
  const phone = "9876543287";
  const base = {
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    passwordHash: "payload-validation-hash", ipAddress: "192.0.2.187", code: "878787",
  };
  const circular = {};
  circular.self = circular;
  const oversized = { fullName: "x".repeat(17 * 1024) };

  for (const payload of ["not-an-object", ["array"], null, circular, oversized]) {
    assert.throws(
      () => createRegistrationChallengeRecord({ ...base, payload }),
      /payload|JSON|16 KB/i,
    );
  }
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_challenges WHERE phone = ?",
  ).get(phone).count, 0);
});

test("challenge creation rejects toJSON payloads that serialize to non-object JSON", () => {
  const phone = "9876543286";
  const base = {
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    passwordHash: "tojson-validation-hash", ipAddress: "192.0.2.186", code: "868686",
  };
  const invalidPayloads = [
    { toJSON: () => "private string" },
    { toJSON: () => ["not", "an", "object"] },
    { toJSON: () => null },
  ];
  for (const payload of invalidPayloads) {
    assert.throws(
      () => createRegistrationChallengeRecord({ ...base, payload }),
      /serialize to a JSON object/,
    );
  }
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_challenges WHERE phone = ?",
  ).get(phone).count, 0);
});

test("challenge creation rejects invalid timestamps before writing to the database", () => {
  const base = {
    db, phone: "9876543288", purpose: "CUSTOMER_REGISTRATION",
    payload: {}, passwordHash: "hash", ipAddress: "192.0.2.188", code: "888888",
  };
  for (const now of [Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_VALUE, -Number.MAX_VALUE]) {
    assert.throws(() => createRegistrationChallengeRecord({ ...base, now }), /Invalid registration challenge timestamp/);
  }
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_challenges WHERE phone = ?",
  ).get(base.phone).count, 0);
});

test("OTP consume and resend reject empty or oversized challenge IDs", () => {
  const now = Date.now();
  const phone = "9876543290";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION", payload: {},
    passwordHash: "challenge-id-boundary-hash", ipAddress: "192.0.2.190",
    code: "909090", now,
  });
  for (const challengeId of ["", "x".repeat(81)]) {
    assert.deepEqual(consumeRegistrationChallenge({
      db, challengeId, phone, purpose: "CUSTOMER_REGISTRATION",
      code: "909090", now: now + 1000,
    }), { verified: false, reason: "INVALID_OR_EXPIRED" });
    assert.throws(() => resendRegistrationChallenge({
      db, challengeId, phone, purpose: "CUSTOMER_REGISTRATION",
      ipAddress: "192.0.2.190", code: "909091", now: now + 61000,
    }), /Invalid OTP resend request/);
  }
  assert.equal(db.prepare(
    "SELECT consumed_at FROM phone_verification_challenges WHERE id = ?",
  ).get(challenge.challengeId).consumed_at, null);
});

test("challenge verification increments failed attempts and consumes a valid code once", () => {
  const now = Date.now();
  const code = "004271";
  const challenge = createRegistrationChallengeRecord({
    db,
    phone: "9876543210",
    purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Test Customer" },
    passwordHash: "test-password-hash",
    ipAddress: "192.0.2.10",
    code,
    now,
  });

  const wrong = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone: "9876543210",
    purpose: "CUSTOMER_REGISTRATION", code: "004272", now: now + 1000,
  });
  assert.deepEqual(wrong, { verified: false, reason: "INVALID_OR_EXPIRED" });
  assert.equal(db.prepare("SELECT attempts FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).attempts, 1);
  const storedPayload = db.prepare("SELECT payload_json FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).payload_json;
  assert.equal(storedPayload.includes("Test Customer"), false);
  assert.match(storedPayload, /^v1\./);

  const valid = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone: "9876543210",
    purpose: "CUSTOMER_REGISTRATION", code, now: now + 2000,
  });
  assert.equal(valid.verified, true);
  assert.deepEqual(valid.payload, { fullName: "Test Customer" });
  assert.equal(valid.passwordHash, "test-password-hash");

  const replay = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone: "9876543210",
    purpose: "CUSTOMER_REGISTRATION", code, now: now + 3000,
  });
  assert.deepEqual(replay, { verified: false, reason: "INVALID_OR_EXPIRED" });
});

test("verified registration completion creates the account in the same transaction as challenge consumption", () => {
  const now = Date.now();
  const phone = "9876543280";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Atomic Customer" }, passwordHash: "atomic-password-hash",
    ipAddress: "192.0.2.80", code: "808080", now,
  });

  const result = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "808080", now: now + 1000,
    complete: ({ payload, passwordHash }) => {
      const created = db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
      ).run(payload.fullName, phone, passwordHash);
      return Number(created.lastInsertRowid);
    },
  });

  assert.equal(result.verified, true);
  assert.equal(db.prepare("SELECT full_name FROM users WHERE phone = ?").get(phone).full_name, "Atomic Customer");
  assert.ok(db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at);
});

test("failed account creation rolls back OTP consumption and all callback database writes", () => {
  const now = Date.now();
  const phone = "9876543281";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Rollback Customer" }, passwordHash: "rollback-password-hash",
    ipAddress: "192.0.2.81", code: "818181", now,
  });

  assert.throws(() => consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "818181", now: now + 1000,
    complete: () => {
      db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
      ).run("Rollback Customer", phone, "rollback-password-hash");
      throw new Error("simulated account creation failure");
    },
  }), /simulated account creation failure/);

  assert.equal(db.prepare("SELECT id FROM users WHERE phone = ?").get(phone), undefined);
  assert.equal(db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at, null);
});

test("expired challenges and exhausted attempts cannot be consumed", () => {
  const now = Date.now();
  const expired = createRegistrationChallengeRecord({
    db, phone: "9876543211", purpose: "CUSTOMER_REGISTRATION",
    payload: {}, passwordHash: "hash", ipAddress: "192.0.2.11", code: "111111", now: now - 600000,
  });
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: expired.challengeId, phone: "9876543211",
    purpose: "CUSTOMER_REGISTRATION", code: "111111", now,
  }).verified, false);

  const exhausted = createRegistrationChallengeRecord({
    db, phone: "9876543212", purpose: "CUSTOMER_REGISTRATION",
    payload: {}, passwordHash: "hash", ipAddress: "192.0.2.12", code: "222222", now,
  });
  const recordFailedAttempt = db.prepare("UPDATE phone_verification_challenges SET attempts = attempts + 1 WHERE id = ?");
  for (let attempt = 0; attempt < 5; attempt += 1) recordFailedAttempt.run(exhausted.challengeId);
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: exhausted.challengeId, phone: "9876543212",
    purpose: "CUSTOMER_REGISTRATION", code: "222222", now: now + 1000,
  }).verified, false);
});

test("OTP challenge expires at the exact five-minute boundary", () => {
  const createdAt = Date.now();
  const phone = "9876543285";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Boundary Customer" },
    passwordHash: "boundary-password-hash",
    ipAddress: "192.0.2.85", code: "858585", now: createdAt,
  });

  const exactExpiry = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "858585",
    now: createdAt + registrationOtpPolicy().ttlMs,
  });
  assert.deepEqual(exactExpiry, { verified: false, reason: "INVALID_OR_EXPIRED" });
  assert.equal(
    db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at,
    null,
  );
});

test("new challenge invalidates the previous active challenge for the same phone and purpose", () => {
  const now = Date.now();
  const first = createRegistrationChallengeRecord({
    db, phone: "9876543213", purpose: "SELLER_REGISTRATION",
    payload: { businessName: "First Shop" }, passwordHash: "hash-1",
    ipAddress: "192.0.2.13", code: "333333", now,
  });
  const second = createRegistrationChallengeRecord({
    db, phone: "9876543213", purpose: "SELLER_REGISTRATION",
    payload: { businessName: "Second Shop" }, passwordHash: "hash-2",
    ipAddress: "192.0.2.13", code: "444444", now: now + 1000,
  });
  assert.equal(db.prepare("SELECT invalidated_at FROM phone_verification_challenges WHERE id = ?").get(first.challengeId).invalidated_at !== null, true);
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: first.challengeId, phone: "9876543213",
    purpose: "SELLER_REGISTRATION", code: "333333", now: now + 2000,
  }).verified, false);
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: second.challengeId, phone: "9876543213",
    purpose: "SELLER_REGISTRATION", code: "444444", now: now + 2000,
  }).verified, true);
});

test("durable OTP usage throttle stores only keyed hashes and limits repeated requests", () => {
  const now = Date.now();
  const first = recordRegistrationOtpAttempt({
    db, phone: "9876543214", purpose: "DELIVERY_REGISTRATION",
    ipAddress: "192.0.2.14", eventType: "CHALLENGE_CREATED", now,
  });
  const second = recordRegistrationOtpAttempt({
    db, phone: "9876543214", purpose: "DELIVERY_REGISTRATION",
    ipAddress: "192.0.2.14", eventType: "CHALLENGE_CREATED", now: now + 1000,
  });
  const third = recordRegistrationOtpAttempt({
    db, phone: "9876543214", purpose: "DELIVERY_REGISTRATION",
    ipAddress: "192.0.2.14", eventType: "CHALLENGE_CREATED", now: now + 2000,
  });
  const fourth = recordRegistrationOtpAttempt({
    db, phone: "9876543214", purpose: "DELIVERY_REGISTRATION",
    ipAddress: "192.0.2.14", eventType: "CHALLENGE_CREATED", now: now + 3000,
  });
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, true);
  assert.equal(fourth.allowed, false);
  const stored = db.prepare("SELECT phone_hash, ip_hash, event_type FROM phone_verification_usage WHERE purpose = 'DELIVERY_REGISTRATION' ORDER BY id DESC LIMIT 1").get();
  assert.equal(stored.event_type, "RATE_LIMITED");
  assert.notEqual(stored.phone_hash, "9876543214");
  assert.notEqual(stored.ip_hash, "192.0.2.14");
});


test("durable OTP usage throttle also limits a shared IP across different phone numbers", () => {
  const now = Date.now();
  for (let index = 0; index < 10; index += 1) {
    const result = recordRegistrationOtpAttempt({
      db, phone: String(9876500000 + index), purpose: "CUSTOMER_REGISTRATION",
      ipAddress: "192.0.2.99", eventType: "CHALLENGE_CREATED", now: now + index,
    });
    assert.equal(result.allowed, true);
  }
  const blocked = recordRegistrationOtpAttempt({
    db, phone: "9876500010", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.99", eventType: "CHALLENGE_CREATED", now: now + 20,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.ipCount, 10);
});

test("OTP resend observes cooldown, throttling and invalidates the previous code", () => {
  const now = Date.now();
  const first = createRegistrationChallengeRecord({
    db, phone: "9876543215", purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Resend Customer" }, passwordHash: "hash",
    ipAddress: "192.0.2.15", code: "555555", now,
  });
  const tooSoon = resendRegistrationChallenge({
    db, challengeId: first.challengeId, phone: "9876543215",
    purpose: "CUSTOMER_REGISTRATION", ipAddress: "192.0.2.15",
    code: "666666", now: now + 30000,
  });
  assert.deepEqual(tooSoon, { resent: false, reason: "RESEND_COOLDOWN" });

  const resent = resendRegistrationChallenge({
    db, challengeId: first.challengeId, phone: "9876543215",
    purpose: "CUSTOMER_REGISTRATION", ipAddress: "192.0.2.15",
    code: "666666", now: now + 61000,
  });
  assert.equal(resent.resent, true);
  const duplicateResend = resendRegistrationChallenge({
    db, challengeId: first.challengeId, phone: "9876543215",
    purpose: "CUSTOMER_REGISTRATION", ipAddress: "192.0.2.15",
    code: "777777", now: now + 62000,
  });
  assert.deepEqual(duplicateResend, { resent: false, reason: "INVALID_OR_EXPIRED" });
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: first.challengeId, phone: "9876543215",
    purpose: "CUSTOMER_REGISTRATION", code: "555555", now: now + 62000,
  }).verified, false);
  assert.equal(consumeRegistrationChallenge({
    db, challengeId: resent.challengeId, phone: "9876543215",
    purpose: "CUSTOMER_REGISTRATION", code: "666666", now: now + 62000,
  }).verified, true);
});

test("registration OTP delivery fails closed when sending is disabled", async () => {
  delete process.env.REGISTRATION_OTP_SEND_ENABLED;
  const result = await sendRegistrationOtp({ phone: "9876543210", code: "004271", purpose: "CUSTOMER_REGISTRATION" });
  assert.deepEqual(result, { sent: false, reason: "PROVIDER_DISABLED" });
});

test("registration OTP delivery never sends without a configured provider adapter", async () => {
  process.env.REGISTRATION_OTP_SEND_ENABLED = "true";
  process.env.REGISTRATION_OTP_PROVIDER = "unreviewed-provider";
  process.env.REGISTRATION_OTP_PROVIDER_API_KEY = "placeholder-test-key";
  const result = await sendRegistrationOtp({ phone: "9876543210", code: "004271", purpose: "CUSTOMER_REGISTRATION" });
  assert.deepEqual(result, { sent: false, reason: "PROVIDER_ADAPTER_UNAVAILABLE" });
  delete process.env.REGISTRATION_OTP_SEND_ENABLED;
  delete process.env.REGISTRATION_OTP_PROVIDER;
  delete process.env.REGISTRATION_OTP_PROVIDER_API_KEY;
});


test("database guards keep challenge identity immutable and prevent history deletion", () => {
  const now = Date.now();
  const challenge = createRegistrationChallengeRecord({
    db, phone: "9876543299", purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Protected Customer" }, passwordHash: "protected-hash",
    ipAddress: "192.0.2.199", code: "909090", now,
  });

  const activeCount = db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_challenges WHERE phone = ? AND purpose = ? AND consumed_at IS NULL AND invalidated_at IS NULL",
  ).get("9876543299", "CUSTOMER_REGISTRATION").count;
  assert.equal(activeCount, 1);

  assert.throws(() => db.prepare(
    "UPDATE phone_verification_challenges SET code_hmac = ? WHERE id = ?",
  ).run("0".repeat(64), challenge.challengeId), /identity is immutable/);

  assert.throws(() => db.prepare(
    "DELETE FROM phone_verification_challenges WHERE id = ?",
  ).run(challenge.challengeId), /cannot be deleted/);

  assert.equal(db.prepare(
    "SELECT code_hmac FROM phone_verification_challenges WHERE id = ?",
  ).get(challenge.challengeId).code_hmac.length, 64);
});


test("database lifecycle guards reject skipped attempts and terminal-state rewrites", () => {
  const now = Date.now();
  const challenge = createRegistrationChallengeRecord({
    db, phone: "9876543298", purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Lifecycle Guard Customer" }, passwordHash: "lifecycle-hash",
    ipAddress: "192.0.2.198", code: "818181", now,
  });

  assert.throws(() => db.prepare(
    "UPDATE phone_verification_challenges SET attempts = attempts + 2 WHERE id = ?",
  ).run(challenge.challengeId), /lifecycle transition/);

  assert.equal(consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone: "9876543298",
    purpose: "CUSTOMER_REGISTRATION", code: "818181", now: now + 1000,
  }).verified, true);

  assert.throws(() => db.prepare(
    "UPDATE phone_verification_challenges SET attempts = attempts + 1 WHERE id = ?",
  ).run(challenge.challengeId), /lifecycle transition/);
  assert.throws(() => db.prepare(
    "UPDATE phone_verification_challenges SET consumed_at = NULL WHERE id = ?",
  ).run(challenge.challengeId), /lifecycle transition/);
});


test("a synchronous account-creation failure rolls back OTP consumption and partial account writes", () => {
  const now = Date.now();
  const phone = "9876543284";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Rollback Customer" },
    passwordHash: "rollback-password-hash",
    ipAddress: "192.0.2.84", code: "848484", now,
  });

  assert.throws(() => consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "848484", now: now + 1000,
    complete: () => {
      db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
      ).run("Rollback Customer", phone, "rollback-password-hash");
      throw new Error("simulated account profile write failure");
    },
  }), /simulated account profile write failure/);

  assert.equal(db.prepare("SELECT id FROM users WHERE phone = ?").get(phone), undefined);
  assert.equal(
    db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at,
    null,
  );

  const retry = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "848484", now: now + 2000,
    complete: () => db.prepare(
      "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
    ).run("Rollback Customer", phone, "rollback-password-hash").lastInsertRowid,
  });
  assert.equal(retry.verified, true);
  assert.equal(db.prepare("SELECT id FROM users WHERE phone = ?").get(phone).id, retry.completion);
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});


test("OTP spend reservation is disabled without an explicit positive lifetime cap", () => {
  const result = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-disabled-0001",
    phone: "9876543201", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.201", estimatedCostPaise: 25,
    totalLimitPaise: 0, now: Date.UTC(2026, 11, 31),
  });
  assert.deepEqual(result, { allowed: false, reason: "SPEND_LIMIT_NOT_CONFIGURED" });
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM phone_verification_spend_reservations WHERE request_key = ?",
  ).get("request-key-disabled-0001").count, 0);
});

test("OTP spend reservations enforce the lifetime cap atomically and are idempotent", () => {
  const now = Date.UTC(2026, 11, 31, 12);
  const first = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-monthly-cap-0001",
    phone: "9876543202", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.202", estimatedCostPaise: 40,
    totalLimitPaise: 100, now,
  });
  const duplicate = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-monthly-cap-0001",
    phone: "9876543202", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.202", estimatedCostPaise: 40,
    totalLimitPaise: 100, now: now + 1000,
  });
  const second = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-monthly-cap-0002",
    phone: "9876543203", purpose: "SELLER_REGISTRATION",
    ipAddress: "192.0.2.203", estimatedCostPaise: 60,
    totalLimitPaise: 100, now: now + 2000,
  });
  const blocked = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-monthly-cap-0003",
    phone: "9876543204", purpose: "DELIVERY_REGISTRATION",
    ipAddress: "192.0.2.204", estimatedCostPaise: 1,
    totalLimitPaise: 100, now: now + 3000,
  });
  assert.equal(first.allowed, true);
  assert.equal(first.duplicate, false);
  assert.equal(duplicate.allowed, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(second.allowed, true);
  assert.deepEqual(blocked, {
    allowed: false, reason: "TOTAL_SPEND_LIMIT_REACHED",
    spentPaise: 100, limitPaise: 100,
  });
  assert.equal(db.prepare(
    "SELECT SUM(estimated_cost_paise) AS total FROM phone_verification_spend_reservations",
  ).get().total, 100);
});

test("OTP spend reservations reject invalid cost, missing cap and malformed keys", () => {
  const base = {
    db, requestKey: "request-key-validation-0001",
    phone: "9876543205", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.205", estimatedCostPaise: 10,
    totalLimitPaise: 100, now: Date.UTC(2026, 11, 31),
  };
  assert.equal(reserveRegistrationOtpSpend({ ...base, estimatedCostPaise: 0 }).allowed, false);
  assert.equal(reserveRegistrationOtpSpend({ ...base, totalLimitPaise: -1 }).allowed, false);
  assert.equal(reserveRegistrationOtpSpend({ ...base, requestKey: "short" }).allowed, false);
});

test("OTP spend reservation rejects reuse of an idempotency key for different request details", () => {
  const now = Date.UTC(2027, 0, 1, 13);
  const alreadyReservedPaise = db.prepare(
    "SELECT COALESCE(SUM(estimated_cost_paise), 0) AS total FROM phone_verification_spend_reservations",
  ).get().total;
  const base = {
    db, requestKey: "request-key-conflict-check-01",
    phone: "9876543206", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.206", estimatedCostPaise: 20,
    totalLimitPaise: alreadyReservedPaise + 100, now,
  };
  assert.equal(reserveRegistrationOtpSpend(base).allowed, true);
  assert.deepEqual(reserveRegistrationOtpSpend({
    ...base, phone: "9876543207", ipAddress: "192.0.2.207",
  }), { allowed: false, reason: "REQUEST_KEY_CONFLICT" });
  assert.deepEqual(reserveRegistrationOtpSpend({
    ...base, purpose: "SELLER_REGISTRATION",
  }), { allowed: false, reason: "REQUEST_KEY_CONFLICT" });
  assert.deepEqual(reserveRegistrationOtpSpend({
    ...base, estimatedCostPaise: 21,
  }), { allowed: false, reason: "REQUEST_KEY_CONFLICT" });
});

test("OTP spend reservation ledger is append-only", () => {
  const now = Date.UTC(2027, 1, 1, 14);
  const alreadyReservedPaise = db.prepare(
    "SELECT COALESCE(SUM(estimated_cost_paise), 0) AS total FROM phone_verification_spend_reservations",
  ).get().total;
  const requestKey = "request-key-append-only-0001";
  const reserved = reserveRegistrationOtpSpend({
    db, requestKey, phone: "9876543208",
    purpose: "CUSTOMER_REGISTRATION", ipAddress: "192.0.2.208",
    estimatedCostPaise: 15, totalLimitPaise: alreadyReservedPaise + 100, now,
  });
  assert.equal(reserved.allowed, true);
  assert.throws(() => db.prepare(
    "UPDATE phone_verification_spend_reservations SET estimated_cost_paise = 1 WHERE request_key = ?",
  ).run(requestKey), /append-only/);
  assert.throws(() => db.prepare(
    "DELETE FROM phone_verification_spend_reservations WHERE request_key = ?",
  ).run(requestKey), /cannot be deleted/);
});

test("OTP spend cap counts reservations across calendar months", () => {
  const firstMonth = Date.UTC(2027, 2, 31, 23, 59);
  const nextMonth = Date.UTC(2027, 3, 1, 0, 1);
  const alreadyReservedPaise = db.prepare(
    "SELECT COALESCE(SUM(estimated_cost_paise), 0) AS total FROM phone_verification_spend_reservations",
  ).get().total;
  const totalLimitPaise = alreadyReservedPaise + 100;
  const first = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-first-month-0001",
    phone: "9876543211", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.211", estimatedCostPaise: 90,
    totalLimitPaise, now: firstMonth,
  });
  const laterMonth = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-next-month-0001",
    phone: "9876543212", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.212", estimatedCostPaise: 11,
    totalLimitPaise, now: nextMonth,
  });

  assert.equal(first.allowed, true);
  assert.deepEqual(laterMonth, {
    allowed: false, reason: "TOTAL_SPEND_LIMIT_REACHED",
    spentPaise: alreadyReservedPaise + 90, limitPaise: totalLimitPaise,
  });
});

test("OTP spend reservation rejects timestamps outside the JavaScript date range", () => {
  const result = reserveRegistrationOtpSpend({
    db, requestKey: "request-key-invalid-date-0001",
    phone: "9876543214", purpose: "CUSTOMER_REGISTRATION",
    ipAddress: "192.0.2.214", estimatedCostPaise: 10,
    totalLimitPaise: 100, now: Number.MAX_VALUE,
  });
  assert.deepEqual(result, { allowed: false, reason: "SPEND_LIMIT_NOT_CONFIGURED" });
});

test("a callback that returns a thenable is rejected and rolls back the transaction", () => {
  const now = Date.now();
  const phone = "9876543282";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Thenable Customer" }, passwordHash: "thenable-password-hash",
    ipAddress: "192.0.2.82", code: "828282", now,
  });

  assert.throws(() => consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "828282", now: now + 1000,
    complete: () => {
      db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
      ).run("Thenable Customer", phone, "thenable-password-hash");
      return Promise.resolve("must not escape transaction");
    },
  }), /Registration challenge completion must be synchronous/);

  assert.equal(db.prepare("SELECT id FROM users WHERE phone = ?").get(phone), undefined);
  assert.equal(db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at, null);
});


test("an async completion callback is rejected before its body can write outside the transaction", () => {
  const now = Date.now();
  const phone = "9876543283";
  const challenge = createRegistrationChallengeRecord({
    db, phone, purpose: "CUSTOMER_REGISTRATION",
    payload: { fullName: "Async Callback Customer" }, passwordHash: "async-callback-password-hash",
    ipAddress: "192.0.2.83", code: "838383", now,
  });
  let callbackStarted = false;

  const result = consumeRegistrationChallenge({
    db, challengeId: challenge.challengeId, phone,
    purpose: "CUSTOMER_REGISTRATION", code: "838383", now: now + 1000,
    complete: async () => {
      callbackStarted = true;
      db.prepare(
        "INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, 'CUSTOMER')",
      ).run("Async Callback Customer", phone, "async-callback-password-hash");
    },
  });

  assert.deepEqual(result, { verified: false, reason: "INVALID_OR_EXPIRED" });
  assert.equal(callbackStarted, false);
  assert.equal(db.prepare("SELECT id FROM users WHERE phone = ?").get(phone), undefined);
  assert.equal(db.prepare("SELECT consumed_at FROM phone_verification_challenges WHERE id = ?").get(challenge.challengeId).consumed_at, null);
});
