import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { hashPassword } from "../src/services/passwordService.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-operations-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "operations.sqlite");
process.env.JWT_SECRET = "test-owner-operations-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Operations Owner', '9100000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Operations Customer', '9100000002', 'CUSTOMER')",
).run().lastInsertRowid);

const pendingSellerPassword = "Seller-Test-Password-123";
const pendingSellerPasswordHash = await hashPassword(pendingSellerPassword);
const pendingSellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES ('Pending Seller', '9100000006', ?, 'SELLER', 0)",
).run(pendingSellerPasswordHash).lastInsertRowid);
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Pending Home Seller', 'Kasba home address', 'KASBA', 'PENDING')",
).run(pendingSellerId);

const approvedPartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Approved Partner', '9100000003', 'DELIVERY')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'BIKE', 'BR-11-TEST', 'Kasba', 'APPROVED')",
).run(approvedPartnerId);

const pendingPartnerPassword = "Delivery-Test-Password-123";
const pendingPartnerPasswordHash = await hashPassword(pendingPartnerPassword);
const pendingPartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES ('Pending Partner', '9100000004', ?, 'DELIVERY', 0)",
).run(pendingPartnerPasswordHash).lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'BIKE', 'BR-11-PENDING', 'Kasba', 'PENDING')",
).run(pendingPartnerId);

const inactivePartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Inactive Partner', '9100000005', 'DELIVERY', 0)",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'BIKE', 'BR-11-INACTIVE', 'Kasba', 'APPROVED')",
).run(inactivePartnerId);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id,
    sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg,
    quoted_amount_paise, final_amount_paise, payment_method,
    payment_status, status
  ) VALUES (
    'NRK-2026-000001', ?, ?,
    'Sender', '9100000011', 'Kasba',
    'Receiver', '9100000012', 'Amour',
    'STATIONERY', 'Notebook parcel', 1.5,
    15000, 15000, 'CASH', 'PAID', 'OUT_FOR_DELIVERY'
  )
`).run(customerId, approvedPartnerId).lastInsertRowid);

db.prepare(
  "UPDATE parcels SET pickup_area = 'KASBA', pickup_pincode = '854301', delivery_area = 'AMOUR', delivery_pincode = '854315' WHERE id = ?",
).run(parcelId);

db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference, verified_at) VALUES (?, 15000, 'CASH', 'PAID', 'CASH-TEST-1', datetime('now'))",
).run(parcelId);
db.prepare(
  "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'DELIVERY_EARNING', 3000, 'PENDING')",
).run(approvedPartnerId, parcelId);
db.prepare(
  "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'COMPANY_COMMISSION', 2000, 'APPROVED')",
).run(ownerId, parcelId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

function auth(userId = ownerId, role = "OWNER") {
  return { Authorization: `Bearer ${tokenFor(userId, role)}` };
}

test("Owner can request more information from a pending Seller and Seller can read the request without activation", async () => {
  const request = await fetch(`${baseUrl}/api/v1/owner/sellers/${pendingSellerId}/request-info`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ message: "कृपया pickup address का पूरा विवरण दें।" }),
  });
  const requestBody = await request.json();
  assert.equal(request.status, 200);
  assert.equal(requestBody.approvalStatus, "PENDING");

  const status = await fetch(`${baseUrl}/api/v1/auth/approval-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9100000006", password: pendingSellerPassword }),
  });
  const statusBody = await status.json();
  assert.equal(status.status, 200);
  assert.equal(statusBody.approvalStatus, "PENDING");
  assert.equal(statusBody.loginEnabled, false);
  assert.equal(statusBody.requestedInformation, "कृपया pickup address का पूरा विवरण दें।");
});

test("Owner can request more information from a pending Delivery Partner", async () => {
  const request = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${pendingPartnerId}/request-info`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ message: "कृपया वाहन का सही विवरण दें।" }),
  });
  assert.equal(request.status, 200);

  const status = await fetch(`${baseUrl}/api/v1/auth/approval-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9100000004", password: pendingPartnerPassword }),
  });
  const body = await status.json();
  assert.equal(status.status, 200);
  assert.equal(body.role, "DELIVERY");
  assert.equal(body.approvalStatus, "PENDING");
  assert.equal(body.loginEnabled, false);
  assert.equal(body.requestedInformation, "कृपया वाहन का सही विवरण दें।");
});

test("applicant cannot read approval status with an incorrect password", async () => {
  const response = await fetch(`${baseUrl}/api/v1/auth/approval-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9100000004", password: "Wrong-Password-123" }),
  });
  assert.equal(response.status, 401);
});

test("Owner cannot request more information after an application is already approved", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${approvedPartnerId}/request-info`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Please send more details." }),
  });
  assert.equal(response.status, 409);
});

test("non-Owner cannot request applicant information", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/sellers/${pendingSellerId}/request-info`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Please provide more details." }),
  });
  assert.equal(response.status, 403);
});

test("delivery partner list requires Owner authentication", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner-operations/delivery-partners`);
  assert.equal(response.status, 401);
});

test("non-Owner cannot list delivery partners", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner-operations/delivery-partners`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(response.status, 403);
});

test("Owner sees only active approved delivery partners and can filter by area", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?serviceArea=Kasba`,
    { headers: auth() },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.deliveryPartners.length, 1);
  assert.equal(body.deliveryPartners[0].id, approvedPartnerId);
  assert.equal(body.deliveryPartners[0].active_parcels, 1);
});

test("delivery partner list rejects malformed filters", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?unknown=value`,
    { headers: auth() },
  );
  assert.equal(response.status, 400);
});

test("Owner parcel list includes full pickup and delivery details while customer and public tracking stay private", async () => {
  const ownerResponse = await fetch(`${baseUrl}/api/v1/parcels`, { headers: auth() });
  const ownerBody = await ownerResponse.json();
  assert.equal(ownerResponse.status, 200);
  assert.equal(ownerBody.parcels[0].sender_phone, "9100000011");
  assert.equal(ownerBody.parcels[0].pickup_area, "KASBA");
  assert.equal(ownerBody.parcels[0].pickup_pincode, "854301");
  assert.equal(ownerBody.parcels[0].delivery_area, "AMOUR");
  assert.equal(ownerBody.parcels[0].delivery_pincode, "854315");

  const customerResponse = await fetch(`${baseUrl}/api/v1/parcels`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  const customerBody = await customerResponse.json();
  assert.equal(customerResponse.status, 200);
  assert.equal(Object.hasOwn(customerBody.parcels[0], "sender_phone"), false);
  assert.equal(Object.hasOwn(customerBody.parcels[0], "pickup_pincode"), false);

  const publicResponse = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-000001`);
  const publicBody = await publicResponse.json();
  assert.equal(publicResponse.status, 200);
  assert.equal(Object.hasOwn(publicBody.parcel, "sender_phone"), false);
  assert.equal(Object.hasOwn(publicBody.parcel, "pickup_address"), false);
  assert.equal(Object.hasOwn(publicBody.parcel, "delivery_pincode"), false);
});

test("Owner can view parcel payment and payout ledger totals", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-000001/financial-summary`,
    { headers: auth() },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.parcel.trackingId, "NRK-2026-000001");
  assert.equal(body.parcel.finalAmountPaise, 15000);
  assert.equal(body.payments.length, 1);
  assert.equal(body.payments[0].status, "PAID");
  assert.equal(body.earningsLedger.length, 2);
  assert.equal(body.note.includes("verified payment-gateway confirmation"), true);
});

test("financial summary rejects invalid and unknown tracking IDs", async () => {
  const invalid = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NOT-A-TRACKING-ID/financial-summary`,
    { headers: auth() },
  );
  assert.equal(invalid.status, 400);

  const missing = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-999999/financial-summary`,
    { headers: auth() },
  );
  assert.equal(missing.status, 404);
});

test("non-Owner cannot view parcel financial details", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-000001/financial-summary`,
    { headers: auth(customerId, "CUSTOMER") },
  );
  assert.equal(response.status, 403);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
