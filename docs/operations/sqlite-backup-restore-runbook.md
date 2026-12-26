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

Use SQLite's online backup API/CLI rather than copying only the main database file while the service is live. On a host with the SQLite CLI installed, run:

```sh
set -eu
DB="/app/backend/data/najakat-express.sqlite"
BACKUP_DIR="/secure-backups/najakat-express"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
sqlite3 "$DB" ".timeout 10000" ".backup '$BACKUP_DIR/najakat-express-$STAMP.sqlite'"
chmod 600 "$BACKUP_DIR/najakat-express-$STAMP.sqlite"
sha256sum "$BACKUP_DIR/najakat-express-$STAMP.sqlite" > "$BACKUP_DIR/najakat-express-$STAMP.sqlite.sha256"
```

The backup directory must be on storage separate from the application volume, access-controlled, and encrypted at rest. Configure an automated schedule and retention policy on the chosen host; this repository does not schedule backups.

## 3. Verify a backup before relying on it

```sh
sqlite3 "/secure-backups/najakat-express/najakat-express-YYYYMMDDTHHMMSSZ.sqlite" "PRAGMA integrity_check;"
sha256sum -c "/secure-backups/najakat-express/najakat-express-YYYYMMDDTHHMMSSZ.sqlite.sha256"
```

Expected integrity result: `ok`. Replace the example timestamp with the actual backup filename. Store the checksum beside the backup and in the operator's protected backup records.

## 4. Restore drill and incident recovery

1. Do a restore drill in a separate staging environment first; never overwrite production during a drill.
2. Stop the backend before replacing its database. Preserve the failed database and its WAL/SHM files for investigation.
3. Restore a verified backup to the exact configured database path and ensure the `node` user owns and can write the file and directory.
4. Start the backend and check `/api/v1/health`, application logs, and key records/counts.
5. Run the backend's relevant tests and verify login, parcel lookup, audit history, payment ledger, and tracking sequence continuity.
6. Record backup timestamp, restore timestamp, operator, checksum, result, and any data-loss window.
7. Resume traffic only after the Owner/operator confirms the restored service is correct.

## 5. Security and operational limits

- Never commit database files, backups, encryption keys, or credentials to Git.
- Encrypt backups and protect encryption keys separately from the backup storage.
- Restrict restore permissions; a restore can roll back bookings, payments, and audit history.
- Define and test recovery point objective (RPO) and recovery time objective (RTO) with the hosting provider before launch.
- WAL mode is enabled by the backend. Do not delete or manually manipulate live `-wal` or `-shm` files.
- A successful Docker image build or health check does not prove persistence, backup scheduling, or restore readiness.

## Release gate

Production launch remains blocked until persistent-volume durability, scheduled encrypted backups, checksum/integrity verification, and a successful restore drill are evidenced on the actual hosting platform.
