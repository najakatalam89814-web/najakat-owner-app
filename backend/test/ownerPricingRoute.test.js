import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-pricing-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "owner-pricing.sqlite");
process.env.JWT_SECRET = "test-owner-pricing-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pricing Owner', '9100000071', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pricing Customer', '9100000072', 'CUSTOMER')",
).run().lastInsertRowid);

db.prepare(`
  INSERT INTO parcel_pricing_tariff (
    id, base_fee_paise, per_km_paise, per_kg_paise,
    handling_fee_paise, packaging_fee_paise, company_commission_bps, updated_by
  ) VALUES (1, 10000, 1000, 500, 200, 300, 1000, ?)
`).run(ownerId);

db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, payment_method, status
  ) VALUES (
    'NRK-2026-000071', ?, 'Sender Person', '9100000073', 'Kasba, Purnia',
    'Receiver Person', '9100000074', 'Amour, Purnia', 'STATIONERY',
    'School notebooks', 2, 0, 'CASH', 'QUOTE_PENDING'
  )
`).run(customerId);

const ownerToken = jwt.sign({ role: "OWNER" }, process.env.JWT_SECRET, {
  subject: String(ownerId),
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  expiresIn: "5m",
  algorithm: "HS256",
});

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const headers = {
  Authorization: `Bearer ${ownerToken}`,
  "Content-Type": "application/json",
};
const trackingId = "NRK-2026-000071";
const expectedAmountPaise = 18150;

test("Owner pricing suggestion is calculated from the configured tariff", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/pricing-suggestion/${trackingId}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ distanceKm: 5 }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.suggestionStatus, "READY_FOR_OWNER_REVIEW");
  assert.equal(body.suggestedAmountPaise, expectedAmountPaise);
  assert.equal(body.canShowCustomerPrice, false);
});

test("price review rejects a client-tampered suggestion and accepts only the server-calculated amount", async () => {
  const url = `${baseUrl}/api/v1/owner/parcels/${trackingId}/price-review`;
  const makeBody = (amount) => ({
    aiSuggestedAmountPaise: amount,
    ownerProposedAmountPaise: 19000,
    approvedAmountPaise: 18500,
    aiBasis: {
      weightKg: 2,
      distanceKm: 5,
      factors: ["client-supplied text that must not be trusted"],
    },
    ownerNote: "Reviewed by Owner",
  });

  const tampered = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(makeBody(1)),
  });
  const tamperedBody = await tampered.json();
  assert.equal(tampered.status, 409);
  assert.equal(tamperedBody.priceSuggestionMismatch, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcel_price_reviews").get().count, 0);

  const accepted = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(makeBody(expectedAmountPaise)),
  });
  const acceptedBody = await accepted.json();
  assert.equal(accepted.status, 200);
  assert.equal(acceptedBody.customerQuoteConfirmed, false);

  const saved = db.prepare(
    "SELECT ai_suggested_amount_paise, ai_basis_json FROM parcel_price_reviews",
  ).get();
  assert.equal(saved.ai_suggested_amount_paise, expectedAmountPaise);
  assert.deepEqual(JSON.parse(saved.ai_basis_json), {
    weightKg: 2,
    distanceKm: 5,
    factors: ["Owner-configured tariff", "Owner-verified distance"],
  });
});

test("customer quote cannot be confirmed until the verified review matches its approved amount", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/parcels/${trackingId}/quote`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ amountPaise: 18500, note: "Owner-approved quote" }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "BOOKED");
  assert.equal(body.amountPaise, 18500);
  const parcel = db.prepare(
    "SELECT quoted_amount_paise, final_amount_paise, payment_status FROM parcels WHERE tracking_id = ?",
  ).get(trackingId);
  assert.deepEqual(parcel, {
    quoted_amount_paise: 18500,
    final_amount_paise: 18500,
    payment_status: "PENDING",
  });
});


test("customer cannot access Owner pricing controls", async () => {
  const customerToken = jwt.sign({ role: "CUSTOMER" }, process.env.JWT_SECRET, {
    subject: String(customerId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  const response = await fetch(`${baseUrl}/api/v1/owner/pricing-suggestion/${trackingId}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${customerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ distanceKm: 5 }),
  });
  assert.equal(response.status, 403);
});

test("missing Owner tariff never produces a guessed customer price", async () => {
  // Use a separate still-pending parcel; the primary fixture has already been quoted.
  db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method, status
    ) VALUES (
      'NRK-2026-000072', ?, 'Sender Person', '9100000073', 'Kasba, Purnia',
      'Receiver Person', '9100000074', 'Amour, Purnia', 'STATIONERY',
      'School notebooks', 2, 0, 'CASH', 'QUOTE_PENDING'
    )
  `).run(customerId);
  db.prepare("DELETE FROM parcel_pricing_tariff WHERE id = 1").run();
  const response = await fetch(`${baseUrl}/api/v1/owner/pricing-suggestion/NRK-2026-000072`, {
    method: "POST",
    headers,
    body: JSON.stringify({ distanceKm: 5 }),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.suggestionStatus, "NEEDS_OWNER_INPUT");
  assert.equal(body.canShowCustomerPrice, false);
  assert.equal(Object.hasOwn(body, "suggestedAmountPaise"), false);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});

// Regression coverage: client input cannot override server-owned pricing calculations.
