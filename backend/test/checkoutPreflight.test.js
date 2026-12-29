import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-preflight-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "preflight.sqlite");
process.env.JWT_SECRET = "test-preflight-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}
const ownerId = addUser("Preflight Owner", "9420000001", "OWNER");
const customerId = addUser("Preflight Customer", "9420000002", "CUSTOMER");
const sellerId = addUser("Preflight Seller", "9420000003", "SELLER");
db.prepare(`
  INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status)
  VALUES (?, 'Preflight Store', 'Main Road, Kasba', 'Kasba, Purnia', 'APPROVED')
`).run(sellerId);

const supportedProductId = Number(db.prepare(`
  INSERT INTO catalog_products (
    seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
  ) VALUES (?, 'Steel Bottle', 'Durable steel bottle for everyday use.', 'KITCHEN_UTENSILS', 25000, 8, 400, 'ACTIVE')
`).run(sellerId).lastInsertRowid);
const unsupportedProductId = Number(db.prepare(`
  INSERT INTO catalog_products (
    seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
  ) VALUES (?, 'Cotton Shirt', 'Cotton shirt product description.', 'CLOTHING', 50000, 4, 250, 'ACTIVE')
`).run(sellerId).lastInsertRowid);
const lowStockProductId = Number(db.prepare(`
  INSERT INTO catalog_products (
    seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
  ) VALUES (?, 'Spice Jar', 'Sealed spice jar for parcel tests.', 'SPICES', 9000, 1, 150, 'ACTIVE')
`).run(sellerId).lastInsertRowid);

db.prepare(`
  INSERT INTO customer_cart_items (customer_id, product_id, quantity)
  VALUES (?, ?, 2), (?, ?, 1), (?, ?, 2)
`).run(customerId, supportedProductId, customerId, unsupportedProductId, customerId, lowStockProductId);

db.prepare(`
  INSERT INTO serviceable_localities (
    locality_name, block_name, post_office_name, pincode,
    verification_source, verified_at, status, approved_by, approved_at, created_by
  ) VALUES ('Kasba Ward 1', 'Kasba', 'Kasba S.O', '854330',
    'TEST_VERIFIED', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)
`).run(ownerId, ownerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function headers(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}
const destination = {
  deliveryLocality: "Kasba Ward 1",
  deliveryBlock: "Kasba",
  deliveryPostOffice: "Kasba S.O",
  deliveryPincode: "854330",
};

test("checkout preflight is read-only and never says Place Order is ready", async () => {
  const beforeCart = db.prepare(
    "SELECT product_id, quantity FROM customer_cart_items WHERE customer_id = ? ORDER BY product_id",
  ).all(customerId);
  const beforeStock = db.prepare(
    "SELECT id, stock_quantity FROM catalog_products ORDER BY id",
  ).all();

  const response = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(customerId, "CUSTOMER"), body: JSON.stringify(destination),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.preflightOnly, true);
  assert.equal(body.canPlaceOrder, false);
  assert.equal(body.destination.verified, true);
  assert.equal(body.deliveryFeePaise, null);
  assert.equal(body.totalPaise, null);
  assert.equal(body.items.length, 3);
  assert.ok(body.items.some((item) => item.productId === lowStockProductId &&
    item.blockers.includes("INSUFFICIENT_STOCK")));
  assert.ok(body.blockers.some((item) => item.code === "SHIPPING_QUOTE_NOT_AVAILABLE"));
  assert.ok(body.blockers.some((item) => item.code === "SELLER_PICKUP_DETAILS_NOT_VERIFIED"));
  assert.equal(body.sellers.length, 1);
  assert.equal(body.sellers[0].sellerId, sellerId);
  assert.equal(body.sellers[0].pickupAddressOnFile, true);
  assert.equal(body.sellers[0].approved, true);
  assert.equal(body.sellers[0].exactPickupLocalityVerified, false);
  assert.ok(body.sellers[0].blockers.includes("SELLER_PICKUP_LOCALITY_NOT_VERIFIED"));
  assert.ok(body.blockers.some((item) => item.code === "UNSUPPORTED_PRODUCT_CATEGORY"));

  const afterCart = db.prepare(
    "SELECT product_id, quantity FROM customer_cart_items WHERE customer_id = ? ORDER BY product_id",
  ).all(customerId);
  const afterStock = db.prepare(
    "SELECT id, stock_quantity FROM catalog_products ORDER BY id",
  ).all();
  assert.deepEqual(afterCart, beforeCart);
  assert.deepEqual(afterStock, beforeStock);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM catalog_orders").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM catalog_inventory_reservations").get().count, 0);
});


test("preflight recognizes only a current Owner-approved Seller pickup locality", async () => {
  const locality = db.prepare(`
    SELECT id FROM serviceable_localities
    WHERE locality_name = 'Kasba Ward 1' AND block_name = 'Kasba'
      AND post_office_name = 'Kasba S.O' AND pincode = '854330' AND status = 'ACTIVE'
  `).get();
  const pickupId = Number(db.prepare(`
    INSERT INTO seller_pickup_locations
      (seller_id, serviceable_locality_id, address_line, status, is_current, reviewed_by, reviewed_at, review_note)
    VALUES (?, ?, 'Shop 4, Main Road, Kasba', 'APPROVED', 1, ?, datetime('now'), 'Physical address reviewed')
  `).run(sellerId, locality.id, ownerId).lastInsertRowid);

  const response = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(customerId, "CUSTOMER"), body: JSON.stringify(destination),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.sellers[0].exactPickupLocalityVerified, true);
  assert.equal(Object.hasOwn(body.sellers[0], "pickupAddress"), false);
  assert.equal(Object.hasOwn(body.sellers[0], "pickupLocality"), false);
  assert.equal(Object.hasOwn(body.sellers[0], "pickupBlock"), false);
  assert.equal(Object.hasOwn(body.sellers[0], "pickupPostOffice"), false);
  assert.equal(Object.hasOwn(body.sellers[0], "pickupPincode"), false);
  assert.deepEqual(body.sellers[0].blockers, []);
  assert.equal(body.blockers.some((item) => item.code === "SELLER_PICKUP_DETAILS_NOT_VERIFIED"), false);
  assert.equal(body.blockers.some((item) => item.code === "SHIPPING_QUOTE_NOT_AVAILABLE"), true);
  assert.equal(body.canPlaceOrder, false);

  db.prepare("UPDATE seller_pickup_locations SET status = 'REJECTED', reviewed_by = ?, reviewed_at = datetime('now'), review_note = 'Recheck required' WHERE id = ?").run(ownerId, pickupId);
  const rejected = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(customerId, "CUSTOMER"), body: JSON.stringify(destination),
  });
  const rejectedBody = await rejected.json();
  assert.equal(rejectedBody.sellers[0].exactPickupLocalityVerified, false);
  assert.ok(rejectedBody.sellers[0].blockers.includes("SELLER_PICKUP_LOCALITY_NOT_VERIFIED"));
});

test("preflight rejects a delivery locality not in the active verified list", async () => {
  const response = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ ...destination, deliveryPincode: "854301" }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.destination.verified, false);
  assert.ok(body.blockers.some((item) => item.code === "DELIVERY_LOCALITY_NOT_VERIFIED"));
});

test("preflight validates address fields and restricts access to Customers", async () => {
  const invalid = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ ...destination, deliveryPincode: "123" }),
  });
  assert.equal(invalid.status, 400);

  const wrongRole = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: headers(sellerId, "SELLER"), body: JSON.stringify(destination),
  });
  assert.equal(wrongRole.status, 403);
});

test("preflight requires authentication", async () => {
  const response = await fetch(`${baseUrl}/api/v1/customer/checkout/preflight`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(destination),
  });
  assert.equal(response.status, 401);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
