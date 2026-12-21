import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-registration-rate-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "registration-rate-limit.sqlite");
process.env.JWT_SECRET = "test-registration-rate-limit-secret-32-bytes";

const { closeDatabase, initializeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("customer, seller, and delivery registration share a ten-attempt per-IP limit", async () => {
  const endpoints = [
    "/api/v1/auth/register",
    "/api/v1/auth/register-seller",
    "/api/v1/auth/register-delivery",
  ];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(`${baseUrl}${endpoints[attempt % endpoints.length]}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 400, `registration attempt ${attempt + 1} should reach validation`);
  }

  const limited = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(limited.status, 429);
  const body = await limited.json();
  assert.equal(body.success, false);
  assert.match(body.message, /Too many registration attempts/);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
