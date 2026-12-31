# Registration OTP API contract (implementation specification)

## Status

**Specification only — these endpoints are not implemented or mounted.** This document is the contract for the next coordinated backend and Android implementation. Existing registration and login routes are unchanged. No OTP is sent by this document, no provider is enabled, and no spend limit is configured.

## Supported registration purposes

| App flow | Purpose | Successful verification result |
|---|---|---|
| Customer | `CUSTOMER_REGISTRATION` | Create an active CUSTOMER account and issue a session |
| Seller | `SELLER_REGISTRATION` | Create a SELLER account with `PENDING` approval and no login session |
| Delivery Partner | `DELIVERY_REGISTRATION` | Create a DELIVERY account with `PENDING` approval and no login session |

Phone-change verification is deliberately excluded from the initial registration API.

## Proposed endpoints

All endpoints are under `/api/v1/auth`, use HTTPS only, JSON bodies, the existing global API rate limit, and a dedicated registration rate limit.

### 1. Start registration

`POST /registration-challenges`

Example customer request:

```json
{
  "purpose": "CUSTOMER_REGISTRATION",
  "phone": "9876543210",
  "fullName": "Example Customer",
  "password": "at-least-8-characters"
}
```

Seller additionally supplies `businessName`, `pickupAddress`, and one allowed `serviceArea`. Delivery additionally supplies `vehicleType`, optional `vehicleNumber`, and one allowed `serviceArea`.

Rules:
- Validate the purpose-specific schema strictly; reject unknown fields.
- Hash the password on the server before placing it in the encrypted pending payload. Never store or log a plaintext password.
- Reject a phone number already attached to an existing account with a generic conflict response; do not overwrite, reactivate, or modify existing accounts.
- Create one challenge using the existing challenge service. Invalidate any older active challenge for the same phone and purpose.
- Return only `challengeId`, `expiresAt`, `resendAfter`, and a neutral message. Never return the OTP, HMAC, password hash, or encrypted payload.
- Do not create a user, return a JWT, or mark a phone verified at this stage.
- If delivery is disabled or no reviewed provider adapter is available, return a stable unavailable response and invalidate the just-created challenge. Never imply that an SMS was sent.

Success response shape (only when a reviewed provider adapter confirms acceptance):

```json
{
  "success": true,
  "challengeId": "server-generated-uuid",
  "expiresAt": "ISO-8601 timestamp",
  "resendAfter": "ISO-8601 timestamp",
  "message": "If delivery is available, a verification code has been sent."
}
```

### 2. Resend registration code

`POST /registration-challenges/:challengeId/resend`

Request:

```json
{
  "purpose": "CUSTOMER_REGISTRATION",
  "phone": "9876543210"
}
```

Rules:
- Apply the existing 60-second cooldown and hourly phone/IP limits.
- Resend creates a replacement challenge and invalidates the old challenge. The response must return the replacement `challengeId`, `expiresAt`, and `resendAfter`; Android must replace its stored challenge ID.
- Do not resend an expired, consumed, invalidated, or exhausted challenge.
- Never return or log the code. If provider delivery fails, do not claim success.

### 3. Verify and finish registration

`POST /registration-challenges/:challengeId/verify`

Request:

```json
{
  "purpose": "CUSTOMER_REGISTRATION",
  "phone": "9876543210",
  "code": "123456"
}
```

Rules:
- Accept exactly six decimal digits.
- Consume the challenge once, enforce expiry and the five-attempt limit, and reject any replay.
- Verify the phone, decrypt the pending payload, and create the account in one database transaction. The challenge must not be consumed if account creation rolls back.
- Enforce unique phone number inside that transaction; a concurrent registration must not create a duplicate account.
- Customer success may return a session token only after account creation commits.
- Seller and Delivery success must return `approvalStatus: "PENDING"` and `loginEnabled: false`; do not issue a session token before Owner approval.
- Return the same generic invalid/expired response for wrong, expired, consumed, or invalidated codes. Do not reveal whether a phone number has an account.
- On a uniqueness conflict, roll back account creation and return a generic conflict. Do not revive or mutate a legacy account.

Customer success response shape:

```json
{
  "success": true,
  "message": "Customer account created.",
  "user": {
    "id": 123,
    "fullName": "Example Customer",
    "phone": "9876543210",
    "role": "CUSTOMER",
    "isActive": true
  },
  "accessToken": "server-issued-token",
  "tokenType": "Bearer",
  "expiresIn": "1d"
}
```

Seller/Delivery success response shape:

```json
{
  "success": true,
  "message": "Registration submitted for Owner approval.",
  "role": "SELLER",
  "approvalStatus": "PENDING",
  "loginEnabled": false
}
```

## Stable error contract

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid purpose, phone, registration fields, or code format |
| 409 | `PHONE_ALREADY_REGISTERED` | Phone is already attached to an account |
| 410 | `CHALLENGE_INVALID_OR_EXPIRED` | Wrong, expired, consumed, invalidated, or exhausted challenge |
| 429 | `OTP_RATE_LIMITED` | Phone/IP challenge or verification throttle reached |
| 429 | `OTP_RESEND_COOLDOWN` | Resend requested before allowed time |
| 503 | `OTP_DELIVERY_UNAVAILABLE` | Sending is disabled or no reviewed provider adapter is available |
| 503 | `OTP_SPEND_LIMIT_UNAVAILABLE` | No explicitly approved positive monthly cap/tariff is configured |

Responses must not include stack traces, raw SQL errors, OTP values, hashes, secrets, or encrypted payloads.

## Security and implementation gates

1. **Encryption key versioning:** v2 envelopes now include a key ID; writes use `REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID` and `REGISTRATION_PAYLOAD_ENCRYPTION_KEYS` (a JSON object mapping key IDs to canonical base64 32-byte keys). Reads accept any retained key ID in that ring and reject unknown IDs. Legacy v1 reads remain available through `REGISTRATION_PAYLOAD_ENCRYPTION_KEY` during migration. Non-production may still use v1 for compatibility, but production writes fail closed unless a valid v2 key ring is configured. Before production use, follow `docs/operations/registration-payload-key-management.md` for secure key storage, backup, rotation, old-key retirement, and rollback procedures; never commit real key values.
2. **No test bypass in production:** a local test adapter may use deterministic codes only in an isolated test environment. It must be impossible to enable through production environment configuration.
3. **No provider without approval:** a reviewed provider adapter, verified tariff, explicit positive monthly spend cap, and Owner approval are required before sending. Reservation must occur before provider call.
4. **No unsafe legacy cutover:** keep existing registration routes unchanged until the Android flow, API tests, existing-account migration plan, and rollback are reviewed together. Do not silently mark existing accounts verified.
5. **Audit without secrets:** record challenge lifecycle outcomes and stable reason codes, but never OTPs, passwords, tokens, HMACs, or encrypted payload contents.
6. **Android behaviour:** show a six-digit input, masked phone destination, expiry/resend countdown, clear retry/error messages, and pending Owner-approval state. Do not store OTP values. Replace the challenge ID after a successful resend.
7. **Acceptance tests:** cover all three purposes, invalid fields, duplicate phone, expiry, wrong-code attempts, cooldown, phone/IP throttling, replay, resend replacement, provider unavailable, spend cap missing/reached, concurrent verification, transaction rollback, and seller/delivery Owner approval.

## Current implementation mapping

Existing reusable foundations:
- `backend/src/services/phoneVerificationService.js`: challenge creation, resend, consumption, OTP hashing, throttling, and spend reservation.
  - The challenge-consumption service now accepts an optional synchronous `complete` callback and runs it inside the same SQLite transaction as OTP consumption. The future verify route must use this callback for user/profile creation; if account creation fails, both the account writes and OTP consumption roll back. Async callbacks are rejected.
- `backend/src/services/registrationPayloadCrypto.js`: AES-256-GCM v2 key-ring encryption with key IDs and retained-key reads; legacy v1 reads remain available during migration. Operational key storage, backup, rotation, rollback, and retirement procedures remain a production release gate.
- `backend/src/routes/authRoutes.js`: current legacy registration/login routes; not yet wired to the challenge lifecycle.

This contract is not evidence that the endpoints are live. They must be implemented and tested before the Android apps call them.
