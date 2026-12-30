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
- Treat the approved ₹1,000 as a one-time total cap, not a recurring monthly allowance.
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
