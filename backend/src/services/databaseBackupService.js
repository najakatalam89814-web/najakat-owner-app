import { chmodSync, existsSync, mkdirSync } from "node:fs";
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
  if (existsSync(destination)) {
    throw new Error("Backup destination already exists; choose a new backup filename.");
  }

  mkdirSync(dirname(destination), { recursive: true });
  await database.backup(destination);
  chmodSync(destination, 0o600);
  return destination;
}
