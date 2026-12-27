import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-seller-fulfilment-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "fulfilment.sqlite");
process.env.JWT_SECRET = "test-seller-fulfilment-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}
const ownerId = addUser("Fulfilment Owner", "9450000001", "OWNER");
const sellerId = addUser("Fulfilment Seller", "9450000002", "SELLER");
const otherSellerId = addUser("Other Seller", "9450000003", "SELLER");
const customerId = addUser("Fulfilment Customer", "9450000004", "CUSTOMER");

for (const [id, name] of [[sellerId, "Fulfilment Store"], [otherSellerId, "Other Store"]]) {
  db.prepare(`
    INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status)
    VALUES (?, ?, 'Kasba, Purnia', 'Kasba', 'APPROVED')
  `).run(id, name);
}
const localityId = Number(db.prepare(`
  INSERT INTO serviceable_localities (
    locality_name, block_name, post_office_name, pincode,
    verification_source, verified_at, status, approved_by, approved_at, created_by
  ) VALUES ('Kasba Ward 5', 'Kasba', 'Kasba S.O', '854330',
    'TEST_VERIFIED', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)
`).run(ownerId, ownerId).lastInsertRowid);
db.prepare(`
  INSERT INTO seller_pickup_locations
    (seller_id, serviceable_locality_id, address_line, status, is_current, reviewed_by, reviewed_at, review_note)
  VALUES (?, ?, 'Shop 8, Main Road, Kasba', 'APPROVED', 1, ?, datetime('now'), 'Owner verified address')
`).run(sellerId, localityId, ownerId);

const productId = Number(db.prepare(`
  INSERT INTO catalog_products (
    seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
  ) VALUES (?, 'Steel Storage Box', 'Durable non-perishable storage box.', 'KITCHEN_UTENSILS', 12000, 5, 500, 'ACTIVE')
`).run(sellerId).lastInsertRowid);

function createSellerOrder(orderNumber, seller) {
  const orderId = Number(db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES (?, ?, ?, 'CASH', 12000, 0, 12000,
      'Receiver Name', '9450000099', 'Ward 5, Kasba', 'Kasba Ward 5', '854330')
  `).run(orderNumber, customerId, orderNumber).lastInsertRowid);
  const sellerOrderId = Number(db.prepare(`
    INSERT INTO seller_fulfilment_orders (catalog_order_id, seller_id, subtotal_paise)
    VALUES (?, ?, 12000)
  `).run(orderId, seller).lastInsertRowid);
  if (seller === sellerId) {
    db.prepare(`
      INSERT INTO catalog_order_items (
        catalog_order_id, seller_order_id, product_id, seller_id,
        product_name_snapshot, unit_price_paise, quantity, line_total_paise, weight_grams_snapshot
      ) VALUES (?, ?, ?, ?, 'Steel Storage Box', 12000, 1, 12000, 500)
    `).run(orderId, sellerOrderId, productId, sellerId);
  }
  return sellerOrderId;
}
const sellerOrderId = createSellerOrder("NRC-FULFIL-001", sellerId);
const unapprovedPickupOrderId = createSellerOrder("NRC-FULFIL-002", otherSellerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
function headers(userId, role, key) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(key ? { "Idempotency-Key": key } : {}),
  };
}
async function transition(orderId, userId, role, key, expectedStatus, status, note = "Seller action recorded") {
  return fetch(`${baseUrl}/api/v1/seller/orders/${orderId}/fulfilment`, {
    method: "PATCH",
    headers: headers(userId, role, key),
    body: JSON.stringify({ expectedStatus, status, note }),
  });
}

test("Seller fulfilment transitions are ownership-protected, idempotent and audited", async () => {
  const wrongOwner = await transition(sellerOrderId, otherSellerId, "SELLER", "wrong-owner-key-01",
    "AWAITING_CONFIRMATION", "ACCEPTED");
  assert.equal(wrongOwner.status, 404);

  const accepted = await transition(sellerOrderId, sellerId, "SELLER", "accept-order-key-01",
    "AWAITING_CONFIRMATION", "ACCEPTED", "Seller accepts this order");
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).status, "ACCEPTED");

  const replay = await transition(sellerOrderId, sellerId, "SELLER", "accept-order-key-01",
    "AWAITING_CONFIRMATION", "ACCEPTED", "Seller accepts this order");
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);

  const keyReuse = await transition(sellerOrderId, sellerId, "SELLER", "accept-order-key-01",
    "AWAITING_CONFIRMATION", "CANCELLED", "Seller cancels this order");
  assert.equal(keyReuse.status, 409);

  const packing = await transition(sellerOrderId, sellerId, "SELLER", "packing-order-key-01",
    "ACCEPTED", "PACKING", "Seller started careful packing");
  assert.equal(packing.status, 200);
  assert.equal((await packing.json()).status, "PACKING");

  const ready = await transition(sellerOrderId, sellerId, "SELLER", "ready-order-key-01",
    "PACKING", "READY_FOR_PICKUP", "Package checked and ready");
  assert.equal(ready.status, 200);
  const readyBody = await ready.json();
  assert.equal(readyBody.status, "READY_FOR_PICKUP");
  assert.equal(readyBody.parcelCreated, false);

  const stale = await transition(sellerOrderId, sellerId, "SELLER", "stale-order-key-01",
    "PACKING", "READY_FOR_PICKUP", "Retry stale state transition");
  assert.equal(stale.status, 409);

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM seller_fulfilment_events WHERE seller_order_id = ?").get(sellerOrderId).count, 3);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'SELLER_FULFILMENT_STATUS_CHANGED'").get().count, 3);
  assert.equal(db.prepare("SELECT status FROM seller_fulfilment_orders WHERE id = ?").get(sellerOrderId).status, "READY_FOR_PICKUP");
});

test("Seller cannot mark an order ready without an Owner-approved active pickup address", async () => {
  const accepted = await transition(unapprovedPickupOrderId, otherSellerId, "SELLER", "accept-order-key-02",
    "AWAITING_CONFIRMATION", "ACCEPTED", "Seller accepts this order");
  assert.equal(accepted.status, 200);
  const packing = await transition(unapprovedPickupOrderId, otherSellerId, "SELLER", "packing-order-key-02",
    "ACCEPTED", "PACKING", "Seller started careful packing");
  assert.equal(packing.status, 200);
  const ready = await transition(unapprovedPickupOrderId, otherSellerId, "SELLER", "ready-order-key-02",
    "PACKING", "READY_FOR_PICKUP", "Package checked and ready");
  assert.equal(ready.status, 422);
  assert.equal(db.prepare("SELECT status FROM seller_fulfilment_orders WHERE id = ?").get(unapprovedPickupOrderId).status, "PACKING");
});

test("Only Seller role can change fulfilment status and request validation is strict", async () => {
  const denied = await transition(sellerOrderId, customerId, "CUSTOMER", "customer-key-0001",
    "READY_FOR_PICKUP", "COMPLETED");
  assert.equal(denied.status, 403);
  const missingKey = await transition(sellerOrderId, sellerId, "SELLER", "",
    "READY_FOR_PICKUP", "COMPLETED");
  assert.equal(missingKey.status, 400);
  const invalidTransition = await transition(sellerOrderId, sellerId, "SELLER", "invalid-key-0001",
    "READY_FOR_PICKUP", "COMPLETED");
  assert.equal(invalidTransition.status, 409);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
