import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-delivery-otp-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "otp.sqlite");
process.env.JWT_SECRET = "test-delivery-otp-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('OTP Owner', '9110000001', 'OWNER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('OTP Delivery', '9110000002', 'DELIVERY')",
).run().lastInsertRowid);
const otherDeliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other OTP Delivery', '9110000004', 'DELIVERY')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('OTP Customer', '9110000003', 'CUSTOMER')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
    pickup_address, receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg, quoted_amount_paise,
    final_amount_paise, payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000091', ?, ?, 'Sender', '9111111111',
    'Kasba, Purnia', 'Receiver', '9222222222', 'Amour, Purnia',
    'STATIONERY', 'Test parcel', 1.0, 5000, 5000, 'CASH', 'PAID', 'OUT_FOR_DELIVERY'
  )
`).run(customerId, deliveryId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}
const auth = (userId, role) => ({ Authorization: `Bearer ${tokenFor(userId, role)}` });

test("only Owner can issue an OTP and plaintext is not stored", async () => {
  const denied = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST", headers: auth(deliveryId, "DELIVERY"),
  });
  assert.equal(denied.status, 403);

  const customerDenied = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST", headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customerDenied.status, 403);

  const response = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST", headers: auth(ownerId, "OWNER"),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.match(body.otp, /^\d{6}$/);
  assert.equal(body.expiresInMinutes, 10);
  const stored = db.prepare("SELECT otp_hash, otp_salt FROM delivery_otp_challenges WHERE parcel_id = ?").get(parcelId);
  assert.notEqual(stored.otp_hash, body.otp);
  assert.equal(stored.otp_hash.length, 64);
  assert.equal(stored.otp_salt.length, 32);
  assert.equal(JSON.stringify(await (await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-000091`)).json()).includes(body.otp), false);

  const reissued = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST", headers: auth(ownerId, "OWNER"),
  });
  const reissuedBody = await reissued.json();
  assert.equal(reissued.status, 200);
  const previousOtpReplay = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: body.otp }),
  });
  assert.ok([400, 409].includes(previousOtpReplay.status), "the previous OTP must not be accepted after reissue");
  globalThis.issuedOtpForTest = reissuedBody.otp;
});

test("expired OTP is rejected, five incorrect attempts lock it, and Owner can reissue", async () => {
  db.prepare("UPDATE delivery_otp_challenges SET expires_at = datetime('now', '-1 minute') WHERE parcel_id = ?")
    .run(parcelId);

  const expired = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: globalThis.issuedOtpForTest }),
  });
  assert.equal(expired.status, 409);

  const reissued = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST",
    headers: auth(ownerId, "OWNER"),
  });
  const reissuedBody = await reissued.json();
  assert.equal(reissued.status, 200);

  const wrongOtp = reissuedBody.otp === "000000" ? "000001" : "000000";
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
      method: "POST",
      headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
      body: JSON.stringify({ otp: wrongOtp }),
    });
    assert.equal(response.status, attempt === 5 ? 429 : 400);
  }

  const locked = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: reissuedBody.otp }),
  });
  assert.equal(locked.status, 409);

  const fresh = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST",
    headers: auth(ownerId, "OWNER"),
  });
  const freshBody = await fresh.json();
  assert.equal(fresh.status, 200);

  const concurrentWrongOtp = freshBody.otp === "000000" ? "000001" : "000000";
  const concurrentResponses = await Promise.all(
    Array.from({ length: 8 }, () => fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
      method: "POST",
      headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
      body: JSON.stringify({ otp: concurrentWrongOtp }),
    })),
  );
  assert.ok(concurrentResponses.every((response) => [400, 409, 429].includes(response.status)));
  const lockedChallenge = db.prepare(
    "SELECT attempts, consumed_at FROM delivery_otp_challenges WHERE parcel_id = ?",
  ).get(parcelId);
  assert.equal(lockedChallenge.attempts, 5);
  assert.notEqual(lockedChallenge.consumed_at, null);

  const afterConcurrentLock = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
    method: "POST",
    headers: auth(ownerId, "OWNER"),
  });
  const afterConcurrentLockBody = await afterConcurrentLock.json();
  assert.equal(afterConcurrentLock.status, 200);
  globalThis.issuedOtpForTest = afterConcurrentLockBody.otp;
});

test("Owner cannot issue a delivery OTP before parcel is out for delivery", async () => {
  db.prepare("UPDATE parcels SET status = 'PICKED_UP' WHERE id = ?").run(parcelId);
  try {
    const response = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-otp`, {
      method: "POST",
      headers: auth(ownerId, "OWNER"),
    });
    assert.equal(response.status, 409);
  } finally {
    db.prepare("UPDATE parcels SET status = 'OUT_FOR_DELIVERY' WHERE id = ?").run(parcelId);
  }
});

test("only the assigned Delivery Partner can confirm delivery; OTP success is single-use", async () => {
  const otherPartner = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(otherDeliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: globalThis.issuedOtpForTest }),
  });
  assert.equal(otherPartner.status, 404);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "OUT_FOR_DELIVERY");

  const wrong = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: "000000" }),
  });
  assert.equal(wrong.status, 400);

  const confirmDelivery = () => fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/delivery-confirmation`, {
    method: "POST",
    headers: { ...auth(deliveryId, "DELIVERY"), "Content-Type": "application/json" },
    body: JSON.stringify({ otp: globalThis.issuedOtpForTest }),
  });
  const concurrentSuccesses = await Promise.all([confirmDelivery(), confirmDelivery()]);
  const concurrentBodies = await Promise.all(concurrentSuccesses.map((response) => response.json()));
  assert.deepEqual(concurrentSuccesses.map((response) => response.status).sort(), [200, 409]);
  assert.equal(concurrentBodies.find((body) => body.status === "DELIVERED")?.status, "DELIVERED");
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "DELIVERED");
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'DELIVERED'",
  ).get(parcelId).count, 1);
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'PARCEL_DELIVERED_OTP_VERIFIED'",
  ).get(String(parcelId)).count, 1);

  const replay = await confirmDelivery();
  assert.equal(replay.status, 409);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
