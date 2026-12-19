import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-booking-area-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "booking-area.sqlite");
process.env.JWT_SECRET = "test-booking-area-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare("INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)").run("Area Customer", "9100000081", "CUSTOMER").lastInsertRowid);
const customerToken = jwt.sign({ role: "CUSTOMER" }, process.env.JWT_SECRET, {
  subject: String(customerId),
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  expiresIn: "5m",
  algorithm: "HS256",
});

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const booking = {
  senderName: "Sender Person",
  senderPhone: "9100000082",
  pickupArea: "KASBA",
  // Sample post-office PINs checked against the India Post Purnea Division directory.
  pickupPincode: "854330",
  pickupAddress: "Ward 5, Kasba, Purnia",
  receiverName: "Receiver Person",
  receiverPhone: "9100000083",
  deliveryArea: "AMOUR",
  deliveryPincode: "854315",
  deliveryAddress: "Main Road, Amour, Purnia",
  itemCategory: "STATIONERY",
  itemDescription: "School notebooks",
  weightKg: 2.5,
  paymentMethod: "CASH",
};

test("parcel booking accepts all 14 Purnia blocks and rejects areas outside the district", async () => {
  const request = (body) => fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${customerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const blocks = ["AMOUR", "BAISA", "BAISI", "BANMANKHI", "BARHARA", "BHAWANIPUR", "DAGARUA", "DHAMDAHA", "JALALGARH", "KASBA", "KRITYANAND_NAGAR", "PURNIA_EAST", "RUPAULI", "SRINAGAR"];

  for (const block of blocks) {
    const response = await request({ ...booking, pickupArea: block, deliveryArea: block });
    const body = await response.json();
    assert.equal(response.status, 201, `Expected booking in ${block} to be accepted`);
    assert.match(body.trackingId, /^NRK-\d{4}-\d{6}$/);
    const saved = db.prepare("SELECT pickup_area, delivery_area FROM parcels WHERE tracking_id = ?").get(body.trackingId);
    assert.deepEqual(saved, { pickup_area: block, delivery_area: block });
  }

  const invalidResponse = await request({ ...booking, pickupArea: "BHAGALPUR" });
  assert.equal(invalidResponse.status, 400);
  const invalidDeliveryAreaResponse = await request({ ...booking, deliveryArea: "BHAGALPUR" });
  assert.equal(invalidDeliveryAreaResponse.status, 400);
  const invalidPinResponse = await request({ ...booking, pickupPincode: "85430" });
  assert.equal(invalidPinResponse.status, 400);

  const invalidSenderPhone = await request({ ...booking, senderPhone: "1234567890" });
  assert.equal(invalidSenderPhone.status, 400);
  const invalidReceiverPhone = await request({ ...booking, receiverPhone: "987654321" });
  assert.equal(invalidReceiverPhone.status, 400);
  const invalidCategory = await request({ ...booking, itemCategory: "FRESH_FRUITS" });
  assert.equal(invalidCategory.status, 400);
  const invalidPayment = await request({ ...booking, paymentMethod: "CARD" });
  assert.equal(invalidPayment.status, 400);

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count, 14);

  const { pickupArea, ...missingAreaBooking } = booking;
  const missingResponse = await request(missingAreaBooking);
  assert.equal(missingResponse.status, 400);
});


test("Owner-approved sellers can create bookings and see them in seller history", async () => {
  const sellerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'SELLER', 1)",
  ).run("Approved Seller", "9100000084").lastInsertRowid);
  const sellerToken = jwt.sign({ role: "SELLER" }, process.env.JWT_SECRET, {
    subject: String(sellerId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });

  const response = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sellerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(booking),
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.match(body.trackingId, /^NRK-\d{4}-\d{6}$/);

  const saved = db.prepare(
    "SELECT customer_id, seller_id, status, quoted_amount_paise FROM parcels WHERE tracking_id = ?",
  ).get(body.trackingId);
  assert.deepEqual(saved, {
    customer_id: sellerId,
    seller_id: sellerId,
    status: "QUOTE_PENDING",
    quoted_amount_paise: 0,
  });

  const sellerHistory = db.prepare(
    "SELECT tracking_id FROM parcels WHERE seller_id = ?",
  ).all(sellerId);
  assert.deepEqual(sellerHistory, [{ tracking_id: body.trackingId }]);
});

test("pending inactive sellers cannot create parcel bookings", async () => {
  const sellerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'SELLER', 0)",
  ).run("Pending Seller", "9100000085").lastInsertRowid);
  const sellerToken = jwt.sign({ role: "SELLER" }, process.env.JWT_SECRET, {
    subject: String(sellerId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });

  const response = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sellerToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(booking),
  });
  // Inactive accounts are rejected by requireAuth before route authorization.
  assert.equal(response.status, 401);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
