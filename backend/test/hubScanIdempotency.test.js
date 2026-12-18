import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-hub-scan-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "hub-scan.sqlite");
process.env.JWT_SECRET = "test-hub-scan-secret-at-least-32-characters-long";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Hub Scan Customer', '9100000081', 'CUSTOMER')",
).run().lastInsertRowid);
const partnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Hub Scan Partner', '9100000082', 'DELIVERY')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, delivery_partner_id,
    sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address,
    item_category, item_description, weight_kg,
    quoted_amount_paise, payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000081', ?, ?,
    'Sender', '9100000083', 'Kasba, Purnia',
    'Receiver', '9100000084', 'Amour, Purnia',
    'STATIONERY', 'Notebook parcel', 1.5,
    0, 'CASH', 'PENDING', 'PICKED_UP'
  )
`).run(customerId, partnerId).lastInsertRowid);

const partnerToken = jwt.sign({ role: "DELIVERY" }, process.env.JWT_SECRET, {
  subject: String(partnerId),
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  expiresIn: "5m",
  algorithm: "HS256",
});

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("concurrent hub receipt scans record only one transition", async () => {
  const url = `${baseUrl}/api/v1/parcels/NRK-2026-000081/hub-scan`;
  const options = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${partnerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      scanType: "HUB_RECEIVED",
      hubName: "Kasba Hub",
      weightKg: 1.5,
      packageCondition: "GOOD",
    }),
  };

  const responses = await Promise.all([fetch(url, options), fetch(url, options)]);
  const successCount = responses.filter((response) => response.status === 200).length;
  const conflictCount = responses.filter((response) => response.status === 409).length;

  assert.equal(successCount, 1);
  assert.equal(conflictCount, 1);
  assert.equal(db.prepare("SELECT status FROM parcels WHERE id = ?").get(parcelId).status, "HUB_RECEIVED");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM hub_scans WHERE parcel_id = ?").get(parcelId).count, 1);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = ? AND event_type = 'HUB_RECEIVED'").get(parcelId).count,
    1,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_id = ? AND action = 'HUB_RECEIVED'").get(String(parcelId)).count,
    1,
  );
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
