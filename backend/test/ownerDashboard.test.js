import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-dashboard-test-"));
process.env.DATABASE_PATH = join(testDirectory, "dashboard.sqlite");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { getOwnerDashboard, getOwnerDailyReport } = await import("../src/services/ownerDashboardService.js");

test("Owner dashboard summarizes parcels, payments, payouts and pending approvals", () => {
  initializeDatabase();

  const insertUser = db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  );
  const customerId = insertUser.run("Dashboard Customer", "9000000001", "CUSTOMER").lastInsertRowid;
  const sellerId = insertUser.run("Dashboard Seller", "9000000002", "SELLER").lastInsertRowid;
  const deliveryId = insertUser.run("Dashboard Delivery", "9000000003", "DELIVERY").lastInsertRowid;

  db.prepare("INSERT INTO seller_profiles (user_id, business_name, pickup_address, service_area) VALUES (?, ?, ?, ?)")
    .run(sellerId, "Seller Home", "Test address", "Kasba");
  db.prepare("INSERT INTO delivery_profiles (user_id, service_area) VALUES (?, ?)")
    .run(deliveryId, "Kasba");

  const insertParcel = db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, payment_status, status
    ) VALUES (?, ?, 'Sender', '9000000004', 'Pickup', 'Receiver', '9000000005',
      'Delivery', 'STATIONERY', 'Test parcel', 1, ?, ?, 'CASH', ?, ?)
  `);

  const paidParcel = insertParcel.run("NRK-2026-000001", customerId, 15000, 15000, "PAID", "DELIVERED").lastInsertRowid;
  insertParcel.run("NRK-2026-000002", customerId, 0, null, "PENDING", "QUOTE_PENDING");

  const cashPaymentId = db.prepare("INSERT INTO payments (parcel_id, amount_paise, method, status) VALUES (?, ?, 'CASH', 'PAID')")
    .run(paidParcel, 15000).lastInsertRowid;
  db.prepare("INSERT INTO payments (parcel_id, amount_paise, method, status) VALUES (?, ?, 'CASH', 'PENDING')")
    .run(paidParcel, 2500);
  db.prepare(`INSERT INTO payment_refunds (
    payment_id, amount_paise, reason, status, requested_by, reviewed_by, reviewed_at, completed_at
  ) VALUES (?, 1200, 'Partial refund test', 'SUCCEEDED', ?, ?, datetime('now'), datetime('now'))`)
    .run(cashPaymentId, customerId, customerId);
  const oldUpiPaymentId = db.prepare(`INSERT INTO payments (parcel_id, amount_paise, method, status, created_at)
    VALUES (?, 5000, 'UPI', 'PAID', datetime('now', '-1 day'))`)
    .run(paidParcel).lastInsertRowid;
  db.prepare(`INSERT INTO payment_refunds (
    payment_id, amount_paise, reason, status, requested_by, reviewed_by, reviewed_at, completed_at
  ) VALUES (?, 400, 'Refund from earlier payment', 'SUCCEEDED', ?, ?, datetime('now'), datetime('now'))`)
    .run(oldUpiPaymentId, customerId, customerId);
  db.prepare("INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'SELLER_EARNING', 3000, 'PENDING')")
    .run(sellerId, paidParcel);
  db.prepare("INSERT INTO payout_ledger (user_id, parcel_id, entry_type, amount_paise, status) VALUES (?, ?, 'COMPANY_COMMISSION', 1200, 'PAID')")
    .run(sellerId, paidParcel);

  const dashboard = getOwnerDashboard(db);

  assert.equal(dashboard.parcels.total, 2);
  assert.equal(dashboard.parcels.delivered, 1);
  assert.equal(dashboard.parcels.awaitingQuote, 1);
  assert.equal(dashboard.payments.receivedPaise, 20000);
  assert.equal(dashboard.payments.pendingPaise, 2500);
  assert.deepEqual(dashboard.payments.byMethod, [
    { method: "CASH", receivedPaise: 15000, pendingPaise: 2500, paidCount: 1, pendingCount: 1 },
    { method: "UPI", receivedPaise: 5000, pendingPaise: 0, paidCount: 1, pendingCount: 0 },
  ]);
  assert.equal(dashboard.companyCommission.totalPaise, 1200);
  assert.equal(dashboard.companyCommission.settledPaise, 1200);
  assert.equal(dashboard.companyCommission.unsettledPaise, 0);
  assert.equal(dashboard.companyCommission.entryCount, 1);
  assert.equal(dashboard.payouts.pendingPaise, 3000);
  assert.equal(dashboard.people.customers, 1);
  assert.equal(dashboard.people.sellers, 1);
  assert.equal(dashboard.people.deliveryPartners, 1);
  assert.equal(dashboard.pendingApprovals.sellers, 1);
  assert.equal(dashboard.pendingApprovals.deliveryPartners, 1);
  assert.equal(dashboard.recentParcels.length, 2);

  const todayIndia = db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS today").get().today;
  const ownerId = insertUser.run("Dashboard Owner", "9000000006", "OWNER").lastInsertRowid;
  db.prepare(`
    INSERT INTO owner_expenses (category, amount_paise, description, payment_method, expense_date, created_by)
    VALUES ('FUEL', 6500, 'Delivery vehicle fuel', 'CASH', ?, ?)
  `).run(todayIndia, ownerId);
  db.prepare(`
    INSERT INTO owner_expenses (category, amount_paise, description, payment_method, expense_date, created_by)
    VALUES ('PACKAGING', 2500, 'Parcel packing material', 'UPI', ?, ?)
  `).run(todayIndia, ownerId);
  const daily = getOwnerDailyReport(db, todayIndia);
  assert.equal(daily.parcels.booked, 2);
  assert.equal(daily.payments.receivedPaise, 15000);
  assert.equal(daily.payments.pendingPaise, 2500);
  assert.equal(daily.payments.refundedPaise, 1600);
  assert.equal(daily.payments.byMethod.find((row) => row.method === "CASH").refundedPaise, 1200);
  assert.equal(daily.payments.byMethod.find((row) => row.method === "UPI").receivedPaise, 0);
  assert.equal(daily.payments.byMethod.find((row) => row.method === "UPI").refundedPaise, 400);
  assert.equal(daily.companyCommission.totalPaise, 1200);
  assert.equal(daily.payouts.pendingPaise, 3000);
  assert.equal(daily.expenses.trackingAvailable, true);
  assert.equal(daily.expenses.amountPaise, 9000);
  assert.equal(daily.expenses.entryCount, 2);
  assert.deepEqual(daily.expenses.byMethod, [
    { method: "CASH", amountPaise: 6500 },
    { method: "UPI", amountPaise: 2500 },
  ]);
  assert.deepEqual(daily.expenses.byCategory, [
    { category: "FUEL", amountPaise: 6500, entryCount: 1 },
    { category: "PACKAGING", amountPaise: 2500, entryCount: 1 },
  ]);
  const emptyDay = getOwnerDailyReport(db, "2020-01-01");
  assert.equal(emptyDay.parcels.booked, 0);
  assert.equal(emptyDay.payments.receivedPaise, 0);
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
