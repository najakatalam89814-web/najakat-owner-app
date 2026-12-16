import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-hub-scan-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "hub.sqlite");
process.env.JWT_SECRET = "test-hub-scan-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Hub Customer', '9110000011', 'CUSTOMER')",
).run().lastInsertRowid);
const assignedDeliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Assigned Delivery', '9110000012', 'DELIVERY')",
).run().lastInsertRowid);
const otherDeliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other Delivery', '9110000013', 'DELIVERY')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
    pickup_address, receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg, quoted_amount_paise,
    final_amount_paise, payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000092', ?, ?, 'Sender', '9111111111',
    'Kasba, Purnia', 'Receiver', '9222222222', 'Amour, Purnia',
    'STATIONERY', 'Hub scan test parcel', 2.0, 5000, 5000, 'CASH', 'PAID', 'PICKED_UP'
  )
`).run(customerId, assignedDeliveryId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId) {
  const token = jwt.sign({ role: "DELIVERY" }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}
async function scan(userId, scanType, packageCondition = "GOOD") {
  return fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000092/hub-scan`, {
    method: "POST",
    headers: auth(userId),
    body: JSON.stringify({ scanType, hubName: "NAJAKAT EXPRESS Kasba Hub", weightKg: 2.0, packageCondition }),
  });
}

test("only assigned Delivery Partner can receive and dispatch parcel at hub", async () => {
  const denied = await scan(otherDeliveryId, "HUB_RECEIVED");
  assert.equal(denied.status, 404);

  const received = await scan(assignedDeliveryId, "HUB_RECEIVED");
  assert.equal(received.status, 200);
  assert.equal((await received.json()).status, "HUB_RECEIVED");

  const damagedDispatch = await scan(assignedDeliveryId, "HUB_DISPATCHED", "DAMAGED");
  assert.equal(damagedDispatch.status, 409);

  const dispatched = await scan(assignedDeliveryId, "HUB_DISPATCHED", "GOOD");
  assert.equal(dispatched.status, 200);
  assert.equal((await dispatched.json()).status, "OUT_FOR_DELIVERY");

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(parcelId).count, 2);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "OUT_FOR_DELIVERY");
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
