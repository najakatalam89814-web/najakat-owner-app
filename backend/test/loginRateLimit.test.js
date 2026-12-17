import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-login-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "login.sqlite");
process.env.JWT_SECRET = "test-login-rate-limit-secret-at-least-32-bytes-long";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { hashPassword } = await import("../src/services/passwordService.js");
const { default: app } = await import("../src/server.js");

initializeDatabase();
const passwordHash = await hashPassword("Correct-Test-Password-2026");
db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role) VALUES ('Login Test Owner', '9876543210', ?, 'OWNER')",
).run(passwordHash);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const loginUrl = `http://127.0.0.1:${server.address().port}/api/v1/auth/login`;

async function login(password) {
  return fetch(loginUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9876543210", password }),
  });
}

test("login limits failed attempts and successful login does not consume the failure budget", async () => {
  for (let attempt = 1; attempt <= 9; attempt += 1) {
    const response = await login("Wrong-Password-2026");
    assert.equal(response.status, 401, `failed attempt ${attempt} should remain allowed`);
  }

  const successful = await login("Correct-Test-Password-2026");
  assert.equal(successful.status, 200);
  const successBody = await successful.json();
  assert.equal(successBody.success, true);
  assert.ok(successBody.accessToken);

  const tenthFailure = await login("Wrong-Password-2026");
  assert.equal(tenthFailure.status, 401);

  const blocked = await login("Wrong-Password-2026");
  assert.equal(blocked.status, 429);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.success, false);
  assert.match(blockedBody.message, /wait 15 minutes/i);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
