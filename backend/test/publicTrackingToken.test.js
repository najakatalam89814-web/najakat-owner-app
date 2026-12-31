import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-secure-tracking-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "tracking.sqlite");
process.env.JWT_SECRET = "test-secure-tracking-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("secure public tracking resolves a random token without storing or exposing plaintext", async () => {
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Secure Tracking Customer", "9000000081");
  const token = "A".repeat(43);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const parcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method,
      public_tracking_token_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000081", customer.lastInsertRowid, "Sender", "9000000082",
    "PRIVATE PICKUP ADDRESS", "Receiver", "9000000083", "PRIVATE DELIVERY ADDRESS",
    "STATIONERY", "PRIVATE ITEM DESCRIPTION", 1, 10000, "CASH", tokenHash,
  );
  db.prepare(
    "INSERT INTO parcel_events (parcel_id, event_type, description, location) VALUES (?, ?, ?, ?)",
  ).run(parcel.lastInsertRowid, "BOOKED", "PRIVATE EVENT DESCRIPTION", "PRIVATE HUB LOCATION");

  const stored = db.prepare(
    "SELECT public_tracking_token_hash FROM parcels WHERE id = ?",
  ).get(parcel.lastInsertRowid);
  assert.equal(stored.public_tracking_token_hash, tokenHash);
  assert.notEqual(stored.public_tracking_token_hash, token);

  const response = await fetch(`${baseUrl}/api/v1/parcels/track/token/${token}`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.parcel.tracking_id, "NRK-2026-000081");
  assert.deepEqual(Object.keys(body.events[0]).sort(), ["created_at", "event_type"]);
  const serialized = JSON.stringify(body);
  for (const privateValue of [
    "PRIVATE PICKUP ADDRESS",
    "PRIVATE DELIVERY ADDRESS",
    "PRIVATE ITEM DESCRIPTION",
    "PRIVATE EVENT DESCRIPTION",
    "PRIVATE HUB LOCATION",
    "9000000082",
    "9000000083",
  ]) {
    assert.equal(serialized.includes(privateValue), false);
  }

  const accessToken = jwt.sign(
    { role: "CUSTOMER" },
    process.env.JWT_SECRET,
    { subject: String(customer.lastInsertRowid), expiresIn: "1h", issuer: "najakat-express", audience: "najakat-express-apps", algorithm: "HS256" },
  );
  const detailResponse = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000081`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert.equal(detailResponse.status, 200);
  const detailBody = await detailResponse.json();
  assert.equal(Object.hasOwn(detailBody.parcel, "public_tracking_token_hash"), false);
  assert.equal(JSON.stringify(detailBody).includes(tokenHash), false);
});

test("malformed and unknown secure tracking tokens return the same not-found response", async () => {
  const malformed = await fetch(`${baseUrl}/api/v1/parcels/track/token/not-a-token`);
  const unknown = await fetch(`${baseUrl}/api/v1/parcels/track/token/${"B".repeat(43)}`);
  assert.equal(malformed.status, 404);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await malformed.json(), await unknown.json());
});


test("authenticated parcel owner can issue and rotate a token without exposing its hash", async () => {
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Token Reissue Customer", "9000000086");
  const otherCustomer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Other Customer", "9000000087");
  const parcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000086", customer.lastInsertRowid, "Sender", "9000000088",
    "Private pickup", "Receiver", "9000000089", "Private delivery",
    "STATIONERY", "Notebook", 1, 10000, "CASH",
  );
  const authToken = (userId) => jwt.sign(
    { role: "CUSTOMER" },
    process.env.JWT_SECRET,
    { subject: String(userId), expiresIn: "1h", issuer: "najakat-express", audience: "najakat-express-apps", algorithm: "HS256" },
  );

  const unauthenticated = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000086/tracking-token`, { method: "POST" });
  assert.equal(unauthenticated.status, 401);

  const forbidden = await fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000086/tracking-token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${authToken(otherCustomer.lastInsertRowid)}` },
  });
  assert.equal(forbidden.status, 404);

  const issue = async () => fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000086/tracking-token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${authToken(customer.lastInsertRowid)}` },
  });
  const firstResponse = await issue();
  assert.equal(firstResponse.status, 201);
  const firstBody = await firstResponse.json();
  assert.equal(firstBody.trackingId, "NRK-2026-000086");
  assert.match(firstBody.publicTrackingToken, /^[A-Za-z0-9_-]{43}$/);
  const firstHash = createHash("sha256").update(firstBody.publicTrackingToken).digest("hex");
  assert.equal(db.prepare("SELECT public_tracking_token_hash FROM parcels WHERE id = ?").get(parcel.lastInsertRowid).public_tracking_token_hash, firstHash);

  const secondResponse = await issue();
  assert.equal(secondResponse.status, 201);
  const secondBody = await secondResponse.json();
  assert.notEqual(secondBody.publicTrackingToken, firstBody.publicTrackingToken);
  const secondHash = createHash("sha256").update(secondBody.publicTrackingToken).digest("hex");
  assert.equal(db.prepare("SELECT public_tracking_token_hash FROM parcels WHERE id = ?").get(parcel.lastInsertRowid).public_tracking_token_hash, secondHash);

  const oldToken = await fetch(`${baseUrl}/api/v1/parcels/track/token/${firstBody.publicTrackingToken}`);
  const currentToken = await fetch(`${baseUrl}/api/v1/parcels/track/token/${secondBody.publicTrackingToken}`);
  assert.equal(oldToken.status, 404);
  assert.equal(currentToken.status, 200);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});

test("seller can issue a secure token only for a parcel belonging to that seller", async () => {
  const seller = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'SELLER')",
  ).run("Authorized Seller", "9000000091");
  const otherSeller = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'SELLER')",
  ).run("Other Seller", "9000000092");
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Seller Parcel Customer", "9000000093");
  const parcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000091", customer.lastInsertRowid, seller.lastInsertRowid,
    "Seller", "9000000094", "Private pickup", "Receiver", "9000000095",
    "Private delivery", "STATIONERY", "Notebook", 1, 10000, "CASH",
  );
  const authToken = (userId, role) => jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { subject: String(userId), expiresIn: "1h", issuer: "najakat-express", audience: "najakat-express-apps", algorithm: "HS256" },
  );
  const issue = (userId) => fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000091/tracking-token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${authToken(userId, "SELLER")}` },
  });

  const foreignParcel = await issue(otherSeller.lastInsertRowid);
  assert.equal(foreignParcel.status, 404);
  assert.equal(db.prepare("SELECT public_tracking_token_hash FROM parcels WHERE id = ?").get(parcel.lastInsertRowid).public_tracking_token_hash, null);

  const ownParcel = await issue(seller.lastInsertRowid);
  assert.equal(ownParcel.status, 201);
  const body = await ownParcel.json();
  assert.match(body.publicTrackingToken, /^[A-Za-z0-9_-]{43}$/);
  const expectedHash = createHash("sha256").update(body.publicTrackingToken).digest("hex");
  assert.equal(db.prepare("SELECT public_tracking_token_hash FROM parcels WHERE id = ?").get(parcel.lastInsertRowid).public_tracking_token_hash, expectedHash);
});
