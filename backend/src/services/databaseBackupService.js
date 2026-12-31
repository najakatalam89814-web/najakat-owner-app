import Database from "better-sqlite3";
import { closeSync, mkdirSync, openSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

/**
 * Create and verify a consistent SQLite backup using better-sqlite3's online
 * backup API. The caller owns the source database connection.
 */
export async function createDatabaseBackup(database, destinationPath) {
  if (!database || typeof database.backup !== "function" || typeof database.name !== "string") {
    throw new TypeError("A valid SQLite database connection is required.");
  }
  if (typeof destinationPath !== "string" || !destinationPath.trim() || !isAbsolute(destinationPath)) {
    throw new Error("Backup destination must be an absolute file path.");
  }

  const destination = resolve(destinationPath);
  const source = database.name === ":memory:" ? null : resolve(database.name);
  if (source && source === destination) {
    throw new Error("Backup destination must differ from the live database path.");
  }

  mkdirSync(dirname(destination), { recursive: true });

  // Reserve the path atomically. This prevents concurrent jobs from selecting
  // the same name and ensures the file is private before SQLite writes to it.
  let descriptor;
  try {
    descriptor = openSync(destination, "wx", 0o600);
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw new Error("Backup destination already exists; choose a new backup filename.");
    }
    throw error;
  }
  closeSync(descriptor);

  try {
    await database.backup(destination);

    // A completed backup call alone is not enough: reopen the result read-only
    // and ask SQLite to validate its page and index integrity before reporting
    // success to the operator.
    const verification = new Database(destination, { readonly: true, fileMustExist: true });
    try {
      const result = verification.pragma("integrity_check", { simple: true });
      if (result !== "ok") {
        throw new Error("SQLite backup integrity check failed.");
      }
    } finally {
      verification.close();
    }

    return destination;
  } catch (error) {
    // Remove only the path this invocation reserved; never overwrite or remove
    // a backup that existed before this invocation.
    try {
      unlinkSync(destination);
    } catch {
      // Preserve the original backup error if cleanup itself fails.
    }
    throw error;
  }
}
