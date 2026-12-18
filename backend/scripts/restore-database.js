import "dotenv/config";

import Database from "better-sqlite3";
import { copyFileSync, chmodSync, existsSync, statSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configuredDatabasePath = process.env.DATABASE_PATH || "./data/najakat-express.sqlite";
const liveDatabasePath = isAbsolute(configuredDatabasePath)
  ? resolve(configuredDatabasePath)
  : resolve(BACKEND_ROOT, configuredDatabasePath);

function verifyDatabase(filePath) {
  const database = new Database(filePath, { readonly: true, fileMustExist: true });
  try {
    const integrity = database.pragma("integrity_check", { simple: true });
    const foreignKeyErrors = database.pragma("foreign_key_check");
    if (integrity !== "ok" || foreignKeyErrors.length > 0) {
      throw new Error(
        `SQLite verification failed (integrity=${integrity}, foreignKeyErrors=${foreignKeyErrors.length}).`,
      );
    }
  } finally {
    database.close();
  }
}

function main() {
  const [backupArgument, outputArgument, ...extra] = process.argv.slice(2);
  if (!backupArgument || !outputArgument || extra.length > 0) {
    throw new Error(
      "Usage: npm run db:restore -- <verified-backup.sqlite> <new-output.sqlite>\n" +
      "Restore always creates a separate file and never replaces the live database.",
    );
  }

  const backupPath = resolve(process.cwd(), backupArgument);
  const outputPath = resolve(process.cwd(), outputArgument);

  if (backupPath === outputPath) {
    throw new Error("Backup source and restore output must be different files.");
  }
  if (outputPath === liveDatabasePath) {
    throw new Error("Refusing to write to DATABASE_PATH. Restore to a separate file only.");
  }
  if (!existsSync(backupPath) || !statSync(backupPath).isFile()) {
    throw new Error("Backup source file does not exist or is not a regular file.");
  }
  if (existsSync(outputPath)) {
    throw new Error("Restore output already exists. Choose a new filename; existing files are never overwritten.");
  }
  if (!existsSync(dirname(outputPath)) || !statSync(dirname(outputPath)).isDirectory()) {
    throw new Error("Restore output directory must already exist.");
  }

  // Validate the source before creating any output.
  verifyDatabase(backupPath);

  let outputCreated = false;
  try {
    // COPYFILE_EXCL guarantees an existing destination is never overwritten.
    copyFileSync(backupPath, outputPath, 1);
    outputCreated = true;
    chmodSync(outputPath, 0o600);

    // Verify the copied file independently before reporting success.
    verifyDatabase(outputPath);
    const sizeBytes = statSync(outputPath).size;
    if (sizeBytes <= 0) throw new Error("Restored database file is empty.");

    process.stdout.write(JSON.stringify({
      success: true,
      restoredFile: outputPath,
      sizeBytes,
      integrity: "ok",
      foreignKeyErrors: 0,
      liveDatabaseChanged: false,
    }) + "\n");
  } catch (error) {
    if (outputCreated) {
      try { unlinkSync(outputPath); } catch { /* preserve original error */ }
    }
    throw error;
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`Database restore failed: ${error.message}\n`);
  process.exitCode = 1;
}
