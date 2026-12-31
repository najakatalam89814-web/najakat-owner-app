import test, { after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-parcel-pagination-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "pagination.sqlite");
process.env.JWT_SECRET = "test-parcel-pagination-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Pagination Customer', '9110000091', 'CUSTOMER')",
).run().lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const token = jwt.sign({ role: "CUSTOMER" }, process.env.JWT_SECRET, {
  subject: String(customerId),
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  expiresIn: "5m",
  algorithm: "HS256",
});

async function list(query = "") {
  return fetch(`${baseUrl}/api/v1/parcels${query ? `?${query}` : ""}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

test("parcel list accepts bounded integer pagination and defaults", async () => {
  const defaults = await list();
  assert.equal(defaults.status, 200);
  const defaultBody = await defaults.json();
  assert.equal(defaultBody.page, 1);
  assert.equal(defaultBody.limit, 20);

  const bounded = await list("page=2&limit=100");
  assert.equal(bounded.status, 200);
  const boundedBody = await bounded.json();
  assert.equal(boundedBody.page, 2);
  assert.equal(boundedBody.limit, 100);
});

test("parcel list rejects malformed, fractional, negative, and excessive pagination", async () => {
  for (const query of [
    "page=0",
    "page=-1",
    "page=1.5",
    "page=2junk",
    "page=999999999999999999999999",
    "limit=0",
    "limit=101",
    "limit=2.5",
    "limit=abc",
    "hubQueue=yes",
    "unexpected=true",
  ]) {
    const response = await list(query);
    assert.equal(response.status, 400, `Expected HTTP 400 for ${query}`);
  }
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
