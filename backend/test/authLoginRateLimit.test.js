import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-login-rate-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "login-rate-limit.sqlite");
process.env.JWT_SECRET = "test-login-rate-limit-secret-with-32-bytes";

const { closeDatabase, initializeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("password login is limited to five attempts per IP in a 15-minute window", async () => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "9120000101", password: "IncorrectPassword1" }),
    });
    assert.equal(response.status, 401, `attempt ${attempt} should reach credential verification`);
  }

  const limited = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9120000101", password: "IncorrectPassword1" }),
  });
  assert.equal(limited.status, 429);
  const body = await limited.json();
  assert.equal(body.success, false);
  assert.match(body.message, /Too many login attempts/);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
