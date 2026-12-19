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

test("Seller and Delivery registration reject areas outside Purnia district and accept newly added blocks", async () => {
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

  const blocks = ["AMOUR", "BAISA", "BAISI", "BANMANKHI", "BARHARA", "BHAWANIPUR", "DAGARUA", "DHAMDAHA", "JALALGARH", "KASBA", "KRITYANAND_NAGAR", "PURNIA_EAST", "RUPAULI", "SRINAGAR"];
  for (const [index, serviceArea] of blocks.entries()) {
    const suffix = String(index).padStart(2, "0");
    const sellerAccepted = await post("/api/v1/auth/register-seller", {
      fullName: "District Seller", phone: `91200001${suffix}`, password: "SellerPass123",
      businessName: "District Home Store", pickupAddress: `Ward 1, ${serviceArea}, Purnia, Bihar`,
      serviceArea,
    });
    assert.equal(sellerAccepted.status, 201, `Seller registration should accept ${serviceArea}`);

    const deliveryAccepted = await post("/api/v1/auth/register-delivery", {
      fullName: "District Delivery", phone: `91200002${suffix}`, password: "DeliveryPass123",
      vehicleType: "TWO_WHEELER", serviceArea,
    });
    assert.equal(deliveryAccepted.status, 201, `Delivery registration should accept ${serviceArea}`);
  }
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


test("Seller pickup address changes pause access until Owner re-approves the new address", async () => {
  const sellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Pickup Change Seller", phone: "9110000181", password: "SellerPass123",
    businessName: "Pickup Change Store", pickupAddress: "Ward 2, Kasba, Purnia, Bihar",
    serviceArea: "KASBA",
  });
  assert.equal(sellerResponse.status, 201);
  const seller = await sellerResponse.json();
  const approval = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(approval.status, 200);

  const sellerToken = jwt.sign({ role: "SELLER" }, process.env.JWT_SECRET, {
    subject: String(seller.userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
  const sellerHeaders = { Authorization: `Bearer ${sellerToken}`, "Content-Type": "application/json" };
  const profile = await fetch(`${baseUrl}/api/v1/auth/seller/profile`, { headers: sellerHeaders });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).profile.pickupAddress, "Ward 2, Kasba, Purnia, Bihar");

  const changed = await fetch(`${baseUrl}/api/v1/auth/seller/pickup-address`, {
    method: "PATCH", headers: sellerHeaders,
    body: JSON.stringify({ pickupAddress: "House 8, Main Road, Kasba, Purnia, Bihar" }),
  });
  assert.equal(changed.status, 200);
  const changedBody = await changed.json();
  assert.equal(changedBody.approvalStatus, "PENDING");
  assert.equal(changedBody.loginEnabled, false);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 0);
  assert.equal(db.prepare("SELECT approval_status FROM seller_profiles WHERE user_id = ?").get(seller.userId).approval_status, "PENDING");
  assert.equal((await login("9110000181", "SellerPass123")).status, 401);

  const ownerReapproval = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(ownerReapproval.status, 200);
  assert.equal((await login("9110000181", "SellerPass123")).status, 200);

  const audit = db.prepare(
    "SELECT action FROM audit_logs WHERE entity_type = 'SELLER' AND entity_id = ? AND action = 'SELLER_PICKUP_ADDRESS_CHANGED'",
  ).get(String(seller.userId));
  assert.ok(audit);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
