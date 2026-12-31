import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-payout-settlement-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "payout-settlement.sqlite");
process.env.JWT_SECRET = "test-payout-settlement-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Settlement Owner', '9120000801', 'OWNER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Settlement Seller', '9120000802', 'SELLER')",
).run().lastInsertRowid);
const otherOwnerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Second Owner', '9120000803', 'OWNER')",
).run().lastInsertRowid);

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

function createEntry({ status = "APPROVED", entryType = "SELLER_EARNING", userId = sellerId, amountPaise = 2500 } = {}) {
  return Number(db.prepare(`
    INSERT INTO payout_ledger (user_id, entry_type, amount_paise, status, reference_note)
    VALUES (?, ?, ?, ?, 'Owner-approved test payout')
  `).run(userId, entryType, amountPaise, status).lastInsertRowid);
}

async function settle(id, transferReference, userId = ownerId, role = "OWNER") {
  return fetch(`${baseUrl}/api/v1/owner/payout-ledger/${id}/settlement`, {
    method: "PATCH",
    headers: { ...auth(userId, role), "Content-Type": "application/json" },
    body: JSON.stringify({ transferReference }),
  });
}

test("only Owner can record a transfer against an approved Seller/Delivery earning", async () => {
  const id = createEntry();
  const unauthenticated = await fetch(`${baseUrl}/api/v1/owner/payout-ledger/${id}/settlement`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transferReference: "UPIREF123456" }),
  });
  assert.equal(unauthenticated.status, 401);

  const sellerAttempt = await settle(id, "UPIREF123456", sellerId, "SELLER");
  assert.equal(sellerAttempt.status, 403);

  const response = await settle(id, "UPIREF123456");
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "PAID");
  assert.equal(body.settlementReference, "UPIREF123456");

  const row = db.prepare(
    "SELECT status, settlement_reference, settled_at, settled_by FROM payout_ledger WHERE id = ?",
  ).get(id);
  assert.equal(row.status, "PAID");
  assert.equal(row.settlement_reference, "UPIREF123456");
  assert.ok(row.settled_at);
  assert.equal(row.settled_by, ownerId);

  const audit = db.prepare(
    "SELECT action, actor_user_id, details_json FROM audit_logs WHERE entity_type = 'PAYOUT_LEDGER' AND entity_id = ?",
  ).get(String(id));
  assert.equal(audit.action, "PAYOUT_LEDGER_SETTLED");
  assert.equal(audit.actor_user_id, ownerId);
  assert.equal(JSON.parse(audit.details_json).transferReference, "UPIREF123456");
});

test("pending, company commission, invalid, and already-settled entries are rejected", async () => {
  const pendingId = createEntry({ status: "PENDING" });
  const pending = await settle(pendingId, "PENDING12345");
  assert.equal(pending.status, 409);

  const commissionId = createEntry({ entryType: "COMPANY_COMMISSION" });
  const commission = await settle(commissionId, "COMPANY12345");
  assert.equal(commission.status, 409);

  const invalidId = createEntry();
  const invalid = await settle(invalidId, "short");
  assert.equal(invalid.status, 400);

  const paidId = createEntry();
  const paid = await settle(paidId, "UNIQUE123456");
  assert.equal(paid.status, 200);
  const replay = await settle(paidId, "UNIQUE654321");
  assert.equal(replay.status, 409);
});

test("a transfer reference cannot be reused for another payout", async () => {
  const firstId = createEntry();
  const secondId = createEntry();
  const first = await settle(firstId, "SAMEUPI123456");
  assert.equal(first.status, 200);
  const duplicate = await settle(secondId, "SAMEUPI123456");
  assert.equal(duplicate.status, 409);

  const second = db.prepare(
    "SELECT status, settlement_reference FROM payout_ledger WHERE id = ?",
  ).get(secondId);
  assert.equal(second.status, "APPROVED");
  assert.equal(second.settlement_reference, null);
});

test("simultaneous settlement attempts can mark one payout paid only once", async () => {
  const id = createEntry();
  const responses = await Promise.all([
    settle(id, "RACEUPI123456"),
    settle(id, "RACEUPI654321"),
  ]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);
  const row = db.prepare(
    "SELECT status, settlement_reference FROM payout_ledger WHERE id = ?",
  ).get(id);
  assert.equal(row.status, "PAID");
  assert.ok(["RACEUPI123456", "RACEUPI654321"].includes(row.settlement_reference));
});

test("settlement update rolls back when the audit record cannot be written", async () => {
  const id = createEntry();
  db.exec(`
    CREATE TRIGGER fail_payout_settlement_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'PAYOUT_LEDGER_SETTLED'
    BEGIN
      SELECT RAISE(ABORT, 'forced payout audit failure');
    END;
  `);
  try {
    const response = await settle(id, "ROLLBACK123456");
    assert.equal(response.status, 500);
    const row = db.prepare(
      "SELECT status, settlement_reference, settled_at, settled_by FROM payout_ledger WHERE id = ?",
    ).get(id);
    assert.equal(row.status, "APPROVED");
    assert.equal(row.settlement_reference, null);
    assert.equal(row.settled_at, null);
    assert.equal(row.settled_by, null);
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_payout_settlement_audit");
  }
});

test("simultaneous Owner approval requests approve a pending payout only once", async () => {
  const id = createEntry({ status: "PENDING" });
  const approve = () => fetch(`${baseUrl}/api/v1/owner/payout-ledger/${id}/approval`, {
    method: "PATCH",
    headers: auth(ownerId, "OWNER"),
  });
  const responses = await Promise.all([approve(), approve()]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  const row = db.prepare(
    "SELECT status FROM payout_ledger WHERE id = ?",
  ).get(id);
  assert.equal(row.status, "APPROVED");
  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PAYOUT_LEDGER_APPROVED' AND entity_id = ?",
  ).get(String(id)).count;
  assert.equal(auditCount, 1);
});

test("approval update rolls back when the audit record cannot be written", async () => {
  const id = createEntry({ status: "PENDING" });
  db.exec(`
    CREATE TRIGGER fail_payout_approval_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'PAYOUT_LEDGER_APPROVED'
    BEGIN
      SELECT RAISE(ABORT, 'forced payout approval audit failure');
    END;
  `);
  try {
    const response = await fetch(`${baseUrl}/api/v1/owner/payout-ledger/${id}/approval`, {
      method: "PATCH",
      headers: auth(ownerId, "OWNER"),
    });
    assert.equal(response.status, 500);
    const row = db.prepare(
      "SELECT status FROM payout_ledger WHERE id = ?",
    ).get(id);
    assert.equal(row.status, "PENDING");
    const auditCount = db.prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PAYOUT_LEDGER_APPROVED' AND entity_id = ?",
    ).get(String(id)).count;
    assert.equal(auditCount, 0);
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_payout_approval_audit");
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
