import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-seller-history-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "seller-history.sqlite");
process.env.JWT_SECRET = "test-seller-history-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createToken(userId, role = "SELLER") {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

function createSeller(phone) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'SELLER', 1)",
  ).run("History Seller", phone).lastInsertRowid);
}

function createParcel(sellerId, trackingId) {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, seller_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (?, ?, ?, 'Sender', '9100000011', 'Private pickup address',
      'Receiver', '9100000012', 'Private delivery address',
      'STATIONERY', 'Notebooks', 2, 5000, 6500, 'CASH', 'PAID', 'BOOKED')
  `).run(trackingId, sellerId, sellerId).lastInsertRowid);
}

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("Seller history shows only own parcel price and non-reversed payout totals", async () => {
  const sellerId = createSeller("9100000091");
  const otherSellerId = createSeller("9100000092");
  const parcelId = createParcel(sellerId, "NRK-2026-000201");
  createParcel(otherSellerId, "NRK-2026-000202");

  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'SELLER_EARNING', 2000, 'PENDING')",
  ).run(sellerId, parcelId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'SELLER_EARNING', 1000, 'PAID')",
  ).run(sellerId, parcelId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'SELLER_EARNING', 9000, 'REVERSED')",
  ).run(sellerId, parcelId);

  const response = await fetch(`${baseUrl}/api/v1/parcels?limit=100&page=1`, {
    headers: { Authorization: `Bearer ${createToken(sellerId)}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.parcels.length, 1);

  const row = body.parcels[0];
  assert.equal(row.tracking_id, "NRK-2026-000201");
  assert.equal(row.final_amount_paise, 6500);
  assert.equal(row.payment_status, "PAID");
  assert.equal(row.seller_earning_total_paise, 3000);
  assert.equal(row.seller_earning_paid_paise, 1000);
  assert.equal("sender_phone" in row, false);
  assert.equal("receiver_phone" in row, false);
  assert.equal("pickup_address" in row, false);
  assert.equal("delivery_address" in row, false);
});


test("Delivery history exposes only assigned parcels and its own non-reversed earnings", async () => {
  const deliveryId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Delivery Partner', '9100000081', 'DELIVERY', 1)",
  ).run().lastInsertRowid);
  const otherDeliveryId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Other Partner', '9100000082', 'DELIVERY', 1)",
  ).run().lastInsertRowid);
  const ownParcelId = createParcel(deliveryId, "NRK-2026-000203");
  const otherParcelId = createParcel(deliveryId, "NRK-2026-000204");
  db.prepare("UPDATE parcels SET delivery_partner_id = ? WHERE id = ?").run(deliveryId, ownParcelId);
  db.prepare("UPDATE parcels SET delivery_partner_id = ? WHERE id = ?").run(otherDeliveryId, otherParcelId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'DELIVERY_EARNING', 2500, 'PENDING')",
  ).run(deliveryId, ownParcelId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'DELIVERY_EARNING', 1500, 'PAID')",
  ).run(deliveryId, ownParcelId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'DELIVERY_EARNING', 8000, 'REVERSED')",
  ).run(deliveryId, ownParcelId);

  const response = await fetch(`${baseUrl}/api/v1/parcels?limit=100&page=1`, {
    headers: { Authorization: `Bearer ${createToken(deliveryId, "DELIVERY")}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.parcels.length, 1);
  const row = body.parcels[0];
  assert.equal(row.tracking_id, "NRK-2026-000203");
  assert.equal(row.delivery_earning_total_paise, 4000);
  assert.equal(row.delivery_earning_paid_paise, 1500);
  assert.equal("sender_phone" in row, false);
  assert.equal("receiver_phone" in row, false);
  assert.equal("pickup_address" in row, false);
  assert.equal("delivery_address" in row, false);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
