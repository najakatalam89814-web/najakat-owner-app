import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-expenses-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "expenses.sqlite");
process.env.JWT_SECRET = "test-owner-expenses-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Expense Owner', '9120000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Expense Customer', '9120000002', 'CUSTOMER')",
).run().lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/owner`;

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

const auth = (userId, role) => ({ Authorization: `Bearer ${tokenFor(userId, role)}` });
const validExpense = {
  category: "FUEL",
  amountPaise: 6500,
  description: "Delivery vehicle fuel",
  paymentMethod: "CASH",
  expenseDate: "2026-12-24",
  receiptReference: "FUEL-RECEIPT-24",
};

test("Owner can record and list expenses with totals and pagination", async () => {
  const created = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify(validExpense),
  });
  const createdBody = await created.json();
  assert.equal(created.status, 201);
  assert.equal(createdBody.expense.amountPaise, 6500);
  assert.match(createdBody.message, /कोई भुगतान अपने-आप नहीं किया गया/);

  const second = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      ...validExpense,
      category: "PACKAGING",
      amountPaise: 2500,
      description: "Parcel packing material",
      paymentMethod: "UPI",
      receiptReference: undefined,
    }),
  });
  assert.equal(second.status, 201);

  const listed = await fetch(`${baseUrl}/expenses?date=2026-12-24&limit=1&offset=0`, {
    headers: auth(ownerId, "OWNER"),
  });
  const listedBody = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(listedBody.expenses.length, 1);
  assert.equal(listedBody.totals.amountPaise, 9000);
  assert.equal(listedBody.totals.count, 2);
  assert.equal(listedBody.pagination.hasMore, true);

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'OWNER_EXPENSE_RECORDED'",
  ).get().count;
  assert.equal(auditCount, 2);
});

test("Non-Owner cannot record or view Owner expenses", async () => {
  const create = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify(validExpense),
  });
  assert.equal(create.status, 403);

  const list = await fetch(`${baseUrl}/expenses`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  assert.equal(list.status, 403);
});

test("Expense endpoint rejects impossible dates and invalid money/category values", async () => {
  const impossibleDate = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ ...validExpense, expenseDate: "2026-02-30" }),
  });
  assert.equal(impossibleDate.status, 400);

  const invalidAmount = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ ...validExpense, amountPaise: 0 }),
  });
  assert.equal(invalidAmount.status, 400);

  const invalidCategory = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ ...validExpense, category: "UNAPPROVED_CATEGORY" }),
  });
  assert.equal(invalidCategory.status, 400);

  const invalidFilter = await fetch(`${baseUrl}/expenses?date=2026-02-30`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(invalidFilter.status, 400);
});

test("Expense and audit history roll back together if audit recording fails", async () => {
  db.exec(`
    CREATE TRIGGER reject_owner_expense_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'OWNER_EXPENSE_RECORDED'
    BEGIN
      SELECT RAISE(ABORT, 'simulated audit storage failure');
    END;
  `);

  const beforeExpenses = db.prepare("SELECT COUNT(*) AS count FROM owner_expenses").get().count;
  const beforeAudits = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'OWNER_EXPENSE_RECORDED'",
  ).get().count;

  const response = await fetch(`${baseUrl}/expenses`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ ...validExpense, amountPaise: 7777, description: "Atomic rollback test" }),
  });
  assert.equal(response.status, 500);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM owner_expenses").get().count, beforeExpenses);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'OWNER_EXPENSE_RECORDED'").get().count,
    beforeAudits,
  );

  db.exec("DROP TRIGGER reject_owner_expense_audit");
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
