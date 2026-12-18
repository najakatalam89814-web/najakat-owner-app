import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashPassword } from "../src/services/passwordService.js";

const dir = mkdtempSync(join(tmpdir(), "najakat-applicant-info-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(dir, "applicants.sqlite");
process.env.JWT_SECRET = "test-applicant-info-secret-at-least-32-characters";
const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare("INSERT INTO users (full_name, phone, role) VALUES ('Owner', '9100000081', 'OWNER')").run().lastInsertRowid);
const customerId = Number(db.prepare("INSERT INTO users (full_name, phone, role) VALUES ('Customer', '9100000082', 'CUSTOMER')").run().lastInsertRowid);
const sellerPassword = "Seller-Test-Password-123";
const sellerId = Number(db.prepare("INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES ('Pending Seller', '9100000083', ?, 'SELLER', 0)").run(await hashPassword(sellerPassword)).lastInsertRowid);
db.prepare("INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Home Seller', 'Kasba home address', 'KASBA', 'PENDING')").run(sellerId);
const deliveryPassword = "Delivery-Test-Password-123";
const deliveryId = Number(db.prepare("INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES ('Pending Delivery', '9100000084', ?, 'DELIVERY', 0)").run(await hashPassword(deliveryPassword)).lastInsertRowid);
db.prepare("INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'BIKE', 'BR-11-PENDING', 'Kasba', 'PENDING')").run(deliveryId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const token = (id, role) => jwt.sign({ role }, process.env.JWT_SECRET, { subject: String(id), issuer: "najakat-express", audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256" });
const ownerHeaders = { Authorization: `Bearer ${token(ownerId, "OWNER")}`, "Content-Type": "application/json" };

test("Owner requests Seller information; applicant can read it without activation", async () => {
  const request = await fetch(`${base}/api/v1/owner/sellers/${sellerId}/request-info`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ message: "Please provide full pickup address." }) });
  assert.equal(request.status, 200);
  const status = await fetch(`${base}/api/v1/auth/approval-status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "9100000083", password: sellerPassword }) });
  const body = await status.json();
  assert.equal(status.status, 200);
  assert.equal(body.approvalStatus, "PENDING");
  assert.equal(body.loginEnabled, false);
  assert.equal(body.requestedInformation, "Please provide full pickup address.");
});

test("Owner requests Delivery information; applicant can read it", async () => {
  const request = await fetch(`${base}/api/v1/owner/delivery-partners/${deliveryId}/request-info`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ message: "Please provide correct vehicle details." }) });
  assert.equal(request.status, 200);
  const status = await fetch(`${base}/api/v1/auth/approval-status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "9100000084", password: deliveryPassword }) });
  const body = await status.json();
  assert.equal(status.status, 200);
  assert.equal(body.role, "DELIVERY");
  assert.equal(body.loginEnabled, false);
  assert.equal(body.requestedInformation, "Please provide correct vehicle details.");
});

test("incorrect password and non-Owner requests are rejected", async () => {
  const wrong = await fetch(`${base}/api/v1/auth/approval-status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "9100000083", password: "Wrong-Password-123" }) });
  assert.equal(wrong.status, 401);
  const forbidden = await fetch(`${base}/api/v1/owner/sellers/${sellerId}/request-info`, { method: "POST", headers: { Authorization: `Bearer ${token(customerId, "CUSTOMER")}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: "Please send more details." }) });
  assert.equal(forbidden.status, 403);
});

test("approved applicants cannot receive pending-only requests and status response stays minimal", async () => {
  db.prepare("UPDATE seller_profiles SET approval_status = 'APPROVED' WHERE user_id = ?").run(sellerId);
  db.prepare("UPDATE users SET is_active = 1 WHERE id = ?").run(sellerId);

  const request = await fetch(`${base}/api/v1/owner/sellers/${sellerId}/request-info`, {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({ message: "Please provide another document." }),
  });
  assert.equal(request.status, 409);

  const status = await fetch(`${base}/api/v1/auth/approval-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9100000083", password: sellerPassword }),
  });
  const body = await status.json();
  assert.equal(status.status, 200);
  assert.equal(body.approvalStatus, "APPROVED");
  assert.equal(body.loginEnabled, true);
  assert.equal(Object.hasOwn(body, "passwordHash"), false);
  assert.equal(Object.hasOwn(body, "phone"), false);
});
 
test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(dir, { recursive: true, force: true });
});
