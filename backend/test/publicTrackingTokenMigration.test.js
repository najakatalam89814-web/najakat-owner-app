import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-tracking-token-migration-"));
process.env.DATABASE_PATH = join(testDirectory, "migration.sqlite");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");

test("tracking token hash migration is additive, nullable, unique, and repeatable", () => {
  initializeDatabase();

  const customer = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Migration Test Customer", "9000000081");

  const parcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000081", customer.lastInsertRowid, "Sender", "9000000082",
    "Private pickup", "Receiver", "9000000083", "Private delivery",
    "STATIONERY", "Notebook", 1, 10000, "CASH",
  );

  initializeDatabase();

  const columns = db.prepare("PRAGMA table_info(parcels)").all();
  assert.ok(columns.some((column) => column.name === "public_tracking_token_hash"));
  const storedParcel = db.prepare(
    "SELECT tracking_id, public_tracking_token_hash FROM parcels WHERE id = ?",
  ).get(parcel.lastInsertRowid);
  assert.equal(storedParcel.tracking_id, "NRK-2026-000081");
  assert.equal(storedParcel.public_tracking_token_hash, null);

  const indexes = db.prepare("PRAGMA index_list(parcels)").all();
  const tokenIndex = indexes.find((index) => index.name === "idx_parcels_public_tracking_token_hash");
  assert.ok(tokenIndex);
  assert.equal(tokenIndex.unique, 1);
  assert.equal(tokenIndex.partial, 1);

  db.prepare("UPDATE parcels SET public_tracking_token_hash = ? WHERE id = ?")
    .run("a".repeat(64), parcel.lastInsertRowid);
  const secondParcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, payment_method
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "NRK-2026-000082", customer.lastInsertRowid, "Sender", "9000000084",
    "Private pickup 2", "Receiver", "9000000085", "Private delivery 2",
    "STATIONERY", "Notebook", 1, 10000, "CASH",
  );

  assert.throws(
    () => db.prepare("UPDATE parcels SET public_tracking_token_hash = ? WHERE id = ?")
      .run("a".repeat(64), secondParcel.lastInsertRowid),
    /UNIQUE constraint failed/,
  );
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
