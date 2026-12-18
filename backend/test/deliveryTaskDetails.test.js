import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-delivery-task-details-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "delivery-tasks.sqlite");
process.env.JWT_SECRET = "test-delivery-task-details-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, ?, 1)",
  ).run(name, phone, role).lastInsertRowid);
}

function createParcel(customerId, partnerId, trackingId) {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, delivery_partner_id,
      sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg,
      quoted_amount_paise, final_amount_paise, payment_method, payment_status, status
    ) VALUES (
      ?, ?, ?,
      'Sender Name', '9100000101', 'Pickup Street, Kasba, Purnia',
      'Receiver Name', '9100000102', 'Delivery Street, Amour, Purnia',
      'STATIONERY', 'School notebooks', 2.5,
      5000, 5000, 'CASH', 'PAID', 'PICKUP_ASSIGNED'
    )
  `).run(trackingId, customerId, partnerId).lastInsertRowid);
}

const customerId = createUser("Task Customer", "9100000100", "CUSTOMER");
const ownPartnerId = createUser("Assigned Partner", "9100000103", "DELIVERY");
const otherPartnerId = createUser("Other Partner", "9100000104", "DELIVERY");
const ownParcelId = createParcel(customerId, ownPartnerId, "NRK-2026-000401");
createParcel(customerId, otherPartnerId, "NRK-2026-000402");

function tokenFor(userId) {
  return jwt.sign({ role: "DELIVERY" }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("Delivery task list includes operational contact/address details only for parcels assigned to that partner", async () => {
  const response = await fetch(`${baseUrl}/api/v1/parcels/delivery-tasks?limit=100&page=1`, {
    headers: { Authorization: `Bearer ${tokenFor(ownPartnerId)}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.parcels.length, 1);
  const parcel = body.parcels[0];
  assert.equal(parcel.tracking_id, "NRK-2026-000401");
  assert.equal(parcel.sender_phone, "9100000101");
  assert.equal(parcel.pickup_address, "Pickup Street, Kasba, Purnia");
  assert.equal(parcel.receiver_phone, "9100000102");
  assert.equal(parcel.delivery_address, "Delivery Street, Amour, Purnia");
  assert.equal(parcel.item_description, "School notebooks");
  assert.equal("customer_id" in parcel, false);
  assert.equal("delivery_otp_hash" in parcel, false);
  assert.notEqual(parcel.tracking_id, "NRK-2026-000402");
  assert.equal(db.prepare("SELECT id FROM parcels WHERE tracking_id = ?").get("NRK-2026-000401").id, ownParcelId);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
