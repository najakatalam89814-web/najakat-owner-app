import "dotenv/config";

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configuredPath = process.env.DATABASE_PATH?.trim() || "";
if (process.env.NODE_ENV === "production" && !configuredPath) {
  throw new Error("DATABASE_PATH must be configured before production startup.");
}
if (process.env.NODE_ENV === "production" && !isAbsolute(configuredPath)) {
  throw new Error("DATABASE_PATH must be an absolute path in production.");
}
const databasePath = isAbsolute(configuredPath || "./data/najakat-express.sqlite")
  ? (configuredPath || "./data/najakat-express.sqlite")
  : resolve(BACKEND_ROOT, configuredPath || "./data/najakat-express.sqlite");

mkdirSync(dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tracking_sequences (
      year INTEGER PRIMARY KEY,
      last_value INTEGER NOT NULL CHECK (last_value > 0)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL CHECK (role IN ('OWNER', 'CUSTOMER', 'SELLER', 'DELIVERY')),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      phone_verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seller_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
      business_name TEXT NOT NULL,
      pickup_address TEXT NOT NULL,
      service_area TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
      vehicle_type TEXT,
      vehicle_number TEXT,
      service_area TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_id TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      seller_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
      delivery_partner_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
      sender_name TEXT NOT NULL,
      sender_phone TEXT NOT NULL,
      pickup_address TEXT NOT NULL,
      receiver_name TEXT NOT NULL,
      receiver_phone TEXT NOT NULL,
      delivery_address TEXT NOT NULL,
      item_category TEXT NOT NULL,
      item_description TEXT NOT NULL,
      weight_kg REAL NOT NULL CHECK (weight_kg > 0),
      quoted_amount_paise INTEGER NOT NULL CHECK (quoted_amount_paise >= 0),
      final_amount_paise INTEGER CHECK (final_amount_paise IS NULL OR final_amount_paise >= 0),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'UPI')),
      payment_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
      status TEXT NOT NULL DEFAULT 'BOOKED',
      delivery_otp_hash TEXT,
      delivered_at TEXT,
      cancelled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seller_packing_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL UNIQUE REFERENCES parcels(id) ON DELETE RESTRICT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      actual_weight_kg REAL NOT NULL CHECK (actual_weight_kg > 0 AND actual_weight_kg <= 1000),
      length_cm REAL NOT NULL CHECK (length_cm > 0 AND length_cm <= 2000),
      width_cm REAL NOT NULL CHECK (width_cm > 0 AND width_cm <= 2000),
      height_cm REAL NOT NULL CHECK (height_cm > 0 AND height_cm <= 2000),
      checklist_json TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (review_status IN ('PENDING', 'REVIEWED', 'RECHECK_REQUIRED')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      review_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_otp_challenges (
      parcel_id INTEGER PRIMARY KEY REFERENCES parcels(id) ON DELETE RESTRICT,
      otp_salt TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcel_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
      event_type TEXT NOT NULL,
      description TEXT,
      location TEXT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hub_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
      scan_type TEXT NOT NULL CHECK (scan_type IN ('HUB_RECEIVED', 'HUB_DISPATCHED')),
      hub_name TEXT NOT NULL,
      scanned_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      weight_kg REAL CHECK (weight_kg IS NULL OR weight_kg > 0),
      package_condition TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcel_price_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
      ai_suggested_amount_paise INTEGER NOT NULL CHECK (ai_suggested_amount_paise > 0),
      owner_proposed_amount_paise INTEGER NOT NULL CHECK (owner_proposed_amount_paise > 0),
      approved_amount_paise INTEGER NOT NULL CHECK (approved_amount_paise > 0),
      ai_basis_json TEXT NOT NULL,
      owner_note TEXT,
      approved_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parcel_pricing_tariff (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      base_fee_paise INTEGER NOT NULL CHECK (base_fee_paise >= 0),
      per_km_paise INTEGER NOT NULL CHECK (per_km_paise >= 0),
      per_kg_paise INTEGER NOT NULL CHECK (per_kg_paise >= 0),
      handling_fee_paise INTEGER NOT NULL CHECK (handling_fee_paise >= 0),
      packaging_fee_paise INTEGER NOT NULL CHECK (packaging_fee_paise >= 0),
      company_commission_bps INTEGER NOT NULL CHECK (company_commission_bps BETWEEN 0 AND 10000),
      updated_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
      amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
      method TEXT NOT NULL CHECK (method IN ('CASH', 'UPI')),
      status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
      transaction_reference TEXT UNIQUE,
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      method TEXT NOT NULL CHECK (method IN ('UPI', 'CARD', 'NET_BANKING', 'WALLET')),
      provider TEXT,
      provider_order_id TEXT UNIQUE,
      provider_payment_id TEXT UNIQUE,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'CREATED'
        CHECK (status IN ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED')),
      failure_code TEXT,
      failure_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      reason TEXT NOT NULL CHECK (length(reason) BETWEEN 4 AND 500),
      status TEXT NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN ('REQUESTED', 'APPROVED', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REJECTED')),
      provider_refund_id TEXT UNIQUE,
      requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      failure_code TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id) ON DELETE RESTRICT,
      receipt_number TEXT NOT NULL UNIQUE,
      issued_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS serviceable_localities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      locality_name TEXT NOT NULL COLLATE NOCASE,
      block_name TEXT NOT NULL,
      post_office_name TEXT NOT NULL,
      pincode TEXT NOT NULL CHECK (length(pincode) = 6 AND pincode NOT GLOB '*[^0-9]*'),
      verification_source TEXT,
      verified_at TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (status IN ('PENDING_VERIFICATION','ACTIVE','PAUSED')),
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approved_at TEXT,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(locality_name, block_name, post_office_name, pincode),
      CHECK (status <> 'ACTIVE' OR (verification_source IS NOT NULL AND verified_at IS NOT NULL AND approved_by IS NOT NULL AND approved_at IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS idx_serviceable_localities_lookup
      ON serviceable_localities(locality_name COLLATE NOCASE, pincode, status);

    CREATE TABLE IF NOT EXISTS owner_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL CHECK (category IN ('FUEL', 'PACKAGING', 'RENT', 'SALARY', 'MAINTENANCE', 'COMMUNICATION', 'GENERAL', 'OTHER')),
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      description TEXT NOT NULL CHECK (length(description) BETWEEN 3 AND 300),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'UPI', 'OTHER')),
      expense_date TEXT NOT NULL CHECK (length(expense_date) = 10),
      receipt_reference TEXT,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_owner_expenses_date
      ON owner_expenses(expense_date, id DESC);

    CREATE TABLE IF NOT EXISTS payout_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      parcel_id INTEGER REFERENCES parcels(id) ON DELETE RESTRICT,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING', 'COMPANY_COMMISSION', 'ADJUSTMENT')),
      amount_paise INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'PAID', 'REVERSED')),
      reference_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      settled_at TEXT,
      settlement_reference TEXT,
      settled_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      parcel_id INTEGER REFERENCES parcels(id) ON DELETE RESTRICT,
      category TEXT NOT NULL CHECK (category IN ('PARCEL_DELAY', 'PICKUP', 'DELIVERY', 'PAYMENT', 'APP_TECHNICAL', 'OTHER')),
      title TEXT NOT NULL CHECK (length(title) BETWEEN 4 AND 120),
      description TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 2000),
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED')),
      owner_note TEXT,
      customer_message TEXT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS catalog_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      name TEXT NOT NULL CHECK (length(name) BETWEEN 3 AND 120),
      description TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 3000),
      category TEXT NOT NULL,
      sku TEXT,
      price_paise INTEGER NOT NULL CHECK (price_paise > 0),
      compare_at_price_paise INTEGER CHECK (compare_at_price_paise IS NULL OR compare_at_price_paise >= price_paise),
      stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      weight_grams INTEGER NOT NULL CHECK (weight_grams > 0 AND weight_grams <= 1000000),
      image_urls_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
        CHECK (status IN ('PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'ARCHIVED')),
      review_note TEXT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_products_public
      ON catalog_products(status, category, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_catalog_products_seller
      ON catalog_products(seller_id, status, updated_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_products_seller_sku
      ON catalog_products(seller_id, sku) WHERE sku IS NOT NULL AND sku <> '';

    CREATE TABLE IF NOT EXISTS customer_cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES catalog_products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(customer_id, product_id)
    );
    CREATE INDEX IF NOT EXISTS idx_customer_cart_customer_updated
      ON customer_cart_items(customer_id, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_support_cases_user_created
      ON support_cases(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_cases_status_created
      ON support_cases(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_users_role_active
      ON users(role, is_active);
    CREATE INDEX IF NOT EXISTS idx_parcels_customer_created
      ON parcels(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_parcels_status_created
      ON parcels(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_parcels_delivery_partner
      ON parcels(delivery_partner_id, status);
    CREATE INDEX IF NOT EXISTS idx_seller_packing_seller_updated
      ON seller_packing_records(seller_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_parcel_events_parcel_created
      ON parcel_events(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_hub_scans_parcel_created
      ON hub_scans(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_parcel_created
      ON payments(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payout_ledger_user_status
      ON payout_ledger(user_id, status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_ledger_parcel_earning_unique
      ON payout_ledger(parcel_id, entry_type)
      WHERE parcel_id IS NOT NULL AND entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING');
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
      ON audit_logs(actor_user_id, created_at DESC);
  `);

  const supportColumns = new Set(
    db.prepare("PRAGMA table_info(support_cases)").all().map((column) => column.name),
  );
  if (!supportColumns.has("customer_message")) {
    db.exec("ALTER TABLE support_cases ADD COLUMN customer_message TEXT");
  }

  const packingColumns = new Set(
    db.prepare("PRAGMA table_info(seller_packing_records)").all().map((column) => column.name),
  );
  for (const [column, definition] of [
    ["review_status", "TEXT NOT NULL DEFAULT 'PENDING'"],
    ["reviewed_by", "INTEGER REFERENCES users(id) ON DELETE SET NULL"],
    ["reviewed_at", "TEXT"],
    ["review_note", "TEXT"],
  ]) {
    if (!packingColumns.has(column)) {
      db.exec(`ALTER TABLE seller_packing_records ADD COLUMN ${column} ${definition}`);
    }
  }

  const parcelColumns = new Set(
    db.prepare("PRAGMA table_info(parcels)").all().map((column) => column.name),
  );
  for (const column of ["pickup_area", "pickup_locality", "pickup_post_office", "pickup_pincode", "delivery_area", "delivery_locality", "delivery_post_office", "delivery_pincode"]) {
    if (!parcelColumns.has(column)) {
      db.exec(`ALTER TABLE parcels ADD COLUMN ${column} TEXT`);
    }
  }
  for (const [column, definition] of [
    ["pickup_latitude", "REAL"],
    ["pickup_longitude", "REAL"],
    ["pickup_location_consent", "INTEGER NOT NULL DEFAULT 0"],
    ["pickup_accuracy_meters", "REAL"],
    ["delivery_latitude", "REAL"],
    ["delivery_longitude", "REAL"],
    ["delivery_location_consent", "INTEGER NOT NULL DEFAULT 0"],
    ["delivery_accuracy_meters", "REAL"],
  ]) {
    if (!parcelColumns.has(column)) {
      db.exec(`ALTER TABLE parcels ADD COLUMN ${column} ${definition}`);
    }
  }

  const refreshedParcelColumns = new Set(
    db.prepare("PRAGMA table_info(parcels)").all().map((column) => column.name),
  );
  if (!refreshedParcelColumns.has("public_tracking_token_hash")) {
    db.exec("ALTER TABLE parcels ADD COLUMN public_tracking_token_hash TEXT");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_parcels_public_tracking_token_hash ON parcels(public_tracking_token_hash) WHERE public_tracking_token_hash IS NOT NULL",
  );

  const payoutColumns = new Set(
    db.prepare("PRAGMA table_info(payout_ledger)").all().map((column) => column.name),
  );
  if (!payoutColumns.has("settlement_reference")) {
    db.exec("ALTER TABLE payout_ledger ADD COLUMN settlement_reference TEXT");
  }
  if (!payoutColumns.has("settled_by")) {
    db.exec("ALTER TABLE payout_ledger ADD COLUMN settled_by INTEGER REFERENCES users(id) ON DELETE SET NULL");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_payout_ledger_settlement_reference ON payout_ledger(settlement_reference) WHERE settlement_reference IS NOT NULL",
  );

  // Versioned catalog-order foundation. DDL and version marker commit together so
  // an interrupted startup cannot leave a partially applied order schema.
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const orderMigrationVersion = 1;
  const orderMigrationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(orderMigrationVersion);

  if (!orderMigrationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS catalog_orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_number TEXT NOT NULL UNIQUE,
          customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          idempotency_key TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
            CHECK (status IN ('PENDING_PAYMENT', 'PAYMENT_REVIEW', 'CONFIRMED', 'PROCESSING', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED', 'REFUND_REVIEW')),
          payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'UPI')),
          payment_status TEXT NOT NULL DEFAULT 'PENDING'
            CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
          currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
          subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
          delivery_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
          total_paise INTEGER NOT NULL CHECK (total_paise = subtotal_paise + delivery_fee_paise),
          receiver_name TEXT NOT NULL CHECK (length(receiver_name) BETWEEN 2 AND 120),
          receiver_phone TEXT NOT NULL CHECK (length(receiver_phone) BETWEEN 10 AND 15),
          delivery_address TEXT NOT NULL CHECK (length(delivery_address) BETWEEN 5 AND 500),
          delivery_locality TEXT NOT NULL CHECK (length(delivery_locality) BETWEEN 2 AND 120),
          delivery_pincode TEXT NOT NULL CHECK (length(delivery_pincode) = 6 AND delivery_pincode NOT GLOB '*[^0-9]*'),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(customer_id, idempotency_key)
        );

        CREATE TABLE IF NOT EXISTS seller_fulfilment_orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          catalog_order_id INTEGER NOT NULL REFERENCES catalog_orders(id) ON DELETE RESTRICT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          status TEXT NOT NULL DEFAULT 'AWAITING_CONFIRMATION'
            CHECK (status IN ('AWAITING_CONFIRMATION', 'ACCEPTED', 'PACKING', 'READY_FOR_PICKUP', 'PARCEL_CREATED', 'COMPLETED', 'CANCELLED')),
          subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(catalog_order_id, seller_id)
        );

        CREATE TABLE IF NOT EXISTS catalog_order_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          catalog_order_id INTEGER NOT NULL REFERENCES catalog_orders(id) ON DELETE RESTRICT,
          seller_order_id INTEGER NOT NULL REFERENCES seller_fulfilment_orders(id) ON DELETE RESTRICT,
          product_id INTEGER NOT NULL REFERENCES catalog_products(id) ON DELETE RESTRICT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          product_name_snapshot TEXT NOT NULL CHECK (length(product_name_snapshot) BETWEEN 1 AND 120),
          sku_snapshot TEXT,
          unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
          quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
          line_total_paise INTEGER NOT NULL CHECK (line_total_paise = unit_price_paise * quantity),
          weight_grams_snapshot INTEGER NOT NULL CHECK (weight_grams_snapshot > 0),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_catalog_orders_customer_created
          ON catalog_orders(customer_id, created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_seller_fulfilment_orders_seller_status
          ON seller_fulfilment_orders(seller_id, status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_catalog_order_items_order
          ON catalog_order_items(catalog_order_id, id);
        CREATE INDEX IF NOT EXISTS idx_catalog_order_items_seller_order
          ON catalog_order_items(seller_order_id, id);

        INSERT INTO schema_migrations (version, name)
        VALUES (1, 'catalog_orders_and_seller_fulfilment_foundation');
      `);
    }).immediate();
  }

  // Version 2 protects order snapshots and enforces Seller/product ownership
  // at the database boundary, even if a future route forgets a validation.
  const orderIntegrityMigrationVersion = 2;
  const orderIntegrityMigrationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(orderIntegrityMigrationVersion);

  if (!orderIntegrityMigrationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TRIGGER catalog_order_item_owner_guard
        BEFORE INSERT ON catalog_order_items
        WHEN NOT EXISTS (
          SELECT 1
          FROM seller_fulfilment_orders so
          JOIN catalog_products p ON p.id = NEW.product_id
          WHERE so.id = NEW.seller_order_id
            AND so.catalog_order_id = NEW.catalog_order_id
            AND so.seller_id = NEW.seller_id
            AND p.seller_id = NEW.seller_id
        )
        BEGIN
          SELECT RAISE(ABORT, 'Catalog order item Seller ownership mismatch');
        END;

        CREATE TRIGGER catalog_order_item_snapshot_no_update
        BEFORE UPDATE ON catalog_order_items
        BEGIN
          SELECT RAISE(ABORT, 'Catalog order item snapshots are immutable');
        END;

        CREATE TRIGGER catalog_order_item_snapshot_no_delete
        BEFORE DELETE ON catalog_order_items
        BEGIN
          SELECT RAISE(ABORT, 'Catalog order item snapshots cannot be deleted');
        END;

        CREATE TRIGGER seller_fulfilment_identity_no_update
        BEFORE UPDATE OF catalog_order_id, seller_id ON seller_fulfilment_orders
        BEGIN
          SELECT RAISE(ABORT, 'Seller fulfilment ownership is immutable');
        END;

        CREATE TRIGGER catalog_order_snapshot_no_update
        BEFORE UPDATE OF order_number, customer_id, idempotency_key,
          payment_method, currency, subtotal_paise, delivery_fee_paise,
          total_paise, receiver_name, receiver_phone, delivery_address,
          delivery_locality, delivery_pincode
        ON catalog_orders
        BEGIN
          SELECT RAISE(ABORT, 'Catalog order financial and address snapshots are immutable');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (2, 'catalog_order_snapshot_and_ownership_integrity');
      `);
    }).immediate();
  }


  // Version 3 records catalog-order payment attempts without enabling any
  // payment provider or automatic settlement. Only an active Owner can mark
  // a catalog payment as paid after independently checking CASH/UPI receipt.
  const catalogPaymentMigrationVersion = 3;
  const catalogPaymentMigrationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(catalogPaymentMigrationVersion);

  if (!catalogPaymentMigrationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE catalog_order_payments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          catalog_order_id INTEGER NOT NULL REFERENCES catalog_orders(id) ON DELETE RESTRICT,
          idempotency_key TEXT NOT NULL,
          method TEXT NOT NULL CHECK (method IN ('CASH', 'UPI')),
          amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
          status TEXT NOT NULL DEFAULT 'PENDING'
            CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
          transaction_reference TEXT UNIQUE,
          verified_by INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(catalog_order_id, idempotency_key),
          CHECK (
            (status = 'PAID' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
            OR status <> 'PAID'
          )
        );

        CREATE INDEX idx_catalog_order_payments_order
          ON catalog_order_payments(catalog_order_id, created_at DESC, id DESC);

        CREATE TRIGGER catalog_order_payment_paid_owner_guard
        BEFORE INSERT ON catalog_order_payments
        WHEN NEW.status = 'PAID'
          AND NOT EXISTS (
            SELECT 1 FROM users
            WHERE id = NEW.verified_by AND role = 'OWNER' AND is_active = 1
          )
        BEGIN
          SELECT RAISE(ABORT, 'Only an active Owner can verify catalog order payment');
        END;

        CREATE TRIGGER catalog_order_payment_paid_update_guard
        BEFORE UPDATE OF status, verified_by, verified_at ON catalog_order_payments
        WHEN NEW.status = 'PAID'
          AND NOT EXISTS (
            SELECT 1 FROM users
            WHERE id = NEW.verified_by AND role = 'OWNER' AND is_active = 1
          )
        BEGIN
          SELECT RAISE(ABORT, 'Only an active Owner can verify catalog order payment');
        END;

        CREATE TRIGGER catalog_order_payment_financial_snapshot_no_update
        BEFORE UPDATE OF catalog_order_id, idempotency_key, method,
          amount_paise, transaction_reference, created_at
        ON catalog_order_payments
        BEGIN
          SELECT RAISE(ABORT, 'Catalog payment financial snapshots are immutable');
        END;

        CREATE TRIGGER catalog_order_payment_no_delete
        BEFORE DELETE ON catalog_order_payments
        BEGIN
          SELECT RAISE(ABORT, 'Catalog payment records cannot be deleted');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (3, 'catalog_order_cash_upi_payment_verification_foundation');
      `);
    }).immediate();
  }


  // Version 4 records inventory reservations and append-only stock movements.
  // This is schema-only: no stock is changed until an atomic checkout service exists.
  const inventoryMigrationVersion = 4;
  const inventoryMigrationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(inventoryMigrationVersion);

  if (!inventoryMigrationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE catalog_inventory_reservations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          catalog_order_id INTEGER NOT NULL REFERENCES catalog_orders(id) ON DELETE RESTRICT,
          order_item_id INTEGER NOT NULL UNIQUE REFERENCES catalog_order_items(id) ON DELETE RESTRICT,
          product_id INTEGER NOT NULL REFERENCES catalog_products(id) ON DELETE RESTRICT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
          status TEXT NOT NULL DEFAULT 'HELD'
            CHECK (status IN ('HELD', 'RELEASED', 'CONSUMED')),
          reserved_at TEXT NOT NULL DEFAULT (datetime('now')),
          released_at TEXT,
          consumed_at TEXT,
          CHECK (
            (status = 'HELD' AND released_at IS NULL AND consumed_at IS NULL)
            OR (status = 'RELEASED' AND released_at IS NOT NULL AND consumed_at IS NULL)
            OR (status = 'CONSUMED' AND released_at IS NULL AND consumed_at IS NOT NULL)
          )
        );

        CREATE INDEX idx_catalog_inventory_reservations_order
          ON catalog_inventory_reservations(catalog_order_id, status);
        CREATE INDEX idx_catalog_inventory_reservations_product
          ON catalog_inventory_reservations(product_id, status);

        CREATE TABLE catalog_inventory_movements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id INTEGER NOT NULL REFERENCES catalog_products(id) ON DELETE RESTRICT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          catalog_order_id INTEGER REFERENCES catalog_orders(id) ON DELETE RESTRICT,
          order_item_id INTEGER REFERENCES catalog_order_items(id) ON DELETE RESTRICT,
          reservation_id INTEGER REFERENCES catalog_inventory_reservations(id) ON DELETE RESTRICT,
          movement_type TEXT NOT NULL
            CHECK (movement_type IN ('RESERVED', 'RELEASED', 'RESTOCKED', 'ADJUSTED')),
          quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
          idempotency_key TEXT NOT NULL UNIQUE,
          actor_user_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 300),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (
            (movement_type = 'RESERVED' AND quantity_delta < 0
              AND catalog_order_id IS NOT NULL AND order_item_id IS NOT NULL
              AND reservation_id IS NOT NULL)
            OR (movement_type = 'RELEASED' AND quantity_delta > 0
              AND catalog_order_id IS NOT NULL AND order_item_id IS NOT NULL
              AND reservation_id IS NOT NULL)
            OR (movement_type = 'RESTOCKED' AND quantity_delta > 0)
            OR (movement_type = 'ADJUSTED')
          )
        );

        CREATE INDEX idx_catalog_inventory_movements_product
          ON catalog_inventory_movements(product_id, created_at DESC, id DESC);
        CREATE INDEX idx_catalog_inventory_movements_order
          ON catalog_inventory_movements(catalog_order_id, id);

        CREATE TRIGGER catalog_inventory_reservation_owner_guard
        BEFORE INSERT ON catalog_inventory_reservations
        WHEN NOT EXISTS (
          SELECT 1
          FROM catalog_order_items oi
          JOIN seller_fulfilment_orders so
            ON so.id = oi.seller_order_id AND so.catalog_order_id = oi.catalog_order_id
          WHERE oi.id = NEW.order_item_id
            AND oi.catalog_order_id = NEW.catalog_order_id
            AND oi.product_id = NEW.product_id
            AND oi.seller_id = NEW.seller_id
            AND so.seller_id = NEW.seller_id
            AND oi.quantity = NEW.quantity
        )
        BEGIN
          SELECT RAISE(ABORT, 'Inventory reservation does not match its order item');
        END;

        CREATE TRIGGER catalog_inventory_reservation_transition_guard
        BEFORE UPDATE OF status, released_at, consumed_at ON catalog_inventory_reservations
        WHEN NOT (
          OLD.status = 'HELD' AND (
            (NEW.status = 'RELEASED' AND NEW.released_at IS NOT NULL AND NEW.consumed_at IS NULL)
            OR (NEW.status = 'CONSUMED' AND NEW.released_at IS NULL AND NEW.consumed_at IS NOT NULL)
          )
        )
        BEGIN
          SELECT RAISE(ABORT, 'Invalid inventory reservation state transition');
        END;

        CREATE TRIGGER catalog_inventory_reservation_identity_no_update
        BEFORE UPDATE OF catalog_order_id, order_item_id, product_id, seller_id,
          quantity, reserved_at ON catalog_inventory_reservations
        BEGIN
          SELECT RAISE(ABORT, 'Inventory reservation identity is immutable');
        END;

        CREATE TRIGGER catalog_inventory_reservation_no_delete
        BEFORE DELETE ON catalog_inventory_reservations
        BEGIN
          SELECT RAISE(ABORT, 'Inventory reservations cannot be deleted');
        END;

        CREATE TRIGGER catalog_inventory_movement_owner_guard
        BEFORE INSERT ON catalog_inventory_movements
        WHEN NOT EXISTS (
          SELECT 1 FROM catalog_products
          WHERE id = NEW.product_id AND seller_id = NEW.seller_id
        )
        OR (NEW.reservation_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM catalog_inventory_reservations r
          WHERE r.id = NEW.reservation_id
            AND r.product_id = NEW.product_id
            AND r.seller_id = NEW.seller_id
            AND r.catalog_order_id = NEW.catalog_order_id
            AND r.order_item_id = NEW.order_item_id
        ))
        BEGIN
          SELECT RAISE(ABORT, 'Inventory movement ownership mismatch');
        END;

        CREATE TRIGGER catalog_inventory_movement_no_update
        BEFORE UPDATE ON catalog_inventory_movements
        BEGIN
          SELECT RAISE(ABORT, 'Inventory movements are append-only');
        END;

        CREATE TRIGGER catalog_inventory_movement_no_delete
        BEFORE DELETE ON catalog_inventory_movements
        BEGIN
          SELECT RAISE(ABORT, 'Inventory movements cannot be deleted');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (4, 'catalog_inventory_reservation_and_movement_foundation');
      `);
    }).immediate();
  }


  // Version 5 ties reservation movements to the reservation's actual state and
  // quantity, and permits at most one reserve and one release movement per hold.
  const inventoryMovementIntegrityVersion = 5;
  const inventoryMovementIntegrityApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(inventoryMovementIntegrityVersion);

  if (!inventoryMovementIntegrityApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE UNIQUE INDEX idx_inventory_one_reserved_movement
          ON catalog_inventory_movements(reservation_id)
          WHERE reservation_id IS NOT NULL AND movement_type = 'RESERVED';
        CREATE UNIQUE INDEX idx_inventory_one_released_movement
          ON catalog_inventory_movements(reservation_id)
          WHERE reservation_id IS NOT NULL AND movement_type = 'RELEASED';

        CREATE TRIGGER catalog_inventory_reserve_movement_guard
        BEFORE INSERT ON catalog_inventory_movements
        WHEN NEW.movement_type = 'RESERVED'
          AND NOT EXISTS (
            SELECT 1 FROM catalog_inventory_reservations r
            WHERE r.id = NEW.reservation_id
              AND r.status = 'HELD'
              AND r.quantity = -NEW.quantity_delta
              AND r.product_id = NEW.product_id
              AND r.seller_id = NEW.seller_id
              AND r.catalog_order_id = NEW.catalog_order_id
              AND r.order_item_id = NEW.order_item_id
          )
        BEGIN
          SELECT RAISE(ABORT, 'Reserve movement must match a held inventory reservation');
        END;

        CREATE TRIGGER catalog_inventory_release_movement_guard
        BEFORE INSERT ON catalog_inventory_movements
        WHEN NEW.movement_type = 'RELEASED'
          AND NOT EXISTS (
            SELECT 1 FROM catalog_inventory_reservations r
            WHERE r.id = NEW.reservation_id
              AND r.status = 'RELEASED'
              AND r.quantity = NEW.quantity_delta
              AND r.product_id = NEW.product_id
              AND r.seller_id = NEW.seller_id
              AND r.catalog_order_id = NEW.catalog_order_id
              AND r.order_item_id = NEW.order_item_id
          )
        BEGIN
          SELECT RAISE(ABORT, 'Release movement must match a released inventory reservation');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (5, 'catalog_inventory_movement_state_and_quantity_integrity');
      `);
    }).immediate();
  }


  // Version 6 records a Seller's exact, Owner-reviewed pickup locality separately
  // from the legacy free-text profile address. Old addresses are never auto-approved.
  const sellerPickupLocationVersion = 6;
  const sellerPickupLocationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(sellerPickupLocationVersion);

  if (!sellerPickupLocationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE seller_pickup_locations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          serviceable_locality_id INTEGER NOT NULL REFERENCES serviceable_localities(id) ON DELETE RESTRICT,
          address_line TEXT NOT NULL CHECK (length(address_line) BETWEEN 8 AND 500),
          landmark TEXT CHECK (landmark IS NULL OR length(landmark) <= 160),
          status TEXT NOT NULL DEFAULT 'PENDING'
            CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
          is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
          submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
          reviewed_by INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          reviewed_at TEXT,
          review_note TEXT,
          CHECK (
            (status = 'APPROVED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
            OR (status <> 'APPROVED')
          )
        );
        CREATE UNIQUE INDEX idx_seller_pickup_one_current
          ON seller_pickup_locations(seller_id) WHERE is_current = 1;
        CREATE INDEX idx_seller_pickup_review_queue
          ON seller_pickup_locations(status, submitted_at);
        CREATE TRIGGER seller_pickup_location_identity_no_update
        BEFORE UPDATE OF seller_id, serviceable_locality_id, address_line, landmark, submitted_at
        ON seller_pickup_locations
        BEGIN
          SELECT RAISE(ABORT, 'Seller pickup location identity is immutable');
        END;
        CREATE TRIGGER seller_pickup_location_no_delete
        BEFORE DELETE ON seller_pickup_locations
        BEGIN
          SELECT RAISE(ABORT, 'Seller pickup location history cannot be deleted');
        END;
        INSERT INTO schema_migrations (version, name)
        VALUES (6, 'seller_pickup_location_owner_approval');
      `);
    }).immediate();
  }


  // Version 7 stores immutable, idempotent Seller fulfilment state-change events.
  const sellerFulfilmentEventsVersion = 7;
  const sellerFulfilmentEventsApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(sellerFulfilmentEventsVersion);

  if (!sellerFulfilmentEventsApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE seller_fulfilment_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          seller_order_id INTEGER NOT NULL REFERENCES seller_fulfilment_orders(id) ON DELETE RESTRICT,
          seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 120),
          from_status TEXT NOT NULL,
          to_status TEXT NOT NULL,
          note TEXT NOT NULL CHECK (length(note) BETWEEN 5 AND 300),
          actor_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(seller_order_id, idempotency_key)
        );
        CREATE INDEX idx_seller_fulfilment_events_order
          ON seller_fulfilment_events(seller_order_id, created_at DESC, id DESC);
        CREATE TRIGGER seller_fulfilment_event_no_update
        BEFORE UPDATE ON seller_fulfilment_events
        BEGIN
          SELECT RAISE(ABORT, 'Seller fulfilment events are immutable');
        END;
        CREATE TRIGGER seller_fulfilment_event_no_delete
        BEFORE DELETE ON seller_fulfilment_events
        BEGIN
          SELECT RAISE(ABORT, 'Seller fulfilment events cannot be deleted');
        END;
        CREATE TRIGGER seller_fulfilment_event_owner_guard
        BEFORE INSERT ON seller_fulfilment_events
        WHEN NOT EXISTS (
          SELECT 1 FROM seller_fulfilment_orders so
          WHERE so.id = NEW.seller_order_id AND so.seller_id = NEW.seller_id
        )
        OR NEW.actor_user_id <> NEW.seller_id
        BEGIN
          SELECT RAISE(ABORT, 'Seller fulfilment event ownership mismatch');
        END;
        INSERT INTO schema_migrations (version, name)
        VALUES (7, 'seller_fulfilment_idempotent_audit_events');
      `);
    }).immediate();
  }


  // Version 8 creates the durable foundation for mobile-number registration verification.
  // OTP values are never stored here; only keyed hashes and lifecycle metadata belong in this table.
  const phoneVerificationVersion = 8;
  const phoneVerificationApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(phoneVerificationVersion);

  if (!phoneVerificationApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE phone_verification_challenges (
          id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 32 AND 80),
          phone TEXT NOT NULL CHECK (length(phone) = 10),
          purpose TEXT NOT NULL CHECK (
            purpose IN ('CUSTOMER_REGISTRATION', 'SELLER_REGISTRATION', 'DELIVERY_REGISTRATION', 'PHONE_CHANGE')
          ),
          payload_json TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          code_hmac TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          resend_after TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
          consumed_at TEXT,
          invalidated_at TEXT,
          created_ip_hash TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (consumed_at IS NULL OR invalidated_at IS NULL)
        );

        CREATE INDEX idx_phone_verification_phone_purpose
          ON phone_verification_challenges(phone, purpose, created_at DESC);
        CREATE INDEX idx_phone_verification_expiry
          ON phone_verification_challenges(expires_at);

        CREATE TABLE phone_verification_usage (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          phone_hash TEXT NOT NULL,
          ip_hash TEXT NOT NULL,
          purpose TEXT NOT NULL CHECK (
            purpose IN ('CUSTOMER_REGISTRATION', 'SELLER_REGISTRATION', 'DELIVERY_REGISTRATION', 'PHONE_CHANGE')
          ),
          event_type TEXT NOT NULL CHECK (
            event_type IN ('CHALLENGE_CREATED', 'OTP_SENT', 'OTP_RESENT', 'VERIFY_FAILED', 'VERIFY_SUCCEEDED', 'PROVIDER_FAILED', 'RATE_LIMITED')
          ),
          estimated_cost_paise INTEGER NOT NULL DEFAULT 0 CHECK (estimated_cost_paise >= 0),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX idx_phone_verification_usage_phone
          ON phone_verification_usage(phone_hash, created_at DESC);
        CREATE INDEX idx_phone_verification_usage_ip
          ON phone_verification_usage(ip_hash, created_at DESC);
        CREATE INDEX idx_phone_verification_usage_created
          ON phone_verification_usage(created_at DESC);

        CREATE TRIGGER phone_verification_usage_no_update
        BEFORE UPDATE ON phone_verification_usage
        BEGIN
          SELECT RAISE(ABORT, 'Phone verification usage is append-only');
        END;
        CREATE TRIGGER phone_verification_usage_no_delete
        BEFORE DELETE ON phone_verification_usage
        BEGIN
          SELECT RAISE(ABORT, 'Phone verification usage cannot be deleted');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (8, 'mobile_registration_phone_verification_foundation');
      `);
    }).immediate();
  }


  // Version 9 enforces challenge identity, one-active-challenge and append-only lifecycle rules.
  const phoneVerificationIntegrityVersion = 9;
  const phoneVerificationIntegrityApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(phoneVerificationIntegrityVersion);

  if (!phoneVerificationIntegrityApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE UNIQUE INDEX idx_phone_verification_one_active
          ON phone_verification_challenges(phone, purpose)
          WHERE consumed_at IS NULL AND invalidated_at IS NULL;

        CREATE TRIGGER phone_verification_challenge_identity_no_update
        BEFORE UPDATE OF id, phone, purpose, payload_json, password_hash, code_hmac,
          expires_at, resend_after, created_ip_hash, created_at
        ON phone_verification_challenges
        BEGIN
          SELECT RAISE(ABORT, 'Phone verification challenge identity is immutable');
        END;

        CREATE TRIGGER phone_verification_challenge_lifecycle_guard
        BEFORE UPDATE ON phone_verification_challenges
        WHEN NEW.attempts < OLD.attempts
          OR NEW.attempts > OLD.attempts + 1
          OR (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NOT OLD.consumed_at)
          OR (OLD.invalidated_at IS NOT NULL AND NEW.invalidated_at IS NOT OLD.invalidated_at)
          OR (OLD.consumed_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (OLD.invalidated_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (NEW.consumed_at IS NOT NULL AND OLD.invalidated_at IS NOT NULL)
          OR (NEW.invalidated_at IS NOT NULL AND OLD.consumed_at IS NOT NULL)
        BEGIN
          SELECT RAISE(ABORT, 'Invalid phone verification challenge lifecycle transition');
        END;

        CREATE TRIGGER phone_verification_challenge_no_delete
        BEFORE DELETE ON phone_verification_challenges
        BEGIN
          SELECT RAISE(ABORT, 'Phone verification challenge history cannot be deleted');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (9, 'phone_verification_challenge_integrity_guards');
      `);
    }).immediate();
  }


  // Version 10 records conservative, append-only OTP spend reservations.
  // No positive budget is configured by default; this table alone never sends SMS.
  const phoneVerificationSpendVersion = 10;
  const phoneVerificationSpendApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(phoneVerificationSpendVersion);

  if (!phoneVerificationSpendApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE phone_verification_spend_reservations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          request_key TEXT NOT NULL UNIQUE CHECK (length(request_key) BETWEEN 16 AND 120),
          phone_hash TEXT NOT NULL,
          ip_hash TEXT NOT NULL,
          purpose TEXT NOT NULL CHECK (
            purpose IN ('CUSTOMER_REGISTRATION', 'SELLER_REGISTRATION', 'DELIVERY_REGISTRATION', 'PHONE_CHANGE')
          ),
          estimated_cost_paise INTEGER NOT NULL CHECK (estimated_cost_paise > 0),
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_phone_verification_spend_created
          ON phone_verification_spend_reservations(created_at);
        CREATE TRIGGER phone_verification_spend_no_update
        BEFORE UPDATE ON phone_verification_spend_reservations
        BEGIN
          SELECT RAISE(ABORT, 'OTP spend reservations are append-only');
        END;
        CREATE TRIGGER phone_verification_spend_no_delete
        BEFORE DELETE ON phone_verification_spend_reservations
        BEGIN
          SELECT RAISE(ABORT, 'OTP spend reservations cannot be deleted');
        END;
        INSERT INTO schema_migrations (version, name)
        VALUES (10, 'registration_otp_spend_reservation_ledger');
      `);
    }).immediate();
  }


  // Version 11 stores DiOTP provider request IDs separately from locally generated OTP hashes.
  // The provider owns OTP generation/verification; this table never stores the OTP itself.
  const diotpRegistrationChallengeVersion = 11;
  const diotpRegistrationChallengeApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  ).get(diotpRegistrationChallengeVersion);

  if (!diotpRegistrationChallengeApplied) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE diotp_registration_challenges (
          id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 32 AND 80),
          provider_request_id TEXT NOT NULL UNIQUE CHECK (length(provider_request_id) BETWEEN 1 AND 200),
          phone TEXT NOT NULL CHECK (length(phone) = 10 AND phone NOT GLOB '*[^0-9]*'),
          purpose TEXT NOT NULL CHECK (
            purpose IN ('CUSTOMER_REGISTRATION', 'SELLER_REGISTRATION', 'DELIVERY_REGISTRATION')
          ),
          payload_json TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'sms' CHECK (channel = 'sms'),
          expires_at TEXT NOT NULL,
          resend_after TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
          consumed_at TEXT,
          invalidated_at TEXT,
          created_ip_hash TEXT NOT NULL CHECK (length(created_ip_hash) = 64),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE UNIQUE INDEX idx_diotp_registration_one_active
          ON diotp_registration_challenges(phone, purpose)
          WHERE consumed_at IS NULL AND invalidated_at IS NULL;

        CREATE INDEX idx_diotp_registration_expiry
          ON diotp_registration_challenges(expires_at);

        CREATE TRIGGER diotp_registration_identity_no_update
        BEFORE UPDATE OF id, provider_request_id, phone, purpose, payload_json,
          password_hash, channel, expires_at, resend_after, created_ip_hash, created_at
        ON diotp_registration_challenges
        BEGIN
          SELECT RAISE(ABORT, 'DiOTP registration challenge identity is immutable');
        END;

        CREATE TRIGGER diotp_registration_lifecycle_guard
        BEFORE UPDATE ON diotp_registration_challenges
        WHEN NEW.attempts < OLD.attempts
          OR NEW.attempts > OLD.attempts + 1
          OR (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NOT OLD.consumed_at)
          OR (OLD.invalidated_at IS NOT NULL AND NEW.invalidated_at IS NOT OLD.invalidated_at)
          OR (OLD.consumed_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (OLD.invalidated_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (NEW.consumed_at IS NOT NULL AND NEW.invalidated_at IS NOT NULL)
          OR (OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (OLD.invalidated_at IS NULL AND NEW.invalidated_at IS NOT NULL AND NEW.attempts <> OLD.attempts)
          OR (NEW.consumed_at IS NOT NULL AND OLD.attempts >= 5)
        BEGIN
          SELECT RAISE(ABORT, 'Invalid DiOTP registration challenge lifecycle transition');
        END;

        CREATE TRIGGER diotp_registration_no_delete
        BEFORE DELETE ON diotp_registration_challenges
        BEGIN
          SELECT RAISE(ABORT, 'DiOTP registration challenge history cannot be deleted');
        END;

        INSERT INTO schema_migrations (version, name)
        VALUES (11, 'diotp_provider_registration_challenge_storage');
      `);
    }).immediate();
  }

  return db;
}

export function closeDatabase() {
  if (db.open) db.close();
}
