import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-booking-token-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "booking.sqlite");
process.env.JWT_SECRET = "test-booking-token-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const coverageOwnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Coverage Test Owner', '9000000090', 'OWNER')",
).run().lastInsertRowid);
for (const [block, pin, locality] of [
  ["KASBA", "854330", "Kasba"],
  ["AMOUR", "854315", "Amour"],
]) {
  db.prepare(`INSERT INTO serviceable_localities
    (locality_name, block_name, post_office_name, pincode, verification_source, verified_at,
     status, approved_by, approved_at, created_by)
    VALUES (?, ?, ?, ?, 'Official test fixture', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)`)
    .run(locality, block, locality + " S.O", pin, coverageOwnerId, coverageOwnerId);
}


const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("parcel booking returns a one-time secure token and persists only its hash", async () => {
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'CUSTOMER', 1)",
  ).run("Booking Token Customer", "9000000091");

  const accessToken = jwt.sign(
    { role: "CUSTOMER" },
    process.env.JWT_SECRET,
    {
      subject: String(customer.lastInsertRowid),
      expiresIn: "1h",
      issuer: "najakat-express",
      audience: "najakat-express-apps",
      algorithm: "HS256",
    },
  );

  const response = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      senderName: "Sender Person",
      senderPhone: "9000000092",
      pickupAddress: "Ward 4 Kasba Main Road",
      pickupLocality: "Kasba",
      pickupPostOffice: "Kasba S.O",
      pickupArea: "KASBA",
      pickupPincode: "854330",
      receiverName: "Receiver Person",
      receiverPhone: "9000000093",
      deliveryAddress: "Ward 2 Amour Main Road",
      deliveryLocality: "Amour",
      deliveryPostOffice: "Amour S.O",
      deliveryArea: "AMOUR",
      deliveryPincode: "854315",
      itemCategory: "STATIONERY",
      itemDescription: "Packed notebooks",
      weightKg: 2,
      paymentMethod: "CASH",
    }),
  });

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.status, "QUOTE_PENDING");
  assert.equal(body.quotedAmountPaise, 0);
  assert.equal(body.paymentStatus, "PENDING");
  const parcelBeforeQuote = db.prepare(
    "SELECT status, quoted_amount_paise, final_amount_paise, payment_status FROM parcels WHERE tracking_id = ?",
  ).get(body.trackingId);
  assert.equal(parcelBeforeQuote.status, "QUOTE_PENDING");
  assert.equal(parcelBeforeQuote.quoted_amount_paise, 0);
  assert.equal(parcelBeforeQuote.final_amount_paise, null);
  assert.equal(parcelBeforeQuote.payment_status, "PENDING");
  const paymentCount = db.prepare(
    "SELECT COUNT(*) AS count FROM payments WHERE parcel_id = (SELECT id FROM parcels WHERE tracking_id = ?)",
  ).get(body.trackingId).count;
  assert.equal(paymentCount, 0);
  assert.match(body.trackingId, /^NRK-\d{4}-\d{6}$/);
  assert.match(body.publicTrackingToken, /^[A-Za-z0-9_-]{43}$/);

  const tokenHash = createHash("sha256").update(body.publicTrackingToken).digest("hex");
  const stored = db.prepare(
    "SELECT public_tracking_token_hash FROM parcels WHERE tracking_id = ?",
  ).get(body.trackingId);
  assert.equal(stored.public_tracking_token_hash, tokenHash);
  assert.notEqual(stored.public_tracking_token_hash, body.publicTrackingToken);

  const publicLookup = await fetch(
    `${baseUrl}/api/v1/parcels/track/token/${body.publicTrackingToken}`,
  );
  assert.equal(publicLookup.status, 200);
  const publicBody = await publicLookup.json();
  assert.equal(publicBody.parcel.tracking_id, body.trackingId);
  assert.equal(JSON.stringify(publicBody).includes(tokenHash), false);

  // The dedicated public tracking limiter allows 20 requests per IP in 15 minutes.
  // This first successful lookup counts as request 1; requests 2-20 remain available.
  for (let requestNumber = 2; requestNumber <= 20; requestNumber += 1) {
    const limitedLookup = await fetch(
      `${baseUrl}/api/v1/parcels/track/token/${"A".repeat(43)}`,
    );
    assert.equal(limitedLookup.status, 404);
  }
  const blockedLookup = await fetch(
    `${baseUrl}/api/v1/parcels/track/token/${"A".repeat(43)}`,
  );
  assert.equal(blockedLookup.status, 429);

  // The plaintext token is returned only by booking/token-rotation actions.
  // Authenticated parcel lists and detail responses must never expose the stored hash.
  const headers = { Authorization: `Bearer ${accessToken}` };
  const listResponse = await fetch(`${baseUrl}/api/v1/parcels`, { headers });
  assert.equal(listResponse.status, 200);
  const listBody = await listResponse.json();
  assert.equal(JSON.stringify(listBody).includes(tokenHash), false);
  assert.equal(JSON.stringify(listBody).includes(body.publicTrackingToken), false);

  const detailResponse = await fetch(`${baseUrl}/api/v1/parcels/${body.trackingId}`, { headers });
  assert.equal(detailResponse.status, 200);
  const detailBody = await detailResponse.json();
  assert.equal(JSON.stringify(detailBody).includes(tokenHash), false);
  assert.equal(JSON.stringify(detailBody).includes(body.publicTrackingToken), false);
});


test("booking rejects unsupported parcel categories, areas, and malformed PIN codes", async () => {
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'CUSTOMER', 1)",
  ).run("Booking Validation Customer", "9000000094");
  const accessToken = jwt.sign(
    { role: "CUSTOMER" },
    process.env.JWT_SECRET,
    {
      subject: String(customer.lastInsertRowid),
      expiresIn: "1h",
      issuer: "najakat-express",
      audience: "najakat-express-apps",
      algorithm: "HS256",
    },
  );

  const validBooking = {
    senderName: "Sender Person",
    senderPhone: "9000000095",
    pickupAddress: "Ward 4 Kasba Main Road",
    pickupLocality: "Kasba",
    pickupPostOffice: "Kasba S.O",
    pickupArea: "KASBA",
    pickupPincode: "854330",
    receiverName: "Receiver Person",
    receiverPhone: "9000000096",
    deliveryAddress: "Ward 2 Amour Main Road",
    deliveryLocality: "Amour",
    deliveryPostOffice: "Amour S.O",
    deliveryArea: "AMOUR",
    deliveryPincode: "854315",
    itemCategory: "STATIONERY",
    itemDescription: "Packed notebooks",
    weightKg: 2,
    paymentMethod: "CASH",
  };

  const invalidBookings = [
    { ...validBooking, itemCategory: "MILK" },
    { ...validBooking, pickupArea: "OUTSIDE_DISTRICT" },
    { ...validBooking, pickupPincode: "85433A" },
    { ...validBooking, deliveryPincode: "85431" },
  ];

  for (const booking of invalidBookings) {
    const response = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(booking),
    });
    assert.equal(response.status, 400);
  }

  const created = db.prepare(
    "SELECT COUNT(*) AS count FROM parcels WHERE customer_id = ?",
  ).get(customer.lastInsertRowid).count;
  assert.equal(created, 0);
});


test("Seller booking is restricted to the exact Owner-approved pickup address and area", async () => {
  const seller = db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'SELLER', 1)",
  ).run("Approved Home Seller", "9000000097");
  db.prepare(
    "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, ?, ?, ?, 'APPROVED')",
  ).run(seller.lastInsertRowid, "Home Seller", "Ward 4 Kasba Main Road", "Kasba, Purnia");

  const accessToken = jwt.sign(
    { role: "SELLER" },
    process.env.JWT_SECRET,
    {
      subject: String(seller.lastInsertRowid),
      expiresIn: "1h",
      issuer: "najakat-express",
      audience: "najakat-express-apps",
      algorithm: "HS256",
    },
  );

  const approvedBooking = {
    senderName: "Seller Person",
    senderPhone: "9000000098",
    pickupAddress: "Ward 4 Kasba Main Road",
    pickupLocality: "Kasba",
    pickupPostOffice: "Kasba S.O",
    pickupArea: "KASBA",
    pickupPincode: "854330",
    receiverName: "Receiver Person",
    receiverPhone: "9000000099",
    deliveryAddress: "Ward 2 Amour Main Road",
    deliveryLocality: "Amour",
    deliveryPostOffice: "Amour S.O",
    deliveryArea: "AMOUR",
    deliveryPincode: "854315",
    itemCategory: "STATIONERY",
    itemDescription: "Packed notebooks",
    weightKg: 2,
    paymentMethod: "CASH",
  };

  const whitespaceVariant = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...approvedBooking,
      pickupAddress: "Ward 4   Kasba Main Road",
    }),
  });
  assert.equal(whitespaceVariant.status, 201);

  for (const booking of [
    { ...approvedBooking, pickupAddress: "Different Unapproved Pickup Road" },
    { ...approvedBooking, pickupLocality: "Amour", pickupPostOffice: "Amour S.O", pickupArea: "AMOUR", pickupPincode: "854315" },
  ]) {
    const response = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(booking),
    });
    assert.equal(response.status, 403);
  }

  const created = db.prepare(
    "SELECT COUNT(*) AS count FROM parcels WHERE seller_id = ?",
  ).get(seller.lastInsertRowid).count;
  assert.equal(created, 1);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
