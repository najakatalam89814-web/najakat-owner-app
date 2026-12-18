import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-delivery-otp-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "delivery-otp.sqlite");
process.env.JWT_SECRET = "test-delivery-otp-limit-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('OTP Test Owner', '9100000091', 'OWNER')",
).run().lastInsertRowid);
const partnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('OTP Test Partner', '9100000092', 'DELIVERY')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id,
    sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg,
    quoted_amount_paise, payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000092', ?, ?,
    'Sender', '9100000093', 'Kasba, Purnia',
    'Receiver', '9100000094', 'Amour, Purnia',
    'STATIONERY', 'Notebook parcel', 1,
    10000, 'CASH', 'PAID', 'OUT_FOR_DELIVERY'
  )
`).run(ownerId, partnerId).lastInsertRowid);

function token(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

const ownerToken = token(ownerId, "OWNER");
const partnerToken = token(partnerId, "DELIVERY");
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("concurrent incorrect delivery OTP submissions cannot exceed five attempts", async () => {
  const issue = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000092/delivery-otp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(issue.status, 200);
  const issued = await issue.json();
  assert.equal(issued.success, true);

  const wrongOtp = issued.otp === "000000" ? "000001" : "000000";
  const url = `${baseUrl}/api/v1/parcels/NRK-2026-000092/delivery-confirmation`;
  const responses = await Promise.all(Array.from({ length: 8 }, () => fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${partnerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ otp: wrongOtp }),
  })));

  const statuses = responses.map((response) => response.status);
  assert.ok(statuses.every((status) => [400, 409, 429].includes(status)));
  assert.ok(statuses.includes(429));
  assert.equal(
    db.prepare("SELECT attempts FROM delivery_otp_challenges WHERE parcel_id = ?").get(parcelId).attempts,
    5,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ? AND action = 'DELIVERY_OTP_FAILED'").get(String(parcelId)).count,
    5,
  );
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "OUT_FOR_DELIVERY");
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
