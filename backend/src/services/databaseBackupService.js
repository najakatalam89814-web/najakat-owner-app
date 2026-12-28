import { closeSync, existsSync, mkdirSync, openSync, unlinkSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

/**
 * Create a consistent SQLite backup using better-sqlite3's online backup API.
 * The caller owns the database connection and must close it when appropriate.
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

  // Reserve the destination atomically so concurrent runs cannot overwrite
  // each other's backups. Create it with private permissions before SQLite
  // writes any database pages to it.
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
    return destination;
  } catch (error) {
    // Remove only the file this invocation reserved; never touch a pre-existing
    // destination. A failed backup must not leave a misleading partial snapshot.
    try {
      unlinkSync(destination);
    } catch {
      // Preserve the original backup error if cleanup itself fails.
    }
    throw error;
  }
}
