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

test("public tracking endpoint rate-limits repeated lookups from one IP", async () => {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-999999`);
    assert.equal(response.status, 404);
  }

  const blocked = await fetch(`${baseUrl}/api/v1/parcels/track/NRK-2026-999999`);
  assert.equal(blocked.status, 429);
  const body = await blocked.json();
  assert.equal(body.success, false);
  assert.match(body.message, /tracking/);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
