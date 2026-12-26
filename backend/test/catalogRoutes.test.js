import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-catalog-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "catalog.sqlite");
process.env.JWT_SECRET = "test-catalog-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role, active = 1) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, ?, ?)",
  ).run(name, phone, role, active).lastInsertRowid);
}
const ownerId = addUser("Catalog Owner", "9300000001", "OWNER");
const sellerId = addUser("Catalog Seller", "9300000002", "SELLER");
const otherSellerId = addUser("Other Seller", "9300000003", "SELLER");
const customerId = addUser("Catalog Customer", "9300000004", "CUSTOMER");
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Catalog Store', 'Ward 1 Kasba', 'Kasba, Purnia', 'APPROVED')",
).run(sellerId);
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Other Store', 'Ward 2 Kasba', 'Kasba, Purnia', 'APPROVED')",
).run(otherSellerId);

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
const product = {
  name: "Steel Kitchen Container",
  description: "Durable stainless steel storage container for daily kitchen use.",
  category: "KITCHEN_UTENSILS",
  sku: "KITCHEN-001",
  pricePaise: 49900,
  compareAtPricePaise: 59900,
  stockQuantity: 12,
  weightGrams: 450,
  imageUrls: ["https://images.example.com/container.jpg"],
};
let productSequence = 0;
async function createProduct(userId = sellerId, body = product) {
  const submitted = body === product
    ? { ...product, sku: `KITCHEN-${String(++productSequence).padStart(3, "0")}` }
    : body;
  return fetch(`${baseUrl}/api/v1/seller/products`, {
    method: "POST", headers: headers(userId, "SELLER"), body: JSON.stringify(submitted),
  });
}

test("approved Seller submits product as pending and it is hidden until Owner approval", async () => {
  const response = await createProduct();
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.product.status, "PENDING_REVIEW");
  assert.equal(body.product.pricePaise, 49900);

  const publicList = await fetch(`${baseUrl}/api/v1/catalog/products`);
  assert.equal((await publicList.json()).products.length, 0);

  const ownerList = await fetch(`${baseUrl}/api/v1/owner/catalog/pending`, {
    headers: headers(ownerId, "OWNER"),
  });
  const pending = await ownerList.json();
  assert.equal(ownerList.status, 200);
  assert.equal(pending.products.length, 1);
  assert.equal(pending.products[0].id, body.product.id);
});

test("Owner approval publishes only in-stock products to public catalog", async () => {
  const created = await createProduct();
  const productId = (await created.json()).product.id;
  const approved = await fetch(`${baseUrl}/api/v1/owner/catalog/${productId}/review`, {
    method: "PATCH",
    headers: headers(ownerId, "OWNER"),
    body: JSON.stringify({ decision: "APPROVE", note: "Product details checked." }),
  });
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).status, "ACTIVE");

  const publicList = await fetch(`${baseUrl}/api/v1/catalog/products?q=Steel&category=KITCHEN_UTENSILS`);
  const publicBody = await publicList.json();
  assert.equal(publicList.status, 200);
  assert.equal(publicBody.products.length, 1);
  assert.equal(publicBody.products[0].sellerName, "Catalog Store");
  assert.equal(publicBody.pagination.total, 1);

  db.prepare("UPDATE catalog_products SET stock_quantity = 0 WHERE id = ?").run(productId);
  const outOfStock = await fetch(`${baseUrl}/api/v1/catalog/products/${productId}`);
  assert.equal(outOfStock.status, 404);
});

test("Seller cannot publish products directly, edit another Seller product, or use non-HTTPS images", async () => {
  const invalidImage = await createProduct(sellerId, { ...product, imageUrls: ["http://unsafe.example.com/a.jpg"] });
  assert.equal(invalidImage.status, 400);

  const created = await createProduct();
  const productId = (await created.json()).product.id;
  const foreignEdit = await fetch(`${baseUrl}/api/v1/seller/products/${productId}`, {
    method: "PATCH", headers: headers(otherSellerId, "SELLER"), body: JSON.stringify(product),
  });
  assert.equal(foreignEdit.status, 404);

  const customerReview = await fetch(`${baseUrl}/api/v1/owner/catalog/${productId}/review`, {
    method: "PATCH", headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ decision: "APPROVE" }),
  });
  assert.equal(customerReview.status, 403);
});

test("inactive or unapproved Seller cannot submit a catalog product", async () => {
  const pendingSeller = addUser("Pending Seller", "9300000005", "SELLER");
  db.prepare(
    "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Pending Store', 'Kasba Ward 4', 'Kasba, Purnia', 'PENDING')",
  ).run(pendingSeller);
  const pendingResponse = await createProduct(pendingSeller);
  assert.equal(pendingResponse.status, 403);

  const inactiveSeller = addUser("Inactive Seller", "9300000006", "SELLER", 0);
  db.prepare(
    "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Inactive Store', 'Kasba Ward 5', 'Kasba, Purnia', 'APPROVED')",
  ).run(inactiveSeller);
  const inactiveResponse = await createProduct(inactiveSeller);
  assert.equal(inactiveResponse.status, 401);
});

test("invalid catalog pagination and product review decisions are rejected", async () => {
  const invalidList = await fetch(`${baseUrl}/api/v1/catalog/products?limit=0`);
  assert.equal(invalidList.status, 400);
  const created = await createProduct();
  const productId = (await created.json()).product.id;
  const invalidDecision = await fetch(`${baseUrl}/api/v1/owner/catalog/${productId}/review`, {
    method: "PATCH", headers: headers(ownerId, "OWNER"),
    body: JSON.stringify({ decision: "PUBLISH" }),
  });
  assert.equal(invalidDecision.status, 400);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
