import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-auth-login-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "auth-login.sqlite");
process.env.JWT_SECRET = "test-auth-login-secret-with-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { hashPassword } = await import("../src/services/passwordService.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const password = "CorrectPassword123";
const passwordHash = await hashPassword(password);
db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES (?, ?, ?, 'CUSTOMER', 1)",
).run("Active Customer", "9120000101", passwordHash);
db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES (?, ?, ?, 'SELLER', 0)",
).run("Pending Seller", "9120000102", passwordHash);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function login(phone, suppliedPassword = password) {
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password: suppliedPassword }),
  });
  return { status: response.status, body: await response.json() };
}

test("active customer can log in with the correct password", async () => {
  const result = await login("9120000101");
  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.user.phone, "9120000101");
  assert.equal(typeof result.body.accessToken, "string");
});

test("unknown, inactive, and wrong-password logins return the same safe response", async () => {
  const wrongPassword = await login("9120000101", "IncorrectPassword123");
  const unknownAccount = await login("9120000199");
  const inactiveAccount = await login("9120000102");

  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(unknownAccount, wrongPassword);
  assert.deepEqual(inactiveAccount, wrongPassword);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});

async function postJson(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test("legacy customer registration remains unverified until OTP cutover", async () => {
  const result = await postJson("/api/v1/auth/register", {
    fullName: "New Customer",
    phone: "9120000103",
    password: "CustomerPass123",
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.success, true);
  assert.equal(result.body.user.role, "CUSTOMER");
  assert.equal(result.body.user.isActive, true);
  assert.equal(typeof result.body.accessToken, "string");
  const verification = db.prepare("SELECT phone_verified_at FROM users WHERE phone = ?").get("9120000103");
  assert.equal(verification.phone_verified_at, null);

  // This is the known legacy bypass: until the OTP cutover is complete,
  // the old customer endpoint still issues a token and login accepts the
  // unverified phone. Keep this explicit so it cannot be mistaken for OTP security.
  const legacyLogin = await login("9120000103", "CustomerPass123");
  assert.equal(legacyLogin.status, 200);
  assert.equal(legacyLogin.body.success, true);
  assert.equal(legacyLogin.body.user.phone, "9120000103");
  assert.equal(
    db.prepare("SELECT phone_verified_at FROM users WHERE phone = ?").get("9120000103").phone_verified_at,
    null,
  );
});

test("seller registration stays pending and cannot log in before Owner approval", async () => {
  const result = await postJson("/api/v1/auth/register-seller", {
    fullName: "Pending Seller",
    phone: "9120000104",
    password: "SellerPass123",
    businessName: "Test Store",
    pickupAddress: "Main market, Purnia, Bihar",
    serviceArea: "Kasba, Purnia",
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.role, "SELLER");
  assert.equal(result.body.approvalStatus, "PENDING");
  assert.equal(result.body.loginEnabled, false);
  const verification = db.prepare("SELECT phone_verified_at FROM users WHERE phone = ?").get("9120000104");
  assert.equal(verification.phone_verified_at, null);
});

test("delivery registration saves the API service-area value and stays pending", async () => {
  const result = await postJson("/api/v1/auth/register-delivery", {
    fullName: "Pending Delivery",
    phone: "9120000105",
    password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER",
    vehicleNumber: "BR11AB1234",
    serviceArea: "Jalalgarh, Purnia",
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.role, "DELIVERY");
  assert.equal(result.body.approvalStatus, "PENDING");
  assert.equal(result.body.loginEnabled, false);
  const saved = db.prepare(
    "SELECT service_area FROM delivery_profiles WHERE user_id = ?",
  ).get(result.body.userId);
  assert.equal(saved.service_area, "Jalalgarh, Purnia");
  const inactiveUser = db.prepare(
    "SELECT is_active FROM users WHERE id = ?",
  ).get(result.body.userId);
  assert.equal(inactiveUser.is_active, 0);
  const verification = db.prepare("SELECT phone_verified_at FROM users WHERE phone = ?").get("9120000105");
  assert.equal(verification.phone_verified_at, null);
});

test("registration rejects invalid Indian mobile numbers and unsupported service areas", async () => {
  const invalidPhone = await postJson("/api/v1/auth/register", {
    fullName: "Invalid Phone",
    phone: "12345",
    password: "CustomerPass123",
  });
  assert.equal(invalidPhone.status, 400);

  const invalidArea = await postJson("/api/v1/auth/register-delivery", {
    fullName: "Invalid Area",
    phone: "9120000106",
    password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER",
    serviceArea: "Outside Purnia",
  });
  assert.equal(invalidArea.status, 400);
});

