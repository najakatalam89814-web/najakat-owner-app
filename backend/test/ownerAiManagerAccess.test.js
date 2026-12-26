import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-ai-status-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "owner-ai-status.sqlite");
process.env.JWT_SECRET = "test-owner-ai-status-secret-at-least-32-characters";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
const { evaluateAiManagerAction } = await import("../src/services/aiManagerService.js");
initializeDatabase();

const accounts = {};
for (const [index, role] of ["OWNER", "CUSTOMER", "SELLER", "DELIVERY"].entries()) {
  accounts[role] = Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(`AI Status ${role}`, `913000090${index}`, role).lastInsertRowid);
}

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

async function getStatus(headers = {}) {
  return fetch(`${baseUrl}/api/v1/owner/ai-manager/status`, { headers });
}

test("Owner receives truthful disabled status without enabling provider requests", async () => {
  const response = await getStatus(auth(accounts.OWNER, "OWNER"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.aiManager, {
    available: false,
    providerConfigured: false,
    mode: "DISABLED",
    message: "AI सेवा अभी जुड़ी नहीं है।",
    externalRequestsEnabled: false,
    writeActionsEnabled: false,
  });
});

test("unauthenticated, Customer, Seller, and Delivery callers are denied", async () => {
  const unauthenticated = await getStatus();
  assert.equal(unauthenticated.status, 401);

  for (const role of ["CUSTOMER", "SELLER", "DELIVERY"]) {
    const response = await getStatus(auth(accounts[role], role));
    assert.equal(response.status, 403, `${role} must be denied`);
  }
});

test("a non-Owner cannot forge an Owner role in the JWT", async () => {
  const response = await getStatus(auth(accounts.CUSTOMER, "OWNER"));
  assert.equal(response.status, 401);
});


test("AI Manager audit records redact credentials and bound untrusted details", () => {
  const circular = { note: "routine parcel review", nested: { otp: "123456", password: "do-not-store" } };
  circular.self = circular;
  const result = evaluateAiManagerAction({
    actorRole: "OWNER",
    actorId: accounts.OWNER,
    action: "UNKNOWN_UNTRUSTED_ACTION",
    details: circular,
  });
  assert.equal(result.requiresOwnerApproval, true);
  assert.equal(result.executionPerformed, false);

  const row = db.prepare(
    "SELECT details_json FROM audit_logs WHERE actor_user_id = ? AND action = ? ORDER BY id DESC LIMIT 1",
  ).get(accounts.OWNER, "AI_MANAGER_OWNER_APPROVAL_REQUIRED");
  assert.ok(row);
  const logged = JSON.parse(row.details_json);
  assert.equal(logged.details.note, "routine parcel review");
  assert.equal(logged.details.nested.otp, "[REDACTED]");
  assert.equal(logged.details.nested.password, "[REDACTED]");
  assert.ok(JSON.stringify(logged.details).includes("[TRUNCATED]"));
  assert.ok(JSON.stringify(logged.details).length < 2000);
});

test("audit log endpoint is Owner-only and paginates safely", async () => {
  const ownerResponse = await fetch(`${baseUrl}/api/v1/owner/audit-logs?limit=1&offset=0`, {
    headers: auth(accounts.OWNER, "OWNER"),
  });
  assert.equal(ownerResponse.status, 200);
  const ownerBody = await ownerResponse.json();
  assert.equal(ownerBody.success, true);
  assert.equal(ownerBody.auditLogs.length <= 1, true);
  assert.equal(ownerBody.pagination.limit, 1);
  assert.equal(typeof ownerBody.pagination.total, "number");

  for (const role of ["CUSTOMER", "SELLER", "DELIVERY"]) {
    const response = await fetch(`${baseUrl}/api/v1/owner/audit-logs`, {
      headers: auth(accounts[role], role),
    });
    assert.equal(response.status, 403, `${role} must not read Owner audit logs`);
  }
});

test("audit log endpoint rejects invalid pagination and filters", async () => {
  for (const query of ["?limit=0", "?limit=101", "?offset=-1", "?unexpected=value"]) {
    const response = await fetch(`${baseUrl}/api/v1/owner/audit-logs${query}`, {
      headers: auth(accounts.OWNER, "OWNER"),
    });
    assert.equal(response.status, 400, `query ${query} must be rejected`);
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
