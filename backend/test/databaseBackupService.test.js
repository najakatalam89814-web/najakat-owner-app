import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import test from "node:test";
import { createDatabaseBackup } from "../src/services/databaseBackupService.js";

const directory = mkdtempSync(join(tmpdir(), "najakat-db-backup-"));

test("creates a readable SQLite backup with owner-only file permissions", async () => {
  const sourcePath = join(directory, "source.sqlite");
  const backupPath = join(directory, "backups", "snapshot.sqlite");
  const source = new Database(sourcePath);
  source.pragma("journal_mode = WAL");
  source.exec("CREATE TABLE parcels (id INTEGER PRIMARY KEY, tracking_id TEXT NOT NULL);");
  source.prepare("INSERT INTO parcels (tracking_id) VALUES (?)").run("NRK-2026-000001");

  try {
    assert.equal(await createDatabaseBackup(source, backupPath), backupPath);
    const backup = new Database(backupPath, { readonly: true });
    try {
      assert.equal(
        backup.prepare("SELECT tracking_id FROM parcels WHERE id = 1").get().tracking_id,
        "NRK-2026-000001",
      );
    } finally {
      backup.close();
    }
    assert.equal(statSync(backupPath).mode & 0o777, 0o600);
  } finally {
    source.close();
  }
});

test("refuses relative paths, the live database path, and overwriting an existing backup", async () => {
  const sourcePath = join(directory, "guard-source.sqlite");
  const source = new Database(sourcePath);
  try {
    await assert.rejects(createDatabaseBackup(source, "relative-backup.sqlite"), /absolute file path/);
    await assert.rejects(createDatabaseBackup(source, sourcePath), /differ from the live database/);
    const existingPath = join(directory, "already-exists.sqlite");
    await import("node:fs").then(({ writeFileSync }) => writeFileSync(existingPath, "keep"));
    await assert.rejects(createDatabaseBackup(source, existingPath), /already exists/);
    assert.equal(readFileSync(existingPath, "utf8"), "keep");
  } finally {
    source.close();
  }
});

test("removes its reserved destination when the SQLite backup operation fails", async () => {
  const failedPath = join(directory, "failed-backup.sqlite");
  const database = {
    name: join(directory, "source-for-failure.sqlite"),
    backup: async () => {
      throw new Error("simulated SQLite backup failure");
    },
  };

  await assert.rejects(createDatabaseBackup(database, failedPath), /simulated SQLite backup failure/);
  assert.equal(existsSync(failedPath), false);
});

test("rejects and removes a backup file that fails SQLite integrity verification", async () => {
  const invalidPath = join(directory, "invalid-backup.sqlite");
  const database = {
    name: join(directory, "source-for-invalid.sqlite"),
    backup: async (destination) => {
      writeFileSync(destination, "not a SQLite database");
    },
  };

  await assert.rejects(createDatabaseBackup(database, invalidPath));
  assert.equal(existsSync(invalidPath), false);
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
});
