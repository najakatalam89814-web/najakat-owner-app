# NAJAKAT EXPRESS Backend

Node.js 20+ / Express / SQLite backend for the parcel-only launch.

## First Owner account (one-time server setup)

Public Owner registration is intentionally disabled. Create the first Owner only after deploying the backend to a trusted server and configuring its environment variables through the hosting provider's private environment/secret settings.

Required one-time environment variables:

- `OWNER_NAME`: Owner's display name (2–100 characters)
- `OWNER_PHONE`: valid 10-digit Indian mobile number
- `OWNER_PASSWORD`: at least 8 characters and no more than 72 UTF-8 bytes
- `JWT_SECRET`: a randomly generated secret of at least 32 UTF-8 bytes

Also configure the normal database settings from `.env.example`. Never put real passwords, JWT secrets, or a real `.env` file in GitHub, screenshots, chat messages, or APK source code.

After setting those values in the server environment, run this command once from the `backend` directory:

```sh
npm run owner:create
```

The command creates one active `OWNER` account, stores only a bcrypt password hash, and writes an audit-log entry. It does not print the password or hash. It refuses to run if any Owner account already exists; there is no public or repeatable Owner-registration route.

After successful setup, remove the temporary `OWNER_NAME`, `OWNER_PHONE`, and `OWNER_PASSWORD` environment values from the hosting environment. Keep `JWT_SECRET` configured for the running API. Do not share the Owner password with anyone.

This is a server-side provisioning step, not an APK login screen. A live Owner login requires a deployed HTTPS API and a separately configured Android API base URL.

## Development

```sh
npm install
npm test
npm start
```

## Owner dashboard API

Authenticated Owner accounts can load operational summary data from:

`GET /api/v1/owner/dashboard`

Send the Owner JWT in the `Authorization: Bearer <token>` header. Other roles are rejected. The response contains parcel counts and status totals, verified and pending payment totals (in paise), payout ledger totals (in paise), active user counts, pending Seller/Delivery approvals, and the eight most recent parcels. It does not include sender/receiver names, phone numbers, or addresses.

All amounts are integers in paise; divide by 100 only for display as rupees. Dashboard values are a read-only summary of the current database, not proof of bank settlement. Payout ledger status is shown separately from actual bank transfer confirmation.
### Owner Seller and Delivery approvals

Owner-only onboarding review endpoints:

- `GET /api/v1/owner/approvals?status=PENDING&limit=50&offset=0` lists Seller and Delivery Partner profiles awaiting review. The status filter accepts `PENDING`, `APPROVED`, `REJECTED`, or `SUSPENDED`.
- `PATCH /api/v1/owner/sellers/:userId/approval` updates a Seller profile.
- `PATCH /api/v1/owner/delivery-partners/:userId/approval` updates a Delivery Partner profile.

The PATCH body requires `{"status":"APPROVED"}`, `REJECTED`, or `SUSPENDED`; an optional short `note` is stored in the audit record. Only an authenticated Owner can list or change approvals. Approval changes are recorded in `audit_logs`. These endpoints do not create Seller/Delivery accounts, verify identity documents, activate a user account, or send SMS/WhatsApp notifications; those workflows must be added before operational onboarding.

### Owner audit log API

Authenticated Owner accounts can review recent system and business actions using:

`GET /api/v1/owner/audit-logs?limit=25&offset=0`

Optional `action` filter matches one exact action name. The limit is 1–100 (default 25), offset is a non-negative integer (default 0). Results are newest-first and include actor user ID, action, entity, structured details and timestamp. IP addresses are deliberately omitted from this response. The endpoint is Owner-only; customer, seller and delivery tokens are rejected. Treat audit details as internal operational data and never expose this endpoint in public tracking.

## Container deployment preparation

A production container image can be built from the `backend` directory:

```sh
docker build -t najakat-express-api .
```

Run it only with a persistent volume mounted at `/app/backend/data`. SQLite stores the live parcel, account, payment and audit records in this directory; an ephemeral container filesystem is not an acceptable production database location.

Required private environment settings:

- `JWT_SECRET`: a randomly generated secret with at least 32 UTF-8 bytes
- `DATABASE_PATH=/app/backend/data/najakat-express.sqlite`
- `NODE_ENV=production`
- `PORT`: the port supplied by the hosting platform
- `CORS_ORIGIN`: exact comma-separated browser origins if a browser dashboard is later hosted

The container runs as the unprivileged `node` user and includes an HTTP health check at `/api/v1/health`. Keep the persistent volume mounted across restarts and deployments, configure automated encrypted backups, and test restoration before accepting real parcels or payments.

The container image does not create an Owner account. Provision the first Owner once using the private environment variables and `npm run owner:create` as described above, then remove the temporary Owner setup variables. Do not publish the database file or include it in APKs.

This prepares a deployable container, but it does not deploy the service or provide a public HTTPS address. Hosting provider, persistent-volume availability, cost, domain, TLS and backup policy must be configured before the Android apps can connect to a live API.


### Parcel delivery OTP confirmation

- `POST /api/v1/parcels/:trackingId/delivery-otp` is Owner-only and works only when the parcel is assigned and has status `OUT_FOR_DELIVERY`. It creates a random six-digit OTP valid for 10 minutes. The plaintext is returned only in this Owner response; the database stores a salted HMAC hash using the server secret, so a database-only leak does not expose a practical offline OTP-guessing path. The Owner must share it with the receiver through a secure channel.
- `POST /api/v1/parcels/:trackingId/delivery-confirmation` is restricted to the Delivery Partner assigned to that parcel. Its JSON body is `{"otp":"123456"}`. A successful match marks the parcel `DELIVERED`, records the parcel event and audit log, and consumes the OTP.
- OTPs expire after 10 minutes, allow at most five incorrect attempts, and cannot be reused. Public tracking and Delivery Partner parcel details never return the OTP.
- SMS/WhatsApp delivery is not connected yet. Until an approved messaging provider is integrated and tested, the Owner must securely pass the OTP to the receiver; do not treat this as automated customer notification.


### Hub receipt and dispatch scanning

The Owner or the Delivery Partner assigned to a parcel can submit a hub scan using `POST /api/v1/parcels/:trackingId/hub-scan`. The request requires `scanType` (`HUB_RECEIVED` or `HUB_DISPATCHED`), `hubName`, measured `weightKg`, and `packageCondition` (`GOOD`, `DAMAGED`, or `REPACK_REQUIRED`). A Delivery Partner can scan only parcels assigned to their own account. The parcel must first be in `PICKED_UP` state to be received at the hub; dispatch is allowed only after a recorded receipt scan and only when the package condition is `GOOD`. Each accepted scan writes a hub scan record, parcel event and audit entry. A separate hub-staff account/role has not been introduced; hub scans currently use Owner or assigned Delivery Partner accounts.


### Seller and Delivery Partner self-registration

- Seller submits `POST /api/v1/auth/register-seller` with `fullName`, `phone`, `password`, `businessName`, `pickupAddress`, and `serviceArea`.
- Delivery Partner submits `POST /api/v1/auth/register-delivery` with `fullName`, `phone`, `password`, `vehicleType` (`TWO_WHEELER`, `THREE_WHEELER`, or `FOUR_WHEELER`), optional `vehicleNumber`, and `serviceArea`.
- Both endpoints create a PENDING profile and an inactive account. The applicant cannot sign in or access operational APIs while pending.
- The Owner reviews the application using `GET /api/v1/owner/approvals` and approves/rejects/suspends it using the existing Owner approval endpoints. Approval activates the account; rejection or suspension disables sign-in. All decisions are audit logged.
- This is application-level onboarding only. Identity/document verification, OTP phone verification, and SMS notifications are not integrated yet.


## Render deployment blueprint (prepared, not deployed)

The repository root contains a `render.yaml` blueprint for the first parcel-only pilot API. It selects the Singapore region, the smallest paid 512 MB web-service plan, a 1 GB persistent disk mounted at `/app/backend/data`, the existing Dockerfile, and the `/api/v1/health` health check. The generated `JWT_SECRET` is managed by Render and is never stored in Git. Automatic deployment is configured to wait for passing checks.

The selected Render compute plan is currently listed at about US$7/month and the 1 GB persistent disk at US$0.25/month (before tax, bandwidth or other usage). Confirm the live dashboard estimate before creating the service. Render's free web service cannot use persistent disks and loses local files, so it must not be used for the SQLite production database. A persistent disk is attached to one service instance, so keep this SQLite API at one instance; do not enable horizontal replicas.

After importing the blueprint from the reviewed production branch, set `OWNER_NAME`, `OWNER_PHONE`, and `OWNER_PASSWORD` privately only for the one-time `npm run owner:create` operation. Remove those three values immediately after successful provisioning. Never add them to this repository or send them in chat. Before real bookings, verify HTTPS health, create and test an encrypted database backup and restore, and rebuild all Android apps with the final HTTPS API origin.

This file only prepares deployment settings. It does not create a Render account, start a service, incur charges, provision the Owner, or make the apps live.


## SQLite backup and non-destructive restore

Create a consistent, integrity-checked backup from the `backend` directory:

```sh
npm run db:backup
```

The default backup directory is beside the configured database under `backups/`. Backup files are private to the server account. This is a manual local backup, not an off-site disaster-recovery copy.

To test a backup, restore it to a **new file** (the output directory must already exist):

```sh
npm run db:restore -- ./data/backups/your-backup.sqlite ./data/restore-test.sqlite
```

The restore command checks SQLite integrity and foreign keys before and after copying. It refuses to overwrite an existing output and refuses to write to the configured `DATABASE_PATH`; the live database is never replaced by this command. Use a new output filename for every test. A successful restore prints `liveDatabaseChanged: false`.

Before any real production recovery, stop the API, preserve a separate copy of the live database and its WAL/SHM files, and have the Owner explicitly approve the recovery plan. This command deliberately does not switch the application to the restored file or restart production. Test recovery in a non-production environment first. Never upload database or backup files to public GitHub, chat, or an unsecured link.
