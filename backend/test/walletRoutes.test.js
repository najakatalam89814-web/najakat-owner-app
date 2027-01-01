import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-wallet-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "wallet.sqlite");
process.env.JWT_SECRET = "test-wallet-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Wallet Owner', '9191000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Wallet Customer', '9191000002', 'CUSTOMER')",
).run().lastInsertRowid);
const otherCustomerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other Customer', '9191000003', 'CUSTOMER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Wallet Seller', '9191000004', 'SELLER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Wallet Delivery', '9191000005', 'DELIVERY')",
).run().lastInsertRowid);

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "najakat-express",
    audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
  });
}
const headers = (id, role) => ({ Authorization: `Bearer ${tokenFor(id, role)}` });
const baseUrl = "http://127.0.0.1";

function createParcel(trackingId, customer) {
  return Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category,
      item_description, weight_kg, quoted_amount_paise, final_amount_paise,
      payment_method, status
    ) VALUES (?, ?, 'Sender', '9191111111', 'Kasba', 'Receiver', '9192222222',
      'Amour', 'STATIONERY', 'Documents', 1, 5000, 5000, 'CASH', 'BOOKED')
  `).run(trackingId, customer).lastInsertRowid);
}

const parcelId = createParcel("NRK-2027-000101", customerId);
const otherParcelId = createParcel("NRK-2027-000102", otherCustomerId);
const paymentId = Number(db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status) VALUES (?, 5000, 'CASH', 'PAID')",
).run(parcelId).lastInsertRowid);
db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status) VALUES (?, 2500, 'UPI', 'PENDING')",
).run(parcelId);
db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status) VALUES (?, 9900, 'UPI', 'PAID')",
).run(otherParcelId);
db.prepare(
  "INSERT INTO payment_refunds (payment_id, amount_paise, reason, status, requested_by) VALUES (?, 1000, 'Verified partial refund', 'SUCCEEDED', ?)",
).run(paymentId, customerId);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const url = `http://127.0.0.1:${server.address().port}/api/v1/wallet`;

test("Customer wallet returns only own parcel payments and verified refund totals", async () => {
  const response = await fetch(url, { headers: headers(customerId, "CUSTOMER") });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.wallet.walletType, "PARCEL_PAYMENT_HISTORY");
  assert.equal(body.wallet.spendableBalancePaise, null);
  assert.equal(body.wallet.paidAmountPaise, 5000);
  assert.equal(body.wallet.pendingAmountPaise, 2500);
  assert.equal(body.wallet.verifiedRefundAmountPaise, 1000);
  assert.equal(body.wallet.entries.length, 3);
  assert.ok(body.wallet.entries.every((entry) => entry.tracking_id === "NRK-2027-000101"));

  const page = await fetch(url + "?limit=1&offset=1", {
    headers: headers(customerId, "CUSTOMER"),
  });
  const pageBody = await page.json();
  assert.equal(page.status, 200);
  assert.equal(pageBody.wallet.entries.length, 1);
});

test("Seller and Delivery Partner see only their own payout ledger", async () => {
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'SELLER_EARNING', 4200, 'PENDING')",
  ).run(sellerId);
  db.prepare(
    "INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status) VALUES (?, 'DELIVERY_EARNING', 3100, 'PAID')",
  ).run(deliveryId);
  const sellerResponse = await fetch(url, { headers: headers(sellerId, "SELLER") });
  const seller = await sellerResponse.json();
  assert.equal(sellerResponse.status, 200);
  assert.equal(seller.wallet.pendingEarningsPaise, 4200);
  assert.equal(seller.wallet.entries.length, 1);
  assert.equal(seller.wallet.spendableBalancePaise, null);

  const deliveryResponse = await fetch(url, { headers: headers(deliveryId, "DELIVERY") });
  const delivery = await deliveryResponse.json();
  assert.equal(deliveryResponse.status, 200);
  assert.equal(delivery.wallet.settledAmountPaise, 3100);
  assert.equal(delivery.wallet.entries.length, 1);
});

test("Owner sees consolidated payout ledger while customers cannot see other accounts", async () => {
  const ownerResponse = await fetch(url, { headers: headers(ownerId, "OWNER") });
  const owner = await ownerResponse.json();
  assert.equal(ownerResponse.status, 200);
  assert.equal(owner.wallet.walletType, "OWNER_FINANCIAL_OVERVIEW");
  assert.equal(owner.pagination.total, 2);
  const otherResponse = await fetch(url, { headers: headers(otherCustomerId, "CUSTOMER") });
  const other = await otherResponse.json();
  assert.equal(otherResponse.status, 200);
  assert.equal(other.wallet.paidAmountPaise, 9900);
  assert.equal(other.wallet.entries.length, 1);
});

test("Wallet rejects invalid pagination and unauthenticated or unsupported roles", async () => {
  const invalid = await fetch(url + "?limit=101", { headers: headers(customerId, "CUSTOMER") });
  assert.equal(invalid.status, 400);
  const anonymous = await fetch(url);
  assert.equal(anonymous.status, 401);
  // A signed token for a role that is not an active database account is rejected
  // by authentication before route-level role authorization.
  const unsupported = await fetch(url, { headers: headers(customerId, "MANAGER") });
  assert.equal(unsupported.status, 401);
});

test("Wallet endpoint is read-only and exposes no money movement methods", async () => {
  const response = await fetch(url, {
    method: "POST",
    headers: { ...headers(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ amountPaise: 100000, action: "TOP_UP" }),
  });
  assert.equal(response.status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM payments").get().count, 3);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
