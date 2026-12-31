import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-payout-allocation-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "payout.sqlite");
process.env.JWT_SECRET = "test-payout-allocation-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payout Owner', '9110000701', 'OWNER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payout Seller', '9110000702', 'SELLER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payout Delivery', '9110000703', 'DELIVERY')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payout Customer', '9110000704', 'CUSTOMER')",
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

function createParcel({ trackingId, seller = true, status = "DELIVERED", paymentStatus = "PAID" }) {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, seller_id, delivery_partner_id, sender_name, sender_phone,
      pickup_address, receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, payment_status, status, delivered_at
    ) VALUES (?, ?, ?, ?, 'Sender', '9110000101', 'Pickup address Kasba Purnia',
      'Receiver', '9110000102', 'Delivery address Amour Purnia', 'STATIONERY',
      'Parcel contents', 2, 10000, 10000, 'CASH', ?, ?, datetime('now'))
  `).run(trackingId, customerId, seller ? sellerId : null, deliveryId, paymentStatus, status).lastInsertRowid);
}

async function allocate(trackingId, body, role = "OWNER", userId = ownerId) {
  return fetch(`${baseUrl}/api/v1/owner/parcels/${trackingId}/payout-allocation`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenFor(userId, role)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("Owner can record pending payout amounts only after paid delivery, without duplicates", async () => {
  const trackingId = "NRK-2026-000701";
  createParcel({ trackingId });

  const notOwner = await allocate(trackingId, {
    sellerEarningPaise: 3000, deliveryEarningPaise: 2000, note: "Owner verified allocation",
  }, "SELLER", sellerId);
  assert.equal(notOwner.status, 403);

  const excessive = await allocate(trackingId, {
    sellerEarningPaise: 9000, deliveryEarningPaise: 2000, note: "Amounts exceed collection",
  });
  assert.equal(excessive.status, 400);

  const response = await allocate(trackingId, {
    sellerEarningPaise: 3000, deliveryEarningPaise: 2000, note: "Owner verified allocation",
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(body.entries.length, 3);
  assert.equal(body.entries.find((entry) => entry.entryType === "COMPANY_COMMISSION").amountPaise, 5000);

  const rows = db.prepare(
    "SELECT user_id, entry_type, amount_paise, status FROM payout_ledger WHERE parcel_id = (SELECT id FROM parcels WHERE tracking_id = ?)",
  ).all(trackingId);
  assert.equal(rows.length, 3);
  assert.equal(rows.find((row) => row.entry_type === "SELLER_EARNING").amount_paise, 3000);
  assert.equal(rows.find((row) => row.entry_type === "DELIVERY_EARNING").amount_paise, 2000);
  assert.equal(rows.find((row) => row.entry_type === "COMPANY_COMMISSION").amount_paise, 5000);
  assert.equal(rows.find((row) => row.entry_type === "COMPANY_COMMISSION").user_id, ownerId);
  assert.equal(rows.find((row) => row.entry_type === "COMPANY_COMMISSION").status, "APPROVED");
  assert.ok(rows.filter((row) => row.entry_type !== "COMPANY_COMMISSION").every((row) => row.status === "PENDING"));

  const duplicate = await allocate(trackingId, {
    sellerEarningPaise: 3000, deliveryEarningPaise: 2000, note: "Duplicate allocation attempt",
  });
  assert.equal(duplicate.status, 409);
});

test("Owner payout ledger returns stable totals and filtered pagination metadata", async () => {
  const baseline = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise
    FROM payout_ledger
    WHERE entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING')
  `).get();
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'SELLER_EARNING', 4100, 'PENDING')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'DELIVERY_EARNING', 2200, 'PAID')",
  ).run(deliveryId);

  const headers = { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` };
  const response = await fetch(`${baseUrl}/api/v1/owner/payout-ledger?status=PAID&limit=1&offset=0`, { headers });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.ok(body.entries.every((entry) => entry.status === "PAID"));
  assert.equal(body.totals.pendingPaise, Number(baseline.pending_paise) + 4100);
  assert.equal(body.totals.paidPaise, Number(baseline.paid_paise) + 2200);
  assert.equal(body.pagination.limit, 1);
  assert.equal(body.pagination.offset, 0);
  assert.equal(body.pagination.total, 1);
  assert.equal(body.pagination.hasMore, false);

  const invalid = await fetch(`${baseUrl}/api/v1/owner/payout-ledger?status=FAILED`, { headers });
  assert.equal(invalid.status, 400);
});

test("simultaneous Owner payout allocation requests create only one ledger allocation", async () => {
  const trackingId = "NRK-2026-000705";
  createParcel({ trackingId });
  const body = {
    sellerEarningPaise: 2500,
    deliveryEarningPaise: 1500,
    note: "Concurrent allocation protection",
  };

  const responses = await Promise.all([
    allocate(trackingId, body),
    allocate(trackingId, body),
  ]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const rows = db.prepare(
    "SELECT entry_type, amount_paise FROM payout_ledger WHERE parcel_id = (SELECT id FROM parcels WHERE tracking_id = ?)",
  ).all(trackingId);
  assert.equal(rows.length, 3);
  assert.equal(rows.find((row) => row.entry_type === "SELLER_EARNING").amount_paise, 2500);
  assert.equal(rows.find((row) => row.entry_type === "DELIVERY_EARNING").amount_paise, 1500);
  assert.equal(rows.find((row) => row.entry_type === "COMPANY_COMMISSION").amount_paise, 6000);

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PARCEL_PAYOUT_ALLOCATION_CREATED' AND entity_id = (SELECT CAST(id AS TEXT) FROM parcels WHERE tracking_id = ?)",
  ).get(trackingId).count;
  assert.equal(auditCount, 1);
});

test("Owner cannot allocate payouts for unpaid or undelivered parcels", async () => {
  const unpaidTracking = "NRK-2026-000702";
  createParcel({ trackingId: unpaidTracking, paymentStatus: "PENDING" });
  const unpaid = await allocate(unpaidTracking, {
    sellerEarningPaise: 1000, deliveryEarningPaise: 1000, note: "Must remain blocked",
  });
  assert.equal(unpaid.status, 409);

  const undeliveredTracking = "NRK-2026-000703";
  createParcel({ trackingId: undeliveredTracking, status: "OUT_FOR_DELIVERY" });
  const undelivered = await allocate(undeliveredTracking, {
    sellerEarningPaise: 1000, deliveryEarningPaise: 1000, note: "Must remain blocked",
  });
  assert.equal(undelivered.status, 409);
});

test("Customer-originated parcel records Delivery earning without inventing Seller earning", async () => {
  const trackingId = "NRK-2026-000704";
  createParcel({ trackingId, seller: false });
  const response = await allocate(trackingId, {
    sellerEarningPaise: 0, deliveryEarningPaise: 1500, note: "Delivery amount confirmed by Owner",
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.entries.length, 2);
  assert.equal(body.entries.find((entry) => entry.entryType === "DELIVERY_EARNING").amountPaise, 1500);
  assert.equal(body.entries.find((entry) => entry.entryType === "COMPANY_COMMISSION").amountPaise, 8500);
});
 

test("Seller and Delivery earnings endpoints expose only the signed-in partner's own ledger", async () => {
  const otherSellerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Other Seller', '9110000705', 'SELLER')",
  ).run().lastInsertRowid);
  const otherDeliveryId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Other Delivery', '9110000706', 'DELIVERY')",
  ).run().lastInsertRowid);

  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 3200, 'PENDING', 'Seller own record')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 9900, 'PAID', 'Private other Seller record')",
  ).run(otherSellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 1800, 'APPROVED', 'Delivery own record')",
  ).run(deliveryId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 8800, 'PAID', 'Private other Delivery record')",
  ).run(otherDeliveryId);

  const sellerResponse = await fetch(`${baseUrl}/api/v1/parcels/seller-payments?limit=10&offset=0`, {
    headers: { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` },
  });
  const sellerBody = await sellerResponse.json();
  assert.equal(sellerResponse.status, 200);
  assert.ok(sellerBody.entries.some((entry) => entry.reference_note === "Seller own record"));
  assert.ok(sellerBody.entries.every((entry) => entry.entry_type === "SELLER_EARNING"));
  assert.ok(sellerBody.totals.pendingPaise >= 3200);
  assert.equal(JSON.stringify(sellerBody).includes("Private other Seller record"), false);

  const deliveryResponse = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings?limit=10&offset=0`, {
    headers: { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` },
  });
  const deliveryBody = await deliveryResponse.json();
  assert.equal(deliveryResponse.status, 200);
  assert.ok(deliveryBody.entries.some((entry) => entry.reference_note === "Delivery own record"));
  assert.ok(deliveryBody.entries.every((entry) => entry.entry_type === "DELIVERY_EARNING"));
  assert.ok(deliveryBody.totals.approvedPaise >= 1800);
  assert.equal(JSON.stringify(deliveryBody).includes("Private other Delivery record"), false);

  const ownerOnSellerEndpoint = await fetch(`${baseUrl}/api/v1/parcels/seller-payments`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  assert.equal(ownerOnSellerEndpoint.status, 403);
  const customerOnDeliveryEndpoint = await fetch(`${baseUrl}/api/v1/parcels/delivery-earnings`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(customerOnDeliveryEndpoint.status, 403);
});

test("partner earnings endpoints validate filters and keep totals independent of the page filter", async () => {
  const headers = { Authorization: `Bearer ${tokenFor(sellerId, "SELLER")}` };
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 5100, 'PENDING', 'Pagination pending record')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'SELLER_EARNING', 6200, 'PAID', 'Pagination paid record')",
  ).run(sellerId);

  const filtered = await fetch(
    `${baseUrl}/api/v1/parcels/seller-payments?status=PENDING&limit=1&offset=0`,
    { headers },
  );
  const filteredBody = await filtered.json();
  assert.equal(filtered.status, 200);
  assert.ok(filteredBody.entries.every((entry) => entry.status === "PENDING"));
  assert.equal(filteredBody.pagination.limit, 1);
  assert.equal(filteredBody.pagination.offset, 0);
  assert.equal(filteredBody.pagination.hasMore, true);
  assert.ok(filteredBody.totals.paidPaise >= 6200);
  assert.ok(filteredBody.totals.pendingPaise >= 5100);

  const invalidStatus = await fetch(
    `${baseUrl}/api/v1/parcels/seller-payments?status=REVERSED`,
    { headers },
  );
  assert.equal(invalidStatus.status, 400);

  const excessiveLimit = await fetch(
    `${baseUrl}/api/v1/parcels/seller-payments?limit=101`,
    { headers },
  );
  assert.equal(excessiveLimit.status, 400);

  const secondPage = await fetch(
    `${baseUrl}/api/v1/parcels/seller-payments?status=PENDING&limit=1&offset=1`,
    { headers },
  );
  const secondPageBody = await secondPage.json();
  assert.equal(secondPage.status, 200);
  assert.equal(secondPageBody.pagination.offset, 1);
  assert.equal(
    secondPageBody.pagination.hasMore,
    secondPageBody.pagination.offset + secondPageBody.entries.length < secondPageBody.pagination.total,
  );

  const deliveryHeaders = { Authorization: `Bearer ${tokenFor(deliveryId, "DELIVERY")}` };
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 7300, 'PENDING', 'Delivery pagination pending')",
  ).run(deliveryId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note) VALUES (?, 'DELIVERY_EARNING', 8400, 'PAID', 'Delivery pagination paid')",
  ).run(deliveryId);
  const deliveryFiltered = await fetch(
    `${baseUrl}/api/v1/parcels/delivery-earnings?status=PENDING&limit=1&offset=0`,
    { headers: deliveryHeaders },
  );
  const deliveryFilteredBody = await deliveryFiltered.json();
  assert.equal(deliveryFiltered.status, 200);
  assert.ok(deliveryFilteredBody.entries.every((entry) => entry.status === "PENDING"));
  assert.equal(
    deliveryFilteredBody.pagination.hasMore,
    deliveryFilteredBody.pagination.offset + deliveryFilteredBody.entries.length < deliveryFilteredBody.pagination.total,
  );
  assert.ok(deliveryFilteredBody.totals.paidPaise >= 8400);
  assert.ok(deliveryFilteredBody.totals.pendingPaise >= 7300);

  const invalidDeliveryStatus = await fetch(
    `${baseUrl}/api/v1/parcels/delivery-earnings?status=UNKNOWN`,
    { headers: deliveryHeaders },
  );
  assert.equal(invalidDeliveryStatus.status, 400);

  const unknownFilter = await fetch(
    `${baseUrl}/api/v1/parcels/seller-payments?status=PENDING&unexpected=true`,
    { headers },
  );
  assert.equal(unknownFilter.status, 400);
});


test("payout allocation rolls back every ledger entry when its audit record cannot be written", async () => {
  const trackingId = "NRK-2026-000706";
  createParcel({ trackingId });
  db.exec(`
    CREATE TRIGGER fail_payout_allocation_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'PARCEL_PAYOUT_ALLOCATION_CREATED'
    BEGIN
      SELECT RAISE(ABORT, 'forced payout allocation audit failure');
    END;
  `);
  try {
    const response = await allocate(trackingId, {
      sellerEarningPaise: 2800,
      deliveryEarningPaise: 1700,
      note: "Atomic rollback regression",
    });
    assert.equal(response.status, 500);
    const parcelId = db.prepare("SELECT id FROM parcels WHERE tracking_id = ?").get(trackingId).id;
    const entries = db.prepare("SELECT id FROM payout_ledger WHERE parcel_id = ?").all(parcelId);
    assert.equal(entries.length, 0);
    const auditCount = db.prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PARCEL_PAYOUT_ALLOCATION_CREATED' AND entity_id = ?",
    ).get(String(parcelId)).count;
    assert.equal(auditCount, 0);
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_payout_allocation_audit");
  }
});

test.after(() => {
  server.close();
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
