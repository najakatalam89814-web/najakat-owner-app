import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-packing-review-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "packing-review.sqlite");
process.env.JWT_SECRET = "test-packing-review-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Review Owner', '9200000001', 'OWNER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Review Seller', '9200000002', 'SELLER')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, 'Review Shop', 'Kasba', 'Kasba', 'APPROVED')",
).run(sellerId);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Review Customer', '9200000003', 'CUSTOMER')",
).run().lastInsertRowid);
const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category, item_description,
    weight_kg, quoted_amount_paise, final_amount_paise, payment_method, status
  ) VALUES (
    'NRK-2026-000777', ?, ?, 'Sender', '9200000011', 'Kasba',
    'Receiver', '9200000012', 'Amour', 'STATIONERY', 'Books',
    1.0, 10000, 10000, 'CASH', 'BOOKED'
  )
`).run(customerId, sellerId).lastInsertRowid);
db.prepare(`
  INSERT INTO seller_packing_records (
    parcel_id, seller_id, actual_weight_kg, length_cm, width_cm, height_cm, checklist_json
  ) VALUES (?, ?, 1.5, 20, 15, 10, '{}')
`).run(parcelId, sellerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

test("Owner-only packing review records decision without changing parcel weight or price", async () => {
  const forbidden = await fetch(`${baseUrl}/api/v1/owner/packing-reviews`, {
    headers: auth(sellerId, "SELLER"),
  });
  assert.equal(forbidden.status, 403);

  const list = await fetch(`${baseUrl}/api/v1/owner/packing-reviews`, {
    headers: auth(ownerId, "OWNER"),
  });
  const listBody = await list.json();
  assert.equal(list.status, 200);
  assert.equal(listBody.packingReviews.length, 1);
  assert.equal(listBody.packingReviews[0].tracking_id, "NRK-2026-000777");

  const decision = await fetch(
    `${baseUrl}/api/v1/owner/parcels/NRK-2026-000777/packing-review`,
    {
      method: "PATCH",
      headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "REVIEWED", note: "Weight checked by Owner" }),
    },
  );
  const decisionBody = await decision.json();
  assert.equal(decision.status, 200);
  assert.equal(decisionBody.reviewStatus, "REVIEWED");
  assert.equal(decisionBody.pricingChanged, false);
  assert.equal(decisionBody.bookedWeightChanged, false);

  const parcel = db.prepare(
    "SELECT weight_kg, quoted_amount_paise, final_amount_paise FROM parcels WHERE id = ?",
  ).get(parcelId);
  assert.equal(parcel.weight_kg, 1.0);
  assert.equal(parcel.quoted_amount_paise, 10000);
  assert.equal(parcel.final_amount_paise, 10000);

  const record = db.prepare(
    "SELECT review_status, reviewed_by, review_note FROM seller_packing_records WHERE parcel_id = ?",
  ).get(parcelId);
  assert.equal(record.review_status, "REVIEWED");
  assert.equal(record.reviewed_by, ownerId);
  assert.equal(record.review_note, "Weight checked by Owner");

  const audit = db.prepare(
    "SELECT action FROM audit_logs WHERE entity_id = ? AND action = 'OWNER_SELLER_PACKING_REVIEWED'",
  ).get(String(parcelId));
  assert.ok(audit);

  const pendingAfterReview = await fetch(`${baseUrl}/api/v1/owner/packing-reviews`, { headers: auth(ownerId, "OWNER") });
  assert.equal(pendingAfterReview.status, 200);
  assert.equal((await pendingAfterReview.json()).packingReviews.length, 0);

  const reviewedHistory = await fetch(`${baseUrl}/api/v1/owner/packing-reviews?status=REVIEWED`, { headers: auth(ownerId, "OWNER") });
  assert.equal(reviewedHistory.status, 200);
  assert.equal((await reviewedHistory.json()).packingReviews.length, 1);

  const duplicateDecision = await fetch(`${baseUrl}/api/v1/owner/parcels/NRK-2026-000777/packing-review`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "RECHECK_REQUIRED", note: "Second review attempt" }),
  });
  assert.equal(duplicateDecision.status, 409);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ? AND action = 'OWNER_SELLER_PACKING_REVIEWED'").get(String(parcelId)).count, 1);
});

test("packing review rejects missing or short Owner note", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner/parcels/NRK-2026-000777/packing-review`,
    {
      method: "PATCH",
      headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "RECHECK_REQUIRED", note: "No" }),
    },
  );
  assert.equal(response.status, 400);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
