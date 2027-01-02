# DiOTP provider integration plan

## Status

Planning document only. No provider requests are sent, no API key is configured, no SMS spend is enabled, and the existing registration routes remain unchanged.

Official provider reference checked 2027-01-02:
- Base URL: `https://api-diotp.diorbit.com/v1`
- Authentication: `Authorization: Bearer <DIOTP_API_KEY>`
- Send: `POST /otp/send`
- Verify: `POST /otp/verify`
- Account health: `GET /me`
- Usage: `GET /usage`

DiOTP generates and retains the OTP. NAJAKAT must not generate, store, hash, or log the actual OTP when using this provider. The server stores the provider `request_id`, tied to a NAJAKAT registration attempt.

## Provider request contract

Send from the backend only:

```http
POST https://api-diotp.diorbit.com/v1/otp/send
Authorization: Bearer <server-side DIOTP_API_KEY>
Content-Type: application/json
Idempotency-Key: <unique value per send action>
```

```json
{
  "to": "9876543210",
  "country_code": 91,
  "channel": "sms",
  "purpose": "signup"
}
```

A successful response contains `request_id`, `channel`, and `expires_at`. Do not tell the app that an OTP was sent unless this provider call succeeds. During DiOTP trial mode, the destination must be the mobile number verified at DiOTP signup; other numbers are rejected with `403 trial_restricted`.

Verify from the backend only:

```http
POST https://api-diotp.diorbit.com/v1/otp/verify
Authorization: Bearer <server-side DIOTP_API_KEY>
Content-Type: application/json
```

```json
{
  "request_id": "<stored provider request id>",
  "code": "<six digit code entered by user>"
}
```

Only HTTP 200 with `verified: true` is a successful verification. Verification is single-use and free; send operations consume the provider balance. Provider codes expire after five minutes and allow five attempts.

## Required NAJAKAT design

1. Add a provider adapter with strict timeout, bounded response parsing, safe error mapping, and no logging of API keys or OTP codes.
2. Keep `DIOTP_API_KEY` in the backend hosting provider's encrypted environment secrets only. Never place it in Git, Android resources, app configuration, API responses, or client logs.
3. Keep provider `request_id` in a server-side challenge record associated with a random NAJAKAT challenge ID, normalized phone, registration purpose, and expiry. Never trust a client-supplied provider request ID.
4. Use a unique `Idempotency-Key` for each deliberate send/resend action. A network retry of the same action must reuse the same key so it cannot charge twice.
5. Apply NAJAKAT phone/IP throttles and a positive, explicitly approved spend cap before sending. Fail closed if tariff or cap is missing.
6. On verification, call DiOTP first. If it returns verified, create the account and mark the local challenge consumed in a SQLite transaction. Enforce unique phone number inside that transaction. Persist enough state to reject local replay even though the provider verification is remote and cannot participate in the SQLite transaction.
7. CUSTOMER receives a session only after account creation commits. SELLER and DELIVERY remain inactive/PENDING until Owner approval and receive no login session.
8. Keep legacy registration routes unchanged until all three Android apps use the challenge flow and the migration/rollback plan and tests are approved.

## Important compatibility decision

The existing `phoneVerificationService.js` generates a local OTP and stores an HMAC for local verification. That is a different OTP ownership model from DiOTP, which generates and verifies its own code and never returns the code to NAJAKAT. Do not pass a DiOTP code into the existing local-HMAC verifier and do not use the local OTP generator for DiOTP sends. Reuse only suitable surrounding safeguards (purpose validation, encrypted pending registration data, rate-limit/accounting patterns) after review; implement a provider-request-ID challenge flow for DiOTP.

## Error handling

Map provider outcomes to stable app-safe errors without exposing provider internals:
- `401 unauthorized`: server secret missing/invalid; alert operators, do not ask customer to retry repeatedly.
- `403 trial_restricted`: test account can only send to its verified signup number.
- `402 trial_used_up` or insufficient balance: stop sending; show service temporarily unavailable.
- `429`: rate limited; respect provider response and NAJAKAT cooldown.
- `400 invalid_code`: allow retry while local/provider attempt budget remains.
- `410 expired`, `409 already_verified/not_pending`, `429 too_many_attempts`: require a new challenge where appropriate.
- `5xx/timeout`: report delivery status as unknown/unavailable; retry only with the same idempotency key.

Never expose stack traces, API keys, provider response bodies, OTPs, or internal request IDs to the customer.

## Activation gates

- DiOTP account created and mobile verified by the Owner.
- API key created and placed directly into backend secret storage by the Owner; key is shown only once and must not be pasted into chat or committed.
- Free test send and verify succeed against the signup-verified phone.
- Provider adapter and automated tests reviewed.
- Tariff and an explicit positive spend cap approved by the Owner before any paid customer traffic.
- DiOTP account approved for live sending before sending to customer numbers.
- Android CUSTOMER, SELLER, and DELIVERY registration screens and backend endpoints tested together.
- No paid recharge, live activation, or production cutover without explicit Owner approval.
