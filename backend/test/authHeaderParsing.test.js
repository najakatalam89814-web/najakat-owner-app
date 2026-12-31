import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-auth-header-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "auth-header.sqlite");
process.env.JWT_SECRET = "test-auth-header-secret-with-more-than-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { requireAuth } = await import("../src/middleware/auth.js");
initializeDatabase();

const inserted = db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)",
).run("Test Owner", "9120000199", "test-hash", "OWNER");
const userId = Number(inserted.lastInsertRowid);
const token = jwt.sign({ role: "OWNER" }, process.env.JWT_SECRET, {
  subject: String(userId),
  expiresIn: "5m",
  issuer: "najakat-express",
  audience: "najakat-express-apps",
  algorithm: "HS256",
});

function invokeAuthorizationHeader(authorization) {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;
  requireAuth(
    { headers: { authorization } },
    response,
    () => { nextCalled = true; },
  );
  return { response, nextCalled };
}

test("valid Bearer token authenticates the account", () => {
  const result = invokeAuthorizationHeader(`Bearer ${token}`);
  assert.equal(result.nextCalled, true);
  assert.equal(result.response.statusCode, 200);
});

test("Bearer scheme is accepted case-insensitively", () => {
  const result = invokeAuthorizationHeader(`bearer ${token}`);
  assert.equal(result.nextCalled, true);
});

test("extra authorization token segments are rejected", () => {
  const result = invokeAuthorizationHeader(`Bearer ${token} unexpected`);
  assert.equal(result.nextCalled, false);
  assert.equal(result.response.statusCode, 401);
  assert.equal(result.response.body.success, false);
});

test("non-string and malformed authorization headers are rejected", () => {
  for (const authorization of [undefined, null, "Bearer", "Basic abc", `Bearer  ${token} extra`]) {
    const result = invokeAuthorizationHeader(authorization);
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 401);
  }
});

test("deactivated accounts immediately lose access even with an unexpired token", () => {
  db.prepare("UPDATE users SET is_active = 0 WHERE id = ?").run(userId);
  try {
    const result = invokeAuthorizationHeader(`Bearer ${token}`);
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 401);
  } finally {
    db.prepare("UPDATE users SET is_active = 1 WHERE id = ?").run(userId);
  }
});

test("changing an account role invalidates tokens carrying the previous role", () => {
  db.prepare("UPDATE users SET role = 'CUSTOMER' WHERE id = ?").run(userId);
  try {
    const result = invokeAuthorizationHeader(`Bearer ${token}`);
    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 401);
  } finally {
    db.prepare("UPDATE users SET role = 'OWNER' WHERE id = ?").run(userId);
  }
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
