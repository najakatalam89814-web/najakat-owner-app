import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-diotp-challenge-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "diotp-challenge.sqlite");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
initializeDatabase();

const insertChallenge = (id, requestId, phone = "8095915180", purpose = "CUSTOMER_REGISTRATION") =>
  db.prepare(`
    INSERT INTO diotp_registration_challenges
      (id, provider_request_id, phone, purpose, payload_json, password_hash,
       expires_at, resend_after, created_ip_hash)
    VALUES (?, ?, ?, ?, '{}', 'test-password-hash',
      '2030-01-01T00:05:00.000Z', '2030-01-01T00:01:00.000Z', ?)
  `).run(id, requestId, phone, purpose, "a".repeat(64));

test("DiOTP migration stores provider request IDs and never stores OTP codes", () => {
  const columns = db.prepare("PRAGMA table_info(diotp_registration_challenges)").all();
  const names = columns.map((column) => column.name);
  assert.ok(names.includes("provider_request_id"));
  assert.ok(names.includes("payload_json"));
  assert.ok(names.includes("password_hash"));
  assert.ok(!names.includes("code"));
  assert.ok(!names.includes("code_hmac"));
  assert.equal(
    db.prepare("SELECT name FROM schema_migrations WHERE version = 11").get()?.name,
    "diotp_provider_registration_challenge_storage",
  );
});

test("only one active challenge exists for a phone and purpose", () => {
  insertChallenge("challenge-active-000000000000001", "provider-request-1");
  assert.throws(
    () => insertChallenge("challenge-active-000000000000002", "provider-request-2"),
    /UNIQUE constraint failed/,
  );
  db.prepare("UPDATE diotp_registration_challenges SET invalidated_at = ? WHERE id = ?")
    .run("2027-01-02T10:00:00.000Z", "challenge-active-000000000000001");
  assert.doesNotThrow(
    () => insertChallenge("challenge-active-000000000000002", "provider-request-2"),
  );
});

test("challenge identity is immutable and attempts can only increase by one", () => {
  insertChallenge("challenge-integrity-00000000000001", "provider-request-3", "8095915181");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET provider_request_id = ? WHERE id = ?")
      .run("provider-request-changed", "challenge-integrity-00000000000001"),
    /identity is immutable/,
  );
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 2 WHERE id = ?")
      .run("challenge-integrity-00000000000001"),
    /lifecycle transition/,
  );
  assert.doesNotThrow(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 1 WHERE id = ?")
      .run("challenge-integrity-00000000000001"),
  );
});

test("challenge history cannot be deleted and consumed state cannot be reversed", () => {
  insertChallenge("challenge-history-0000000000000001", "provider-request-4", "8095915182");
  db.prepare("UPDATE diotp_registration_challenges SET consumed_at = ? WHERE id = ?")
    .run("2027-01-02T10:00:00.000Z", "challenge-history-0000000000000001");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET consumed_at = NULL WHERE id = ?")
      .run("challenge-history-0000000000000001"),
    /lifecycle transition/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM diotp_registration_challenges WHERE id = ?")
      .run("challenge-history-0000000000000001"),
    /cannot be deleted/,
  );
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});


test("attempt count cannot change after a challenge is consumed or invalidated", () => {
  insertChallenge("challenge-consumed-lock-00000000001", "provider-request-5", "8095915183");
  db.prepare("UPDATE diotp_registration_challenges SET consumed_at = ? WHERE id = ?")
    .run("2027-01-02T10:00:00.000Z", "challenge-consumed-lock-00000000001");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 1 WHERE id = ?")
      .run("challenge-consumed-lock-00000000001"),
    /lifecycle transition/,
  );

  insertChallenge("challenge-invalid-lock-00000000001", "provider-request-6", "8095915184");
  db.prepare("UPDATE diotp_registration_challenges SET invalidated_at = ? WHERE id = ?")
    .run("2027-01-02T10:00:00.000Z", "challenge-invalid-lock-00000000001");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 1 WHERE id = ?")
      .run("challenge-invalid-lock-00000000001"),
    /lifecycle transition/,
  );
});

test("terminal challenge transitions cannot be combined with an attempt increment", () => {
  insertChallenge("challenge-consume-atomic-00000001", "provider-request-8", "8095915186");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 1, consumed_at = ? WHERE id = ?")
      .run("2027-01-02T10:00:00.000Z", "challenge-consume-atomic-00000001"),
    /lifecycle transition/,
  );

  insertChallenge("challenge-invalidate-atomic-00000001", "provider-request-9", "8095915187");
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET attempts = 1, invalidated_at = ? WHERE id = ?")
      .run("2027-01-02T10:00:00.000Z", "challenge-invalidate-atomic-00000001"),
    /lifecycle transition/,
  );
});

test("database rejects consuming a challenge after five failed attempts", () => {
  insertChallenge("challenge-attempt-limit-00000001", "provider-request-7", "8095915185");
  const recordFailedAttempt = db.prepare(
    "UPDATE diotp_registration_challenges SET attempts = attempts + 1 WHERE id = ?",
  );
  for (let attempt = 0; attempt < 5; attempt += 1) {
    recordFailedAttempt.run("challenge-attempt-limit-00000001");
  }
  assert.throws(
    () => db.prepare("UPDATE diotp_registration_challenges SET consumed_at = ? WHERE id = ?")
      .run("2027-01-02T10:00:00.000Z", "challenge-attempt-limit-00000001"),
    /lifecycle transition/,
  );
});
