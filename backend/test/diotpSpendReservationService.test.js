import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "najakat-diotp-spend-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(directory, "spend.sqlite");
process.env.PHONE_OTP_HMAC_SECRET = "test-phone-otp-secret-with-more-than-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { createDiOtpSpendReservation } = await import("../src/services/diotpSpendReservationService.js");
initializeDatabase();

const reserve = createDiOtpSpendReservation({
  db,
  ipAddress: "127.0.0.1",
  now: () => "2027-01-02T12:00:00.000Z",
});
const base = {
  costPerSmsPaise: 25,
  maxSpendPaise: 100,
  phone: "8095915180",
  purpose: "CUSTOMER_REGISTRATION",
  idempotencyKey: "diotp-spend-test-key-0001",
};

test("reserves an SMS cost once and stores only keyed phone/IP hashes", () => {
  assert.equal(reserve(base), true);
  assert.equal(reserve(base), true);
  const row = db.prepare("SELECT * FROM phone_verification_spend_reservations WHERE request_key = ?")
    .get(base.idempotencyKey);
  assert.equal(row.estimated_cost_paise, 25);
  assert.notEqual(row.phone_hash, base.phone);
  assert.notEqual(row.ip_hash, "127.0.0.1");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM phone_verification_spend_reservations").get().count, 1);
});

test("rejects reuse of an idempotency key for different reservation details", () => {
  assert.equal(reserve({ ...base, idempotencyKey: "diotp-spend-test-key-0002" }), true);
  assert.equal(reserve({
    ...base,
    phone: "9876543210",
    idempotencyKey: "diotp-spend-test-key-0002",
  }), false);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM phone_verification_spend_reservations").get().count, 2);
});

test("enforces the maximum approved spend across all reservations", () => {
  assert.equal(reserve({
    ...base,
    costPerSmsPaise: 50,
    maxSpendPaise: 75,
    idempotencyKey: "diotp-spend-test-key-0003",
  }), false);
  assert.equal(db.prepare("SELECT SUM(estimated_cost_paise) AS total FROM phone_verification_spend_reservations").get().total, 50);
});

test("fails closed for invalid inputs and missing HMAC secret", () => {
  assert.equal(reserve({ ...base, costPerSmsPaise: 0, idempotencyKey: "diotp-spend-test-key-0004" }), false);
  assert.equal(reserve({ ...base, purpose: "PASSWORD_RESET", idempotencyKey: "diotp-spend-test-key-0005" }), false);
  const secret = process.env.PHONE_OTP_HMAC_SECRET;
  delete process.env.PHONE_OTP_HMAC_SECRET;
  assert.throws(() => reserve({
    ...base,
    idempotencyKey: "diotp-spend-test-key-0006",
  }), /PHONE_OTP_HMAC_SECRET/);
  process.env.PHONE_OTP_HMAC_SECRET = secret;
});


test("keeps reserved budget consumed after an ambiguous provider outcome", () => {
  const uncertain = {
    ...base,
    costPerSmsPaise: 50,
    idempotencyKey: "diotp-spend-test-key-0007",
  };
  assert.equal(reserve(uncertain), true);
  assert.equal(reserve(uncertain), true);
  assert.equal(reserve({
    ...base,
    costPerSmsPaise: 1,
    idempotencyKey: "diotp-spend-test-key-0008",
  }), false);
  assert.equal(
    db.prepare("SELECT SUM(estimated_cost_paise) AS total FROM phone_verification_spend_reservations").get().total,
    100,
  );
});

test("database prevents edits and deletion of the spend ledger", () => {
  assert.throws(
    () => db.prepare("UPDATE phone_verification_spend_reservations SET estimated_cost_paise = 1 WHERE request_key = ?")
      .run(base.idempotencyKey),
    /append-only/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM phone_verification_spend_reservations WHERE request_key = ?")
      .run(base.idempotencyKey),
    /cannot be deleted/,
  );
  assert.equal(
    db.prepare("SELECT estimated_cost_paise FROM phone_verification_spend_reservations WHERE request_key = ?")
      .get(base.idempotencyKey).estimated_cost_paise,
    25,
  );
});

test.after(() => {
  closeDatabase();
  rmSync(directory, { recursive: true, force: true });
});
