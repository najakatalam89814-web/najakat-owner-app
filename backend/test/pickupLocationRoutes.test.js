import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-pickup-review-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "pickup.sqlite");
process.env.JWT_SECRET = "test-pickup-review-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare("INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)").run(name, phone, role).lastInsertRowid);
}
const ownerId = addUser("Pickup Owner", "9430000001", "OWNER");
const sellerId = addUser("Pickup Seller", "9430000002", "SELLER");
const customerId = addUser("Pickup Customer", "9430000003", "CUSTOMER");
db.prepare(`
  INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status)
  VALUES (?, 'Pickup Store', 'Old free text address, Kasba', 'Kasba, Purnia', 'APPROVED')
`).run(sellerId);
const localityId = Number(db.prepare(`
  INSERT INTO serviceable_localities (
    locality_name, block_name, post_office_name, pincode,
    verification_source, verified_at, status, approved_by, approved_at, created_by
  ) VALUES ('Kasba Ward 2', 'Kasba', 'Kasba S.O', '854330',
    'TEST_VERIFIED', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)
`).run(ownerId, ownerId).lastInsertRowid);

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
const pickup = { serviceableLocalityId: localityId, addressLine: "Shop 4, Main Road, Kasba", landmark: "Near market" };

test("Seller locality picker returns only active verified localities and rejects other roles", async () => {
  const inactiveId = Number(db.prepare(`
    INSERT INTO serviceable_localities (locality_name, block_name, post_office_name, pincode, created_by)
    VALUES ('Not Active Area', 'Kasba', 'Pending PO', '854332', ?)
  `).run(ownerId).lastInsertRowid);

  const allowed = await fetch(`${baseUrl}/api/v1/seller/pickup-localities?limit=10&offset=0`, {
    headers: headers(sellerId, "SELLER"),
  });
  assert.equal(allowed.status, 200);
  const body = await allowed.json();
  assert.ok(body.localities.some((row) => row.id === localityId));
  assert.ok(!body.localities.some((row) => row.id === inactiveId));
  assert.equal(body.pagination.total, 1);
  assert.equal(body.pagination.hasMore, false);

  const denied = await fetch(`${baseUrl}/api/v1/seller/pickup-localities`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(denied.status, 403);

  const invalid = await fetch(`${baseUrl}/api/v1/seller/pickup-localities?limit=1000`, {
    headers: headers(sellerId, "SELLER"),
  });
  assert.equal(invalid.status, 400);
});

test("Seller pickup submission is pending and requires Owner review", async () => {
  const response = await fetch(`${baseUrl}/api/v1/seller/pickup-location`, {
    method: "POST", headers: headers(sellerId, "SELLER"), body: JSON.stringify(pickup),
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.status, "PENDING");
  assert.equal(db.prepare("SELECT status FROM seller_pickup_locations WHERE id = ?").get(body.pickupLocationId).status, "PENDING");
});

test("Owner pickup review queue returns the exact fields required by the Android review screen", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/seller-pickup-locations?status=PENDING&limit=50&offset=0`, {
    headers: headers(ownerId, "OWNER"),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.pickupLocations));
  const item = body.pickupLocations.find((row) => row.seller_id === sellerId);
  assert.ok(item);
  assert.equal(item.business_name, "Pickup Store");
  assert.equal(item.seller_name, "Pickup Seller");
  assert.equal(item.seller_phone, "9430000002");
  assert.equal(item.address_line, pickup.addressLine);
  assert.equal(item.landmark, pickup.landmark);
  assert.equal(item.locality_name, "Kasba Ward 2");
  assert.equal(item.block_name, "Kasba");
  assert.equal(item.post_office_name, "Kasba S.O");
  assert.equal(item.pincode, "854330");

  const denied = await fetch(`${baseUrl}/api/v1/owner/seller-pickup-locations?status=PENDING`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(denied.status, 403);
});

test("Owner approval is role-protected, audited, and only applies to current pending location", async () => {
  const submitted = db.prepare("SELECT id FROM seller_pickup_locations WHERE seller_id = ? AND is_current = 1").get(sellerId);
  const denied = await fetch(`${baseUrl}/api/v1/owner/seller-pickup-locations/${submitted.id}/review`, {
    method: "PATCH", headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify({ status: "APPROVED", note: "Verified shop location" }),
  });
  assert.equal(denied.status, 403);

  const approved = await fetch(`${baseUrl}/api/v1/owner/seller-pickup-locations/${submitted.id}/review`, {
    method: "PATCH", headers: headers(ownerId, "OWNER"),
    body: JSON.stringify({ status: "APPROVED", note: "Verified shop location" }),
  });
  assert.equal(approved.status, 200);
  const row = db.prepare("SELECT status, reviewed_by, reviewed_at, is_current FROM seller_pickup_locations WHERE id = ?").get(submitted.id);
  assert.equal(row.status, "APPROVED");
  assert.equal(row.reviewed_by, ownerId);
  assert.ok(row.reviewed_at);
  assert.equal(row.is_current, 1);

  // Owner approval must update the canonical seller profile used by booking.
  const profile = db.prepare(
    "SELECT pickup_address, service_area, approval_status, approved_by, approved_at FROM seller_profiles WHERE user_id = ?",
  ).get(sellerId);
  assert.equal(profile.pickup_address, pickup.addressLine);
  assert.equal(profile.service_area, "Kasba, Purnia");
  assert.equal(profile.approval_status, "APPROVED");
  assert.equal(profile.approved_by, ownerId);
  assert.ok(profile.approved_at);

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'SELLER_PICKUP_LOCATION_APPROVED'").get().count, 1);

  const repeat = await fetch(`${baseUrl}/api/v1/owner/seller-pickup-locations/${submitted.id}/review`, {
    method: "PATCH", headers: headers(ownerId, "OWNER"),
    body: JSON.stringify({ status: "APPROVED", note: "Duplicate approval attempt" }),
  });
  assert.equal(repeat.status, 409);
});

test("Seller cannot submit an inactive or unverified locality", async () => {
  const inactiveId = Number(db.prepare(`
    INSERT INTO serviceable_localities (locality_name, block_name, post_office_name, pincode, created_by)
    VALUES ('Pending Area', 'Kasba', 'Pending PO', '854331', ?)
  `).run(ownerId).lastInsertRowid);
  const response = await fetch(`${baseUrl}/api/v1/seller/pickup-location`, {
    method: "POST", headers: headers(sellerId, "SELLER"),
    body: JSON.stringify({ ...pickup, serviceableLocalityId: inactiveId }),
  });
  assert.equal(response.status, 422);
});

test("Seller pickup location history cannot be deleted or have its address rewritten", () => {
  const row = db.prepare("SELECT id FROM seller_pickup_locations WHERE seller_id = ?").get(sellerId);
  assert.throws(() => db.prepare("UPDATE seller_pickup_locations SET address_line = 'Changed address' WHERE id = ?").run(row.id));
  assert.throws(() => db.prepare("DELETE FROM seller_pickup_locations WHERE id = ?").run(row.id));
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
