import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-hub-scan-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "hub.sqlite");
process.env.JWT_SECRET = "test-hub-scan-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Hub Customer', '9110000011', 'CUSTOMER')",
).run().lastInsertRowid);
const assignedDeliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Assigned Delivery', '9110000012', 'DELIVERY')",
).run().lastInsertRowid);
const otherDeliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other Delivery', '9110000013', 'DELIVERY')",
).run().lastInsertRowid);
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Hub Owner', '9110000014', 'OWNER')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
    pickup_address, receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg, quoted_amount_paise,
    final_amount_paise, payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000092', ?, ?, 'Sender', '9111111111',
    'Kasba, Purnia', 'Receiver', '9222222222', 'Amour, Purnia',
    'STATIONERY', 'Hub scan test parcel', 2.0, 5000, 5000, 'CASH', 'PAID', 'PICKED_UP'
  )
`).run(customerId, assignedDeliveryId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId, role = "DELIVERY") {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}
async function scan(userId, scanType, packageCondition = "GOOD", role = "DELIVERY", trackingId = "NRK-2026-000092") {
  return fetch(`${baseUrl}/api/v1/parcels/${trackingId}/hub-scan`, {
    method: "POST",
    headers: auth(userId, role),
    body: JSON.stringify({ scanType, hubName: "NAJAKAT EXPRESS Kasba Hub", weightKg: 2.0, packageCondition }),
  });
}

const ownerParcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, final_amount_paise,
    payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000093', ?, 'Sender', '9111111115', 'Kasba, Purnia',
    'Receiver', '9222222225', 'Amour, Purnia', 'STATIONERY',
    'Owner hub scan test parcel', 3.0, 6000, 6000, 'CASH', 'PAID', 'PICKED_UP'
  )
`).run(customerId).lastInsertRowid);

test("only assigned Delivery Partner can receive and dispatch parcel at hub", async () => {
  const denied = await scan(otherDeliveryId, "HUB_RECEIVED");
  assert.equal(denied.status, 404);

  const received = await scan(assignedDeliveryId, "HUB_RECEIVED");
  assert.equal(received.status, 200);
  assert.equal((await received.json()).status, "HUB_RECEIVED");

  // Repeating a receipt must not create a second scan or advance the parcel.
  const duplicateReceipt = await scan(assignedDeliveryId, "HUB_RECEIVED");
  assert.equal(duplicateReceipt.status, 409);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(parcelId).count, 1);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "HUB_RECEIVED");

  // Ownership must be checked again for dispatch, not only for hub receipt.
  const otherPartnerDispatch = await scan(otherDeliveryId, "HUB_DISPATCHED");
  assert.equal(otherPartnerDispatch.status, 404);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "HUB_RECEIVED");

  const damagedDispatch = await scan(assignedDeliveryId, "HUB_DISPATCHED", "DAMAGED");
  assert.equal(damagedDispatch.status, 409);

  const dispatched = await scan(assignedDeliveryId, "HUB_DISPATCHED", "GOOD");
  assert.equal(dispatched.status, 200);
  assert.equal((await dispatched.json()).status, "OUT_FOR_DELIVERY");

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(parcelId).count, 2);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "OUT_FOR_DELIVERY");
});

test("a parcel recorded as damaged at receipt cannot be dispatched by changing the dispatch condition", async () => {
  const damagedParcelId = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (
      'NRK-2026-000094', ?, ?, 'Sender', '9111111116',
      'Kasba, Purnia', 'Receiver', '9222222226', 'Amour, Purnia',
      'STATIONERY', 'Damaged receipt test parcel', 2.0, 5000, 5000, 'CASH', 'PAID', 'PICKED_UP'
    )
  `).run(customerId, assignedDeliveryId).lastInsertRowid);

  const receivedDamaged = await scan(assignedDeliveryId, "HUB_RECEIVED", "DAMAGED", "DELIVERY", "NRK-2026-000094");
  assert.equal(receivedDamaged.status, 200);

  const attemptedGoodDispatch = await scan(assignedDeliveryId, "HUB_DISPATCHED", "GOOD", "DELIVERY", "NRK-2026-000094");
  assert.equal(attemptedGoodDispatch.status, 409);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(damagedParcelId).status, "HUB_RECEIVED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(damagedParcelId).count, 1);
});

test("a repack-required parcel stays on hold even when dispatch is requested as good", async () => {
  const trackingId = "NRK-2026-000098";
  const parcelIdForHold = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (
      ?, ?, ?, 'Sender', '9111111198', 'Kasba, Purnia',
      'Receiver', '9222222298', 'Amour, Purnia', 'STATIONERY',
      'Repack required test parcel', 2.0, 5000, 5000, 'CASH', 'PAID', 'PICKED_UP'
    )
  `).run(trackingId, customerId, assignedDeliveryId).lastInsertRowid);

  const received = await scan(assignedDeliveryId, "HUB_RECEIVED", "REPACK_REQUIRED", "DELIVERY", trackingId);
  assert.equal(received.status, 200);

  const dispatch = await scan(assignedDeliveryId, "HUB_DISPATCHED", "GOOD", "DELIVERY", trackingId);
  assert.equal(dispatch.status, 409);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelIdForHold).status, "HUB_RECEIVED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(parcelIdForHold).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'OUT_FOR_DELIVERY'").get(parcelIdForHold).count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'HUB_DISPATCHED'").get(String(parcelIdForHold)).count, 0);
});

test("Owner can record hub receipt and dispatch with audit history", async () => {
  const received = await scan(ownerId, "HUB_RECEIVED", "GOOD", "OWNER", "NRK-2026-000093");
  assert.equal(received.status, 200);
  assert.equal((await received.json()).status, "HUB_RECEIVED");

  const unassignedDispatch = await scan(ownerId, "HUB_DISPATCHED", "GOOD", "OWNER", "NRK-2026-000093");
  assert.equal(unassignedDispatch.status, 409);
  assert.match((await unassignedDispatch.json()).message, /Assign a Delivery Partner/);
  db.prepare("UPDATE parcels SET delivery_partner_id = ? WHERE id = ?").run(assignedDeliveryId, ownerParcelId);

  const dispatched = await scan(ownerId, "HUB_DISPATCHED", "GOOD", "OWNER", "NRK-2026-000093");
  assert.equal(dispatched.status, 200);
  assert.equal((await dispatched.json()).status, "OUT_FOR_DELIVERY");

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(ownerParcelId).count, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action IN ('HUB_RECEIVED', 'HUB_DISPATCHED')").get(String(ownerParcelId)).count, 2);
});

test("only Owner can read recent hub scan history with parcel and scanner details", async () => {
  const ownerResponse = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?limit=10`, { headers: auth(ownerId, "OWNER") });
  assert.equal(ownerResponse.status, 200);
  const payload = await ownerResponse.json();
  assert.equal(payload.success, true);
  assert.ok(payload.scans.length >= 2);
  assert.equal(payload.scans[0].tracking_id, "NRK-2026-000093");
  assert.equal(payload.scans[0].scanned_by_name, "Hub Owner");
  assert.ok(["HUB_RECEIVED", "HUB_DISPATCHED"].includes(payload.scans[0].scan_type));

  const deliveryResponse = await fetch(`${baseUrl}/api/v1/parcels/hub-scans`, { headers: auth(assignedDeliveryId, "DELIVERY") });
  assert.equal(deliveryResponse.status, 403);

  const customerResponse = await fetch(`${baseUrl}/api/v1/parcels/hub-scans`, { headers: auth(customerId, "CUSTOMER") });
  assert.equal(customerResponse.status, 403);
});
test("Owner Hub Scan History supports bounded pagination and tracking or hub-name search", async () => {
  const firstPage = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?limit=1&offset=0`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(firstPage.status, 200);
  const firstPayload = await firstPage.json();
  assert.equal(firstPayload.pagination.limit, 1);
  assert.equal(firstPayload.pagination.offset, 0);
  assert.ok(firstPayload.pagination.total >= 2);
  assert.equal(firstPayload.scans.length, 1);
  assert.equal(firstPayload.pagination.hasMore, true);

  const secondPage = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?limit=1&offset=1`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(secondPage.status, 200);
  const secondPayload = await secondPage.json();
  assert.equal(secondPayload.scans.length, 1);
  assert.notEqual(secondPayload.scans[0].id, firstPayload.scans[0].id);

  const trackingSearch = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?q=NRK-2026-000093`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(trackingSearch.status, 200);
  const searchPayload = await trackingSearch.json();
  assert.ok(searchPayload.scans.length >= 2);
  assert.ok(searchPayload.scans.every((scanRecord) => scanRecord.tracking_id === "NRK-2026-000093"));
  assert.equal(searchPayload.pagination.total, searchPayload.scans.length);

  const hubSearch = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?q=Kasba%20Hub`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(hubSearch.status, 200);
  const hubPayload = await hubSearch.json();
  assert.ok(hubPayload.scans.length >= 2);

  const invalid = await fetch(`${baseUrl}/api/v1/parcels/hub-scans?limit=201`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(invalid.status, 400);
});

test("Owner hub action queue returns only hub-relevant parcels with safe pagination", async () => {
  const firstPage = await fetch(`${baseUrl}/api/v1/parcels?hubQueue=true&limit=2&page=1`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(firstPage.status, 200);
  const firstPayload = await firstPage.json();
  assert.equal(firstPayload.pagination.total, 4);
  assert.equal(firstPayload.pagination.hasMore, true);
  assert.equal(firstPayload.parcels.length, 2);
  assert.ok(firstPayload.parcels.every((parcel) =>
    ["PICKED_UP", "HUB_RECEIVED", "OUT_FOR_DELIVERY"].includes(parcel.status)
  ));

  const secondPage = await fetch(`${baseUrl}/api/v1/parcels?hubQueue=true&limit=2&page=2`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(secondPage.status, 200);
  const secondPayload = await secondPage.json();
  assert.equal(secondPayload.parcels.length, 2);
  assert.notEqual(secondPayload.parcels[0].tracking_id, firstPayload.parcels[0].tracking_id);

  const forbidden = await fetch(`${baseUrl}/api/v1/parcels?hubQueue=true`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(forbidden.status, 403);

  const invalid = await fetch(`${baseUrl}/api/v1/parcels?hubQueue=maybe`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(invalid.status, 400);
});

test("parcel list pagination totals stay scoped to each authenticated role", async () => {
  const expectedCustomerTotal = db.prepare("SELECT COUNT(*) AS total FROM parcels WHERE customer_id = ?").get(customerId).total;
  const expectedOwnerTotal = db.prepare("SELECT COUNT(*) AS total FROM parcels").get().total;
  const customerPage = await fetch(`${baseUrl}/api/v1/parcels?limit=1&page=1`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customerPage.status, 200);
  const customerPayload = await customerPage.json();
  assert.equal(customerPayload.pagination.total, expectedCustomerTotal);
  assert.equal(customerPayload.pagination.totalPages, expectedCustomerTotal);
  assert.ok(expectedCustomerTotal >= 2);
  assert.equal(customerPayload.pagination.hasMore, true);
  assert.equal(customerPayload.parcels.length, 1);

  const customerSecondPage = await fetch(`${baseUrl}/api/v1/parcels?limit=1&page=2`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customerSecondPage.status, 200);
  const secondPayload = await customerSecondPage.json();
  assert.equal(secondPayload.pagination.hasMore, expectedCustomerTotal > 2);
  assert.notEqual(secondPayload.parcels[0].tracking_id, customerPayload.parcels[0].tracking_id);

  const expectedDeliveryTotal = db.prepare("SELECT COUNT(*) AS total FROM parcels WHERE delivery_partner_id = ?").get(assignedDeliveryId).total;
  const deliveryPage = await fetch(`${baseUrl}/api/v1/parcels?limit=1&page=1`, {
    headers: auth(assignedDeliveryId, "DELIVERY"),
  });
  assert.equal(deliveryPage.status, 200);
  const deliveryPayload = await deliveryPage.json();
  assert.equal(deliveryPayload.pagination.total, expectedDeliveryTotal);
  assert.equal(deliveryPayload.parcels.length, Math.min(1, expectedDeliveryTotal));

  const otherDeliveryPage = await fetch(`${baseUrl}/api/v1/parcels?limit=1&page=1`, {
    headers: auth(otherDeliveryId, "DELIVERY"),
  });
  assert.equal(otherDeliveryPage.status, 200);
  const otherDeliveryPayload = await otherDeliveryPage.json();
  assert.equal(otherDeliveryPayload.pagination.total, 0);
  assert.equal(otherDeliveryPayload.pagination.totalPages, 0);
  assert.equal(otherDeliveryPayload.pagination.hasMore, false);

  const ownerPage = await fetch(`${baseUrl}/api/v1/parcels?limit=1&page=1`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(ownerPage.status, 200);
  assert.equal((await ownerPage.json()).pagination.total, expectedOwnerTotal);
});


test("simultaneous hub receipt scans create exactly one scan, event, and audit record", async () => {
  const concurrentTrackingId = "NRK-2026-000095";
  const concurrentParcelId = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (
      ?, ?, ?, 'Sender', '9111111120', 'Kasba, Purnia',
      'Receiver', '9222222230', 'Amour, Purnia', 'STATIONERY',
      'Concurrent hub scan test', 2.0, 5000, 5000, 'CASH', 'PAID', 'PICKED_UP'
    )
  `).run(concurrentTrackingId, customerId, assignedDeliveryId).lastInsertRowid);

  const responses = await Promise.all([
    scan(assignedDeliveryId, "HUB_RECEIVED", "GOOD", "DELIVERY", concurrentTrackingId),
    scan(assignedDeliveryId, "HUB_RECEIVED", "GOOD", "DELIVERY", concurrentTrackingId),
  ]);

  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(concurrentParcelId).status, "HUB_RECEIVED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(concurrentParcelId).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'HUB_RECEIVED'").get(concurrentParcelId).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'HUB_RECEIVED'").get(String(concurrentParcelId)).count, 1);
});


test("simultaneous pickup confirmations create only one pickup event and audit entry", async () => {
  const trackingId = "NRK-2026-000096";
  const pickupParcelId = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, delivery_partner_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address,
      item_category, item_description, weight_kg, quoted_amount_paise,
      final_amount_paise, payment_method, payment_status, status
    ) VALUES (
      ?, ?, ?, 'Sender', '9111111130', 'Kasba, Purnia',
      'Receiver', '9222222240', 'Amour, Purnia', 'STATIONERY',
      'Concurrent pickup test', 1.0, 3000, 3000, 'CASH', 'PAID', 'PICKUP_ASSIGNED'
    )
  `).run(trackingId, customerId, assignedDeliveryId).lastInsertRowid);

  const confirm = () => fetch(`${baseUrl}/api/v1/parcels/${trackingId}/pickup-confirmation`, {
    method: "POST",
    headers: auth(assignedDeliveryId),
  });
  const responses = await Promise.all([confirm(), confirm()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(pickupParcelId).status, "PICKED_UP");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'PICKED_UP'").get(pickupParcelId).count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PARCEL' AND entity_id = ? AND action = 'PARCEL_PICKED_UP'").get(String(pickupParcelId)).count, 1);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
