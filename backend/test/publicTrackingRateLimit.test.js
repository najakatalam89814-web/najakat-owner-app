import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-public-tracking-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "tracking.sqlite");
process.env.JWT_SECRET = "test-public-tracking-secret-at-least-32-bytes";

const { initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("public tracking applies a dedicated per-IP limit without requiring login", async () => {
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-999999`);
    assert.equal(response.status, 404, `request ${attempt} should reach tracking lookup`);
  }

  const limited = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-999999`);
  assert.equal(limited.status, 429);
  const body = await limited.json();
  assert.equal(body.success, false);
  assert.match(body.message, /Tracking/);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
