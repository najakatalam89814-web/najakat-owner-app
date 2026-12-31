import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-support-rate-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "support-rate-limit.sqlite");
process.env.JWT_SECRET = "test-support-rate-limit-secret-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

function createCustomer(phone) {
  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
  ).run("Support Rate Limit Customer", phone).lastInsertRowid);
}

const limitedCustomerId = createCustomer("9230000001");
const otherCustomerId = createCustomer("9230000002");

function auth(userId) {
  const token = jwt.sign({ role: "CUSTOMER" }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function submitInvalidCase(userId) {
  return fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(userId), "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

test("support case creation is limited per authenticated account, without blocking another account", async () => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await submitInvalidCase(limitedCustomerId);
    assert.equal(response.status, 400, `attempt ${attempt} should reach support validation`);
  }

  const limited = await submitInvalidCase(limitedCustomerId);
  assert.equal(limited.status, 429);
  const limitedBody = await limited.json();
  assert.equal(limitedBody.success, false);
  assert.match(limitedBody.message, /Support/);

  const independent = await submitInvalidCase(otherCustomerId);
  assert.equal(independent.status, 400, "another authenticated account must have its own limit bucket");
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
