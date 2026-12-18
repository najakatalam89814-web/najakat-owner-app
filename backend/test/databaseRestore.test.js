import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SCRIPT_PATH = join(BACKEND_ROOT, "scripts", "restore-database.js");

function makeDatabase(filePath) {
  const database = new Database(filePath);
  database.exec("CREATE TABLE parcels (id INTEGER PRIMARY KEY, tracking_id TEXT NOT NULL UNIQUE)");
  database.prepare("INSERT INTO parcels (tracking_id) VALUES (?)").run("NRK-2026-000001");
  database.close();
}

function runRestore(backupPath, outputPath, liveDatabasePath) {
  return spawnSync(process.execPath, [SCRIPT_PATH, backupPath, outputPath], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "test", DATABASE_PATH: liveDatabasePath },
  });
}

test("restore creates a separate verified database and leaves the live database unchanged", () => {
  const directory = mkdtempSync(join(tmpdir(), "najakat-restore-test-"));
  const backupPath = join(directory, "backup.sqlite");
  const outputPath = join(directory, "restored.sqlite");
  const livePath = join(directory, "live.sqlite");
  try {
    makeDatabase(backupPath);
    makeDatabase(livePath);
    const liveBefore = readFileSync(livePath);
    const result = runRestore(backupPath, outputPath, livePath);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout);
    assert.equal(response.success, true);
    assert.equal(response.integrity, "ok");
    assert.equal(response.liveDatabaseChanged, false);
    assert.equal(readFileSync(livePath).equals(liveBefore), true);
    assert.equal((requireMode(outputPath)), 0o600);
    const restored = new Database(outputPath, { readonly: true });
    try {
      assert.equal(restored.prepare("SELECT tracking_id FROM parcels WHERE id = 1").get().tracking_id, "NRK-2026-000001");
      assert.equal(restored.pragma("integrity_check", { simple: true }), "ok");
    } finally {
      restored.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("restore refuses to overwrite an existing output file", () => {
  const directory = mkdtempSync(join(tmpdir(), "najakat-restore-existing-"));
  const backupPath = join(directory, "backup.sqlite");
  const outputPath = join(directory, "existing.sqlite");
  try {
    makeDatabase(backupPath);
    writeFileSync(outputPath, "keep-this-file");
    const result = runRestore(backupPath, outputPath, join(directory, "live.sqlite"));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /already exists/);
    assert.equal(readFileSync(outputPath, "utf8"), "keep-this-file");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("restore refuses to target the configured live database", () => {
  const directory = mkdtempSync(join(tmpdir(), "najakat-restore-live-"));
  const backupPath = join(directory, "backup.sqlite");
  const livePath = join(directory, "live.sqlite");
  try {
    makeDatabase(backupPath);
    makeDatabase(livePath);
    const before = readFileSync(livePath);
    const result = runRestore(backupPath, livePath, livePath);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Refusing to write to DATABASE_PATH/);
    assert.equal(readFileSync(livePath).equals(before), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("restore rejects an invalid backup without creating output", () => {
  const directory = mkdtempSync(join(tmpdir(), "najakat-restore-invalid-"));
  const backupPath = join(directory, "invalid.sqlite");
  const outputPath = join(directory, "restored.sqlite");
  try {
    writeFileSync(backupPath, "not a sqlite database");
    const result = runRestore(backupPath, outputPath, join(directory, "live.sqlite"));
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(outputPath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

function requireMode(filePath) {
  const { mode } = (awaitStat(filePath));
  return mode & 0o777;
}

function awaitStat(filePath) {
  return (awaitImportStat(filePath));
}

function awaitImportStat(filePath) {
  return statSyncCompat(filePath);
}

import { statSync as statSyncCompat } from "node:fs";
