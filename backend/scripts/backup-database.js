import { resolve } from "node:path";
import { closeDatabase, db } from "../src/config/database.js";
import { createDatabaseBackup } from "../src/services/databaseBackupService.js";

const destination = process.env.BACKUP_PATH?.trim() || "";
if (!destination) {
  console.error("Set BACKUP_PATH to a new absolute backup file path.");
  closeDatabase();
  process.exitCode = 1;
} else {
  try {
    const backupPath = await createDatabaseBackup(db, destination);
    console.log(`SQLite backup created: ${backupPath}`);
  } catch (error) {
    console.error(`SQLite backup failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    closeDatabase();
  }
}
