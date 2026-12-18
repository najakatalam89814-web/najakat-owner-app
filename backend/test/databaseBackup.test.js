import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SCRIPT_PATH = join(BACKEND_ROOT, "scripts", "backup-database.js");

test("database backup command creates and verifies a consistent SQLite backup", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "najakat-backup-test-"));
  const databasePath = join(temporaryDirectory, "source.sqlite");
  const backupDirectory = join(temporaryDirectory, "backups");

  try {
    mkdirSync(backupDirectory);
    chmodSync(backupDirectory, 0o777);
    const database = new Database(databasePath);
    database.pragma("journal_mode = WAL");
    database.exec("CREATE TABLE parcels (id INTEGER PRIMARY KEY, tracking_id TEXT NOT NULL UNIQUE)");
    database.prepare("INSERT INTO parcels (tracking_id) VALUES (?)").run("NRK-2026-000001");
    database.close();

    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_PATH: databasePath,
        DATABASE_BACKUP_DIR: backupDirectory,
      },
    });

    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.success, true);
    assert.equal(output.integrity, "ok");
    assert.equal(output.foreignKeyErrors, 0);

    const directoryEntries = readdirSync(backupDirectory);
    assert.equal(
      directoryEntries.some((name) => name.endsWith(".partial")),
      false,
      "no temporary/partial backup files should remain",
    );
    const backupFiles = directoryEntries.filter((name) => name.endsWith(".sqlite"));
    assert.equal(backupFiles.length, 1, "exactly one verified SQLite backup should be published");
    const backupPath = join(backupDirectory, backupFiles[0]);
    const backupMode = statSync(backupPath).mode & 0o777;
    assert.equal(backupMode, 0o600);
    assert.equal(statSync(backupDirectory).mode & 0o777, 0o700);
    const backup = new Database(backupPath, { readonly: true, fileMustExist: true });
    try {
      assert.equal(
        backup.prepare("SELECT tracking_id FROM parcels WHERE id = 1").get().tracking_id,
        "NRK-2026-000001",
      );
      assert.equal(backup.pragma("integrity_check", { simple: true }), "ok");
    } finally {
      backup.close();
    }
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("database backup command fails safely when the source database is missing", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "najakat-backup-missing-"));

  try {
    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_PATH: join(temporaryDirectory, "missing.sqlite"),
        DATABASE_BACKUP_DIR: join(temporaryDirectory, "backups"),
      },
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Database backup failed/);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("database backup command removes a backup that fails foreign-key verification", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "najakat-backup-invalid-"));
  const databasePath = join(temporaryDirectory, "source.sqlite");
  const backupDirectory = join(temporaryDirectory, "backups");

  try {
    const database = new Database(databasePath);
    database.pragma("foreign_keys = OFF");
    database.exec(
      "CREATE TABLE parents (id INTEGER PRIMARY KEY); " +
      "CREATE TABLE children (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parents(id));",
    );
    database.prepare("INSERT INTO children (parent_id) VALUES (?)").run(999);
    database.close();

    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_PATH: databasePath,
        DATABASE_BACKUP_DIR: backupDirectory,
      },
    });

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /verification failed/i);
    assert.deepEqual(readdirSync(backupDirectory), []);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
