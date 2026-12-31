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
    "schema_migrations",
    "catalog_orders",
    "seller_fulfilment_orders",
    "catalog_order_items",
  ]) {
    assert.ok(names.includes(table), `Missing database table: ${table}`);
  }
});

test("catalog order schema is versioned, idempotent and keeps CASH/UPI-only snapshots", () => {
  initializeDatabase();
  initializeDatabase();

  const migration = db.prepare(
    "SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 1 AND name = 'catalog_orders_and_seller_fulfilment_foundation'",
  ).get();
  assert.equal(migration.count, 1);

  const insertUser = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  );
  const customerId = Number(insertUser.run("Order Customer", "9000000011", "CUSTOMER").lastInsertRowid);
  const sellerId = Number(insertUser.run("Order Seller", "9000000012", "SELLER").lastInsertRowid);
  const productId = Number(db.prepare(`
    INSERT INTO catalog_products (
      seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
    ) VALUES (?, 'Steel Box', 'A tested steel storage box for home use.', 'KITCHEN_UTENSILS', 12500, 5, 350, 'ACTIVE')
  `).run(sellerId).lastInsertRowid);

  const orderId = Number(db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES ('NRC-TEST-000001', ?, 'customer-request-001', 'UPI',
      25000, 0, 25000, 'Receiver Name', '9000000013',
      'Ward 1, Kasba', 'Kasba', '854304')
  `).run(customerId).lastInsertRowid);

  const sellerOrderId = Number(db.prepare(`
    INSERT INTO seller_fulfilment_orders (catalog_order_id, seller_id, subtotal_paise)
    VALUES (?, ?, 25000)
  `).run(orderId, sellerId).lastInsertRowid);

  db.prepare(`
    INSERT INTO catalog_order_items (
      catalog_order_id, seller_order_id, product_id, seller_id,
      product_name_snapshot, sku_snapshot, unit_price_paise, quantity,
      line_total_paise, weight_grams_snapshot
    ) VALUES (?, ?, ?, ?, 'Steel Box', NULL, 12500, 2, 25000, 350)
  `).run(orderId, sellerOrderId, productId, sellerId);

  const item = db.prepare(
    "SELECT product_name_snapshot, unit_price_paise, quantity, line_total_paise FROM catalog_order_items WHERE catalog_order_id = ?",
  ).get(orderId);
  assert.deepEqual(item, {
    product_name_snapshot: "Steel Box",
    unit_price_paise: 12500,
    quantity: 2,
    line_total_paise: 25000,
  });

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES ('NRC-TEST-000002', ?, 'customer-request-001', 'CASH',
      100, 0, 100, 'Receiver Name', '9000000013',
      'Ward 1, Kasba', 'Kasba', '854304')
  `).run(customerId), /UNIQUE constraint failed/);

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES ('NRC-TEST-000003', ?, 'customer-request-002', 'CARD',
      100, 0, 100, 'Receiver Name', '9000000013',
      'Ward 1, Kasba', 'Kasba', '854304')
  `).run(customerId), /CHECK constraint failed/);

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_order_items (
      catalog_order_id, seller_order_id, product_id, seller_id,
      product_name_snapshot, unit_price_paise, quantity, line_total_paise, weight_grams_snapshot
    ) VALUES (?, ?, ?, ?, 'Steel Box', 12500, 2, 24999, 350)
  `).run(orderId, sellerOrderId, productId, sellerId), /CHECK constraint failed/);

  const otherSellerId = Number(insertUser.run("Other Order Seller", "9000000014", "SELLER").lastInsertRowid);
  const otherProductId = Number(db.prepare(`
    INSERT INTO catalog_products (
      seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
    ) VALUES (?, 'Other Steel Box', 'A second Seller product for ownership guard tests.', 'KITCHEN_UTENSILS', 12500, 5, 350, 'ACTIVE')
  `).run(otherSellerId).lastInsertRowid);

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_order_items (
      catalog_order_id, seller_order_id, product_id, seller_id,
      product_name_snapshot, unit_price_paise, quantity, line_total_paise, weight_grams_snapshot
    ) VALUES (?, ?, ?, ?, 'Forged Seller Snapshot', 12500, 1, 12500, 350)
  `).run(orderId, sellerOrderId, otherProductId, otherSellerId), /Seller ownership mismatch/);

  assert.throws(() => db.prepare(`
    UPDATE catalog_order_items SET product_name_snapshot = 'Changed historical name'
    WHERE catalog_order_id = ?
  `).run(orderId), /snapshots are immutable/);

  assert.throws(() => db.prepare(`
    DELETE FROM catalog_order_items WHERE catalog_order_id = ?
  `).run(orderId), /snapshots cannot be deleted/);

  assert.throws(() => db.prepare(`
    UPDATE seller_fulfilment_orders SET seller_id = ? WHERE id = ?
  `).run(otherSellerId, sellerOrderId), /Seller fulfilment ownership is immutable/);

  assert.throws(() => db.prepare(`
    UPDATE catalog_orders SET total_paise = 1 WHERE id = ?
  `).run(orderId), /financial and address snapshots are immutable/);

  const integrityMigration = db.prepare(
    "SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 2 AND name = 'catalog_order_snapshot_and_ownership_integrity'",
  ).get();
  assert.equal(integrityMigration.count, 1);
});


test("catalog inventory reservations and movements are linked, idempotent and append-only", () => {
  initializeDatabase();
  const customerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Inventory Customer', '9000000081', 'CUSTOMER')",
  ).run().lastInsertRowid);
  const sellerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Inventory Seller', '9000000082', 'SELLER')",
  ).run().lastInsertRowid);
  const productId = Number(db.prepare(`
    INSERT INTO catalog_products (
      seller_id, name, description, category, price_paise, stock_quantity, weight_grams, status
    ) VALUES (?, 'Inventory Item', 'Test inventory item description', 'STATIONERY', 5000, 10, 250, 'ACTIVE')
  `).run(sellerId).lastInsertRowid);
  const orderId = Number(db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES ('NRC-INV-000001', ?, 'inventory-order-1', 'CASH',
      10000, 0, 10000, 'Receiver Name', '9000000083',
      'Ward 1, Kasba', 'Kasba', '854304')
  `).run(customerId).lastInsertRowid);
  const sellerOrderId = Number(db.prepare(`
    INSERT INTO seller_fulfilment_orders (catalog_order_id, seller_id, subtotal_paise)
    VALUES (?, ?, 10000)
  `).run(orderId, sellerId).lastInsertRowid);
  const itemId = Number(db.prepare(`
    INSERT INTO catalog_order_items (
      catalog_order_id, seller_order_id, product_id, seller_id,
      product_name_snapshot, unit_price_paise, quantity, line_total_paise, weight_grams_snapshot
    ) VALUES (?, ?, ?, ?, 'Inventory Item', 5000, 2, 10000, 250)
  `).run(orderId, sellerOrderId, productId, sellerId).lastInsertRowid);

  const reservationId = Number(db.prepare(`
    INSERT INTO catalog_inventory_reservations (
      catalog_order_id, order_item_id, product_id, seller_id, quantity
    ) VALUES (?, ?, ?, ?, 2)
  `).run(orderId, itemId, productId, sellerId).lastInsertRowid);
  db.prepare(`
    INSERT INTO catalog_inventory_movements (
      product_id, seller_id, catalog_order_id, order_item_id, reservation_id,
      movement_type, quantity_delta, idempotency_key, reason
    ) VALUES (?, ?, ?, ?, ?, 'RESERVED', -2, 'reserve-inventory-1', 'Reserve stock for order')
  `).run(productId, sellerId, orderId, itemId, reservationId);

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_inventory_movements (
      product_id, seller_id, catalog_order_id, order_item_id, reservation_id,
      movement_type, quantity_delta, idempotency_key, reason
    ) VALUES (?, ?, ?, ?, ?, 'RESERVED', -2, 'reserve-inventory-1', 'Duplicate reservation')
  `).run(productId, sellerId, orderId, itemId, reservationId), /UNIQUE constraint failed/);
  db.prepare(`
    UPDATE catalog_inventory_reservations SET status = 'RELEASED',
      released_at = datetime('now') WHERE id = ?
  `).run(reservationId);
  assert.equal(db.prepare(
    "SELECT status FROM catalog_inventory_reservations WHERE id = ?",
  ).get(reservationId).status, "RELEASED");

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_inventory_movements (
      product_id, seller_id, catalog_order_id, order_item_id, reservation_id,
      movement_type, quantity_delta, idempotency_key, reason
    ) VALUES (?, ?, ?, ?, ?, 'RELEASED', 1, 'release-inventory-wrong-quantity', 'Wrong release amount')
  `).run(productId, sellerId, orderId, itemId, reservationId), /must match a released inventory reservation/);

  db.prepare(`
    INSERT INTO catalog_inventory_movements (
      product_id, seller_id, catalog_order_id, order_item_id, reservation_id,
      movement_type, quantity_delta, idempotency_key, reason
    ) VALUES (?, ?, ?, ?, ?, 'RELEASED', 2, 'release-inventory-1', 'Release held stock')
  `).run(productId, sellerId, orderId, itemId, reservationId);

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_inventory_movements (
      product_id, seller_id, catalog_order_id, order_item_id, reservation_id,
      movement_type, quantity_delta, idempotency_key, reason
    ) VALUES (?, ?, ?, ?, ?, 'RELEASED', 2, 'release-inventory-duplicate', 'Duplicate release')
  `).run(productId, sellerId, orderId, itemId, reservationId), /UNIQUE constraint failed/);

  assert.throws(() => db.prepare(`
    UPDATE catalog_inventory_reservations SET status = 'CONSUMED',
      released_at = NULL, consumed_at = datetime('now') WHERE id = ?
  `).run(reservationId), /Invalid inventory reservation state transition/);
  assert.throws(() => db.prepare(
    "UPDATE catalog_inventory_movements SET quantity_delta = -1 WHERE id = 1",
  ).run(), /append-only/);
  assert.throws(() => db.prepare(
    "DELETE FROM catalog_inventory_movements WHERE id = 1",
  ).run(), /cannot be deleted/);
  assert.throws(() => db.prepare(
    "DELETE FROM catalog_inventory_reservations WHERE id = ?",
  ).run(reservationId), /cannot be deleted/);

  const migration = db.prepare(
    "SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 4 AND name = 'catalog_inventory_reservation_and_movement_foundation'",
  ).get();
  assert.equal(migration.count, 1);
  const integrityMigration = db.prepare(
    "SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 5 AND name = 'catalog_inventory_movement_state_and_quantity_integrity'",
  ).get();
  assert.equal(integrityMigration.count, 1);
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

test("catalog order payment records allow only CASH/UPI and require active Owner verification", () => {
  initializeDatabase();
  const ownerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Payment Owner', '9000000091', 'OWNER')",
  ).run().lastInsertRowid);
  const customerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Payment Customer', '9000000092', 'CUSTOMER')",
  ).run().lastInsertRowid);
  const orderId = Number(db.prepare(`
    INSERT INTO catalog_orders (
      order_number, customer_id, idempotency_key, payment_method,
      subtotal_paise, delivery_fee_paise, total_paise,
      receiver_name, receiver_phone, delivery_address, delivery_locality, delivery_pincode
    ) VALUES ('NRC-TEST-PAY-0001', ?, 'payment-test-order-1', 'UPI',
      5000, 0, 5000, 'Receiver Name', '9000000093',
      'Ward 1, Kasba', 'Kasba', '854304')
  `).run(customerId).lastInsertRowid);

  const paymentId = Number(db.prepare(`
    INSERT INTO catalog_order_payments (
      catalog_order_id, idempotency_key, method, amount_paise
    ) VALUES (?, 'upi-attempt-1', 'UPI', 5000)
  `).run(orderId).lastInsertRowid);
  assert.equal(db.prepare(
    "SELECT status FROM catalog_order_payments WHERE id = ?",
  ).get(paymentId).status, "PENDING");

  assert.throws(() => db.prepare(`
    INSERT INTO catalog_order_payments (
      catalog_order_id, idempotency_key, method, amount_paise
    ) VALUES (?, 'card-attempt-1', 'CARD', 5000)
  `).run(orderId), /CHECK constraint failed/);

  assert.throws(() => db.prepare(`
    UPDATE catalog_order_payments SET status = 'PAID',
      verified_by = ?, verified_at = datetime('now') WHERE id = ?
  `).run(customerId, paymentId), /Only an active Owner can verify/);

  db.prepare(`
    UPDATE catalog_order_payments SET status = 'PAID',
      verified_by = ?, verified_at = datetime('now') WHERE id = ?
  `).run(ownerId, paymentId);
  assert.equal(db.prepare(
    "SELECT status, verified_by FROM catalog_order_payments WHERE id = ?",
  ).get(paymentId).status, "PAID");

  assert.throws(() => db.prepare(`
    UPDATE catalog_order_payments SET amount_paise = 1 WHERE id = ?
  `).run(paymentId), /financial snapshots are immutable/);
  assert.throws(() => db.prepare(
    "DELETE FROM catalog_order_payments WHERE id = ?",
  ).run(paymentId), /cannot be deleted/);

  const migration = db.prepare(
    "SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 3 AND name = 'catalog_order_cash_upi_payment_verification_foundation'",
  ).get();
  assert.equal(migration.count, 1);
});
