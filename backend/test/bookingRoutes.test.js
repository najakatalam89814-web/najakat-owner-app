import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-booking-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "booking.sqlite");
process.env.JWT_SECRET = "test-booking-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}

const customerId = addUser("Booking Customer", "9410000001", "CUSTOMER");
const ownerId = addUser("Booking Owner", "9410000002", "OWNER");
const sellerId = addUser("Booking Seller", "9410000003", "SELLER");

for (const [block, pin, locality] of [
  ["KASBA", "854330", "Kasba"],
  ["PURNIA_EAST", "854301", "Purnia"],
]) {
  db.prepare(`INSERT INTO serviceable_localities
    (locality_name, block_name, post_office_name, pincode, verification_source, verified_at,
     status, approved_by, approved_at, created_by)
    VALUES (?, ?, ?, ?, 'Official test fixture', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)`)
    .run(locality, block, locality + " S.O", pin, ownerId, ownerId);
}

db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Booking Store', 'Kasba Ward 1, Near Market', 'Kasba, Purnia', 'APPROVED')",
).run(sellerId);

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

const validBooking = {
  senderName: "Sender Person",
  senderPhone: "9410000004",
  pickupAddress: "Kasba Ward 1, Near Market",
  pickupLocality: "Kasba",
  pickupPostOffice: "Kasba S.O",
  pickupArea: "KASBA",
  pickupPincode: "854330",
  receiverName: "Receiver Person",
  receiverPhone: "9410000005",
  deliveryAddress: "House 8, Purnia Main Road, Near Bus Stand",
  deliveryLocality: "Purnia",
  deliveryPostOffice: "Purnia S.O",
  deliveryArea: "PURNIA_EAST",
  deliveryPincode: "854301",
  itemCategory: "STATIONERY",
  itemDescription: "Packed notebooks and office stationery",
  weightKg: 2.5,
  paymentMethod: "UPI",
};

async function requestBooking(userId, role, body = validBooking) {
  return fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: headers(userId, role),
    body: JSON.stringify(body),
  });
}

test("Customer booking creates a quote-pending parcel without collecting or recording payment", async () => {
  const paymentsBefore = db.prepare("SELECT COUNT(*) AS count FROM payments").get().count;
  const response = await requestBooking(customerId, "CUSTOMER");
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.match(body.trackingId, /^NRK-[0-9]{4}-[0-9]{6}$/);
  assert.match(body.publicTrackingToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(body.status, "QUOTE_PENDING");
  assert.equal(body.quotedAmountPaise, 0);
  assert.equal(body.paymentStatus, "PENDING");

  const parcel = db.prepare(
    "SELECT id, quoted_amount_paise, payment_status, status, public_tracking_token_hash, pickup_locality, pickup_post_office, delivery_locality, delivery_post_office FROM parcels WHERE tracking_id = ?",
  ).get(body.trackingId);
  assert.equal(parcel.quoted_amount_paise, 0);
  assert.equal(parcel.pickup_locality, "Kasba");
  assert.equal(parcel.pickup_post_office, "Kasba S.O");
  assert.equal(parcel.delivery_locality, "Purnia");
  assert.equal(parcel.delivery_post_office, "Purnia S.O");
  assert.equal(parcel.payment_status, "PENDING");
  assert.equal(parcel.status, "QUOTE_PENDING");
  assert.equal(
    parcel.public_tracking_token_hash,
    createHash("sha256").update(body.publicTrackingToken).digest("hex"),
  );
  assert.notEqual(parcel.public_tracking_token_hash, body.publicTrackingToken);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM payments").get().count, paymentsBefore);
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'QUOTE_PENDING'",
  ).get(parcel.id).count, 1);
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND action = 'PARCEL_BOOKING_REQUESTED' AND entity_id = ?",
  ).get(customerId, String(parcel.id)).count, 1);
});

test("Customer and Seller can read only active serviceable localities for booking", async () => {
  db.prepare(`INSERT INTO serviceable_localities
    (locality_name, block_name, post_office_name, pincode, status, created_by)
    VALUES ('Pending Village', 'Kasba', 'Pending S.O', '854331', 'PENDING_VERIFICATION', ?)`).run(ownerId);
  const response = await fetch(`${baseUrl}/api/v1/bookings/serviceable-localities?block=KASBA`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.localities.length, 1);
  assert.equal(body.localities[0].localityName, "Kasba");
  assert.equal(body.localities[0].postOfficeName, "Kasba S.O");

  const sellerResponse = await fetch(`${baseUrl}/api/v1/bookings/serviceable-localities?block=KASBA&locality=Kasba`, {
    headers: headers(sellerId, "SELLER"),
  });
  assert.equal(sellerResponse.status, 200);
  assert.equal((await sellerResponse.json()).localities.length, 1);

  const ownerResponse = await fetch(`${baseUrl}/api/v1/bookings/serviceable-localities`, {
    headers: headers(ownerId, "OWNER"),
  });
  assert.equal(ownerResponse.status, 403);

  const invalidFilter = await fetch(`${baseUrl}/api/v1/bookings/serviceable-localities?block=OUTSIDE`, {
    headers: headers(customerId, "CUSTOMER"),
  });
  assert.equal(invalidFilter.status, 400);
});

test("Booking rejects invalid PIN, unsupported service area and restricted parcel category", async () => {
  const invalidPin = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    pickupPincode: "123",
  });
  assert.equal(invalidPin.status, 400);

  const unsupportedArea = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    deliveryArea: "OUTSIDE_DISTRICT",
  });
  assert.equal(unsupportedArea.status, 400);

  const restrictedCategories = [
    "FRESH_VEGETABLES",
    "FRESH_PRODUCE",
    "MILK_DAIRY",
    "MEAT_FISH",
    "EGGS",
    "ICE_CREAM",
    "COOKED_FOOD",
  ];
  for (const itemCategory of restrictedCategories) {
    const restricted = await requestBooking(customerId, "CUSTOMER", {
      ...validBooking,
      itemCategory,
    });
    assert.equal(restricted.status, 400, `Restricted category must be rejected: ${itemCategory}`);
  }

  for (const itemDescription of [
    "Fresh milk packet",
    "Fish for dinner",
    "Ice cream tub",
    "पनीर का पैकेट",
    "ताजा फल और सब्जी",
    "पका हुआ खाना",
    "Fresh vegetables for cooking",
    "Fresh fruits box",
    "ताजी सब्जियां",
    "Ready-to-eat meals",
    "دودھ کا پیکٹ",
    "تازہ سبزیاں",
    "گوشت کا پیکٹ",
    "پکا ہوا کھانا",
  ]) {
    const restrictedDescription = await requestBooking(customerId, "CUSTOMER", {
      ...validBooking,
      itemDescription,
    });
    assert.equal(restrictedDescription.status, 400, `Restricted item description must be rejected: ${itemDescription}`);
  }

  const allowedDescription = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    itemDescription: "Sealed packaged dry groceries and grains",
  });
  assert.equal(allowedDescription.status, 201, "Shelf-stable packaged goods should remain eligible");

  for (const paymentMethod of ["CARD", "WALLET", "CREDIT"]) {
    const unsupportedPayment = await requestBooking(customerId, "CUSTOMER", {
      ...validBooking,
      paymentMethod,
    });
    assert.equal(unsupportedPayment.status, 400, `Unsupported payment must be rejected: ${paymentMethod}`);
  }
});

test("Booking rejects a locality or post office that does not exactly match verified coverage", async () => {
  const parcelsBefore = db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count;
  const sequencesBefore = db.prepare("SELECT COUNT(*) AS count FROM tracking_sequences").get().count;
  const wrongPostOffice = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    pickupPostOffice: "Different S.O",
  });
  assert.equal(wrongPostOffice.status, 422);

  const wrongLocality = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    deliveryLocality: "Unverified Village",
  });
  assert.equal(wrongLocality.status, 422);

  db.prepare("UPDATE serviceable_localities SET status = 'PAUSED' WHERE locality_name = 'Purnia'").run();
  const inactiveCoverage = await requestBooking(customerId, "CUSTOMER");
  assert.equal(inactiveCoverage.status, 422);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count, parcelsBefore);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM tracking_sequences").get().count, sequencesBefore);
  db.prepare("UPDATE serviceable_localities SET status = 'ACTIVE' WHERE locality_name = 'Purnia'").run();
});

test("Booking requires authentication and Customer or Seller role", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validBooking),
  });
  assert.equal(unauthenticated.status, 401);

  const ownerRequest = await requestBooking(ownerId, "OWNER");
  assert.equal(ownerRequest.status, 403);
});

test("Seller booking is limited to its exact Owner-approved pickup address and area", async () => {
  const changedAddress = await requestBooking(sellerId, "SELLER", {
    ...validBooking,
    pickupAddress: "Different House, Kasba Ward 2",
  });
  assert.equal(changedAddress.status, 403);

  const validSellerBooking = await requestBooking(sellerId, "SELLER");
  assert.equal(validSellerBooking.status, 201);

  db.prepare("UPDATE seller_profiles SET approval_status = 'PENDING' WHERE user_id = ?").run(sellerId);
  const pendingSellerBooking = await requestBooking(sellerId, "SELLER");
  assert.equal(pendingSellerBooking.status, 403);
});

test("Booking rejects incomplete or unconsented pickup GPS coordinates", async () => {
  const parcelsBefore = db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count;
  for (const gps of [
    { pickupLatitude: 25.91 },
    { pickupLatitude: 25.91, pickupLongitude: 87.47 },
    { pickupLatitude: 91, pickupLongitude: 87.47, pickupLocationConsent: true },
    { pickupLatitude: 25.91, pickupLongitude: 181, pickupLocationConsent: true },
    { pickupAccuracyMeters: 20 },
    { pickupLatitude: 25.91, pickupLongitude: 87.47, pickupLocationConsent: true, pickupAccuracyMeters: 10001 },
    { pickupLocationConsent: true },
  ]) {
    const response = await requestBooking(customerId, "CUSTOMER", { ...validBooking, ...gps });
    assert.equal(response.status, 400);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count, parcelsBefore);
});

test("Booking rejects incomplete or unconsented receiver delivery GPS coordinates", async () => {
  const parcelsBefore = db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count;
  for (const gps of [
    { deliveryLatitude: 25.91 },
    { deliveryLatitude: 25.91, deliveryLongitude: 87.47 },
    { deliveryLatitude: 91, deliveryLongitude: 87.47, deliveryLocationConsent: true },
    { deliveryLatitude: 25.91, deliveryLongitude: 181, deliveryLocationConsent: true },
    { deliveryAccuracyMeters: 20 },
    { deliveryLatitude: 25.91, deliveryLongitude: 87.47, deliveryLocationConsent: true, deliveryAccuracyMeters: 10001 },
    { deliveryLocationConsent: true },
  ]) {
    const response = await requestBooking(customerId, "CUSTOMER", { ...validBooking, ...gps });
    assert.equal(response.status, 400);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcels").get().count, parcelsBefore);
});

test("Booking stores receiver delivery GPS only with explicit consent", async () => {
  const response = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    deliveryLatitude: 25.92,
    deliveryLongitude: 87.48,
    deliveryLocationConsent: true,
    deliveryAccuracyMeters: 8.5,
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  const parcel = db.prepare("SELECT delivery_latitude, delivery_longitude, delivery_location_consent, delivery_accuracy_meters FROM parcels WHERE tracking_id = ?").get(body.trackingId);
  assert.equal(parcel.delivery_latitude, 25.92);
  assert.equal(parcel.delivery_longitude, 87.48);
  assert.equal(parcel.delivery_location_consent, 1);
  assert.equal(parcel.delivery_accuracy_meters, 8.5);
});

test("Booking stores pickup GPS coordinates only with explicit consent", async () => {
  const response = await requestBooking(customerId, "CUSTOMER", {
    ...validBooking,
    pickupLatitude: 25.91,
    pickupLongitude: 87.47,
    pickupLocationConsent: true,
    pickupAccuracyMeters: 12.5,
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  const parcel = db.prepare("SELECT pickup_latitude, pickup_longitude, pickup_location_consent, pickup_accuracy_meters FROM parcels WHERE tracking_id = ?").get(body.trackingId);
  assert.equal(parcel.pickup_latitude, 25.91);
  assert.equal(parcel.pickup_longitude, 87.47);
  assert.equal(parcel.pickup_location_consent, 1);
  assert.equal(parcel.pickup_accuracy_meters, 12.5);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
