import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-support-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "support.sqlite");
process.env.JWT_SECRET = "test-support-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createUser(name, phone, role) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(name, phone, role).lastInsertRowid);
}

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

const ownerId = createUser("Support Owner", "9120000001", "OWNER");
const customerId = createUser("Support Customer", "9120000002", "CUSTOMER");
const otherCustomerId = createUser("Other Customer", "9120000003", "CUSTOMER");
const ownerHeaders = { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}`, "Content-Type": "application/json" };
const customerHeaders = { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}`, "Content-Type": "application/json" };
const otherCustomerHeaders = { Authorization: `Bearer ${tokenFor(otherCustomerId, "CUSTOMER")}`, "Content-Type": "application/json" };

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, payment_method
  ) VALUES (
    'NRK-2026-000991', ?, 'Sender', '9000000001', 'Kasba, Purnia',
    'Receiver', '9000000002', 'Amour, Purnia', 'STATIONERY',
    'Books and pens', 2.0, 10000, 'CASH'
  )
`).run(customerId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function request(path, { method = "GET", headers = customerHeaders, body } = {}) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("customer can submit and view own parcel complaint; other customer cannot link that parcel", async () => {
  const denied = await request("/api/v1/support/complaints", {
    method: "POST",
    headers: otherCustomerHeaders,
    body: { trackingId: "NRK-2026-000991", category: "DELIVERY", message: "Parcel delivery status is not updating." },
  });
  assert.equal(denied.status, 404);

  const created = await request("/api/v1/support/complaints", {
    method: "POST",
    body: { trackingId: "NRK-2026-000991", category: "DELIVERY", message: "Parcel delivery status is not updating." },
  });
  assert.equal(created.status, 201);
  const ticket = await created.json();
  assert.equal(ticket.status, "OPEN");
  assert.ok(ticket.ticketId > 0);

  const ownList = await request("/api/v1/support/complaints");
  assert.equal(ownList.status, 200);
  const ownBody = await ownList.json();
  assert.equal(ownBody.pagination.total, 1);
  assert.equal(ownBody.complaints[0].tracking_id, "NRK-2026-000991");

  const otherList = await request("/api/v1/support/complaints", { headers: otherCustomerHeaders });
  assert.equal((await otherList.json()).pagination.total, 0);
});

test("only Owner can review and resolve support tickets; changes are audited", async () => {
  const ticketId = db.prepare("SELECT id FROM support_tickets WHERE user_id = ?").get(customerId).id;

  const forbidden = await request(`/api/v1/support/owner/complaints/${ticketId}`, {
    method: "PATCH",
    headers: customerHeaders,
    body: { status: "RESOLVED", resolutionNote: "Resolved after checking parcel." },
  });
  assert.equal(forbidden.status, 403);

  const ownerList = await request("/api/v1/support/owner/complaints", { headers: ownerHeaders });
  assert.equal(ownerList.status, 200);
  assert.equal((await ownerList.json()).pagination.total, 1);

  const updated = await request(`/api/v1/support/owner/complaints/${ticketId}`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: { status: "RESOLVED", resolutionNote: "Resolved after checking parcel." },
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).status, "RESOLVED");

  const customerList = await request("/api/v1/support/complaints", { headers: customerHeaders });
  assert.equal((await customerList.json()).complaints[0].status, "RESOLVED");

  const audit = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'SUPPORT_TICKET' AND entity_id = ?",
  ).get(String(ticketId));
  assert.equal(audit.count, 2);
});

test("closing a complaint requires a reason and closed tickets cannot be reopened", async () => {
  const created = await request("/api/v1/support/complaints", {
    method: "POST",
    body: { category: "OTHER", message: "I need help with a general parcel question." },
  });
  assert.equal(created.status, 201);
  const ticketId = (await created.json()).ticketId;

  const missingReason = await request(`/api/v1/support/owner/complaints/${ticketId}`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: { status: "REJECTED" },
  });
  assert.equal(missingReason.status, 400);

  const rejected = await request(`/api/v1/support/owner/complaints/${ticketId}`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: { status: "REJECTED", resolutionNote: "यह शिकायत नीति के दायरे में नहीं आती।" },
  });
  assert.equal(rejected.status, 200);

  const reopen = await request(`/api/v1/support/owner/complaints/${ticketId}`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: { status: "OPEN" },
  });
  assert.equal(reopen.status, 409);
});

test("complaint input is validated and Owner cannot submit a customer complaint", async () => {
  const invalid = await request("/api/v1/support/complaints", {
    method: "POST",
    body: { category: "UNKNOWN", message: "short" },
  });
  assert.equal(invalid.status, 400);

  const ownerPost = await request("/api/v1/support/complaints", {
    method: "POST",
    headers: ownerHeaders,
    body: { category: "OTHER", message: "This should not be accepted for Owner." },
  });
  assert.equal(ownerPost.status, 403);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
