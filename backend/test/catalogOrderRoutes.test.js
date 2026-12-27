import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-orders-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "orders.sqlite");
process.env.JWT_SECRET = "test-orders-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}
const customerId = addUser("Orders Customer", "9410000001", "CUSTOMER");
const sellerOneId = addUser("Seller One", "9410000002", "SELLER");
const sellerTwoId = addUser("Seller Two", "9410000003", "SELLER");
const otherCustomerId = addUser("Other Customer", "9410000004", "CUSTOMER");

for (const [sellerId, businessName] of [[sellerOneId, "First Store"], [sellerTwoId, "Second Store"]]) {
  db.prepare(`
    INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status)
    VALUES (?, ?, 'Kasba, Purnia', 'Kasba', 'APPROVED')
  `).run(sellerId, businessName);
}

function addProduct(sellerId, name, price) {
  return Number(db.prepare(`
    INSERT INTO catalog_products (
      seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
    ) VALUES (?, ?, 'A durable parcel-safe item for order history tests.', 'KITCHEN_UTENSILS', ?, 5, 300, 'ACTIVE')
  `).run(sellerId, name, price).lastInsertRowid);
}
const productOneId = addProduct(sellerOneId, "Steel Box One", 10000);
const productTwoId = addProduct(sellerTwoId, "Steel Box Two", 20000);

const orderId = Number(db.prepare(`
  INSERT INTO catalog_orders (
    order_number, customer_id, idempotency_key, payment_method,
    subtotal_paise, delivery_fee_paise, total_paise,
    receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
  ) VALUES ('NRC-TEST-ORDERS-01', ?, 'order-history-test-01', 'CASH',
    30000, 5000, 35000, 'Receiver Name', '9410000099',
    'Ward 1, Kasba', 'Kasba', '854304')
`).run(customerId).lastInsertRowid);

const sellerOrderOneId = Number(db.prepare(`
  INSERT INTO seller_fulfilment_orders (catalog_order_id, seller_id, subtotal_paise)
  VALUES (?, ?, 10000)
`).run(orderId, sellerOneId).lastInsertRowid);
const sellerOrderTwoId = Number(db.prepare(`
  INSERT INTO seller_fulfilment_orders (catalog_order_id, seller_id, subtotal_paise)
  VALUES (?, ?, 20000)
`).run(orderId, sellerTwoId).lastInsertRowid);

for (const [sellerOrderId, sellerId, productId, name, price] of [
  [sellerOrderOneId, sellerOneId, productOneId, "Steel Box One", 10000],
  [sellerOrderTwoId, sellerTwoId, productTwoId, "Steel Box Two", 20000],
]) {
  db.prepare(`
    INSERT INTO catalog_order_items (
      catalog_order_id, seller_order_id, product_id, seller_id,
      product_name_snapshot, unit_price_paise, quantity, line_total_paise, weight_grams_snapshot
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 300)
  `).run(orderId, sellerOrderId, productId, sellerId, name, price, price);
}

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function headers(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

test("Customer order history shows all their Seller fulfilments and immutable totals", async () => {
  const response = await fetch(`${baseUrl}/api/v1/customer/orders`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pagination.total, 1);
  assert.equal(body.orders[0].orderNumber, "NRC-TEST-ORDERS-01");
  assert.equal(body.orders[0].totalPaise, 35000);
  assert.equal(body.orders[0].sellerOrders.length, 2);
  assert.deepEqual(body.orders[0].sellerOrders.map((item) => item.items[0].productName), [
    "Steel Box One", "Steel Box Two",
  ]);
});

test("Customer cannot read another Customer order", async () => {
  const response = await fetch(`${baseUrl}/api/v1/customer/orders/${orderId}`, {
    headers: headers(otherCustomerId, "CUSTOMER"),
  });
  assert.equal(response.status, 404);
});

test("Seller sees only their own fulfilment order and its item lines", async () => {
  const response = await fetch(`${baseUrl}/api/v1/seller/orders`, {
    headers: headers(sellerOneId, "SELLER"),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pagination.total, 1);
  assert.equal(body.orders.length, 1);
  assert.equal(body.orders[0].subtotalPaise, 10000);
  assert.equal(body.orders[0].items.length, 1);
  assert.equal(body.orders[0].items[0].productName, "Steel Box One");
  assert.equal(body.orders[0].customer.phone, "9410000099");
});

test("Seller cannot read another Seller fulfilment order", async () => {
  const response = await fetch(`${baseUrl}/api/v1/seller/orders/${sellerOrderTwoId}`, {
    headers: headers(sellerOneId, "SELLER"),
  });
  assert.equal(response.status, 404);
});

test("Order history APIs enforce roles and authentication", async () => {
  const noAuth = await fetch(`${baseUrl}/api/v1/customer/orders`);
  assert.equal(noAuth.status, 401);
  const wrongRole = await fetch(`${baseUrl}/api/v1/seller/orders`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(wrongRole.status, 403);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
