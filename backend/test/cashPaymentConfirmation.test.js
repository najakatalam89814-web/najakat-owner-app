import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-cash-payment-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "cash-payment.sqlite");
process.env.JWT_SECRET = "test-cash-payment-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payment Owner', '9100000091', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Payment Customer', '9100000092', 'CUSTOMER')",
).run().lastInsertRowid);

db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, final_amount_paise,
    payment_method, payment_status, status
  ) VALUES (
    'NRK-2026-000091', ?, 'Sender', '9100000093', 'Kasba, Purnia',
    'Receiver', '9100000094', 'Amour, Purnia', 'STATIONERY',
    'Notebook parcel', 1.0, 12000, 12000, 'CASH', 'PENDING', 'BOOKED'
  )
`).run(customerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const ownerToken = jwt.sign({ role: "OWNER" }, process.env.JWT_SECRET, {
  subject: String(ownerId),
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  expiresIn: "5m",
  algorithm: "HS256",
});

test("cash payment confirmation can be recorded only once", async () => {
  const url = `${baseUrl}/api/v1/owner/parcels/NRK-2026-000091/cash-payment-confirmation`;
  const options = { method: "PATCH", headers: { Authorization: `Bearer ${ownerToken}` } };

  const responses = await Promise.all([
    fetch(url, options),
    fetch(url, options),
  ]);
  const bodies = await Promise.all(responses.map((response) => response.json()));
  const successCount = responses.filter((response) => response.status === 200).length;
  const conflictCount = responses.filter((response) => response.status === 409).length;

  assert.equal(successCount, 1);
  assert.equal(conflictCount, 1);
  assert.equal(bodies.some((body) => body.paymentStatus === "PAID"), true);
  assert.equal(bodies.some((body) => body.success === false), true);

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM payments").get().count, 1);
  assert.equal(
    db.prepare("SELECT payment_status FROM parcels WHERE tracking_id = 'NRK-2026-000091'").get().payment_status,
    "PAID",
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM parcel_events WHERE event_type = 'PAYMENT_RECEIVED'").get().count,
    1,
  );
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
