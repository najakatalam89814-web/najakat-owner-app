# Mobile registration OTP design

Status: implementation specification; not a claim that registration OTP is implemented.

## Current verified behavior

- `POST /api/v1/auth/register` currently inserts an active CUSTOMER and returns a bearer token without verifying the phone.
- `POST /api/v1/auth/register-seller` and `POST /api/v1/auth/register-delivery` create inactive accounts and leave approval pending.
- `phone_verified_at` exists on `users`, but the registration routes do not use it.
- `smsNotificationService.js` sends only parcel-delivery OTPs and returns `NOT_CONFIGURED` unless `SMS_SEND_ENABLED=true`.
- The current customer registration test explicitly expects an active account and access token. It must be replaced when the new challenge flow is implemented.

## Required flow

1. A client submits registration details to a role-specific registration-challenge endpoint. Validate the 10-digit Indian mobile number and role-specific fields.
2. Create a short-lived challenge bound to the normalized phone, requested role, and a server-side registration payload hash. Do not create an active user or issue an access token at this stage.
3. Generate a cryptographically secure six-digit code. Store only a keyed HMAC (with a server-held secret) and a unique per-challenge salt/nonce; never store or log the plaintext code.
4. Apply per-phone and per-IP send limits, a resend cooldown, expiry, a maximum of five verification attempts, and one-time consumption. Challenge creation and consumption must be transactional and safe under concurrent requests.
5. Submit SMS only through the existing provider boundary. If sending is disabled, fail closed with a safe response and make no provider request. Do not return the OTP in any API response, including test/development responses.
6. On successful verification, atomically consume the challenge and create the account using the stored registration payload. CUSTOMER may become active and receive a token only after verification. SELLER and DELIVERY remain inactive and PENDING Owner approval after verification; they receive no login token until Owner approval.
7. Keep parcel-delivery OTP storage, routes, and service behavior separate from mobile-registration challenges.

## Spend guard

- Add an auditable usage ledger and a server-side fail-closed budget guard before each provider submission.
- No monetary cap has been approved or configured. Do not send registration SMS until the Owner explicitly approves a spend limit after the provider tariff, billing model, and provider-side controls are verified.
- Use a conservative configurable per-message cost. If the cost is missing, invalid, or the remaining budget is insufficient, do not submit.
- A successful provider submission must be recorded exactly once; use a reservation/idempotency design so concurrent sends cannot exceed the cap.
- This software guard does not replace provider-side prepaid balance or billing limits.
- Do not enable sending, purchase DLT registration, top up a provider wallet, or change production environment variables as part of implementation.

## Test acceptance

- No active CUSTOMER, verified phone timestamp, or access token before successful verification.
- Seller and Delivery remain inactive/PENDING after verification and cannot log in before Owner approval.
- Wrong code, expiry, replay, maximum attempts, resend cooldown, duplicate phone, concurrent verify/send, provider failure, disabled SMS, and exhausted budget are covered.
- Assert that disabled SMS and exhausted budget cause zero provider calls.
- Verify that no plaintext OTP, provider credential, or sensitive provider response appears in API output or logs.
- Existing login, duplicate-registration, rate-limit, and parcel-delivery OTP tests remain compatible after intentional updates to the registration contract.

## Client compatibility

Before changing the registration contract, inspect all four Android clients and any API documentation for calls to the three registration endpoints. Coordinate the request/verify screens and stable error codes with the clients. Do not silently retain the old one-step customer endpoint as a bypass.

## Android client inspection (2026-12-30)

- The four Android app variants share one authentication screen in `app/src/main/java/com/najakat/express/MainActivity.kt` and one HTTPS API client in `ApiClient.kt`.
- The current screen posts Customer registration to `auth/register`, Seller registration to `auth/register-seller`, and Delivery registration to `auth/register-delivery`. It expects a direct session response for Customer and a pending-approval message for Seller/Delivery.
- The existing registration form collects full name, 10-digit phone, password, and role-specific Seller/Delivery fields. It has no mobile OTP entry or verify action.
- A safe implementation must replace this one-step flow with a two-stage request/verify flow in the shared screen and keep the role-specific payload intact. Login must remain separate.
- The current SMS service is delivery-OTP-specific. Registration OTP needs a separate service function and challenge storage; reusing parcel delivery OTP routes or database rows would mix two different security purposes.
- CI run `52799774704` for commit `f0a8688613f49f60364215da5c49bb86d2816a78` passed the backend-test job. The Android build job was still running at inspection time; no final Android build result is claimed here.


## Backend contract re-check (2026-12-30)

A second source-level inspection on branch head `6722ab15339ee4d0e89da697f71b83b743a4cd89` confirmed these implementation blockers:

- The three current public routes are still one-step account-creation routes. Customer registration creates an active account and immediately returns a JWT; Seller and Delivery registration create inactive accounts but do not verify phone ownership before persisting the accounts.
- The password-login query checks account activation and password but does not require `phone_verified_at IS NOT NULL`. Therefore, merely adding a new OTP screen or endpoint would not close the existing bypass.
- The current regression test `backend/test/authLogin.test.js` explicitly asserts the one-step Customer token response and successful Seller/Delivery submissions without OTP. Those assertions must be replaced with challenge/verification contract tests as part of the same coordinated change.
- Database schema migration history currently ends at version 7. A registration challenge and spend ledger require a new forward-only migration; parcel delivery OTP rows must remain separate.
- The four Android variants use a shared registration form and currently expect the old route responses. Backend and Android changes must land together on the working branch, followed by the full backend and four-flavor CI run.

No OTP implementation, SMS provider activation, DLT purchase, wallet top-up, production environment change, or paid service activation is included in this audit update. Until the coordinated implementation and tests pass, registration must be treated as not phone-verified and the app must not be described as production-ready.


## Proposed versioned API contract for coordinated implementation (2026-12-30)

The client and backend implementation should use the following contract. It intentionally replaces the three legacy one-step registration routes; those routes must return a safe deprecation/validation error and must never create accounts after this change.

### 1. Start registration challenge

- Endpoint: `POST /api/v1/auth/registration-challenges`
- Body: the existing role-specific registration payload plus `role` set to `CUSTOMER`, `SELLER`, or `DELIVERY`.
- Validation: use the existing strict Zod schemas and the current 10-digit Indian mobile rule. Reject `OWNER` and unknown fields.
- Success response: `{ success: true, challengeId: "<opaque-random-id>", expiresInSeconds: 300, resendAfterSeconds: 60, message: "Verification code sent if delivery is available." }`.
- Never return the OTP, OTP hash, payload hash, provider response, or account token.
- Provider disabled, provider error, and budget denial must not disclose whether the phone is already registered. Return a stable safe error code and generic user message. No account is created.

### 2. Verify registration challenge

- Endpoint: `POST /api/v1/auth/registration-challenges/verify`
- Body: `{ challengeId, code }`; challenge ID is high-entropy and code must be exactly six decimal digits.
- On success, consume the challenge exactly once and create the account atomically from the server-held registration payload.
- CUSTOMER response: `{ success: true, role: "CUSTOMER", user: { id, fullName, phone, role, isActive: true }, accessToken, tokenType: "Bearer", expiresIn }`.
- SELLER/DELIVERY response: `{ success: true, role, userId, approvalStatus: "PENDING", loginEnabled: false, message }`. Never issue a token until Owner approval.
- On wrong, expired, consumed, locked, or unknown challenge return a generic verification failure; do not reveal which condition applies.

### 3. Resend

- Endpoint: `POST /api/v1/auth/registration-challenges/:challengeId/resend`
- Enforce at least 60 seconds between sends, per-phone and per-IP windows, a small maximum resend count, and the same atomic budget reservation. Resending invalidates the previous code and rotates the nonce/hash.
- Do not extend the original registration payload validity indefinitely. Set a fixed overall challenge lifetime and require a fresh start after it expires.

### 4. Persistence and concurrency

- Migration v8 should add a dedicated `registration_otp_challenges` table with opaque ID, phone, role, encrypted-at-rest or otherwise protected server-side registration payload, keyed HMAC, random nonce/salt, expiry, attempts, resend counters/timestamps, consumed timestamp, and created timestamp. Keep all challenge identifiers unique.
- Add a separate append-only `registration_otp_usage` ledger with idempotency key, reserved/settled/refunded state, conservative integer cost in paise, provider outcome code, and timestamps. Never store OTP or provider credentials in this ledger.
- Budget reservation and challenge send-state transition must be serialized in an immediate SQLite transaction. A provider submission must not occur if the budget reservation cannot be committed. Settle the reservation once after the provider outcome; ambiguous provider outcomes must remain reserved until reconciled rather than automatically releasing spend.
- The HMAC key and payload encryption key must be separate high-entropy secrets supplied only through server environment. If either is absent, the route fails closed. Do not derive keys from JWT_SECRET.
- Challenge verification must use a constant-time comparison of fixed-length HMAC digests. Increment attempts transactionally and consume the challenge in the same transaction as account creation.

### 5. Android shared-screen states

The shared `showAuthScreen(register = true)` should become a two-stage screen without changing login:
1. Details stage: retain name, phone, password, and existing Seller/Delivery fields. Submit once to the challenge endpoint with the correct role.
2. Code stage: hide or lock the registration details, show a six-digit numeric input, Verify and Resend controls, expiry/resend countdown text, and a way to cancel and restart. Never display or autofill a code from an API response.
3. Disable duplicate taps while a request is in flight. Do not keep the raw password in a static/global field or logs; retain only in the current screen state if required for retry, and clear it after success/cancel.
4. On verified CUSTOMER response, validate role and token then use the existing encrypted SessionStore. For SELLER/DELIVERY, show the pending Owner approval state and return to login.
5. Handle timeout/network loss as an unknown send outcome: tell the user to wait for the resend cooldown and query/retry safely; do not create a second account or assume SMS was delivered.

### 6. Implementation gates

- Add backend unit/integration tests for the full lifecycle, concurrent verification, concurrent spend reservation, and all fail-closed conditions before wiring the Android UI.
- Implement the Android shared flow and add UI-level or API contract tests where the current project supports them.
- Run the complete backend test suite, backend syntax check/container build, and all four Android flavor builds on the exact final commit.
- Keep SMS sending disabled in all environments until provider identity, approved template/DLT, actual per-message cost, credentials, provider-side spending cap, and explicit activation approval are verified. No ₹1,000 cap (or other positive spend limit) is approved or configured. A future software cap is not permission to top up a provider wallet or send live SMS.


## Verified backend implementation notes (2026-12-30)

A second source-level inspection confirmed the following details that must be respected by the implementation:

- The database module is `backend/src/config/database.js`. Its migration runner creates `schema_migrations` and applies versions 1 through 7 sequentially using immediate SQLite transactions. Registration OTP must be implemented as migration 8 in this same runner; do not create a parallel migration mechanism or alter historical migrations.
- The `users` table already has nullable `phone_verified_at`. Migration 8 should preserve existing rows as unverified unless there is a separately reviewed and evidenced verification process; do not backfill verification timestamps.
- `backend/src/services/smsNotificationService.js` is specifically a parcel-delivery OTP sender. It uses the existing `SMS_SEND_ENABLED`, `SMS_PROVIDER`, and MSG91 delivery template settings. Registration OTP must have a distinct message purpose/template configuration and must not silently reuse the parcel-delivery template or challenge records.
- The current SMS sender returns `NOT_CONFIGURED` when sending is disabled. A registration challenge must fail closed on that result: do not persist an account, return a code, or issue a token. Do not turn on `SMS_SEND_ENABLED` as part of code deployment.
- The auth integration tests live in `backend/test/authLogin.test.js`, `backend/test/authDuplicateRegistration.test.js`, and `backend/test/authRegistrationRateLimit.test.js`. They currently encode legacy registration behavior and must be revised together; leaving old tests passing by keeping a working legacy endpoint would preserve the security bypass.
- The backend package uses Node's built-in test runner (`node --test`) and SQLite via `better-sqlite3`. Migration and challenge concurrency tests should use isolated temporary database paths, as the existing auth tests do.

This source inspection is not an implementation or a live OTP test. The three legacy registration routes remain active until the coordinated backend + Android change is complete and passes CI. No provider settings, secrets, deployment environment, or paid messaging configuration were changed.

## Latest CI verification (2026-12-30)

- Workflow run `52801869842` for branch `work/owner-delivery-finance-operations` at head commit `91432aba7478e134c0fadc4bafdc88743d9193d6` completed successfully.
- The `backend-test` job and the `build` job both completed with `success`. The build job generated the four Debug/Test APKs and uploaded artifact `Najakat-Express-Test-APKs` (artifact ID `18260614065`).
- This CI result verifies the code currently on that branch builds and its existing backend tests pass. It does **not** verify registration OTP: the current auth routes still expose the legacy one-step registration endpoints, the login query does not require `phone_verified_at`, and the Android registration screen still calls those legacy endpoints.
- The APK artifact is for testing only; it is not a production-signed release. No OTP provider was enabled and no paid SMS was sent.


## Latest verified status — 2026-12-31

This section supersedes older statements above where the migration number or CI status has since changed.

- The registration-verification foundation is now present in `backend/src/config/database.js`: migration v8 creates `phone_verification_challenges` and the append-only `phone_verification_usage` ledger; migration v9 adds one-active-challenge, immutable-identity, lifecycle-transition, and no-delete guards.
- `backend/src/services/phoneVerificationService.js` now provides secure six-digit code generation, keyed HMAC verification, five-minute expiry, 60-second resend cooldown, five-attempt limit, one-hour phone/IP throttles, atomic challenge consumption, and serialized resend. These are service-layer capabilities, not a completed registration API.
- `sendRegistrationOtp` intentionally fails closed. It returns a disabled/not-configured/adapter-unavailable result and does not send a message. No registration SMS provider adapter, provider credentials, DLT template approval, or live send is configured.
- The three legacy one-step registration routes are still active. Customer registration can still create an active unverified account and return a token; Seller and Delivery can still create unverified pending applications. Login does not yet enforce `phone_verified_at`. The Android shared registration form still calls those legacy endpoints.
- GitHub Actions run `52935174480` (Build #1853), validating the PR merge ref for source commit `cead53411b653e5ec2432dee2624e8c0e24b659d`, completed successfully on 2026-12-31. Both `backend-test` and `build` jobs succeeded. The build uploaded artifact `Najakat-Express-Test-APKs` (ID `18317583145`, 10,595,735 bytes). The artifact is not expired and contains the four Debug/Test APKs and verification files. This confirms CI compilation/tests, not phone OTP integration or physical-device acceptance.
- PR #14 remains Draft, open, and unmerged. No production deployment, signed release, paid service, or live SMS activation was performed.

### Next implementation gate

The next code change must be coordinated across backend and Android: add a provider boundary with a test fake and a real provider adapter only after explicit provider/cost approval; implement start/verify/resend endpoints with account creation inside the successful verification transaction; make login require a verified phone for newly registered accounts; and replace the shared Android one-step registration screen with the matching two-stage OTP flow. Only after the complete flow and all four app builds pass should the legacy registration endpoints be disabled. Until then, do not claim that registration OTP is live or complete.

## CI re-check and shared Android form confirmation (2026-12-31)

- GitHub Actions runs #1856 (run ID `52978125449`) and #1857 (run ID `52978131541`) for head commit `0d14e56c661a2b239f04449f9c27932fd0e5e0c9` both completed successfully. In each run, `backend-test` and `build` jobs concluded `success`; the backend syntax/tests/container build, four Android Debug APK builds, checksum manifest creation, and artifact upload steps all succeeded.
- A fresh source inspection reconfirmed that the single shared Android screen is `app/src/main/java/com/najakat/express/MainActivity.kt`, and its current endpoint selection still posts to `auth/register`, `auth/register-seller`, or `auth/register-delivery`. The shared HTTPS client is `app/src/main/java/com/najakat/express/ApiClient.kt`.
- The backend auth routes still permit the one-step registration behavior described above. The new regression assertion in `backend/test/authLogin.test.js` makes the unverified Customer registration/login behavior explicit; it does not close the bypass.
- Therefore the latest CI is green for the current source, but the product security gate remains open. The next implementation must change backend and shared Android registration together; no isolated backend-only cutover should disable registration for all three roles.
- No SMS provider was activated, no provider credentials or production variables were changed, no paid message was sent, and PR #14 remains Draft and unmerged.


## Security review and CI refresh — 2026-12-31

- GitHub Actions Build #1862 (run ID `52979240386`) validated commit `a51c9b4d803047a3b01b8d6c218d30115e45a988`. Both `backend-test` and `build` completed successfully, including backend syntax/tests/container build, all four Android Debug APK builds, manifest/checksum generation, and artifact upload. Artifact ID: `18334464760`. This is a test build, not a production release.
- The Android CI manifest now distinguishes the workflow checkout commit from the pull-request head commit, so the artifact provenance is less ambiguous. The manifest formatting was also corrected to emit one APK path per line.
- A source-level review of `phoneVerificationService.js` found that `createRegistrationChallengeRecord` serializes the registration payload into `phone_verification_challenges.payload_json`. That payload can contain name, phone, seller address/business details, or delivery details. The currently visible service code does not encrypt this payload before storage. Therefore the proposed encrypted-payload requirement is **not yet met**; do not expose a public challenge-creation route until a separate high-entropy payload-encryption key, authenticated encryption, key-rotation/operational handling, and tests are implemented. Minimize stored fields where possible.
- The current OTP service has no implemented spend-reservation/budget guard. The append-only usage ledger currently records hashed phone/IP and event types, but it is not a monetary reservation/settlement ledger. Do not claim a ₹1,000 budget is approved or enforced. No SMS spend, provider wallet top-up, or provider activation is authorized by this design note.
- No registration challenge HTTP routes or account-creation-on-verify transaction have been implemented. The legacy registration endpoints and unverified customer login behavior remain active. This is still a security blocker, not a production-ready OTP flow.
- Recommended safe sequence: implement and test payload encryption plus a fail-closed provider interface and a monetary reservation ledger first; then add backend start/verify/resend routes and account-creation transaction; then coordinate the shared Android two-stage screen; only then disable legacy routes and require verified phones for the new registration cohort.


## Authenticated registration-payload encryption — 2026-12-31

- Added `backend/src/services/registrationPayloadCrypto.js` using Node.js AES-256-GCM, a fresh 96-bit nonce per payload, a 128-bit authentication tag, and associated data bound to challenge ID, phone, and registration purpose. The stored envelope is versioned (`v1`) and contains no plaintext registration fields.
- Integrated encryption into challenge creation and resend, and authenticated decryption into successful challenge consumption. If the encryption key is missing, malformed, wrong, or the envelope/context is tampered with, the operation fails closed rather than falling back to plaintext.
- The dedicated runtime secret is `REGISTRATION_PAYLOAD_ENCRYPTION_KEY`: canonical base64 encoding of exactly 32 cryptographically random bytes. Generate and store it in the backend secret manager before any future challenge route is enabled. Do not commit the key, place it in Android, log it, or reuse the HMAC pepper. Losing/changing the key makes existing unconsumed challenge payloads unreadable; key rotation therefore needs an explicit migration/retention procedure before production use.
- Added tests for round-trip encryption, plaintext absence, context binding, tamper rejection, wrong-key rejection, and missing/invalid key rejection. The existing challenge test now asserts the database value is encrypted.
- This change only protects pending registration payloads at rest. It does not add HTTP routes, provider sending, monetary spend reservations, account-creation transaction, Android OTP UI, or verified-login enforcement. Legacy registration/login behavior remains active until the coordinated cutover.
- Commits: `8ad1cf13c557d6e1c2ba849aad87af2854f4ca7f` (crypto module), `9cc4efe632c8dd332ecd7d4130185f80fe13fef4` (service integration), `aefb892347dd6de4d7dc9183e73128b6b0e0afb3` (service test), `8f190746fbd6f89c0146b188bdf6f75bb43c0139` (crypto tests).
- CI for the latest commit has not yet returned a run. Do not treat this source change as CI-verified or production-ready until the backend test suite and all four Android builds pass on the resulting head commit.


## Encryption-test correction — 2026-12-31

- The first CI run after encryption integration exposed one test-only regex escaping error in the assertion checking the stored `v1.` envelope. The encryption/decryption, tamper, context-binding, and wrong-key tests passed; the failing assertion expected a literal backslash that is not part of the envelope.
- Corrected the assertion in `backend/test/phoneVerificationService.test.js` (commit `61cde145dfad9d8ee20c8477eeb4008044a7029f`). This is a test correction, not a weakening of encryption or authentication checks.
- The first run's Android build job was still in progress when the backend test failure was inspected. A fresh CI run for the corrected head has not yet appeared in the available lookup. Treat both backend tests and four-app build verification as pending until a run for the corrected head completes successfully.
