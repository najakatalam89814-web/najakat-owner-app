import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-dashboard-api-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "api.sqlite");
process.env.JWT_SECRET = "test-dashboard-secret-that-is-at-least-32-bytes-long";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('API Owner', '9000000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('API Customer', '9000000002', 'CUSTOMER')",
).run().lastInsertRowid);

const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pending Seller', '9000000004', 'SELLER')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area) VALUES (?, 'Home Seller', 'Kasba, Purnia', 'Kasba')",
).run(sellerId);

const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pending Delivery', '9000000005', 'DELIVERY')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area) VALUES (?, 'BIKE', 'BR-11-TEST', 'Kasba')",
).run(deliveryId);

const inactiveId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Inactive Customer', '9000000003', 'CUSTOMER', 0)",
).run().lastInsertRowid);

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

test("Owner dashboard rejects requests without authentication", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`);
  assert.equal(response.status, 401);
});

test("Owner dashboard rejects authenticated non-Owner roles", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(response.status, 403);
});

test("Owner dashboard rejects a valid token for an inactive account", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(inactiveId, "CUSTOMER")}` },
  });
  assert.equal(response.status, 401);
});

test("Owner dashboard returns summary data only to an authenticated Owner", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.dashboard.parcels.total, 0);
  assert.equal(body.dashboard.payments.receivedPaise, 0);
  assert.equal(body.dashboard.people.customers, 1);
  assert.ok(Array.isArray(body.dashboard.recentParcels));
  assert.equal(JSON.stringify(body).includes("API Customer"), false);
});

test("Owner audit log returns paginated records without exposing IP addresses", async () => {
  db.prepare(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'TEST_OWNER_ACTION', 'SYSTEM', 'test-1', ?, '192.0.2.10')",
  ).run(ownerId, JSON.stringify({ result: "recorded" }));

  const response = await fetch(`${baseUrl}/api/v1/owner/audit-logs?limit=1&offset=0`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.pagination.limit, 1);
  assert.equal(body.auditLogs.length, 1);
  assert.equal(body.auditLogs[0].action, "TEST_OWNER_ACTION");
  assert.deepEqual(body.auditLogs[0].details, { result: "recorded" });
  assert.equal(JSON.stringify(body).includes("192.0.2.10"), false);
});

test("Owner audit log rejects invalid pagination", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/audit-logs?limit=1000`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  assert.equal(response.status, 400);
});

test("Owner audit log rejects authenticated non-Owner roles", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/audit-logs`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(response.status, 403);
});

test("Owner can list pending Seller and Delivery approvals", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/approvals?status=PENDING`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.sellers.length, 1);
  assert.equal(body.sellers[0].user_id, sellerId);
  assert.equal(body.deliveryPartners.length, 1);
  assert.equal(body.deliveryPartners[0].user_id, deliveryId);
});

test("Owner can approve Seller and Delivery Partner profiles with audit records", async () => {
  const sellerResponse = await fetch(`${baseUrl}/api/v1/owner/sellers/${sellerId}/approval`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "APPROVED", note: "Documents checked" }),
  });
  assert.equal(sellerResponse.status, 200);
  assert.equal(db.prepare("SELECT approval_status FROM seller_profiles WHERE user_id = ?").get(sellerId).approval_status, "APPROVED");

  const deliveryResponse = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${deliveryId}/approval`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(deliveryResponse.status, 200);
  assert.equal(db.prepare("SELECT approval_status FROM delivery_profiles WHERE user_id = ?").get(deliveryId).approval_status, "APPROVED");

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action IN ('SELLER_APPROVED', 'DELIVERY_PARTNER_APPROVED')",
  ).get().count;
  assert.equal(auditCount, 2);
});

test("Owner approval APIs reject non-Owner roles and invalid states", async () => {
  const denied = await fetch(`${baseUrl}/api/v1/owner/sellers/${sellerId}/approval`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(denied.status, 403);

  const invalid = await fetch(`${baseUrl}/api/v1/owner/sellers/${sellerId}/approval`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "MAYBE" }),
  });
  assert.equal(invalid.status, 400);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
