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
