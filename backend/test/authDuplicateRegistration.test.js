import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-duplicate-registration-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "duplicate-registration.sqlite");
process.env.JWT_SECRET = "test-duplicate-registration-secret-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("concurrent customer registrations for one phone return one success and one conflict", async () => {
  const registration = {
    fullName: "Concurrent Customer",
    phone: "9110000188",
    password: "CustomerPass123",
  };
  const submit = () => fetch(`${baseUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(registration),
  });

  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [201, 409],
  );
  const conflict = await responses.find((response) => response.status === 409).json();
  assert.equal(conflict.success, false);
  assert.match(conflict.message, /already exists/);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE phone = ?").get(registration.phone).count,
    1,
  );
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
