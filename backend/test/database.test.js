import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-db-test-"));
process.env.DATABASE_PATH = join(testDirectory, "test.sqlite");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");

test("database initializes the parcel, hub, pricing and audit tables", () => {
  initializeDatabase();

  const names = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
  ).all().map((row) => row.name);

  for (const table of [
    "users",
    "parcels",
    "parcel_events",
    "hub_scans",
    "parcel_price_reviews",
    "parcel_pricing_tariff",
    "payments",
    "payout_ledger",
    "audit_logs",
  ]) {
    assert.ok(names.includes(table), `Missing database table: ${table}`);
  }
});

test("pricing tariff requires a valid Owner and bounded commission", () => {
  initializeDatabase();

  const insertOwner = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'OWNER')",
  );
  const ownerId = insertOwner.run("Test Owner", "9000000001").lastInsertRowid;

  const insertTariff = db.prepare(`
    INSERT INTO parcel_pricing_tariff (
      id, base_fee_paise, per_km_paise, per_kg_paise,
      handling_fee_paise, packaging_fee_paise,
      company_commission_bps, updated_by
    ) VALUES (1, 1000, 100, 200, 100, 100, 1000, ?)
  `);

  assert.doesNotThrow(() => insertTariff.run(ownerId));
  assert.throws(
    () => db.prepare(
      "UPDATE parcel_pricing_tariff SET company_commission_bps = 10001 WHERE id = 1",
    ).run(),
    /CHECK constraint failed/,
  );
});

test("database enforces valid parcel payment methods", () => {
  initializeDatabase();

  const ownerId = db.prepare(
    "SELECT id FROM users WHERE phone = '9000000001'",
  ).get().id;

  assert.throws(() => db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (
      'NRK-2026-000001', ?, 'Sender', '9000000002', 'Pickup',
      'Receiver', '9000000003', 'Delivery', 'STATIONERY',
      'Test parcel', 1, 0, 'CARD'
    )
  `).run(ownerId), /CHECK constraint failed/);
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
