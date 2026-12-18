import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-onboarding-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "onboarding.sqlite");
process.env.JWT_SECRET = "test-onboarding-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { hashPassword } = await import("../src/services/passwordService.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerPassword = await hashPassword("OwnerTestPassword123");
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role) VALUES ('Onboarding Owner', '9110000199', ?, 'OWNER')",
).run(ownerPassword).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const ownerToken = jwt.sign({ role: "OWNER" }, process.env.JWT_SECRET, {
  subject: String(ownerId), issuer: "najakat-express",
  audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
});
const ownerHeaders = { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" };

async function post(path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
async function login(phone, password) {
  return post("/api/v1/auth/login", { phone, password });
}

test("Seller and Delivery registration reject areas outside the four-area launch", async () => {
  const sellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Outside Seller", phone: "9110000191", password: "SellerPass123",
    businessName: "Outside Store", pickupAddress: "Ward 1, Bhagalpur, Bihar",
    serviceArea: "BHAGALPUR",
  });
  assert.equal(sellerResponse.status, 400);

  const deliveryResponse = await post("/api/v1/auth/register-delivery", {
    fullName: "Outside Partner", phone: "9110000192", password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER", serviceArea: "BHAGALPUR",
  });
  assert.equal(deliveryResponse.status, 400);

  const outsideLaunchSellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Out of Launch Seller", phone: "9110000193", password: "SellerPass123",
    businessName: "Out of Launch Store", pickupAddress: "Ward 1, Baisa, Purnia, Bihar",
    serviceArea: "BAISA",
  });
  assert.equal(outsideLaunchSellerResponse.status, 400);
});

test("Seller and Delivery registrations stay inactive until Owner approval", async () => {
  const sellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Home Seller", phone: "9110000101", password: "SellerPass123",
    businessName: "Home Parcel Store", pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
    serviceArea: "KASBA",
  });
  assert.equal(sellerResponse.status, 201);
  const seller = await sellerResponse.json();
  assert.equal(seller.approvalStatus, "PENDING");
  assert.equal(seller.loginEnabled, false);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 0);
  assert.equal((await login("9110000101", "SellerPass123")).status, 401);

  const deliveryResponse = await post("/api/v1/auth/register-delivery", {
    fullName: "Delivery Partner", phone: "9110000102", password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER", vehicleNumber: "BR11AB1234", serviceArea: "AMOUR",
  });
  assert.equal(deliveryResponse.status, 201);
  const delivery = await deliveryResponse.json();
  assert.equal(delivery.approvalStatus, "PENDING");
  assert.equal((await login("9110000102", "DeliveryPass123")).status, 401);

  const sellerApproval = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(sellerApproval.status, 200);
  const sellerLogin = await login("9110000101", "SellerPass123");
  assert.equal(sellerLogin.status, 200);
  assert.equal((await sellerLogin.json()).user.role, "SELLER");

  const deliveryApproval = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${delivery.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(deliveryApproval.status, 200);
  assert.equal((await login("9110000102", "DeliveryPass123")).status, 200);

  const suspend = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "SUSPENDED" }),
  });
  assert.equal(suspend.status, 200);
  assert.equal((await login("9110000101", "SellerPass123")).status, 401);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
