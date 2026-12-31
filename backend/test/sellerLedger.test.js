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

test("Seller earnings filters paginate entries without changing lifetime totals", async () => {
  const response = await fetch(`${baseUrl}/api/v1/parcels/seller-payments?status=PAID&limit=1&offset=0`, {
    headers: { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` },
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.entries.length, 1);
  assert.ok(body.entries.every((entry) => entry.status === "PAID"));
  assert.equal(body.totals.pendingPaise, 12500);
  assert.equal(body.totals.paidPaise, 5000);
  assert.equal(body.pagination.total, 1);
  assert.equal(body.pagination.hasMore, false);

  const invalid = await fetch(`${baseUrl}/api/v1/parcels/seller-payments?status=FAILED`, {
    headers: { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` },
  });
  assert.equal(invalid.status, 400);
});

test("Customer parcel history includes payment method and final amount for its own bookings", async () => {
  db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, payment_status, status
    ) VALUES (
      'NRK-2026-000091', ?, 'Sender', '9111111111', 'Pickup address',
      'Receiver', '9222222222', 'Delivery address', 'STATIONERY',
      'Documents and stationery', 2.5, 2500, 3000, 'UPI', 'PENDING', 'BOOKED'
    )
  `).run(customerId);

  const response = await fetch(`${baseUrl}/api/v1/parcels?limit=100&page=1`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.parcels.length, 1);
  assert.equal(body.parcels[0].tracking_id, "NRK-2026-000091");
  assert.equal(body.parcels[0].payment_method, "UPI");
  assert.equal(body.parcels[0].payment_status, "PENDING");
  assert.equal(body.parcels[0].final_amount_paise, 3000);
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

test("Delivery earnings filters paginate entries without changing lifetime totals", async () => {
  const response = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings?status=PAID&limit=1&offset=0`, {
    headers: { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` },
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.entries.length, 1);
  assert.ok(body.entries.every((entry) => entry.status === "PAID"));
  assert.equal(body.totals.pendingPaise, 8400);
  assert.equal(body.totals.paidPaise, 3200);
  assert.equal(body.pagination.total, 1);
  assert.equal(body.pagination.hasMore, false);

  const invalid = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings?limit=101`, {
    headers: { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` },
  });
  assert.equal(invalid.status, 400);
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

test("simultaneous Owner approval requests approve a payout ledger entry only once", async () => {
  const inserted = db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 6200, 'PENDING', 'Concurrent approval test')",
  ).run(deliveryId);
  const entryId = Number(inserted.lastInsertRowid);
  const headers = {
    Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}`,
    "Content-Type": "application/json",
  };

  const responses = await Promise.all([
    fetch(`${baseUrl}/api/v1/owner/payout-ledger/${entryId}/approval`, {
      method: "PATCH", headers, body: JSON.stringify({}),
    }),
    fetch(`${baseUrl}/api/v1/owner/payout-ledger/${entryId}/approval`, {
      method: "PATCH", headers, body: JSON.stringify({}),
    }),
  ]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  const entry = db.prepare("SELECT status FROM payout_ledger WHERE id = ?").get(entryId);
  assert.equal(entry.status, "APPROVED");
  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PAYOUT_LEDGER_APPROVED' AND entity_id = ?",
  ).get(String(entryId)).count;
  assert.equal(auditCount, 1);
});

test("Owner company revenue view lists commission separately and cannot approve it as a partner payout", async () => {
  const before = db.prepare(
    "SELECT COALESCE(SUM(amount_paise), 0) AS total, COUNT(*) AS count FROM payout_ledger WHERE entry_type = 'COMPANY_COMMISSION'",
  ).get();
  const inserted = db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'COMPANY_COMMISSION', 4321, 'APPROVED', 'Company retained revenue')",
  ).run(ownerId);
  const entryId = Number(inserted.lastInsertRowid);
  const headers = { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` };

  const response = await fetch(`${baseUrl}/api/v1/owner/company-revenue?limit=10&offset=0`, { headers });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.totals.totalCommissionPaise, before.total + 4321);
  assert.equal(body.totals.entryCount, before.count + 1);
  assert.equal(body.pagination.hasMore, false);
  assert.ok(body.entries.some((entry) => entry.id === entryId && entry.amount_paise === 4321));

  const customerResponse = await fetch(`${baseUrl}/api/v1/owner/company-revenue`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(customerResponse.status, 403);
  const invalidResponse = await fetch(`${baseUrl}/api/v1/owner/company-revenue?limit=101`, { headers });
  assert.equal(invalidResponse.status, 400);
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
