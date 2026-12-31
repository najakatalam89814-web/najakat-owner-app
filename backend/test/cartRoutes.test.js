import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-cart-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "cart.sqlite");
process.env.JWT_SECRET = "test-cart-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}
const ownerId = addUser("Cart Owner", "9400000001", "OWNER");
const sellerId = addUser("Cart Seller", "9400000002", "SELLER");
const customerId = addUser("Cart Customer", "9400000003", "CUSTOMER");
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Cart Store', 'Kasba Ward 1', 'Kasba, Purnia', 'APPROVED')",
).run(sellerId);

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

async function createApprovedProduct(stockQuantity = 8) {
  const submitted = await fetch(`${baseUrl}/api/v1/seller/products`, {
    method: "POST",
    headers: headers(sellerId, "SELLER"),
    body: JSON.stringify({
      name: "Steel Storage Box",
      description: "A durable steel storage box for home and kitchen use.",
      category: "KITCHEN_UTENSILS",
      sku: `CART-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      pricePaise: 12500,
      stockQuantity,
      weightGrams: 350,
      imageUrls: [],
    }),
  });
  assert.equal(submitted.status, 201);
  const productId = (await submitted.json()).product.id;
  const approval = await fetch(`${baseUrl}/api/v1/owner/catalog/${productId}/review`, {
    method: "PATCH",
    headers: headers(ownerId, "OWNER"),
    body: JSON.stringify({ decision: "APPROVE", note: "Checked for cart test." }),
  });
  assert.equal(approval.status, 200);
  return productId;
}

test("Customer can add, read, change quantity and remove their own cart item", async () => {
  const productId = await createApprovedProduct();
  const added = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 2 }),
  });
  const addedBody = await added.json();
  assert.equal(added.status, 200);
  assert.equal(addedBody.cart.itemCount, 2);
  assert.equal(addedBody.cart.subtotalPaise, 25000);
  assert.equal(addedBody.cart.items[0].available, true);

  const addedAgain = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 1 }),
  });
  const addedAgainBody = await addedAgain.json();
  assert.equal(addedAgain.status, 200);
  assert.equal(addedAgainBody.cart.itemCount, 3);
  assert.equal(addedAgainBody.cart.subtotalPaise, 37500);

  const read = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal((await read.json()).cart.items.length, 1);

  const changed = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "PATCH",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ quantity: 4 }),
  });
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).cart.subtotalPaise, 50000);

  const removed = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "DELETE",
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).cart.itemCount, 0);
  const removalAudit = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND action = 'CUSTOMER_CART_ITEM_REMOVED' AND entity_type = 'CUSTOMER_CART' AND entity_id = ?",
  ).get(customerId, String(productId));
  assert.equal(removalAudit.count, 1);

  const removeAgain = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "DELETE",
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(removeAgain.status, 404);
  const unchangedAudit = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND action = 'CUSTOMER_CART_ITEM_REMOVED' AND entity_type = 'CUSTOMER_CART' AND entity_id = ?",
  ).get(customerId, String(productId));
  assert.equal(unchangedAudit.count, 1);
});

test("Cart rejects unavailable products, invalid quantities and quantities above stock", async () => {
  const productId = await createApprovedProduct(3);
  const tooMany = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 4 }),
  });
  assert.equal(tooMany.status, 409);
  assert.equal((await tooMany.json()).availableStock, 3);

  const added = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 2 }),
  });
  assert.equal(added.status, 200);
  // A Seller stock reduction must be respected by the next quantity update.
  db.prepare("UPDATE catalog_products SET stock_quantity = 1 WHERE id = ?").run(productId);
  const overStockUpdate = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "PATCH",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ quantity: 2 }),
  });
  assert.equal(overStockUpdate.status, 409);
  assert.equal((await overStockUpdate.json()).availableStock, 1);
  const retained = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  const retainedBody = await retained.json();
  assert.equal(retainedBody.cart.items[0].quantity, 2);
  assert.equal(retainedBody.cart.items[0].quantityAvailable, false);

  const invalid = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 0 }),
  });
  assert.equal(invalid.status, 400);

  db.prepare("UPDATE catalog_products SET status = 'REJECTED' WHERE id = ?").run(productId);
  const unavailable = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 1 }),
  });
  assert.equal(unavailable.status, 404);
});

test("Cart endpoints require an authenticated Customer and do not expose another account cart", async () => {
  const productId = await createApprovedProduct();
  const noAuth = await fetch(`${baseUrl}/api/v1/customer/cart`);
  assert.equal(noAuth.status, 401);

  const wrongRole = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(sellerId, "SELLER"),
  });
  assert.equal(wrongRole.status, 403);

  await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 2 }),
  });
  const otherCustomerId = addUser("Other Customer", "9400000004", "CUSTOMER");
  const otherCart = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(otherCustomerId, "CUSTOMER"),
  });
  assert.equal((await otherCart.json()).cart.itemCount, 0);

  // A second Customer must not mutate or remove the first Customer's cart line.
  const crossCustomerUpdate = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "PATCH",
    headers: headers(otherCustomerId, "CUSTOMER"),
    body: JSON.stringify({ quantity: 1 }),
  });
  assert.equal(crossCustomerUpdate.status, 404);

  const crossCustomerDelete = await fetch(`${baseUrl}/api/v1/customer/cart/items/${productId}`, {
    method: "DELETE",
    headers: headers(otherCustomerId, "CUSTOMER"),
  });
  assert.equal(crossCustomerDelete.status, 404);

  const originalCustomerCart = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  const originalCartBody = await originalCustomerCart.json();
  const protectedLine = originalCartBody.cart.items.find((item) => item.productId === productId);
  assert.ok(protectedLine, "original Customer's cart line must remain present");
  assert.equal(protectedLine.quantity, 2);

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND entity_type = 'CUSTOMER_CART' AND entity_id = ?",
  ).get(customerId, String(productId)).count;
  assert.equal(auditCount, 1);
});

test("Cart re-reads the latest Seller price and hides items when Seller is inactive", async () => {
  const cartPriceCustomerId = addUser("Cart Price Customer", "9400000005", "CUSTOMER");
  const productId = await createApprovedProduct();
  const add = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(cartPriceCustomerId, "CUSTOMER"),
    body: JSON.stringify({ productId, quantity: 2 }),
  });
  assert.equal(add.status, 200);
  assert.equal((await add.json()).cart.subtotalPaise, 25000);

  // Cart totals must never rely on a price cached when the item was added.
  db.prepare("UPDATE catalog_products SET price_paise = 15000 WHERE id = ?").run(productId);
  const repriced = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(cartPriceCustomerId, "CUSTOMER"),
  });
  assert.equal(repriced.status, 200);
  const repricedCart = (await repriced.json()).cart;
  assert.equal(repricedCart.items[0].unitPricePaise, 15000);
  assert.equal(repricedCart.items[0].lineTotalPaise, 30000);
  assert.equal(repricedCart.subtotalPaise, 30000);

  // An inactive Seller must not leave a purchasable-looking cart line.
  db.prepare("UPDATE users SET is_active = 0 WHERE id = ?").run(sellerId);
  const inactive = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(cartPriceCustomerId, "CUSTOMER"),
  });
  assert.equal(inactive.status, 200);
  const inactiveCart = (await inactive.json()).cart;
  assert.equal(inactiveCart.items[0].available, false);
  assert.equal(inactiveCart.subtotalPaise, 0);
  assert.equal(inactiveCart.hasUnavailableItems, true);
});

test("Customer can clear their entire cart without affecting another Customer and every removed line is audited", async () => {
  // A preceding test deliberately deactivates the shared fixture Seller.
  db.prepare("UPDATE users SET is_active = 1 WHERE id = ?").run(sellerId);
  db.prepare("UPDATE seller_profiles SET approval_status = 'APPROVED' WHERE user_id = ?").run(sellerId);
  const clearCustomerId = addUser("Clear Cart Customer", "9400000007", "CUSTOMER");
  const firstProductId = await createApprovedProduct();
  const secondProductId = await createApprovedProduct();
  const otherCustomerId = addUser("Clear Cart Other Customer", "9400000006", "CUSTOMER");

  for (const productId of [firstProductId, secondProductId]) {
    const added = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
      method: "POST",
      headers: headers(clearCustomerId, "CUSTOMER"),
      body: JSON.stringify({ productId, quantity: 1 }),
    });
    assert.equal(added.status, 200);
  }
  const otherAdded = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "POST",
    headers: headers(otherCustomerId, "CUSTOMER"),
    body: JSON.stringify({ productId: firstProductId, quantity: 2 }),
  });
  assert.equal(otherAdded.status, 200);

  const cleared = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "DELETE",
    headers: headers(clearCustomerId, "CUSTOMER"),
  });
  assert.equal(cleared.status, 200);
  const body = await cleared.json();
  assert.equal(body.removedCount, 2);
  assert.equal(body.cart.itemCount, 0);
  assert.equal(body.cart.items.length, 0);

  const otherCart = await fetch(`${baseUrl}/api/v1/customer/cart`, {
    headers: headers(otherCustomerId, "CUSTOMER"),
  });
  assert.equal((await otherCart.json()).cart.itemCount, 2);

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND action = 'CUSTOMER_CART_ITEM_REMOVED' AND entity_type = 'CUSTOMER_CART'",
  ).get(clearCustomerId).count;
  assert.equal(auditCount, 2);

  const clearAgain = await fetch(`${baseUrl}/api/v1/customer/cart/items`, {
    method: "DELETE",
    headers: headers(clearCustomerId, "CUSTOMER"),
  });
  assert.equal(clearAgain.status, 200);
  assert.equal((await clearAgain.json()).removedCount, 0);

  const noAuth = await fetch(`${baseUrl}/api/v1/customer/cart/items`, { method: "DELETE" });
  assert.equal(noAuth.status, 401);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
