import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-refund-review-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "refund-review.sqlite");
process.env.JWT_SECRET = "test-refund-review-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Refund Owner', '9210000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Refund Customer', '9210000002', 'CUSTOMER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Refund Seller', '9210000003', 'SELLER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Refund Delivery', '9210000004', 'DELIVERY')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category, item_description,
    weight_kg, quoted_amount_paise, final_amount_paise, payment_method, status
  ) VALUES (
    'NRK-2026-000881', ?, ?, 'Sender', '9210000011', 'Kasba',
    'Receiver', '9210000012', 'Amour', 'STATIONERY', 'Books',
    1.0, 10000, 10000, 'UPI', 'BOOKED'
  )
`).run(customerId, sellerId).lastInsertRowid);
db.prepare("UPDATE parcels SET delivery_partner_id = ? WHERE id = ?").run(deliveryId, parcelId);
const paymentId = Number(db.prepare(
  "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 10000, 'UPI', 'PAID', 'PAY-REFUND-881')",
).run(parcelId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

function createRefund(amountPaise = 3000, reason = "Parcel cancellation", forPaymentId = paymentId) {
  return Number(db.prepare(
    "INSERT INTO payment_refunds (payment_id, amount_paise, reason, requested_by) VALUES (?, ?, ?, ?)",
  ).run(forPaymentId, amountPaise, reason, customerId).lastInsertRowid);
}

async function review(id, decision, note = "", userId = ownerId, role = "OWNER") {
  return fetch(`${baseUrl}/api/v1/payments/refunds/${id}/review`, {
    method: "POST",
    headers: { ...auth(userId, role), "Content-Type": "application/json" },
    body: JSON.stringify({ decision, note }),
  });
}

test("only Owner can approve or reject a refund request", async () => {
  const id = createRefund();
  const denied = await review(id, "APPROVE", "", customerId, "CUSTOMER");
  assert.equal(denied.status, 403);
  assert.equal(db.prepare("SELECT status FROM payment_refunds WHERE id = ?").get(id).status, "REQUESTED");

  const approved = await review(id, "APPROVE");
  const body = await approved.json();
  assert.equal(approved.status, 200);
  assert.equal(body.status, "APPROVED");
  const row = db.prepare(
    "SELECT status, reviewed_by, reviewed_at FROM payment_refunds WHERE id = ?",
  ).get(id);
  assert.equal(row.status, "APPROVED");
  assert.equal(row.reviewed_by, ownerId);
  assert.ok(row.reviewed_at);
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PAYMENT_REFUND' AND entity_id = ? AND action = 'REFUND_APPROVED'",
  ).get(String(id)).count, 1);
});

test("Owner rejection requires a reason and records the rejection", async () => {
  const id = createRefund(1500, "Parcel damaged");
  const invalid = await review(id, "REJECT");
  assert.equal(invalid.status, 400);
  const rejected = await review(id, "REJECT", "Refund policy not met");
  assert.equal(rejected.status, 200);
  assert.equal((await rejected.json()).status, "REJECTED");
  const row = db.prepare(
    "SELECT status, failure_code, reviewed_by FROM payment_refunds WHERE id = ?",
  ).get(id);
  assert.equal(row.status, "REJECTED");
  assert.equal(row.failure_code, "OWNER_REJECTED");
  assert.equal(row.reviewed_by, ownerId);
});

test("refund review cannot be repeated or approve more than the payment amount", async () => {
  const first = createRefund(6000, "First partial refund");
  const second = createRefund(5000, "Second partial refund");
  const approved = await review(first, "APPROVE");
  assert.equal(approved.status, 200);
  const excessive = await review(second, "APPROVE");
  assert.equal(excessive.status, 409);
  assert.equal(db.prepare("SELECT status FROM payment_refunds WHERE id = ?").get(second).status, "REQUESTED");
  const replay = await review(first, "REJECT", "Changed mind");
  assert.equal(replay.status, 409);
  assert.equal(db.prepare("SELECT status FROM payment_refunds WHERE id = ?").get(first).status, "APPROVED");
});

test("refund review rejects invalid IDs and decisions", async () => {
  const invalidId = await review(0, "APPROVE");
  assert.equal(invalidId.status, 400);
  const invalidDecision = await review(createRefund(), "PAY");
  assert.equal(invalidDecision.status, 400);
  const missing = await review(999999, "APPROVE");
  assert.equal(missing.status, 404);
});

test("approval is recorded only and does not mark payment refunded or transfer money", async () => {
  const isolatedPaymentId = Number(db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 10000, 'UPI', 'PAID', 'PAY-REFUND-ISOLATED')",
  ).run(parcelId).lastInsertRowid);
  const id = createRefund(2000, "Approved for provider processing", isolatedPaymentId);
  const response = await review(id, "APPROVE");
  assert.equal(response.status, 200);
  const payment = db.prepare("SELECT status FROM payments WHERE id = ?").get(isolatedPaymentId);
  assert.equal(payment.status, "PAID");
  const refund = db.prepare(
    "SELECT status, provider_refund_id, completed_at FROM payment_refunds WHERE id = ?",
  ).get(id);
  assert.equal(refund.status, "APPROVED");
  assert.equal(refund.provider_refund_id, null);
  assert.equal(refund.completed_at, null);
});

test("Owner payment register keeps overall totals stable when records are filtered", async () => {
  db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 2500, 'CASH', 'PENDING', 'PAY-REGISTER-PENDING')",
  ).run(parcelId);
  const response = await fetch(baseUrl + "/api/v1/payments/?status=PAID&limit=100&offset=0", {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.payments.every((payment) => payment.status === "PAID"));
  assert.ok(body.totals.pendingAmountPaise >= 2500);
  assert.ok(body.totals.paidAmountPaise >= 10000);

  const denied = await fetch(baseUrl + "/api/v1/payments/", {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(denied.status, 403);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});


test("Owner payment register validates filters and paginates without changing all-status totals", async () => {
  db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 3200, 'CASH', 'PENDING', 'PAY-REGISTER-CASH-PENDING')",
  ).run(parcelId);
  db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 4700, 'UPI', 'FAILED', 'PAY-REGISTER-UPI-FAILED')",
  ).run(parcelId);

  const firstPage = await fetch(baseUrl + "/api/v1/payments/?method=UPI&limit=1&offset=0", {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(firstPage.status, 200);
  const firstBody = await firstPage.json();
  assert.equal(firstBody.payments.length, 1);
  assert.ok(firstBody.payments.every((payment) => payment.method === "UPI"));
  assert.equal(firstBody.pagination.limit, 1);
  assert.equal(firstBody.pagination.offset, 0);
  assert.ok(firstBody.pagination.total >= 3);
  assert.equal(firstBody.pagination.hasMore, true);
  assert.ok(firstBody.totals.pendingAmountPaise >= 5700);
  assert.ok(firstBody.totals.paidAmountPaise >= 20000);

  const secondPage = await fetch(baseUrl + "/api/v1/payments/?method=UPI&limit=1&offset=1", {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(secondPage.status, 200);
  const secondBody = await secondPage.json();
  assert.equal(secondBody.payments.length, 1);
  assert.notEqual(secondBody.payments[0].id, firstBody.payments[0].id);

  const invalid = await fetch(baseUrl + "/api/v1/payments/?method=WALLET", {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(invalid.status, 400);

  const unknown = await fetch(baseUrl + "/api/v1/payments/?status=PAID&unexpected=true", {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(unknown.status, 400);
});


test("customers cannot inspect or request refunds for another customer's parcel", async () => {
  const otherCustomerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Other Refund Customer', '9210000099', 'CUSTOMER')",
  ).run().lastInsertRowid);

  const readResponse = await fetch(
    baseUrl + "/api/v1/payments/parcel/NRK-2026-000881",
    { headers: auth(otherCustomerId, "CUSTOMER") },
  );
  assert.equal(readResponse.status, 404);

  const refundResponse = await fetch(
    baseUrl + "/api/v1/payments/parcel/NRK-2026-000881/refunds",
    {
      method: "POST",
      headers: { ...auth(otherCustomerId, "CUSTOMER"), "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentId,
        amountPaise: 1000,
        reason: "Unauthorized refund request",
      }),
    },
  );
  assert.equal(refundResponse.status, 404);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_refunds WHERE payment_id = ? AND requested_by = ?")
      .get(paymentId, otherCustomerId).count,
    0,
  );
});


test("refund queue is Owner-only and unverified payments cannot receive refund requests", async () => {
  const pendingPaymentId = Number(db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 1800, 'CASH', 'PENDING', 'PAY-REFUND-PENDING-881')",
  ).run(parcelId).lastInsertRowid);

  const customerQueue = await fetch(baseUrl + "/api/v1/payments/refunds/pending", {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(customerQueue.status, 403);

  const sellerQueue = await fetch(baseUrl + "/api/v1/payments/refunds/pending", {
    headers: auth(sellerId, "SELLER"),
  });
  assert.equal(sellerQueue.status, 403);

  const refundRequest = await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-000881/refunds", {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      paymentId: pendingPaymentId,
      amountPaise: 500,
      reason: "Request before payment",
    }),
  });
  assert.equal(refundRequest.status, 409);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_refunds WHERE payment_id = ?").get(pendingPaymentId).count,
    0,
  );
});


test("customer refund requests enforce remaining balance and one active request per payment", async () => {
  const isolatedPaymentId = Number(db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 10000, 'UPI', 'PAID', 'PAY-REFUND-BALANCE-ISOLATED')",
  ).run(parcelId).lastInsertRowid);
  const requested = createRefund(7000, "Customer requested partial refund", isolatedPaymentId);
  assert.equal(db.prepare("SELECT status FROM payment_refunds WHERE id = ?").get(requested).status, "REQUESTED");

  const excessive = await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-000881/refunds", {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ paymentId: isolatedPaymentId, amountPaise: 4000, reason: "Another partial refund" }),
  });
  assert.equal(excessive.status, 409);
  const excessiveBody = await excessive.json();
  assert.equal(excessiveBody.remainingAmountPaise, 3000);

  const duplicate = await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-000881/refunds", {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ paymentId: isolatedPaymentId, amountPaise: 1000, reason: "Duplicate refund request" }),
  });
  assert.equal(duplicate.status, 409);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_refunds WHERE payment_id = ? AND requested_by = ?")
      .get(isolatedPaymentId, customerId).count,
    1,
  );
});


test("Owner cannot approve a refund after its payment is no longer paid", async () => {
  const id = createRefund(1200, "Payment state changed");
  db.prepare("UPDATE payments SET status = 'FAILED' WHERE id = ?").run(paymentId);
  const response = await review(id, "APPROVE");
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.status, "PAYMENT_NOT_REFUNDABLE");
  assert.equal(db.prepare("SELECT status FROM payment_refunds WHERE id = ?").get(id).status, "REQUESTED");
  db.prepare("UPDATE payments SET status = 'PAID' WHERE id = ?").run(paymentId);
});


test("refund decision rolls back if its audit record cannot be written", async () => {
  const isolatedPaymentId = Number(db.prepare(
    "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 10000, 'UPI', 'PAID', 'PAY-REFUND-AUDIT-ROLLBACK')",
  ).run(parcelId).lastInsertRowid);
  const id = createRefund(1800, "Audit rollback regression", isolatedPaymentId);
  db.exec(`
    CREATE TRIGGER fail_refund_review_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.entity_type = 'PAYMENT_REFUND'
      AND NEW.entity_id = '${id}'
      AND NEW.action = 'REFUND_APPROVED'
    BEGIN
      SELECT RAISE(ABORT, 'simulated refund audit failure');
    END;
  `);
  try {
    const response = await review(id, "APPROVE");
    assert.equal(response.status, 500);
    assert.equal(
      db.prepare("SELECT status, reviewed_by, reviewed_at FROM payment_refunds WHERE id = ?").get(id).status,
      "REQUESTED",
    );
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PAYMENT_REFUND' AND entity_id = ? AND action = 'REFUND_APPROVED'")
        .get(String(id)).count,
      0,
    );
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_refund_review_audit");
  }
});


test("refund rejection also rolls back when its audit record cannot be written", async () => {
  const id = createRefund(900, "Audit rollback on rejection");
  db.exec(`
    CREATE TRIGGER fail_refund_rejection_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.entity_type = 'PAYMENT_REFUND'
      AND NEW.entity_id = '${id}'
      AND NEW.action = 'REFUND_REJECTED'
    BEGIN
      SELECT RAISE(ABORT, 'simulated refund rejection audit failure');
    END;
  `);
  try {
    const response = await review(id, "REJECT", "Policy review failed");
    assert.equal(response.status, 500);
    const refund = db.prepare(
      "SELECT status, reviewed_by, reviewed_at FROM payment_refunds WHERE id = ?",
    ).get(id);
    assert.equal(refund.status, "REQUESTED");
    assert.equal(refund.reviewed_by, null);
    assert.equal(refund.reviewed_at, null);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PAYMENT_REFUND' AND entity_id = ? AND action = 'REFUND_REJECTED'")
        .get(String(id)).count,
      0,
    );
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_refund_rejection_audit");
  }
});


test("Seller and Delivery Partner see payment status but not customer refund or provider diagnostics", async () => {
  const attemptId = "PAY-ATTEMPT-PRIVACY-881";
  db.prepare(`
    INSERT INTO payment_attempts (
      parcel_id, amount_paise, method, provider, status, failure_code,
      failure_message, idempotency_key
    ) VALUES (?, 10000, 'UPI', 'TEST_PROVIDER', 'FAILED', 'BANK_DECLINED',
      'Sensitive provider diagnostic detail', ?)
  `).run(parcelId, attemptId);
  const refundId = createRefund(1200, "Customer private refund explanation");

  for (const [userId, role] of [[sellerId, "SELLER"], [deliveryId, "DELIVERY"]]) {
    const response = await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-000881", {
      headers: auth(userId, role),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.attempts[0].status, "FAILED");
    assert.equal("transactionReference" in body.payments[0], false);
    assert.equal("receiptNumber" in body.payments[0], false);
    assert.equal("failureCode" in body.attempts[0], false);
    assert.equal("failureMessage" in body.attempts[0], false);
    const visibleRefund = body.refunds.find((refund) => refund.id === refundId);
    assert.ok(visibleRefund);
    assert.equal(visibleRefund.status, "REQUESTED");
    assert.equal("reason" in visibleRefund, false);
    assert.equal("transactionReference" in visibleRefund, false);
  }

  for (const [userId, role] of [[ownerId, "OWNER"], [customerId, "CUSTOMER"]]) {
    const response = await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-000881", {
      headers: auth(userId, role),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.attempts[0].failureMessage, "Sensitive provider diagnostic detail");
    const visiblePayment = body.payments.find((payment) => payment.id === paymentId);
    assert.ok(visiblePayment);
    assert.equal(visiblePayment.transactionReference, "PAY-REFUND-881");
    assert.equal(body.refunds.find((refund) => refund.id === refundId).reason, "Customer private refund explanation");
  }
});


test("customer refund requests are rate limited per authenticated account", async () => {
  let limitedCustomerPhone = 9210000100;
  while (db.prepare("SELECT 1 FROM users WHERE phone = ?").get(String(limitedCustomerPhone))) {
    limitedCustomerPhone += 1;
  }
  const limitedCustomerId = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES ('Refund Limit Customer', ?, 'CUSTOMER')",
  ).run(String(limitedCustomerPhone)).lastInsertRowid);
  const limitedParcelId = Number(db.prepare(`
    INSERT INTO parcels (
      tracking_id, customer_id, sender_name, sender_phone, pickup_address,
      receiver_name, receiver_phone, delivery_address, item_category, item_description,
      weight_kg, quoted_amount_paise, final_amount_paise, payment_method, status
    ) VALUES (
      'NRK-2026-009999', ?, 'Sender', '9210000011', 'Kasba',
      'Receiver', '9210000012', 'Amour', 'STATIONERY', 'Books',
      1.0, 10000, 10000, 'UPI', 'BOOKED'
    )
  `).run(limitedCustomerId).lastInsertRowid);

  const responses = [];
  for (let index = 0; index < 6; index += 1) {
    const limitedPaymentId = Number(db.prepare(
      "INSERT INTO payments (parcel_id, amount_paise, method, status, transaction_reference) VALUES (?, 10000, 'UPI', 'PAID', ?)",
    ).run(limitedParcelId, `PAY-REFUND-LIMIT-${index}`).lastInsertRowid);
    responses.push(await fetch(baseUrl + "/api/v1/payments/parcel/NRK-2026-009999/refunds", {
      method: "POST",
      headers: { ...auth(limitedCustomerId, "CUSTOMER"), "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentId: limitedPaymentId,
        amountPaise: 1000,
        reason: "Customer refund request",
      }),
    }));
  }

  assert.deepEqual(responses.map((response) => response.status), [201, 201, 201, 201, 201, 429]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM payment_refunds WHERE requested_by = ?").get(limitedCustomerId).count,
    5,
  );
});

test("simultaneous Owner reviews can record only one decision for the same refund", async () => {
  const id = createRefund(2200, "Concurrent Owner review regression");
  const responses = await Promise.all([
    review(id, "APPROVE"),
    review(id, "REJECT", "Second simultaneous decision"),
  ]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  const refund = db.prepare(
    "SELECT status, reviewed_by, reviewed_at FROM payment_refunds WHERE id = ?",
  ).get(id);
  assert.ok(["APPROVED", "REJECTED"].includes(refund.status));
  assert.equal(refund.reviewed_by, ownerId);
  assert.ok(refund.reviewed_at);

  const audit = db.prepare(
    "SELECT action, COUNT(*) AS count FROM audit_logs WHERE entity_type = 'PAYMENT_REFUND' AND entity_id = ? GROUP BY action",
  ).all(String(id));
  assert.equal(audit.length, 1);
  assert.equal(audit[0].count, 1);
  assert.ok(["REFUND_APPROVED", "REFUND_REJECTED"].includes(audit[0].action));
});
