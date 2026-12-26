# NAJAKAT EXPRESS — phone-number verification implementation specification

Status: design approved for implementation planning; SMS provider not selected or connected.
Date: 2026-12-23
Scope: Customer, Seller, and Delivery account phone ownership verification. This is separate from parcel handover OTP.

## Current verified behavior

- Customer registration currently creates an active account and returns an access token without proving control of the phone number.
- Seller and Delivery registration create inactive accounts and pending profiles; phone ownership is not verified before submission.
- Login is password-only. No SMS OTP provider is connected.
- `users.phone_verified_at` exists but is not written or enforced by the current authentication routes.
- `delivery_otp_challenges` is parcel-scoped and must not be reused for account verification.

## Required user flow

1. User submits name, Indian mobile number, password, and role-specific fields.
2. Backend validates and normalizes the phone number, creates a short-lived phone-verification challenge, and asks the configured SMS provider to send the code.
3. Do not issue a Customer access token or activate a Customer account until the challenge is verified. For Seller/Delivery, keep the account inactive and application pending until phone verification succeeds; Owner approval remains a separate required step.
4. User enters the code. Backend verifies the challenge for the exact phone number and purpose, consumes it once, sets `users.phone_verified_at`, and records an audit event.
5. Resend creates a new challenge only after cooldown and invalidates older active challenges for the same phone/purpose.
6. Login and sensitive account changes must not silently mark a phone as verified. Phone changes require re-verification of the new number and a secure authenticated flow.

## Challenge storage and security requirements

Implement a dedicated `phone_verification_challenges` table, not the parcel delivery OTP table. Store:
- user ID where available, normalized phone, purpose (CUSTOMER_REGISTRATION / SELLER_REGISTRATION / DELIVERY_REGISTRATION / PHONE_CHANGE),
- cryptographically random salt and a keyed/slow hash of the code (never plaintext),
- creation and expiry timestamps, attempt count, resend count/cooldown, consumed timestamp,
- provider message ID and delivery state (without storing provider credentials),
- created IP / request metadata only where justified by the privacy policy.

Enforce:
- six-digit cryptographically secure random codes;
- short expiry (recommended five minutes);
- no more than five verification attempts per challenge;
- per-phone, per-IP, and per-device/app-install resend throttles with durable/shared storage;
- one active challenge per phone and purpose; one-time atomic consumption;
- constant-shape responses that do not reveal whether a phone number already has an account;
- no OTP in logs, analytics, crash reports, public tracking, app notifications, or API responses;
- HTTPS only, request size limits, audit logs that never include the code;
- provider delivery failure leaves the account unverified and returns a retryable generic error;
- tests for expiry, wrong code, attempt lockout, resend invalidation, duplicate submissions, concurrent verification, phone normalization, role separation, and rollback on provider/database failure.

## Provider integration and launch decision

- A real SMS provider, approved sender/template requirements, account, API credentials, billing limits, and Indian DLT compliance path must be selected and explicitly authorized before integration.
- Keep provider credentials in protected deployment secrets, never in Git or Android.
- Add provider adapter interface and mock provider for tests; production startup must fail closed if phone verification is required but provider configuration is missing.
- Do not add a development OTP bypass to production. Test codes must be available only through a test-only mock provider and isolated test environment.
- Before choosing a provider, compare India delivery coverage, DLT/template requirements, pricing, delivery reports, webhook authentication, support, and data-processing terms. Obtain the owner's approval for any paid service.
- Until implemented and end-to-end tested, public launch remains blocked on phone verification or a formally approved alternative identity/abuse-control process. Do not claim OTP verification is available.

## Acceptance criteria

- A newly submitted Customer cannot receive an authenticated session or create a parcel before phone verification.
- Seller/Delivery cannot log in until both phone verification and Owner approval are complete.
- Owner approval cannot bypass phone verification.
- Delivery handover OTP remains separate and continues to be generated/consumed only in the parcel delivery workflow.
- Automated backend tests and physical-device SMS delivery tests pass on the selected production provider.
- Privacy notice, retention, and account recovery behavior are documented before public launch.
