import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-public-tracking-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "tracking.sqlite");
process.env.JWT_SECRET = "test-public-tracking-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("public tracking exposes progress but hides free-text event descriptions and locations", async () => {
  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Tracking Test Customer", "9000000001");
  const parcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000001", customer.lastInsertRowid, "Sender", "9000000002",
    "PRIVATE PICKUP ADDRESS", "Receiver", "9000000003", "PRIVATE DELIVERY ADDRESS",
    "STATIONERY", "Notebook", 1, 10000, "CASH",
  );
  db.prepare(
    "INSERT INTO parcel_events (parcel_id, event_type, description, location) VALUES (?, ?, ?, ?)",
  ).run(parcel.lastInsertRowid, "BOOKED", "PRIVATE EVENT DESCRIPTION", "PRIVATE HUB LOCATION");

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-000001`);
    assert.equal(response.status, 200, `legacy request ${attempt} should remain compatible during migration`);
    if (attempt === 1) {
      const body = await response.json();
      assert.equal(body.success, true);
      assert.equal(body.parcel.tracking_id, "NRK-2026-000001");
      assert.deepEqual(Object.keys(body.events[0]).sort(), ["created_at", "event_type"]);
      assert.equal(JSON.stringify(body).includes("PRIVATE EVENT DESCRIPTION"), false);
      assert.equal(JSON.stringify(body).includes("PRIVATE HUB LOCATION"), false);
      assert.equal(JSON.stringify(body).includes("PRIVATE PICKUP ADDRESS"), false);
      assert.equal(JSON.stringify(body).includes("PRIVATE DELIVERY ADDRESS"), false);
    }
  }

  const limited = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-000001`);
  assert.equal(limited.status, 429);
  const body = await limited.json();
  assert.equal(body.success, false);
  assert.match(body.message, /सुरक्षित Tracking QR/);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
