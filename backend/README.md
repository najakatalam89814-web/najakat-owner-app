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
- SMS delivery is disabled by default. Even if MSG91 credentials are present, no SMS request is sent unless `SMS_SEND_ENABLED=true` is explicitly configured in the private server environment, `SMS_PROVIDER=msg91` is selected, and the approved template credentials are supplied. Keep the flag unset/false until the Owner has approved provider pricing, spending limits, credentials and live activation. WhatsApp delivery is not integrated. Until SMS is explicitly approved and tested, the Owner must securely pass the OTP to the receiver; do not treat this as automated customer notification.


### Owner hub scan history

The Owner can read the latest hub scan records with `GET /api/v1/parcels/hub-scans?limit=100`. The endpoint is Owner-only, returns at most 200 newest records, and includes the tracking ID, scan type, hub name, measured weight, package condition, scanner name, and timestamp. Delivery Partners and Customers cannot read the cross-parcel hub history.

### Hub receipt and dispatch scanning

The Owner or the Delivery Partner assigned to a parcel can submit a hub scan using `POST /api/v1/parcels/:trackingId/hub-scan`. The request requires `scanType` (`HUB_RECEIVED` or `HUB_DISPATCHED`), `hubName`, measured `weightKg`, and `packageCondition` (`GOOD`, `DAMAGED`, or `REPACK_REQUIRED`). A Delivery Partner can scan only parcels assigned to their own account. The parcel must first be in `PICKED_UP` state to be received at the hub; dispatch is allowed only after a recorded receipt scan and only when the package condition is `GOOD`. Each accepted scan writes a hub scan record, parcel event and audit entry. A separate hub-staff account/role has not been introduced; hub scans currently use Owner or assigned Delivery Partner accounts.


### Seller and Delivery Partner self-registration

- Seller submits `POST /api/v1/auth/register-seller` with `fullName`, `phone`, `password`, `businessName`, `pickupAddress`, and `serviceArea`.
- Delivery Partner submits `POST /api/v1/auth/register-delivery` with `fullName`, `phone`, `password`, `vehicleType` (`TWO_WHEELER`, `THREE_WHEELER`, or `FOUR_WHEELER`), optional `vehicleNumber`, and `serviceArea`.
- Both endpoints create a PENDING profile and an inactive account. The applicant cannot sign in or access operational APIs while pending.
- The Owner reviews the application using `GET /api/v1/owner/approvals` and approves/rejects/suspends it using the existing Owner approval endpoints. Approval activates the account; rejection or suspension disables sign-in. All decisions are audit logged.
- This is application-level onboarding only. Identity/document verification, OTP phone verification, and SMS notifications are not integrated yet.


### Help & Support case API

Authenticated users can submit a support case with `POST /api/v1/support` using `category`, `title`, `description`, and an optional owned `trackingId`. Customers, Sellers and Delivery Partners can list only their own cases; the Owner can list the company-wide queue with `GET /api/v1/support?limit=25&offset=0`.

The list limit is 1–100 (default 25) and offset is a non-negative integer up to 1,000,000. Responses include `pagination.limit`, `offset`, `total` and `hasMore`. The optional `status` filter accepts `OPEN`, `IN_REVIEW`, `RESOLVED` or `CLOSED`. Only the Owner can update a case with `PATCH /api/v1/support/:caseId`; Owner notes are excluded from customer, Seller and Delivery responses. Case creation and Owner updates are audit logged.

This is an in-app case workflow only. It does not provide a live helpline, WhatsApp/SMS/email notification, or staffed support service.

## Delivery OTP SMS (MSG91, opt-in)

Delivery OTP SMS is implemented behind a disabled-by-default provider switch. The default is `SMS_PROVIDER=none`, so no SMS request or charge can occur unless an Owner-authorized operator deliberately configures the provider secrets on the server.

For India, use an MSG91 SMS Flow with an active, DLT-verified template and approved sender ID. Configure the exact approved template in MSG91 with `VAR1` for the six-digit OTP and `VAR2` for the validity text. The sender ID and DLT mapping are configured in the MSG91 panel; do not put the auth key in GitHub, an APK, or chat.

Server-only environment variables:
- `SMS_PROVIDER=msg91` (leave `none` until activation is explicitly approved)
- `MSG91_AUTH_KEY` (private server secret)
- `MSG91_TEMPLATE_ID` (approved active Flow/template ID)

The API submits only the receiver's stored mobile number, OTP, and validity text. It records provider submission/failure in the Owner audit log without recording the OTP or auth key. A provider "success" means accepted for processing, not proof that the handset received the SMS. The Owner API response reports `smsStatus`; when SMS is not configured or fails, the Owner can still securely share the OTP manually. The OTP remains hashed in the database, expires after 10 minutes, locks after five wrong attempts, and is single-use.

Before activation: complete MSG91 account KYC/billing review, obtain the company's applicable Indian DLT Principal Entity registration, map the approved sender ID and exact OTP template, verify the account's per-SMS price/limits, and get explicit Owner approval for a monthly spend cap. Do not enable until those checks are complete. SMS delivery is not active merely because this adapter exists.

### Seller pickup locality submission and Owner review

A Seller can first load the approved locality choices for the pickup-address form, then submit a structured pickup location:

- `GET /api/v1/seller/pickup-localities?limit=50&offset=0` — Seller-only. Returns only `ACTIVE` localities, with locality, block, post office, PIN and pagination metadata. Pending or paused localities are never offered as selectable options.
- `POST /api/v1/seller/pickup-location` — Seller-only. Body: `{"serviceableLocalityId":123,"addressLine":"Shop 4, Main Road, Kasba","landmark":"Near market"}`. The locality ID must point to one currently active verified `serviceable_localities` record. Submission is always `PENDING`; Seller approval alone does not approve a pickup address.
- `GET /api/v1/owner/seller-pickup-locations?status=PENDING&limit=50&offset=0` — Owner-only review queue.
- `PATCH /api/v1/owner/seller-pickup-locations/:id/review` — Owner-only. Body: `{"status":"APPROVED","note":"Physical shop address checked"}` or `REJECTED` with a required review note.

Only the current pending pickup request can be reviewed. Approval is blocked if its serviceable locality is no longer active. Submission and review are audited; previous pickup-location records cannot be deleted or have their submitted identity/address rewritten. A new submission supersedes the previous current record and must be reviewed again. Existing legacy free-text Seller pickup addresses are not auto-approved.

The Customer checkout preflight recognizes a pickup only when the current record is Owner-approved and its linked locality remains active. Even then, preflight remains read-only and `canPlaceOrder` remains false while a real per-Seller shipping quote is unavailable. These endpoints do not create orders, reserve/decrement stock, charge payment, or create parcels.


### Seller fulfilment status actions (limited operational workflow)

A Seller can update only their own Seller suborder using `PATCH /api/v1/seller/orders/:orderId/fulfilment`. The request requires an `Idempotency-Key` header (8–120 characters) and a strict body such as `{"expectedStatus":"AWAITING_CONFIRMATION","status":"ACCEPTED","note":"Seller accepts this order"}`.

Allowed transitions are only:
- `AWAITING_CONFIRMATION -> ACCEPTED` or `CANCELLED`
- `ACCEPTED -> PACKING`
- `PACKING -> READY_FOR_PICKUP`

Each action requires a note, checks Seller ownership and expected current status inside an immediate SQLite transaction, and writes an immutable idempotent event plus an Owner-auditable log. Replaying the same key and same action returns the recorded result; reusing the key for a different action or sending a stale status returns a conflict. A Seller cannot mark an order ready unless the current pickup location is Owner-approved and its locality is active and the order has item lines.

This limited workflow does **not** create a parcel or tracking ID, assign a Delivery Partner, decrement/release stock, collect or verify payment, or settle Seller payouts. `READY_FOR_PICKUP` is only a Seller preparation state; the parcel booking workflow remains authoritative. The Customer Place Order action must remain disabled until shipping quote, atomic stock handling, cancellation/restock, parcel creation and payment reconciliation are implemented and tested.


### Manual SQLite backup (new)

The backend includes an online SQLite backup command. Run it from the `backend` directory on the server, with `DATABASE_PATH` pointing to the live database and `BACKUP_PATH` set to a **new absolute path** on storage with enough free space:

```sh
BACKUP_PATH=/secure-backups/najakat-express-$(date -u +%Y%m%dT%H%M%SZ).sqlite npm run db:backup
```

The command uses SQLite's online backup API (so it can safely snapshot a live database), refuses relative paths, refuses to overwrite an existing file or the live database, and restricts the resulting file to owner read/write permissions where supported. **Before running it, verify that `DATABASE_PATH` points to the intended live database**; the command opens the database selected by that variable. In production, `DATABASE_PATH` must be an absolute path on the persistent volume. Set `BACKUP_PATH` to a new absolute path on separate, access-controlled backup storage; do not use the app's ephemeral filesystem as the only backup destination.

This is a manual local backup tool, **not** an automatic schedule, off-site copy, or encryption system. Before live operations, configure encrypted off-site backups with the hosting provider or a trusted backup service, restrict access, set a retention policy, and rehearse restoring a copy into a separate test database. Never copy a production backup into the free test service or commit it to GitHub. Follow [`docs/operations/sqlite-backup-restore-runbook.md`](../docs/operations/sqlite-backup-restore-runbook.md) for verification and restore precautions.


### Registration phone verification status and integration gate

Registration OTP challenge storage, HMAC verification, expiry, resend cooldown, attempt limits, replay protection and durable usage throttling are implemented and covered by service tests. **They are not yet connected to the registration HTTP routes or Android registration screens.** The existing customer, Seller and Delivery registration routes therefore remain unverified legacy flows; they do not set `users.phone_verified_at`. Seller and Delivery accounts still require Owner approval before login.

The registration SMS sender deliberately fails closed because a registration-specific provider adapter and approved template are not configured. No registration SMS is sent, no OTP is claimed delivered, and no provider cost is incurred. Do not enable a registration OTP cutover until the provider contract, DLT/template requirements, price and spend cap are reviewed and explicitly approved, the API and all three Android registration screens are integrated, and the full end-to-end tests pass.

See [Registration OTP integration plan](../docs/operations/registration-otp-integration-plan.md) for the required API, provider, test and coordinated cutover sequence. Do not disable legacy registration before the replacement flow is complete and tested.


### Registration OTP spend reservation safety (not activated)

- Database migration 10 adds the append-only `phone_verification_spend_reservations` ledger. It stores only keyed phone/IP hashes, purpose, an estimated cost in paise, an idempotency key, and a timestamp.
- The service function `reserveRegistrationOtpSpend` must be called before any future registration OTP provider request. It atomically checks reservations from the first instant of the current UTC month up to (but not including) the first instant of the next UTC month against an explicitly supplied positive cap; duplicate request keys do not reserve twice. Invalid timestamps fail closed.
- A zero, missing, or invalid monthly cap fails closed. Reservations conservatively count against the monthly cap even if a later provider request fails; this avoids silently releasing budget after uncertain provider outcomes.
- This is a safety foundation only. It is not yet wired into a provider adapter or public registration route, does not estimate a provider's real tariff, does not authorize a budget, and cannot send a message. Registration OTP sending remains disabled/fail-closed.
- No ₹1,000 limit is approved or configured. Do not set a positive cap or activate a paid provider without explicit Owner approval after the provider's actual per-message price and billing rules are verified.
