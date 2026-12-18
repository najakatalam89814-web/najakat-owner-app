import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-customer-history-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "customer-history.sqlite");
process.env.JWT_SECRET = "test-customer-history-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createToken(userId) {
  return jwt.sign({ role: "CUSTOMER" }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

function createCustomer(phone) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'CUSTOMER', 1)",
  ).run("History Customer", phone).lastInsertRowid);
}

function createParcel(customerId, trackingId) {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (?, ?, 'Sender', '9100000011', 'Private pickup address',
      'Receiver', '9100000012', 'Private delivery address',
      'STATIONERY', 'Notebooks', 2, 5000, 6500, 'CASH', 'PAID', 'BOOKED')
  `).run(trackingId, customerId).lastInsertRowid);
}

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("Customer booking history and parcel detail are restricted to the authenticated customer", async () => {
  const customerId = createCustomer("9100000081");
  const otherCustomerId = createCustomer("9100000082");
  const ownParcelId = createParcel(customerId, "NRK-2026-000301");
  createParcel(otherCustomerId, "NRK-2026-000302");

  db.prepare(
    "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, 'HUB_RECEIVED', 'Parcel received at hub.', 'Internal Hub A', ?)",
  ).run(ownParcelId, customerId);

  const headers = { Authorization: `Bearer ${createToken(customerId)}` };
  const historyResponse = await fetch(`${baseUrl}/api/v1/parcels?limit=100&page=1`, { headers });
  assert.equal(historyResponse.status, 200);
  const history = await historyResponse.json();
  assert.equal(history.parcels.length, 1);
  assert.equal(history.parcels[0].tracking_id, "NRK-2026-000301");
  assert.equal(history.parcels[0].payment_status, "PAID");
  assert.equal("sender_phone" in history.parcels[0], false);
  assert.equal("receiver_phone" in history.parcels[0], false);
  assert.equal("pickup_address" in history.parcels[0], false);
  assert.equal("delivery_address" in history.parcels[0], false);

  const ownDetailResponse = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000301`, { headers });
  assert.equal(ownDetailResponse.status, 200);
  const ownDetail = await ownDetailResponse.json();
  assert.equal(ownDetail.parcel.tracking_id, "NRK-2026-000301");
  assert.equal(ownDetail.events.length, 1);
  assert.equal(ownDetail.events[0].event_type, "HUB_RECEIVED");
  assert.equal("location" in ownDetail.events[0], false, "Customer detail must not expose internal hub location");
  assert.equal(ownDetail.parcel.status, "BOOKED");
  assert.equal(ownDetail.parcel.payment_status, "PAID");
  for (const privateField of [
    "sender_phone", "receiver_phone", "pickup_address", "delivery_address",
    "item_description", "delivery_otp_hash", "customer_id",
  ]) {
    assert.equal(privateField in ownDetail.parcel, false, `Customer detail must not expose ${privateField}`);
  }

  const otherDetailResponse = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000302`, { headers });
  assert.equal(otherDetailResponse.status, 404);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
