import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-dashboard-api-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "api.sqlite");
process.env.JWT_SECRET = "test-dashboard-secret-that-is-at-least-32-bytes-long";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('API Owner', '9000000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('API Customer', '9000000002', 'CUSTOMER')",
).run().lastInsertRowid);

const inactiveId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role, is_active) VALUES ('Inactive Customer', '9000000003', 'CUSTOMER', 0)",
).run().lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function tokenFor(userId, role) {
  return jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
}

test("Owner dashboard rejects requests without authentication", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`);
  assert.equal(response.status, 401);
});

test("Owner dashboard rejects authenticated non-Owner roles", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(customerId, "CUSTOMER")}` },
  });
  assert.equal(response.status, 403);
});

test("Owner dashboard rejects a valid token for an inactive account", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(inactiveId, "CUSTOMER")}` },
  });
  assert.equal(response.status, 401);
});

test("Owner dashboard returns summary data only to an authenticated Owner", async () => {
  const response = await fetch(`${baseUrl}/api/v1/owner/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(ownerId, "OWNER")}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.dashboard.parcels.total, 0);
  assert.equal(body.dashboard.payments.receivedPaise, 0);
  assert.equal(body.dashboard.people.customers, 1);
  assert.ok(Array.isArray(body.dashboard.recentParcels));
  assert.equal(JSON.stringify(body).includes("API Customer"), false);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
