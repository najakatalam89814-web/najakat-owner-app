import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-role-access-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "role-access.sqlite");
process.env.JWT_SECRET = "test-role-access-secret-with-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, ?, 1)",
  ).run(name, phone, role).lastInsertRowid);
}

const customerId = createUser("Role Test Customer", "9120000101", "CUSTOMER");
const sellerId = createUser("Role Test Seller", "9120000102", "SELLER");
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status, approved_at) VALUES (?, 'Approved Test Seller', ?, 'Kasba, Purnia', 'APPROVED', datetime('now'))",
).run(sellerId, "Ward 4, Kasba, Purnia, Bihar");
const deliveryId = createUser("Role Test Delivery", "9120000103", "DELIVERY");
const ownerId = createUser("Role Test Owner", "9120000104", "OWNER");

for (const [block, pin, locality] of [
  ["KASBA", "854330", "Kasba"],
  ["AMOUR", "854315", "Amour"],
]) {
  db.prepare(`INSERT INTO serviceable_localities
    (locality_name, block_name, post_office_name, pincode, verification_source, verified_at,
     status, approved_by, approved_at, created_by)
    VALUES (?, ?, ?, ?, 'Official test fixture', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)`)
    .run(locality, block, locality + " S.O", pin, ownerId, ownerId);
}


const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function headers(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

const booking = {
  senderName: "Test Sender",
  senderPhone: "9120000101",
  pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
  pickupLocality: "Kasba",
  pickupPostOffice: "Kasba S.O",
  pickupArea: "KASBA",
  pickupPincode: "854330",
  receiverName: "Test Receiver",
  receiverPhone: "9120000105",
  deliveryAddress: "Main Road, Amour, Purnia, Bihar",
  deliveryLocality: "Amour",
  deliveryPostOffice: "Amour S.O",
  deliveryArea: "AMOUR",
  deliveryPincode: "854315",
  itemCategory: "STATIONERY",
  itemDescription: "Packed notebooks",
  weightKg: 1.5,
  paymentMethod: "CASH",
};

test("Customer can create a parcel booking and receives an NRK tracking ID", async () => {
  const response = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: headers(customerId, "CUSTOMER"),
    body: JSON.stringify(booking),
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.match(body.trackingId, /^NRK-\d{4}-\d{6}$/);
  assert.equal(body.status, "QUOTE_PENDING");
});

test("Delivery and Owner roles cannot create customer or seller bookings", async () => {
  for (const [userId, role] of [[deliveryId, "DELIVERY"], [ownerId, "OWNER"]]) {
    const response = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: "POST",
      headers: headers(userId, role),
      body: JSON.stringify(booking),
    });
    assert.equal(response.status, 403, `${role} must not create a customer booking`);
  }
});

test("Seller role may create a booking only when its account is active", async () => {
  const response = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: headers(sellerId, "SELLER"),
    body: JSON.stringify(booking),
  });
  assert.equal(response.status, 201);
  const inactiveSellerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Inactive Seller', '9120000106', 'SELLER', 0)",
  ).run().lastInsertRowid);
  const blocked = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: headers(inactiveSellerId, "SELLER"),
    body: JSON.stringify(booking),
  });
  assert.equal(blocked.status, 401, "inactive Seller accounts are rejected by authentication before booking authorization");
});

test("Customer, Seller, and Delivery roles cannot access Owner financial operations", async () => {
  for (const [userId, role] of [
    [customerId, "CUSTOMER"],
    [sellerId, "SELLER"],
    [deliveryId, "DELIVERY"],
  ]) {
    const response = await fetch(
      `${baseUrl}/api/v1/owner-operations/delivery-partners`,
      { headers: headers(userId, role) },
    );
    assert.equal(response.status, 403, `${role} must not access Owner operations`);
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
