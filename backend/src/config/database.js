import "dotenv/config";

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const configuredPath = process.env.DATABASE_PATH || "./data/najakat-express.sqlite";
const databasePath = isAbsolute(configuredPath)
  ? configuredPath
  : resolve(BACKEND_ROOT, configuredPath);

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

    CREATE INDEX IF NOT EXISTS idx_price_reviews_parcel_created
      ON parcel_price_reviews(parcel_id, created_at DESC);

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
      settled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      parcel_id INTEGER REFERENCES parcels(id) ON DELETE RESTRICT,
      category TEXT NOT NULL CHECK (category IN ('BOOKING', 'PICKUP', 'DELIVERY', 'PAYMENT', 'DAMAGED_PARCEL', 'OTHER')),
      message TEXT NOT NULL CHECK (length(message) BETWEEN 10 AND 1000),
      status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED')),
      resolution_note TEXT,
      handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      handled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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

    CREATE INDEX IF NOT EXISTS idx_users_role_active
      ON users(role, is_active);
    CREATE INDEX IF NOT EXISTS idx_parcels_customer_created
      ON parcels(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_parcels_status_created
      ON parcels(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_parcels_delivery_partner
      ON parcels(delivery_partner_id, status);
    CREATE INDEX IF NOT EXISTS idx_parcel_events_parcel_created
      ON parcel_events(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_hub_scans_parcel_created
      ON hub_scans(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_parcel_created
      ON payments(parcel_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payout_ledger_user_status
      ON payout_ledger(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
      ON audit_logs(actor_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created
      ON support_tickets(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created
      ON support_tickets(status, created_at DESC);
  `);

  // Add nullable service-area columns for existing databases without rewriting historical parcels.
  // New bookings and registrations are restricted to all 14 configured Purnia district blocks.
  const parcelColumns = new Set(
    db.prepare("PRAGMA table_info(parcels)").all().map((column) => column.name),
  );
  if (!parcelColumns.has("pickup_area")) {
    db.exec("ALTER TABLE parcels ADD COLUMN pickup_area TEXT");
  }
  if (!parcelColumns.has("delivery_area")) {
    db.exec("ALTER TABLE parcels ADD COLUMN delivery_area TEXT");
  }
  if (!parcelColumns.has("pickup_pincode")) {
    db.exec("ALTER TABLE parcels ADD COLUMN pickup_pincode TEXT");
  }
  if (!parcelColumns.has("delivery_pincode")) {
    db.exec("ALTER TABLE parcels ADD COLUMN delivery_pincode TEXT");
  }

  return db;
}

export function closeDatabase() {
  if (db.open) db.close();
}
