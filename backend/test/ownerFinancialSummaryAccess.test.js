import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-finance-access-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "finance-access.sqlite");
process.env.JWT_SECRET = "test-finance-access-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Finance Access Customer', '9198000001', 'CUSTOMER')",
).run().lastInsertRowid);
const sellerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Finance Access Seller', '9198000002', 'SELLER')",
).run().lastInsertRowid);
const deliveryId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Finance Access Delivery', '9198000003', 'DELIVERY')",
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

test("parcel financial summaries are unavailable without authentication", async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-000001/financial-summary`,
  );
  assert.equal(response.status, 401);
});

test("Customer, Seller, and Delivery Partner cannot access Owner financial summaries", async () => {
  for (const [userId, role] of [
    [customerId, "CUSTOMER"],
    [sellerId, "SELLER"],
    [deliveryId, "DELIVERY"],
  ]) {
    const response = await fetch(
      `${baseUrl}/api/v1/owner-operations/parcels/NRK-2026-000001/financial-summary`,
      { headers: auth(userId, role) },
    );
    assert.equal(response.status, 403, `${role} must be denied Owner financial data`);
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
