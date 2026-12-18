import "dotenv/config";

import Database from "better-sqlite3";
import { chmodSync, mkdirSync, statSync, unlinkSync } from "node:fs";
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

  const destinationPath = join(
    backupDirectory,
    `najakat-express-${timestampForFilename()}.sqlite`,
  );

  try {
    await source.backup(destinationPath);
  } catch (error) {
    try { unlinkSync(destinationPath); } catch {}
    throw error;
  } finally {
    source.close();
  }

  try {
    chmodSync(destinationPath, 0o600);
    const verification = new Database(destinationPath, {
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

    const sizeBytes = statSync(destinationPath).size;
    if (sizeBytes <= 0) {
      throw new Error("Backup file is empty.");
    }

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
    // Do not leave a backup behind when its integrity or permissions cannot be verified.
    try {
      unlinkSync(destinationPath);
    } catch {
      // Preserve the original verification error; cleanup is best-effort.
    }
    process.stderr.write(`Backup created but verification failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`Database backup failed: ${error.message}\n`);
  process.exitCode = 1;
});
