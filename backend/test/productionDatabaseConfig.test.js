import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import test from "node:test";

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function importDatabaseWithProductionPath(databasePath) {
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "await import('./src/config/database.js')"],
    {
      cwd: backendDirectory,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_PATH: databasePath,
      },
    },
  );
}

test("production startup refuses a missing DATABASE_PATH", () => {
  const result = importDatabaseWithProductionPath("");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_PATH must point to persistent storage/);
});

test("production startup refuses a relative DATABASE_PATH", () => {
  const result = importDatabaseWithProductionPath("./data/najakat-express.sqlite");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_PATH must be an absolute path/);
});
