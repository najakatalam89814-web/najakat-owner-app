# NAJAKAT EXPRESS SQLite Backup and Restore Runbook

Status: operator procedure template; validate on the selected production host before launch.
Scope: SQLite database at the configured `DATABASE_PATH` for the parcel-only backend.

## 1. Persistent storage is mandatory

The container default is `/app/backend/data/najakat-express.sqlite`. Mount a persistent host volume at `/app/backend/data` (or set `DATABASE_PATH` to a file inside the mounted volume). A container's writable layer is not durable and must never be treated as the production database.

Before accepting real bookings:
- Confirm the hosting platform's volume is attached and writable by the container's `node` user.
- Confirm the exact resolved database path is on that volume.
- Create a test record in a non-production environment, restart and redeploy the container, and verify the record remains.
- Keep database files and backups out of the public web root and restrict access to authorized operators.

## 2. Create a consistent backup

Prefer the repository's tested backup command. Run it from the backend directory (or use the equivalent container command) with a new, absolute destination on separate secure storage:

```sh
BACKUP_PATH="/secure-backups/najakat-express/najakat-express-$(date -u +%Y%m%dT%H%M%SZ).sqlite" npm run db:backup
```

The command uses SQLite's online backup API, refuses to overwrite an existing destination, creates the file with owner-only permissions, and runs `PRAGMA integrity_check` before reporting success. It reads the configured `DATABASE_PATH`; in production that variable must be an absolute path. Do not run the backup command against a disposable or unintended database by omitting or misconfiguring `DATABASE_PATH`.

The backup directory must be on storage separate from the application volume, access-controlled, and encrypted at rest. Configure an automated schedule and retention policy on the chosen host; this repository does not schedule backups. Do not put backup files, checksums containing sensitive metadata, or encryption keys in Git.

If the repository command cannot be used, SQLite's online backup API/CLI is an acceptable alternative. Do not copy only the main database file while the service is live because WAL data may not be included.

## 3. Verify a backup before relying on it

For each backup, record a SHA-256 checksum and run an integrity check:

```sh
BACKUP="/secure-backups/najakat-express/najakat-express-YYYYMMDDTHHMMSSZ.sqlite"
sqlite3 "$BACKUP" "PRAGMA integrity_check;"
sha256sum "$BACKUP" > "$BACKUP.sha256"
sha256sum -c "$BACKUP.sha256"
```

Expected integrity result: `ok`. Replace the example timestamp with the actual backup filename. Store the checksum and backup timestamp in protected operator records, separately from the backup storage where practical. A checksum proves the file has not changed since the checksum was recorded; it does not prove the backup is current or recoverable.

## 4. Restore drill and incident recovery

1. Perform restore drills only in a separate staging environment. Never overwrite production during a drill.
2. Identify the exact configured `DATABASE_PATH` and confirm the selected backup's checksum and integrity result before stopping anything.
3. Stop the backend cleanly and confirm no process is using the database. Do not replace a live SQLite database.
4. Preserve the failed database and any associated `-wal` / `-shm` sidecar files together in a restricted incident archive. Do not delete or manually edit live sidecar files.
5. Restore the verified backup to the exact configured database path using a new file copy. Ensure the `node` user owns and can write the restored file and its parent directory. Do not pair the restored database with sidecar files from the failed database.
6. Start the backend and check `/api/v1/health`, application logs, and key records/counts.
7. Verify login, parcel lookup, audit history, payment ledger, and tracking sequence continuity using approved test accounts and non-production data where possible.
8. Record backup timestamp, restore timestamp, operator, checksum, result, and any data-loss window.
9. Resume traffic only after the Owner/operator confirms the restored service is correct.

Example copy/permission commands must be adapted to the actual host and run only after the backend is stopped:

```sh
install -m 600 "$BACKUP" "$DATABASE_PATH"
chown node:node "$DATABASE_PATH"
```

Do not use these commands to overwrite an active production database. If the host does not provide a safe way to stop the service and preserve the previous database, escalate to the hosting operator rather than improvising.

## 5. Security and operational limits

- Never commit database files, backups, encryption keys, or credentials to Git.
- Encrypt backups and protect encryption keys separately from the backup storage.
- Restrict restore permissions; a restore can roll back bookings, payments, and audit history.
- Define and test recovery point objective (RPO) and recovery time objective (RTO) with the hosting provider before launch.
- WAL mode is enabled by the backend. Do not delete or manually manipulate live `-wal` or `-shm` files.
- A successful Docker image build or health check does not prove persistence, backup scheduling, or restore readiness.
- The tested repository backup command is manual; it is not a scheduler, remote backup uploader, encryption tool, or restore automation.

## Release gate

Production launch remains blocked until persistent-volume durability, scheduled encrypted off-host backups, checksum/integrity verification, and a successful restore drill are evidenced on the actual hosting platform.
