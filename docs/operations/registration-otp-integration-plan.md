# NAJAKAT EXPRESS registration phone-verification integration plan

Status: OTP challenge storage and verification primitives are tested; registration API and Android screens are not yet connected. This document is a development gate, not evidence of an active OTP service.

## Current implementation

- Six-digit registration OTPs are generated with the Node.js cryptographic random generator.
- OTP verification uses an HMAC bound to challenge ID, phone number and code, compared with a timing-safe comparison.
- Challenge policy: five-minute expiry, 60-second resend cooldown, five failed attempts, at most three challenge/send events per phone per hour and ten per IP per hour.
- Challenge replacement, one-time consumption, attempt limits, immutable challenge identity and append-only usage records are protected by SQLite transactions and database constraints.
- Raw phone numbers and IP addresses are not written to the OTP usage ledger; keyed hashes are used instead.
- The registration sender intentionally fails closed. No registration SMS provider adapter is configured, and no registration OTP is sent.

## Current launch limitation

The existing `POST /api/v1/auth/register`, `/register-seller` and `/register-delivery` endpoints still accept the legacy registration flow. They do not consume a verified OTP challenge and do not set `users.phone_verified_at`. Seller and Delivery accounts remain inactive and require Owner approval, but that approval is not phone verification.

Do not describe registration as phone-verified. Do not expose an OTP challenge as usable unless a real provider has confirmed submission. Do not return OTP codes in API responses, logs, analytics, crash reports or audit details.

## Required implementation sequence

1. **Provider contract:** define a small server-side adapter interface that accepts only the destination phone, six-digit code, registration purpose and expiry text. It must return a structured accepted/failed result and never log the code or provider credentials.
2. **Provider choice and approval:** review Indian DLT requirements, provider KYC, template/sender approval, per-message price, taxes, delivery reports, refund policy and monthly spending cap. Keep all credentials in private hosting secrets. Do not enable or charge a provider without explicit Owner approval.
3. **Start challenge API:** validate the role-specific registration payload, reject already-registered phone numbers, hash the password, apply durable phone/IP throttles, persist a short-lived challenge, then call the adapter. If delivery submission fails, invalidate the challenge and return a safe retry message. Never report sent unless the adapter confirms accepted submission.
4. **Verify API:** accept challenge ID, phone and six-digit code; atomically consume the challenge and create the appropriate user/profile in the same SQLite transaction. Set `phone_verified_at` only in that successful transaction. Customer receives a session only after verification; Seller and Delivery remain inactive/PENDING until Owner approval.
5. **Resend API:** enforce the stored 60-second cooldown, attempt/usage limits and single-active-challenge rule; invalidate the old code before confirming the replacement send.
6. **Android integration:** add an OTP entry state and resend countdown to Customer, Seller and Delivery registration. Preserve the current login screen and role-specific fields. Never store the OTP or put it in app logs.
7. **Coordinated cutover:** only after all three app registration flows and API tests pass, disable legacy unverified registration routes. Keep a controlled migration path for existing accounts; do not silently mark old accounts verified.
8. **Release validation:** run backend tests, build all four apps, install on physical Android devices, test successful/failed/expired/replayed OTP, provider outage, rate limiting, Owner approval and login. Re-run the full test suite before any merge or deployment.

## Required automated test cases

- No configured provider: safe unavailable response; no OTP claimed sent; no usable challenge left behind.
- Provider accepts submission: challenge is persisted and the response contains only challenge metadata, never the OTP.
- Provider rejection/timeout: challenge is invalidated and the user receives a safe retry message.
- Correct OTP: one-time account/profile creation and `phone_verified_at` set atomically.
- Wrong OTP: attempt increments; fifth failed attempt exhausts the challenge.
- Expired, replayed, invalidated and superseded OTPs are rejected.
- Concurrent verify/resend requests cannot create duplicate users or consume a challenge twice.
- Existing phone number, invalid payload, phone/IP throttling and database failure are handled safely.
- Seller/Delivery remain inactive until Owner approval even after phone verification.
- Unverified legacy accounts cannot be represented as verified.

## Non-negotiable safety rules

- Do not use the existing Delivery OTP template for registration without a separate approved template and reviewed expiry wording.
- Do not reuse any payment QR/UPI identifier as a registration contact or provider credential.
- Do not place provider keys, OTPs, passwords or keystores in source control, APKs, chat or issue comments.
- Do not switch off legacy registration until the new end-to-end flow is live and the coordinated cutover is tested.
- No paid provider, production secrets, production deployment or public release is authorized by this plan.


## Android-to-API payload mapping verified — 2026-12-31

The current shared Android authentication screen in `app/src/main/java/com/najakat/express/MainActivity.kt` submits the following role-specific fields. Keep these names stable when replacing the legacy submit with a two-step challenge/verify flow; do not silently drop existing Seller or Delivery details.

| App role | Registration fields currently submitted |
|---|---|
| CUSTOMER | `fullName`, `phone`, `password` |
| SELLER | `fullName`, `phone`, `password`, `businessName`, `pickupAddress`, `serviceArea` |
| DELIVERY | `fullName`, `phone`, `password`, `vehicleType`, optional `vehicleNumber`, `serviceArea` |

The current Android screen posts these payloads to the legacy paths `auth/register`, `auth/register-seller` and `auth/register-delivery`. Those paths are not OTP challenge endpoints. Do not change them to point at the new challenge paths until the start/verify/resend client states and matching server handlers are implemented and tested together.

### Required client state transition

1. Collect the same role-specific registration fields and submit them to the challenge-start endpoint.
2. On an explicit provider-accepted response only, move to a six-digit OTP screen showing the masked phone number and server-provided expiry/resend timing. A server-unavailable response must stay on the registration screen and must not say an OTP was sent.
3. Submit only the challenge ID, phone and six-digit code to verification; do not resend the password or profile payload with the verify request.
4. On successful Customer verification, save the returned access token using the existing encrypted `SessionStore` path and open the Customer home screen.
5. On successful Seller or Delivery verification, show the pending Owner-approval state; do not save a session token or show an active dashboard.
6. Resend must use the challenge ID and server timing. A successful resend replaces the old code; the client must not keep accepting or locally cache either code.
7. Returning from OTP to edit registration details must invalidate/abandon the old challenge server-side before starting another challenge.

### Cutover safety check

The current UI has one shared `showAuthScreen(register)` path across all app flavors. Any OTP UI change therefore needs explicit role checks and physical-device validation for all three registration roles, plus a login regression check for Owner, Customer, Seller and Delivery. Keep the existing legacy endpoints available until that coordinated build is validated; do not mark existing accounts verified as part of the cutover.


## Repository implementation audit — 2027-01-02

A fresh source-tree check found that the OTP primitives described above are **not present on the current working branch**:
- There is no registration challenge service/module, registration challenge table, or registration OTP integration test file in the branch tree.
- `registrationPayloadCrypto.js` exists and has encryption tests, but encryption alone does not implement challenge creation, HMAC verification, expiry, attempt limits, resend, provider submission, or atomic account creation.
- The database contains `users.phone_verified_at` and a separate `delivery_otp_challenges` table for parcel handover. The latter must not be reused for registration.
- `smsNotificationService.js` currently exposes parcel-delivery OTP sending only; it is not a registration OTP adapter.
- Existing `authLogin.test.js` explicitly confirms that a newly registered unverified customer can receive a token and log in. The three legacy registration endpoints remain active.

**Correction to earlier status wording:** the statement in this document that registration challenge storage and verification primitives are tested is not supported by the current branch source tree. Treat the challenge service and database primitives as **implemented at service level**; do not describe the complete registration OTP feature as live until API routes, provider handling, Android integration, and end-to-end CI/device tests are complete. The tested payload-encryption helper is a prerequisite only, not an OTP challenge implementation.

### Safe next engineering sequence
1. Implement isolated registration challenge persistence and HMAC/attempt/expiry logic with a new forward-only database migration; keep parcel delivery OTP data separate.
2. Add a provider interface that is disabled by default and cannot be enabled by test-only configuration in production. Do not call the paid provider.
3. Add tests for no-provider fail-closed behavior, wrong/expired/replayed codes, resend rotation, rate limits, duplicate phone, concurrent verification, and atomic profile creation.
4. Add API handlers and tests while keeping the current Android contract unchanged until the coordinated client work is ready.
5. Only then implement the shared Android Customer/Seller/Delivery two-step screens and the legacy-route cutover. Preserve a recovery path for existing accounts.
6. Run backend tests and all four Android build variants before claiming the feature is implemented.

No SMS was sent, no provider was enabled, and no production setting was changed during this audit.


## Follow-up correction — schema migrations rechecked (2027-01-02)

The prior audit above incorrectly stated that registration challenge persistence and spend tables were absent. A fresh line-by-line inspection of `backend/src/config/database.js` found migration versions 8–10 already create:
- `phone_verification_challenges` with salted-HMAC field, expiry, resend time, attempts, consumed and invalidated timestamps, and encrypted-payload storage field;
- append-only `phone_verification_usage` event ledger with update/delete guards;
- a partial unique index limiting each phone/purpose to one active challenge and lifecycle-integrity triggers;
- append-only `phone_verification_spend_reservations` with unique request keys and update/delete guards.

This is a meaningful database foundation, but it is not a working OTP flow. The current branch contains the challenge lifecycle service and dedicated service-level tests, but the registration API routes and Android UI integration are still missing. The correct status is: **database foundation present; challenge lifecycle service and registration endpoints not yet verified/implemented**. The earlier claim that no challenge table exists is withdrawn. Continue with source-backed checks and keep SMS disabled.


## Follow-up correction — service and tests found (2027-01-02)

The previous correction was incomplete: `backend/src/services/phoneVerificationService.js` and `backend/test/phoneVerificationService.test.js` are present in the branch. The service implements six-digit random codes, challenge-bound HMAC, timing-safe verification, encrypted pending payloads, expiry, attempt limits, resend rotation, durable phone/IP usage throttles, atomic consume callback, and append-only spend reservations. The service test file exercises these primitives, including rollback and fail-closed provider behaviour.

**Accurate current boundary:** schema + service primitives + service-level tests exist. The start/resend/verify registration HTTP endpoints are not wired in `authRoutes.js`; `sendRegistrationOtp` deliberately returns unavailable because no reviewed provider adapter exists; Android still uses legacy registration endpoints. No claim of end-to-end OTP registration or verified public onboarding is justified yet.
