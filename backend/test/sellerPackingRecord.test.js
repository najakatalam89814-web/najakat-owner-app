import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-seller-packing-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "packing.sqlite");
process.env.JWT_SECRET = "test-seller-packing-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function addSeller(phone, name) {
  const userId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'SELLER', 1)",
  ).run(name, phone).lastInsertRowid);
  db.prepare(
    "INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area, approval_status) VALUES (?, ?, ?, 'Kasba, Purnia', 'APPROVED')",
  ).run(userId, name + " Shop", "Ward 2, Kasba, Purnia");
  return userId;
}
const sellerId = addSeller("9110000301", "Packing Seller");
const otherSellerId = addSeller("9110000302", "Other Seller");
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Packing Customer', '9110000303', 'CUSTOMER')",
).run().lastInsertRowid);

function addParcel(trackingId, ownerId, status = "QUOTE_PENDING") {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category, item_description,
      weight_kg, quoted_amount_paise, payment_method, status
    ) VALUES (?, ?, ?, 'Sender', '9111111111', 'Kasba, Purnia',
      'Receiver', '9222222222', 'Amour, Purnia', 'STATIONERY', 'Packing test parcel',
      2.0, 7500, 'CASH', ?)
  `).run(trackingId, customerId, ownerId, status).lastInsertRowid);
}
const parcelId = addParcel("NRK-2026-000101", sellerId);
const otherParcelId = addParcel("NRK-2026-000102", otherSellerId);
const pickedUpParcelId = addParcel("NRK-2026-000103", sellerId, "PICKED_UP");
const authTestParcelId = addParcel("NRK-2026-000104", sellerId);
const inactiveTestParcelId = addParcel("NRK-2026-000105", sellerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function tokenFor(userId, role = "SELLER") {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
}
const checklist = {
  itemAndQuantityChecked: true,
  fragileItemCushioned: true,
  securePackagingUsed: true,
  packageSealedAndNoLeak: true,
  customerAndPickupDetailsChecked: true,
  restrictedAndPerishableItemsExcluded: true,
};
const packing = {
  actualWeightKg: 2.5, lengthCm: 30, widthCm: 20, heightCm: 15, checklist,
};
async function savePacking(userId, trackingId, body = packing, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (options.role !== null) headers.Authorization = `Bearer ${tokenFor(userId, options.role ?? "SELLER")}`;
  return fetch(`${baseUrl}/api/v1/seller/parcels/${trackingId}/packing`, {
    method: "PUT", headers, body: JSON.stringify(body),
  });
}

test("Seller packing record is saved, audited and never changes booked price or weight", async () => {
  const response = await savePacking(sellerId, "NRK-2026-000101");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.saved, true);
  assert.equal(result.requiresOwnerReview, true);
  assert.equal(result.pricingChanged, false);

  const stored = db.prepare(
    "SELECT actual_weight_kg, length_cm, width_cm, height_cm, checklist_json FROM seller_packing_records WHERE parcel_id = ?",
  ).get(parcelId);
  assert.equal(stored.actual_weight_kg, 2.5);
  assert.equal(stored.length_cm, 30);
  assert.equal(JSON.parse(stored.checklist_json).itemAndQuantityChecked, true);

  const parcel = db.prepare("SELECT weight_kg, quoted_amount_paise, status FROM parcels WHERE id = ?").get(parcelId);
  assert.equal(parcel.weight_kg, 2);
  assert.equal(parcel.quoted_amount_paise, 7500);
  assert.equal(parcel.status, "QUOTE_PENDING");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'SELLER_PACKING_RECORD_SAVED' AND entity_id = ?").get(String(parcelId)).count, 1);
});


test("A revised packing record reopens Owner review and clears the previous decision", async () => {
  db.prepare("UPDATE seller_packing_records SET review_status = 'REVIEWED', reviewed_by = ?, reviewed_at = datetime('now'), review_note = 'Previously checked' WHERE parcel_id = ?").run(sellerId, parcelId);

  const revisedPacking = { ...packing, actualWeightKg: 2.75, lengthCm: 32 };
  const response = await savePacking(sellerId, "NRK-2026-000101", revisedPacking);
  assert.equal(response.status, 200);
  const stored = db.prepare("SELECT actual_weight_kg, length_cm, review_status, reviewed_by, reviewed_at, review_note FROM seller_packing_records WHERE parcel_id = ?").get(parcelId);
  assert.equal(stored.actual_weight_kg, 2.75);
  assert.equal(stored.length_cm, 32);
  assert.equal(stored.review_status, "PENDING");
  assert.equal(stored.reviewed_by, null);
  assert.equal(stored.reviewed_at, null);
  assert.equal(stored.review_note, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'SELLER_PACKING_RECORD_SAVED' AND entity_id = ?").get(String(parcelId)).count, 2);

  const parcel = db.prepare("SELECT weight_kg, quoted_amount_paise FROM parcels WHERE id = ?").get(parcelId);
  assert.equal(parcel.weight_kg, 2);
  assert.equal(parcel.quoted_amount_paise, 7500);
});

test("Seller cannot save packing against another Seller parcel", async () => {
  const response = await savePacking(sellerId, "NRK-2026-000102");
  assert.equal(response.status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM seller_packing_records WHERE parcel_id = ?").get(otherParcelId).count, 0);
});

test("Packing cannot be changed after pickup and incomplete checklist is rejected", async () => {
  const afterPickup = await savePacking(sellerId, "NRK-2026-000103");
  assert.equal(afterPickup.status, 409);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM seller_packing_records WHERE parcel_id = ?").get(pickedUpParcelId).count, 0);

  const incomplete = await savePacking(sellerId, "NRK-2026-000101", {
    ...packing, checklist: { ...checklist, packageSealedAndNoLeak: false },
  });
  assert.equal(incomplete.status, 400);
});


test("Packing endpoint requires authentication and Seller role", async () => {
  const unauthenticated = await savePacking(sellerId, "NRK-2026-000104", packing, { role: null });
  assert.equal(unauthenticated.status, 401);

  const wrongRole = await savePacking(customerId, "NRK-2026-000104", packing, { role: "CUSTOMER" });
  assert.equal(wrongRole.status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM seller_packing_records WHERE parcel_id = ?").get(authTestParcelId).count, 0);
});

test("Packing endpoint rejects invalid measurements and inactive Seller accounts", async () => {
  const invalidWeight = await savePacking(sellerId, "NRK-2026-000105", { ...packing, actualWeightKg: 0 });
  assert.equal(invalidWeight.status, 400);

  const invalidDimension = await savePacking(sellerId, "NRK-2026-000105", { ...packing, lengthCm: 2001 });
  assert.equal(invalidDimension.status, 400);

  db.prepare("UPDATE users SET is_active = 0 WHERE id = ?").run(sellerId);
  try {
    const inactiveSeller = await savePacking(sellerId, "NRK-2026-000105");
    assert.equal(inactiveSeller.status, 401);
  } finally {
    db.prepare("UPDATE users SET is_active = 1 WHERE id = ?").run(sellerId);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM seller_packing_records WHERE parcel_id = ?").get(inactiveTestParcelId).count, 0);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
