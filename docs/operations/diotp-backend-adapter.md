# DiOTP backend adapter — implementation boundary

## Status

The backend-only DiOTP transport adapter and isolated unit tests are present on this feature branch. It is **not mounted in auth routes**, is not enabled by environment configuration, and does not send SMS during startup or tests. Existing registration endpoints and Android clients remain unchanged.

## Secret handling

- Set the new DiOTP key only as the backend environment secret named `DIOTP_API_KEY` (for example, Render Environment); never place it in Git, an Android app, a URL, logs, screenshots, or chat.
- The key previously pasted into chat must be revoked at DiOTP. Use only a newly generated key.
- Do not enable the provider until Owner approves a positive spend cap and the current tariff is confirmed.

## Adapter contract

- Base URL is fixed to `https://api-diotp.diorbit.com/v1`.
- Send uses `POST /otp/send` with Bearer authentication, a stable `Idempotency-Key`, Indian country code 91, SMS channel, and signup purpose.
- Verify uses `POST /otp/verify` with the provider `request_id` and six-digit code.
- The provider owns OTP generation and verification. Do not generate a local OTP, store an OTP HMAC, or pass the submitted code to the legacy local HMAC verifier for a DiOTP challenge.
- Persist only the provider request ID and required challenge metadata, with a five-minute expiry and maximum five verification attempts enforced by the application. Never log the OTP or request body.
- A network timeout is ambiguous. Any retry must reuse the exact same idempotency key; never create a fresh key for a retry of the same user action.
- The adapter maps provider status failures to stable internal error codes and does not expose provider response bodies to clients.

## Trial restriction

The DiOTP free trial is restricted to the phone number verified by the provider account. It is not a general customer OTP test service. Do not attempt to send trial OTPs to other customer, seller, or delivery numbers. Trial restriction or exhausted trial must be shown as unavailable, not as successful delivery.

## Remaining integration gates

1. Add a provider-backed challenge persistence model that stores provider request ID rather than local OTP HMAC.
2. Implement send, resend, and verify routes with existing purpose schemas, phone/IP throttles, single-use challenges, duplicate-phone checks, and atomic account creation.
3. Keep Seller and Delivery registrations pending Owner approval and do not issue sessions before approval.
4. Add approved per-message tariff and positive spend cap before any provider call. A missing cap must fail closed.
5. Integrate and test all three Android registration flows before considering legacy route cutover.
6. Keep the adapter disabled until the above are reviewed; do not activate production SMS or recharge automatically.

## Tests

The tests mock the network and cover missing secrets, request payload and idempotency header, trial restriction mapping, provider verification, and malformed-code rejection. They make no live DiOTP request.


## Provider-backed registration challenge storage

Database migration 11 adds `diotp_registration_challenges`, kept separate from
`phone_verification_challenges`. DiOTP generates and verifies its own OTP, so
the local HMAC-code table must not be used for provider-issued codes.

The new table stores only the provider `request_id`, the phone and registration
purpose, encrypted pending registration payload, password hash, expiry/resend
timestamps, bounded attempt count, and hashed request-IP metadata. It does not
store an OTP or an OTP hash. The provider request ID is unique.

SQLite safeguards enforce one active challenge per phone and purpose, immutable
challenge identity, monotonic attempt counts, one-way consume/invalidate state,
and append-only challenge history. These are persistence safeguards only:
there is still no public DiOTP registration route and no SMS is sent by applying
the migration. Route integration must reserve spend before sending, reuse the
same idempotency key on ambiguous retries, verify with DiOTP, and atomically
consume the challenge with account/profile creation. Seller and Delivery
accounts must remain inactive and pending Owner approval.
