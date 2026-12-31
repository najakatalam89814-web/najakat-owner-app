import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-operations-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "operations.sqlite");
process.env.JWT_SECRET = "test-owner-operations-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Operations Owner', '9100000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Operations Customer', '9100000002', 'CUSTOMER')",
).run().lastInsertRowid);

const approvedPartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Approved Partner', '9100000003', 'DELIVERY')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', 'BR-11-TEST', 'Kasba, Purnia', 'APPROVED')",
).run(approvedPartnerId);

const secondApprovedPartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Second Approved Partner', '9100000006', 'DELIVERY')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', 'BR-11-TEST-2', 'Kasba, Purnia', 'APPROVED')",
).run(secondApprovedPartnerId);

const pendingPartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pending Partner', '9100000004', 'DELIVERY')",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', 'BR-11-PENDING', 'Kasba, Purnia', 'PENDING')",
).run(pendingPartnerId);

const inactivePartnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Inactive Partner', '9100000005', 'DELIVERY', 0)",
).run().lastInsertRowid);
db.prepare(
  "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', 'BR-11-INACTIVE', 'Kasba, Purnia', 'APPROVED')",
).run(inactivePartnerId);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id,
    sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg,
    quoted_amount_paise, final_amount_paise, payment_method,
    payment_status, status
  ) VALUES (
    'NRK-2026-000001', ?, ?,
    'Sender', '9100000011', 'Kasba',
    'Receiver', '9100000012', 'Amour',
    'STATIONERY', 'Notebook parcel', 1.5,
    15000, 15000, 'CASH', 'PAID', 'OUT_FOR_DELIVERY'
  )
`).run(customerId, approvedPartnerId).lastInsertRowid);

db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference, verified_at) VALUES (?, 15000, 'CASH', 'PAID', 'CASH-TEST-1', datetime('now'))",
).run(parcelId);
db.prepare(
  "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'DELIVERY_EARNING', 3000, 'PENDING')",
).run(approvedPartnerId, parcelId);
db.prepare(
  "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'COMPANY_COMMISSION', 2000, 'APPROVED')",
).run(ownerId, parcelId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId = ownerId, role = "OWNER") {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

test("delivery partner directory is Owner-only", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/owner-operations/delivery-partners`);
  assert.equal(unauthenticated.status, 401);

  const customer = await fetch(`${baseUrl}/api/v1/owner-operations/delivery-partners`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customer.status, 403);
});

test("Owner sees only active approved partners and can filter by service area", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?serviceArea=Kasba%2C%20Purnia`,
    { headers: auth() },
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.deliveryPartners.length, 2);
  assert.deepEqual(
    body.deliveryPartners.map((partner) => partner.id).sort((a, b) => a - b),
    [approvedPartnerId, secondApprovedPartnerId].sort((a, b) => a - b),
  );
});

test("delivery partner service-area filter ignores letter case and surrounding spaces", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?serviceArea=%20kasba%2C%20purnia%20`,
    { headers: auth() },
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.pagination.total, 2);
  assert.equal(body.deliveryPartners.length, 2);
});

test("delivery partner directory supports bounded pagination", async () => {
  const first = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?limit=1&offset=0`,
    { headers: auth() },
  );
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.deliveryPartners.length, 1);
  assert.equal(firstBody.pagination.limit, 1);
  assert.equal(firstBody.pagination.offset, 0);
  assert.equal(firstBody.pagination.total, 2);
  assert.equal(firstBody.pagination.hasMore, true);

  const second = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?limit=1&offset=1`,
    { headers: auth() },
  );
  const secondBody = await second.json();
  assert.equal(second.status, 200);
  assert.equal(secondBody.deliveryPartners.length, 1);
  assert.equal(secondBody.pagination.offset, 1);
  assert.equal(secondBody.pagination.total, 2);
  assert.equal(secondBody.pagination.hasMore, false);
  assert.notEqual(firstBody.deliveryPartners[0].id, secondBody.deliveryPartners[0].id);

  const invalid = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?limit=101`,
    { headers: auth() },
  );
  assert.equal(invalid.status, 400);
});

test("delivery partner directory rejects unknown filters", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/delivery-partners?unknown=value`,
    { headers: auth() },
  );
  assert.equal(response.status, 400);
});

test("Owner can view parcel payment and payout summary only", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-000001/financial-summary`,
    { headers: auth() },
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.parcel.trackingId, "NRK-2026-000001");
  assert.equal(body.parcel.finalAmountPaise, 15000);
  assert.equal(body.payments.length, 1);
  assert.equal(body.earningsLedger.length, 2);
});

test("financial summary rejects invalid or missing tracking IDs", async () => {
  const invalid = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/invalid/financial-summary`,
    { headers: auth() },
  );
  assert.equal(invalid.status, 400);

  const missing = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-999999/financial-summary`,
    { headers: auth() },
  );
  assert.equal(missing.status, 404);
});

test("Owner activity log is restricted to authenticated Owner accounts", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/owner/audit-logs`);
  assert.equal(unauthenticated.status, 401);

  const customer = await fetch(`${baseUrl}/api/v1/owner/audit-logs`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customer.status, 403);
});

test("Owner activity log supports action filtering and bounded pagination", async () => {
  const insertLog = db.prepare(`
    INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertLog.run(ownerId, "AUDIT_TEST_MATCH", "TEST_ENTITY", "test-1", JSON.stringify({ source: "first" }));
  insertLog.run(ownerId, "AUDIT_TEST_OTHER", "TEST_ENTITY", "test-2", JSON.stringify({ source: "second" }));
  insertLog.run(ownerId, "AUDIT_TEST_MATCH", "TEST_ENTITY", "test-3", JSON.stringify({ source: "third" }));

  const first = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?limit=2&offset=0`,
    { headers: auth() },
  );
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.success, true);
  assert.equal(firstBody.auditLogs.length, 2);
  assert.equal(firstBody.pagination.limit, 2);
  assert.equal(firstBody.pagination.offset, 0);
  assert.equal(firstBody.pagination.total, 3);
  assert.equal(firstBody.pagination.hasMore, true);
  assert.equal(typeof firstBody.auditLogs[0].createdAt, "string");
  assert.equal(typeof firstBody.auditLogs[0].details, "object");

  const second = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?limit=2&offset=2`,
    { headers: auth() },
  );
  const secondBody = await second.json();
  assert.equal(second.status, 200);
  assert.equal(secondBody.auditLogs.length, 1);
  assert.equal(secondBody.pagination.offset, 2);
  assert.equal(secondBody.pagination.total, 3);
  assert.equal(secondBody.pagination.hasMore, false);

  const filtered = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?action=AUDIT_TEST_MATCH&limit=10`,
    { headers: auth() },
  );
  const filteredBody = await filtered.json();
  assert.equal(filtered.status, 200);
  assert.equal(filteredBody.pagination.total, 2);
  assert.equal(filteredBody.auditLogs.length, 2);
  assert.ok(filteredBody.auditLogs.every((entry) => entry.action === "AUDIT_TEST_MATCH"));

  const partialMatch = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?action=AUDIT_TEST&limit=10`,
    { headers: auth() },
  );
  const partialMatchBody = await partialMatch.json();
  assert.equal(partialMatch.status, 200);
  assert.equal(partialMatchBody.pagination.total, 0);
  assert.equal(partialMatchBody.auditLogs.length, 0);

  const injectionLike = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?action=AUDIT_TEST_MATCH%27%20OR%201%3D1--&limit=10`,
    { headers: auth() },
  );
  const injectionLikeBody = await injectionLike.json();
  assert.equal(injectionLike.status, 200);
  assert.equal(injectionLikeBody.pagination.total, 0);
  assert.equal(injectionLikeBody.auditLogs.length, 0);

  const invalidLimit = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?limit=101`,
    { headers: auth() },
  );
  assert.equal(invalidLimit.status, 400);

  const invalidOffset = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?offset=-1`,
    { headers: auth() },
  );
  assert.equal(invalidOffset.status, 400);

  const unknownFilter = await fetch(
    `${baseUrl}/api/v1/owner/audit-logs?unexpected=value`,
    { headers: auth() },
  );
  assert.equal(unknownFilter.status, 400);
});

test("Owner company revenue is private, paginated, and keeps totals independent of page", async () => {
  db.prepare(
    "INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'COMPANY_COMMISSION', 3000, 'PENDING')",
  ).run(ownerId, parcelId);

  const first = await fetch(
    `${baseUrl}/api/v1/owner/company-revenue?limit=1&offset=0`,
    { headers: auth() },
  );
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.success, true);
  assert.equal(firstBody.entries.length, 1);
  assert.equal(firstBody.totals.totalCommissionPaise, 5000);
  assert.equal(firstBody.totals.entryCount, 2);
  assert.equal(firstBody.pagination.limit, 1);
  assert.equal(firstBody.pagination.offset, 0);
  assert.equal(firstBody.pagination.total, 2);
  assert.equal(firstBody.pagination.hasMore, true);

  const second = await fetch(
    `${baseUrl}/api/v1/owner/company-revenue?limit=1&offset=1`,
    { headers: auth() },
  );
  const secondBody = await second.json();
  assert.equal(second.status, 200);
  assert.equal(secondBody.entries.length, 1);
  assert.equal(secondBody.pagination.offset, 1);
  assert.equal(secondBody.pagination.total, 2);
  assert.equal(secondBody.pagination.hasMore, false);
  assert.notEqual(firstBody.entries[0].id, secondBody.entries[0].id);

  const denied = await fetch(`${baseUrl}/api/v1/owner/company-revenue`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(denied.status, 403);

  const invalid = await fetch(
    `${baseUrl}/api/v1/owner/company-revenue?limit=101`,
    { headers: auth() },
  );
  assert.equal(invalid.status, 400);

  const unknownFilter = await fetch(
    `${baseUrl}/api/v1/owner/company-revenue?unexpected=value`,
    { headers: auth() },
  );
  assert.equal(unknownFilter.status, 400);
});

test("Owner cannot assign a parcel to a Delivery Partner approved for a different pickup block", async () => {
  const mismatchPartnerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Amour Partner', '9100000007', 'DELIVERY')",
  ).run().lastInsertRowid);
  db.prepare(
    "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', 'BR-11-AMOUR', 'Amour, Purnia', 'APPROVED')",
  ).run(mismatchPartnerId);

  const trackingId = "NRK-2026-000003";
  const parcelIdForMismatch = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address, pickup_area,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, payment_status, status
    ) VALUES (?, ?, 'Sender', '9100000011', 'Kasba', 'KASBA',
      'Receiver', '9100000012', 'Amour', 'STATIONERY',
      'Notebook parcel', 1.5, 15000, 15000, 'CASH', 'PAID', 'BOOKED')
  `).run(trackingId, customerId).lastInsertRowid);

  const response = await fetch(`${baseUrl}/api/v1/owner/parcels/${trackingId}/assign-delivery`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ deliveryPartnerId: mismatchPartnerId }),
  });
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.equal(db.prepare("SELECT delivery_partner_id, status FROM parcels WHERE id = ?").get(parcelIdForMismatch).delivery_partner_id, null);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelIdForMismatch).status, "BOOKED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'PARCEL_PICKUP_ASSIGNED'").get(String(parcelIdForMismatch)).count, 0);
});

test("Owner can assign paid parcels to matching approved Delivery Partners in all 14 Purnia blocks", async () => {
  const areas = [
    ["PURNIA_EAST", "Purnia East"], ["KASBA", "Kasba"], ["AMOUR", "Amour"],
    ["BAISA", "Baisa"], ["BAISI", "Baisi"], ["BANMANKHI", "Banmankhi"],
    ["BARHARA_KOTHI", "Barhara Kothi"], ["BHAWANIPUR", "Bhawanipur"],
    ["DAGARUA", "Dagarua"], ["DHAMDAHA", "Dhamdaha"], ["JALALGARH", "Jalalgarh"],
    ["KRITYANAND_NAGAR", "Krityanand Nagar"], ["RUPAULI", "Rupauli"], ["SRINAGAR", "Srinagar"],
  ];

  for (let index = 0; index < areas.length; index += 1) {
    const [pickupArea, blockName] = areas[index];
    const phone = String(9199000100 + index);
    const partnerId = Number(db.prepare(
      "INSERT INTO users (full_name, phone, role, is_active) VALUES (?, ?, 'DELIVERY', 1)",
    ).run(`Partner ${blockName}`, phone).lastInsertRowid);
    db.prepare(
      "INSERT INTO delivery_profiles (user_id, vehicle_type, vehicle_number, service_area, approval_status) VALUES (?, 'TWO_WHEELER', ?, ?, 'APPROVED')",
    ).run(partnerId, `BR-11-T${String(index).padStart(3, "0")}`, `${blockName}, Purnia`);

    const trackingId = `NRK-2026-${String(100100 + index).padStart(6, "0")}`;
    const parcelId = Number(db.prepare(`
      INSERT INTO parcels (
        tracking_id, customer_id, sender_name, sender_phone, pickup_address, pickup_area,
        receiver_name, receiver_phone, delivery_address, item_category,
        item_description, weight_kg, quoted_amount_paise, final_amount_paise,
        payment_method, payment_status, status
      ) VALUES (?, ?, 'Sender', ?, ?, ?,
        'Receiver', ?, 'Delivery Address', 'STATIONERY',
        'Test parcel', 1, 10000, 10000, 'CASH', 'PAID', 'BOOKED')
    `).run(trackingId, customerId, phone, blockName, pickupArea, phone).lastInsertRowid);

    const response = await fetch(`${baseUrl}/api/v1/owner/parcels/${trackingId}/assign-delivery`, {
      method: "PATCH",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ deliveryPartnerId: partnerId }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, `${blockName}: ${body.message}`);
    assert.equal(body.status, "PICKUP_ASSIGNED");
    const saved = db.prepare("SELECT delivery_partner_id, status FROM parcels WHERE id = ?").get(parcelId);
    assert.equal(saved.delivery_partner_id, partnerId);
    assert.equal(saved.status, "PICKUP_ASSIGNED");
  }
});

test("Owner cannot assign the same parcel twice or replace its assigned partner", async () => {
  const assignableTrackingId = "NRK-2026-000002";
  const assignableParcelId = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address, pickup_area,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, payment_status, status
    ) VALUES (?, ?, 'Sender', '9100000011', 'Kasba', 'KASBA',
      'Receiver', '9100000012', 'Amour', 'STATIONERY',
      'Notebook parcel', 1.5, 15000, 15000, 'CASH', 'PAID', 'BOOKED')
  `).run(assignableTrackingId, customerId).lastInsertRowid);

  const first = await fetch(`${baseUrl}/api/v1/owner/parcels/${assignableTrackingId}/assign-delivery`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ deliveryPartnerId: approvedPartnerId }),
  });
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.status, "PICKUP_ASSIGNED");

  const second = await fetch(`${baseUrl}/api/v1/owner/parcels/${assignableTrackingId}/assign-delivery`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ deliveryPartnerId: secondApprovedPartnerId }),
  });
  assert.equal(second.status, 409);

  const saved = db.prepare("SELECT delivery_partner_id, status FROM parcels WHERE id = ?").get(assignableParcelId);
  assert.equal(saved.delivery_partner_id, approvedPartnerId);
  assert.equal(saved.status, "PICKUP_ASSIGNED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'PICKUP_ASSIGNED'").get(assignableParcelId).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'PARCEL_PICKUP_ASSIGNED'").get(String(assignableParcelId)).count, 1);
});

test("Owner manages serviceable localities with verification and audit safeguards", async () => {
  const denied = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(denied.status, 403);

  const outsideLaunchArea = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      localityName: "Test Ward Outside",
      blockName: "Araria",
      postOfficeName: "Araria S.O.",
      pincode: "854311",
    }),
  });
  assert.equal(outsideLaunchArea.status, 400);

  const createdResponse = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      localityName: "Test Ward 7",
      blockName: "kAsBa",
      postOfficeName: "Kasba S.O.",
      pincode: "854330",
    }),
  });
  const created = await createdResponse.json();
  assert.equal(createdResponse.status, 201);
  assert.equal(created.status, "PENDING_VERIFICATION");
  assert.equal(db.prepare("SELECT block_name FROM serviceable_localities WHERE id = ?").get(created.localityId).block_name, "Kasba");

  const duplicate = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      localityName: "Test Ward 7",
      blockName: "Kasba",
      postOfficeName: "Kasba S.O.",
      pincode: "854330",
    }),
  });
  assert.equal(duplicate.status, 409);

  const prematureActivation = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities/${created.localityId}/status`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "ACTIVE" }),
  });
  assert.equal(prematureActivation.status, 400);

  const activated = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities/${created.localityId}/status`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      status: "ACTIVE",
      verificationSource: "Official postal directory checked for test",
      verifiedAt: "2026-12-25T10:00:00.000Z",
    }),
  });
  assert.equal(activated.status, 200);

  const stored = db.prepare("SELECT status, approved_by, verification_source FROM serviceable_localities WHERE id = ?").get(created.localityId);
  assert.equal(stored.status, "ACTIVE");
  assert.equal(stored.approved_by, ownerId);
  assert.equal(stored.verification_source, "Official postal directory checked for test");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'SERVICEABLE_LOCALITY' AND entity_id = ? AND action = 'SERVICEABILITY_STATUS_CHANGED'").get(String(created.localityId)).count, 1);

  const paused = await fetch(`${baseUrl}/api/v1/owner-operations/serviceable-localities/${created.localityId}/status`, {
    method: "PATCH",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "PAUSED", note: "Test pause" }),
  });
  assert.equal(paused.status, 200);
  const pausedRecord = db.prepare("SELECT status, approved_by, approved_at FROM serviceable_localities WHERE id = ?").get(created.localityId);
  assert.equal(pausedRecord.status, "PAUSED");
  assert.equal(pausedRecord.approved_by, null);
  assert.equal(pausedRecord.approved_at, null);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});

test("quote confirmation endpoint remains owner-only", async () => {
  const denied = await fetch(`${baseUrl}/api/v1/owner/parcels/NRK-2026-000001/quote`, {
    method: "PATCH",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ amountPaise: 15000 }),
  });
  assert.equal(denied.status, 403);
});


test("Owner expense records validate real calendar dates and create an audit trail", async () => {
  const invalid = await fetch(`${baseUrl}/api/v1/owner/expenses`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "FUEL",
      amountPaise: 12500,
      description: "Test fuel expense",
      paymentMethod: "CASH",
      expenseDate: "2026-02-30",
    }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM owner_expenses").get().count, 0);

  const created = await fetch(`${baseUrl}/api/v1/owner/expenses`, {
    method: "POST",
    headers: { ...auth(), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "FUEL",
      amountPaise: 12500,
      description: "Test fuel expense",
      paymentMethod: "CASH",
      expenseDate: "2026-12-26",
      receiptReference: "FUEL-TEST-001",
    }),
  });
  const body = await created.json();
  assert.equal(created.status, 201);
  assert.equal(body.success, true);
  assert.equal(body.expense.amountPaise, 12500);
  const stored = db.prepare("SELECT category, amount_paise, expense_date, created_by FROM owner_expenses WHERE id = ?").get(body.expense.id);
  assert.equal(stored.category, "FUEL");
  assert.equal(stored.amount_paise, 12500);
  assert.equal(stored.expense_date, "2026-12-26");
  assert.equal(stored.created_by, ownerId);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'OWNER_EXPENSE_RECORDED' AND entity_id = ?").get(String(body.expense.id)).count, 1);

  const denied = await fetch(`${baseUrl}/api/v1/owner/expenses`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "FUEL",
      amountPaise: 12500,
      description: "Customer must not create Owner expense",
      paymentMethod: "CASH",
      expenseDate: "2026-12-26",
    }),
  });
  assert.equal(denied.status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM owner_expenses").get().count, 1);

  const report = await fetch(`${baseUrl}/api/v1/owner/expenses?date=2026-12-26&limit=1&offset=0`, {
    headers: auth(),
  });
  const reportBody = await report.json();
  assert.equal(report.status, 200);
  assert.equal(reportBody.expenses.length, 1);
  assert.equal(reportBody.totals.amountPaise, 12500);
  assert.equal(reportBody.totals.count, 1);
  assert.equal(reportBody.pagination.hasMore, false);

  const privateReport = await fetch(`${baseUrl}/api/v1/owner/expenses`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(privateReport.status, 403);

  const invalidFilter = await fetch(`${baseUrl}/api/v1/owner/expenses?date=2026-02-30`, {
    headers: auth(),
  });
  assert.equal(invalidFilter.status, 400);
});
