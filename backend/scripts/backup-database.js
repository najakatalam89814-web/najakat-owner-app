import "dotenv/config";

import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { chmodSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configuredPath = process.env.DATABASE_PATH || "./data/najakat-express.sqlite";
const sourcePath = isAbsolute(configuredPath)
  ? configuredPath
  : resolve(BACKEND_ROOT, configuredPath);
const backupDirectory = process.env.DATABASE_BACKUP_DIR
  ? (isAbsolute(process.env.DATABASE_BACKUP_DIR)
      ? process.env.DATABASE_BACKUP_DIR
      : resolve(BACKEND_ROOT, process.env.DATABASE_BACKUP_DIR))
  : join(dirname(sourcePath), "backups");

function timestampForFilename(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function main() {
  mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
  // mkdir mode is ignored when the directory already exists; enforce it every time.
  chmodSync(backupDirectory, 0o700);

  const source = new Database(sourcePath, {
    readonly: true,
    fileMustExist: true,
  });

  // Build and verify a private temporary file before publishing the final .sqlite.
  // A random suffix also prevents two backups in the same millisecond from colliding.
  const uniqueId = randomUUID();
  const temporaryPath = join(backupDirectory, `.najakat-express-${uniqueId}.partial`);
  const destinationPath = join(
    backupDirectory,
    `najakat-express-${timestampForFilename()}-${uniqueId}.sqlite`,
  );

  try {
    await source.backup(temporaryPath);
  } catch (error) {
    // SQLite may leave a partial destination when the online backup fails.
    try {
      unlinkSync(temporaryPath);
    } catch {
      // Preserve the original backup error; cleanup is best-effort.
    }
    throw error;
  } finally {
    source.close();
  }

  try {
    chmodSync(temporaryPath, 0o600);
    const verification = new Database(temporaryPath, {
      readonly: true,
      fileMustExist: true,
    });

    try {
      const integrity = verification.pragma("integrity_check", { simple: true });
      const foreignKeyErrors = verification.pragma("foreign_key_check");

      if (integrity !== "ok" || foreignKeyErrors.length > 0) {
        throw new Error(
          `Backup verification failed (integrity=${integrity}, foreignKeyErrors=${foreignKeyErrors.length}).`,
        );
      }
    } finally {
      verification.close();
    }

    const sizeBytes = statSync(temporaryPath).size;
    if (sizeBytes <= 0) {
      throw new Error("Backup file is empty.");
    }

    // Publish only after the backup is complete and all checks have passed.
    renameSync(temporaryPath, destinationPath);

    process.stdout.write(
      JSON.stringify({
        success: true,
        backupFile: destinationPath,
        sizeBytes,
        integrity: "ok",
        foreignKeyErrors: 0,
      }) + "\n",
    );
  } catch (error) {
    // Never leave an unverified temporary backup looking like a usable backup.
    try {
      unlinkSync(temporaryPath);
    } catch {
      // Preserve the original error; cleanup is best-effort.
    }
    process.stderr.write(`Backup created but verification/publishing failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`Database backup failed: ${error.message}\n`);
  process.exitCode = 1;
});
