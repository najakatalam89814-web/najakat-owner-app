import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-seller-ledger-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "ledger.sqlite");
process.env.JWT_SECRET = "test-seller-ledger-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Ledger Seller', '9110000301', 'SELLER')",
).run().lastInsertRowid);
const otherSellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other Seller', '9110000302', 'SELLER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Ledger Customer', '9110000303', 'CUSTOMER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Ledger Delivery', '9110000304', 'DELIVERY')",
).run().lastInsertRowid);
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Ledger Owner', '9110000305', 'OWNER')",
).run().lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
}

test("Seller ledger shows only that Seller's recorded earnings and totals", async () => {
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 12500, 'PENDING', 'Parcel earning test')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 5000, 'PAID', 'Settled parcel earning test')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'SELLER_EARNING', 99000, 'PAID')",
  ).run(otherSellerId);

  const response = await fetch(`${baseUrl}/api/v1/parcels/seller-payments`, {
    headers: { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.totals.pendingPaise, 12500);
  assert.equal(body.totals.approvedPaise, 0);
  assert.equal(body.totals.paidPaise, 5000);
  assert.equal(body.entries.length, 2);
  assert.ok(body.entries.every((entry) => entry.entry_type === "SELLER_EARNING"));
  assert.equal(body.entries.some((entry) => entry.amount_paise === 99000), false);
});

test("Seller ledger denies Customer and unauthenticated requests", async () => {
  const customerResponse = await fetch(`${baseUrl}/api/v1/parcels/seller-payments`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(customerResponse.status, 403);

  const anonymousResponse = await fetch(`${baseUrl}/api/v1/parcels/seller-payments`);
  assert.equal(anonymousResponse.status, 401);
});


test("Delivery Partner earnings endpoint shows only recorded delivery ledger entries", async () => {
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 8400, 'PENDING', 'Completed delivery earning test')",
  ).run(deliveryId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'DELIVERY_EARNING', 3200, 'PAID')",
  ).run(deliveryId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'SELLER_EARNING', 99000, 'PAID')",
  ).run(deliveryId);

  const response = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings`, {
    headers: { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.totals.pendingPaise, 8400);
  assert.equal(body.totals.approvedPaise, 0);
  assert.equal(body.totals.paidPaise, 3200);
  assert.equal(body.entries.length, 2);
  assert.ok(body.entries.every((entry) => entry.entry_type === "DELIVERY_EARNING"));
});

test("Delivery earnings endpoint denies other roles and anonymous requests", async () => {
  const sellerResponse = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings`, {
    headers: { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` },
  });
  assert.equal(sellerResponse.status, 403);

  const anonymousResponse = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings`);
  assert.equal(anonymousResponse.status, 401);
});


test("Owner can review and approve a pending payout ledger entry with audit trail", async () => {
  const inserted = db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 7650, 'PENDING', 'Owner review test')",
  ).run(deliveryId);
  const entryId = Number(inserted.lastInsertRowid);
  const commission = db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'COMPANY_COMMISSION', 1200, 'PENDING', 'Company revenue test')",
  ).run(ownerId);
  const commissionId = Number(commission.lastInsertRowid);
  const headers = { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` };

  const listResponse = await fetch(`${baseUrl}/api/v1/owner/payout-ledger?status=PENDING`, { headers });
  const listBody = await listResponse.json();
  assert.equal(listResponse.status, 200);
  assert.ok(listBody.entries.some((entry) => entry.id === entryId && entry.amount_paise === 7650));
  assert.ok(!listBody.entries.some((entry) => entry.id === commissionId));

  const approveResponse = await fetch(`${baseUrl}/api/v1/owner/payout-ledger/${entryId}/approval`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const approveBody = await approveResponse.json();
  assert.equal(approveResponse.status, 200);
  assert.equal(approveBody.status, "APPROVED");
  assert.match(approveBody.message, /does not mean money has been transferred/);

  const audit = db.prepare(
    "SELECT action FROM audit_logs WHERE entity_type = 'PAYOUT_LEDGER' AND entity_id = ?",
  ).get(String(entryId));
  assert.equal(audit.action, "PAYOUT_LEDGER_APPROVED");

  const repeatResponse = await fetch(`${baseUrl}/api/v1/owner/payout-ledger/${entryId}/approval`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(repeatResponse.status, 409);

  const commissionApproval = await fetch(`${baseUrl}/api/v1/owner/payout-ledger/${commissionId}/approval`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(commissionApproval.status, 409);
});

test("Only Owner can access payout ledger review", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/payout-ledger`, {
    headers: { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` },
  });
  assert.equal(response.status, 403);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
