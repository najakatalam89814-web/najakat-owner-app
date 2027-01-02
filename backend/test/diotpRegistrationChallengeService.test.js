import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "najakat-diotp-service-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(directory, "service.sqlite");
process.env.PHONE_OTP_HMAC_SECRET = "test-phone-otp-secret-with-more-than-32-characters";
process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = Buffer.from("01234567890123456789012345678901").toString("base64");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const {
  assertDiOtpRegistrationChallengeReady,
  createDiOtpRegistrationChallenge,
  getDiOtpRegistrationChallenge,
  finishDiOtpRegistrationVerification,
} = await import("../src/services/diotpRegistrationChallengeService.js");
initializeDatabase();

test("preflight rejects missing security secrets before provider send", () => {
  const hmacSecret = process.env.PHONE_OTP_HMAC_SECRET;
  const encryptionKey = process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY;
  delete process.env.PHONE_OTP_HMAC_SECRET;
  assert.throws(() => assertDiOtpRegistrationChallengeReady({ ipAddress: "127.0.0.1" }), /PHONE_OTP_HMAC_SECRET/);
  process.env.PHONE_OTP_HMAC_SECRET = hmacSecret;
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY;
  assert.throws(() => assertDiOtpRegistrationChallengeReady({ ipAddress: "127.0.0.1" }), /REGISTRATION_PAYLOAD_ENCRYPTION_KEY/);
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = encryptionKey;
  assert.equal(assertDiOtpRegistrationChallengeReady({ ipAddress: "127.0.0.1" }), true);
});

const base = {
  db,
  phone: "8095915180",
  purpose: "CUSTOMER_REGISTRATION",
  payload: { fullName: "Test Customer", phone: "8095915180" },
  passwordHash: "$2b$12$test-hash-placeholder",
  ipAddress: "127.0.0.1",
  providerRequestId: "provider-request-test-001",
  now: Date.parse("2027-01-02T10:00:00.000Z"),
};

test("creates an encrypted provider challenge and returns no OTP or provider request ID", () => {
  const result = createDiOtpRegistrationChallenge(base);
  assert.equal(typeof result.challengeId, "string");
  assert.equal(result.expiresAt, "2027-01-02T10:05:00.000Z");
  assert.equal(Object.hasOwn(result, "providerRequestId"), false);
  const row = db.prepare("SELECT * FROM diotp_registration_challenges WHERE id = ?").get(result.challengeId);
  assert.ok(row.payload_json.startsWith("v1."));
  assert.equal(row.payload_json.includes("Test Customer"), false);
  const loaded = getDiOtpRegistrationChallenge({
    db, challengeId: result.challengeId, phone: base.phone, purpose: base.purpose, now: base.now,
  });
  assert.equal(loaded.providerRequestId, base.providerRequestId);
  assert.equal(loaded.payload.fullName, "Test Customer");
});

test("failed verification increments attempts and valid verification consumes exactly once", () => {
  const created = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-002" });
  const failed = finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: false, now: base.now + 1000,
  });
  assert.equal(failed.verified, false);
  assert.equal(db.prepare("SELECT attempts FROM diotp_registration_challenges WHERE id = ?").get(created.challengeId).attempts, 1);

  let completed = false;
  const success = finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: true, now: base.now + 2000,
    complete: ({ payload, passwordHash }) => {
      completed = true;
      assert.equal(payload.fullName, "Test Customer");
      assert.equal(passwordHash, base.passwordHash);
      return "account-created";
    },
  });
  assert.equal(success.verified, true);
  assert.equal(success.completion, "account-created");
  assert.equal(completed, true);
  const replay = finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: true, now: base.now + 3000,
  });
  assert.equal(replay.verified, false);
});

test("completion failure rolls back challenge consumption", () => {
  const created = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-003" });
  assert.throws(() => finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: true, now: base.now + 1000, complete: () => { throw new Error("write failed"); },
  }), /write failed/);
  const row = db.prepare("SELECT consumed_at FROM diotp_registration_challenges WHERE id = ?").get(created.challengeId);
  assert.equal(row.consumed_at, null);
});

test("new challenge invalidates previous active challenge for same phone and purpose", () => {
  const first = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-004" });
  const second = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-005" });
  assert.equal(getDiOtpRegistrationChallenge({
    db, challengeId: first.challengeId, phone: base.phone, purpose: base.purpose, now: base.now,
  }), null);
  assert.ok(getDiOtpRegistrationChallenge({
    db, challengeId: second.challengeId, phone: base.phone, purpose: base.purpose, now: base.now,
  }));
});

test("malformed stored expiry timestamps are rejected safely", () => {
  const created = createDiOtpRegistrationChallenge({
    ...base, providerRequestId: "provider-request-invalid-expiry",
  });
  db.prepare("UPDATE diotp_registration_challenges SET invalidated_at = ? WHERE id = ?")
    .run(new Date(base.now + 1).toISOString(), created.challengeId);
  db.prepare(`
    INSERT INTO diotp_registration_challenges
      (id, provider_request_id, phone, purpose, payload_json, password_hash,
       expires_at, resend_after, created_ip_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("invalid-expiry-challenge-00000001", "provider-request-invalid-expiry-2",
    "8095915180", "CUSTOMER_REGISTRATION", "invalid-envelope", "hash",
    "not-a-date", new Date(base.now + 60000).toISOString(), "a".repeat(64),
    new Date(base.now).toISOString());
  assert.equal(getDiOtpRegistrationChallenge({
    db, challengeId: "invalid-expiry-challenge-00000001",
    phone: "8095915180", purpose: "CUSTOMER_REGISTRATION", now: base.now,
  }), null);
  assert.equal(finishDiOtpRegistrationVerification({
    db, challengeId: "invalid-expiry-challenge-00000001",
    phone: "8095915180", purpose: "CUSTOMER_REGISTRATION",
    verified: true, now: base.now,
  }).verified, false);
});



test("fifth failed verification locks the challenge and prevents later success", () => {
  const created = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-006" });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = finishDiOtpRegistrationVerification({
      db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
      verified: false, now: base.now + attempt + 1,
    });
    assert.equal(result.verified, false);
  }
  assert.equal(db.prepare("SELECT attempts FROM diotp_registration_challenges WHERE id = ?").get(created.challengeId).attempts, 5);
  assert.equal(getDiOtpRegistrationChallenge({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose, now: base.now + 10,
  }), null);
  assert.equal(finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: true, now: base.now + 11,
  }).verified, false);
});

test("asynchronous account completion is rejected and challenge consumption rolls back", () => {
  const created = createDiOtpRegistrationChallenge({ ...base, providerRequestId: "provider-request-test-007" });
  assert.throws(() => finishDiOtpRegistrationVerification({
    db, challengeId: created.challengeId, phone: base.phone, purpose: base.purpose,
    verified: true, now: base.now + 1000, complete: () => Promise.resolve("not-allowed"),
  }), /Challenge completion must be synchronous/);
  const row = db.prepare("SELECT consumed_at FROM diotp_registration_challenges WHERE id = ?").get(created.challengeId);
  assert.equal(row.consumed_at, null);
});

test.after(() => {
  closeDatabase();
  rmSync(directory, { recursive: true, force: true });
});
