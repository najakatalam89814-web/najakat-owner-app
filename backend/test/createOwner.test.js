import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-owner-bootstrap-"));
process.env.DATABASE_PATH = join(testDirectory, "owner-test.sqlite");

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { provisionFirstOwner } = await import("../scripts/create-owner.js");

const validEnv = {
  OWNER_NAME: "NAJAKAT EXPRESS Owner",
  OWNER_PHONE: "9876543210",
  OWNER_PASSWORD: "A-strong-test-password-2026",
  JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-bytes",
};

test("first-owner setup creates one active OWNER and an audit entry", async () => {
  initializeDatabase();

  const result = await provisionFirstOwner({
    database: db,
    env: validEnv,
    hashPasswordFn: async (password) => `$2-test-hash-${password.length}`,
  });

  const owner = db.prepare("SELECT full_name, phone, role, is_active, password_hash FROM users WHERE id = ?")
    .get(result.ownerId);
  const audit = db.prepare("SELECT action, actor_user_id, details_json FROM audit_logs WHERE actor_user_id = ?")
    .get(result.ownerId);

  assert.equal(owner.full_name, validEnv.OWNER_NAME);
  assert.equal(owner.phone, validEnv.OWNER_PHONE);
  assert.equal(owner.role, "OWNER");
  assert.equal(owner.is_active, 1);
  assert.ok(owner.password_hash.startsWith("$2"));
  assert.equal(audit.action, "OWNER_ACCOUNT_BOOTSTRAPPED");
  assert.equal(audit.actor_user_id, result.ownerId);
  assert.deepEqual(JSON.parse(audit.details_json), { role: "OWNER" });
  assert.equal(audit.details_json.includes(validEnv.OWNER_PHONE), false);
});

test("first-owner setup refuses to create a second Owner", async () => {
  await assert.rejects(
    provisionFirstOwner({
      database: db,
      env: { ...validEnv, OWNER_PHONE: "9876543211" },
      hashPasswordFn: async () => "$2-test-hash",
    }),
    /already exists/,
  );

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'OWNER'").get().count, 1);
});

test("first-owner setup rejects weak JWT secrets and invalid mobile numbers", async () => {
  const emptyDatabase = {
    transaction: (callback) => Object.assign(callback, { immediate: callback }),
    prepare: () => ({ get: () => undefined, run: () => ({ lastInsertRowid: 1 }) }),
  };

  await assert.rejects(
    provisionFirstOwner({
      database: emptyDatabase,
      env: { ...validEnv, JWT_SECRET: "too-short" },
      hashPasswordFn: async () => "$2-test-hash",
    }),
    /at least 32/,
  );

  await assert.rejects(
    provisionFirstOwner({
      database: emptyDatabase,
      env: { ...validEnv, OWNER_PHONE: "12345" },
      hashPasswordFn: async () => "$2-test-hash",
    }),
    /valid 10-digit/,
  );
});

test.after(() => {
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
