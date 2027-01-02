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
- Sending is fail-closed: `DIOTP_ENABLED` must be exactly `true`, the configured per-message cost and maximum spend must be positive valid paise values, and the cost must not exceed the cap.
- Every send must supply a `reserveSpend` callback. It must atomically reserve the message cost against the approved cumulative spend cap using the idempotency key and return exactly `true`; missing, denied, or failed reservations stop the provider call. The route must make reservation retries idempotent and reconcile ambiguous provider timeouts.

## Trial restriction

The DiOTP free trial is restricted to the phone number verified by the provider account. It is not a general customer OTP test service. Do not attempt to send trial OTPs to other customer, seller, or delivery numbers. Trial restriction or exhausted trial must be shown as unavailable, not as successful delivery.

## Remaining integration gates

1. Implement public send, resend, and verify routes around the provider-backed challenge storage and service layer documented below. Keep provider request IDs server-side.
2. Add existing purpose schemas, phone/IP throttles, duplicate-phone checks, and atomic account/profile creation to those routes.
3. Keep Seller and Delivery registrations pending Owner approval and do not issue sessions before approval.
4. Confirm the current per-message tariff and obtain Owner approval for a positive cumulative spend cap before any provider call. A missing cap must fail closed.
5. Integrate and test all three Android registration flows before considering legacy route cutover.
6. Keep the adapter disabled until the above are reviewed; do not activate production SMS or recharge automatically.

## Tests

The tests mock the network and cover missing secrets, provider-disabled state, missing/denied spend reservation, request payload and idempotency header, trial restriction mapping, provider verification, and malformed-code rejection. They make no live DiOTP request.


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


## Provider challenge service layer

`backend/src/services/diotpRegistrationChallengeService.js` now provides the
server-side lifecycle primitives for provider-backed registration:

- Create a challenge after a successful provider send, encrypting the pending
  registration payload with the existing AES-256-GCM payload encryption service.
- Keep the provider request ID server-side; it is not returned in the create
  result intended for an API response.
- Read a live challenge for trusted server-side verification, including the
  provider request ID needed for the DiOTP verify call.
- Increment failed verification attempts, or atomically consume a verified
  challenge with synchronous account/profile creation.
- Roll back challenge consumption if account/profile creation throws.
- Invalidate an earlier active challenge when a replacement is created.

The service requires the existing `PHONE_OTP_HMAC_SECRET` for hashing request-IP
metadata and the existing registration payload encryption key configuration.
`assertDiOtpRegistrationChallengeReady()` is a preflight guard: call it before
any DiOTP send request so missing/invalid HMAC or encryption configuration fails
closed before a paid SMS can be sent without a persistable challenge. It performs
no network request and stores no data.

The service is not mounted to public routes. A future route must run preflight,
apply the approved spend reservation before sending, call the provider outside
the SQLite transaction, reuse one idempotency key for ambiguous retries, and
only then persist the provider request ID. Public integration remains blocked
until the provider tariff, positive spend cap, and Owner approval are confirmed.


## Legacy registration cutover audit (2027-01-02)

A read-only audit of the current base-branch `backend/src/routes/authRoutes.js`
found that the existing public `POST /register` endpoint creates an active
CUSTOMER account and returns an access token without phone verification. The
existing `POST /register-seller` and `POST /register-delivery` endpoints also
create PENDING accounts without phone verification (they correctly do not issue
sessions before Owner approval).

This is a confirmed registration-verification bypass in the current legacy
routes. It is deliberately **not changed in this PR**: immediately requiring
OTP on these endpoints before the three Android apps have been updated could
break existing registration clients. The secure cutover must be coordinated:

1. Implement and test the new provider-backed challenge routes, including
   duplicate-phone checks both when starting and completing registration.
2. Update CUSTOMER, SELLER, and DELIVERY Android registration flows to start,
   resend, and verify the challenge, and handle provider trial restrictions.
3. Ensure CUSTOMER receives a session only after successful phone verification;
   SELLER and DELIVERY stay inactive/PENDING until Owner approval.
4. Only after all three clients are compatible, remove or hard-block the legacy
   unverified registration paths. Do not leave a route that can create an
   active CUSTOMER account without a verified phone.
5. Add integration tests proving the old bypass is closed and all role/approval
   rules remain intact before production release.

Until that coordinated cutover is complete, this backend must not be described
as having mandatory phone-verified registration. No SMS was sent by this audit.


### Existing regression coverage

The base-branch test file `backend/test/authLogin.test.js` currently contains
an explicit test named `legacy customer registration remains unverified until
OTP cutover`. It demonstrates that the legacy customer registration endpoint
returns an access token and that the unverified account can log in. This is
intentional visibility of the known gap, not evidence that OTP is enforced.
When the coordinated cutover lands, replace this transitional expectation with
negative assertions: legacy registration must not create an active account or
issue a token, and login must reject accounts whose phone verification is not
complete. Keep separate positive tests for successful verified CUSTOMER
registration and pending SELLER/DELIVERY registration with Owner approval.


## Android registration compatibility audit (2027-01-02)

The current Android project is one shared app module with four product flavors: owner, customer, seller, and delivery. All flavors share MainActivity.kt and ApiClient.kt. The current registration UI submits directly to the legacy endpoints below; there are no provider challenge start, resend, or verify calls in the current shared activity.

| App flavor | Current registration endpoint | Current successful response handling |
| --- | --- | --- |
| CUSTOMER | POST /api/v1/auth/register | Expects user.role and accessToken, then opens the home screen. |
| SELLER | POST /api/v1/auth/register-seller | Shows the pending Owner-approval message; does not store a session. |
| DELIVERY | POST /api/v1/auth/register-delivery | Shows the pending Owner-approval message; does not store a session. |
| OWNER | No public registration button; login only. | Uses POST /api/v1/auth/login. |

The existing request fields are:
- CUSTOMER: fullName, phone, password.
- SELLER: the CUSTOMER fields plus businessName, pickupAddress, and serviceArea.
- DELIVERY: the CUSTOMER fields plus vehicleType, optional vehicleNumber, and serviceArea.

ApiClient already enforces HTTPS and sends JSON, but does not currently provide a registration challenge workflow. The app must not call DiOTP directly: all provider requests, request IDs, API keys, spend reservations, and OTP verification must remain on the backend.

Implementation sequence for the shared Android activity:
1. Add backend challenge endpoints and contract tests first; do not change the current endpoints until the new backend contract is deployed in a test environment.
2. Add CUSTOMER start/resend/verify UI and only open the home screen after the verified-registration response includes the expected CUSTOMER role and access token.
3. Add SELLER and DELIVERY start/resend/verify UI using their existing extra fields. A successful phone verification must submit an application only; it must not create an active session or bypass Owner approval.
4. Keep OWNER login-only. Do not add DiOTP registration to the Owner flavor.
5. Test all four Gradle flavor variants and backend integration together before blocking legacy endpoints.

Current limitation: the repository's Android module has one shared MainActivity and four Gradle flavors, not four independently implemented app modules. Registration changes need role-aware testing across all flavors, even though the shared source is changed once. This audit is documentation only and does not change app behavior or send SMS.


## Proposed backend-to-Android API contract (implementation checklist)

This is a proposed contract for the coordinated cutover, not a claim that these
routes already exist. Keep the route names and response shapes stable once
implementation begins; Android must never contact DiOTP directly.

### Start a registration challenge

`POST /api/v1/auth/registration-otp/start`

Request JSON:
```json
{
  "role": "CUSTOMER",
  "fullName": "Example Customer",
  "phone": "9876543210",
  "password": "a-long-password"
}
```

For SELLER, also require `businessName`, `pickupAddress`, and `serviceArea`.
For DELIVERY, also require `vehicleType`, `serviceArea`, and accept optional
`vehicleNumber`. Reject unknown fields and reject OWNER as a self-registration
role. Validate the complete role-specific payload before reserving spend or
contacting the provider.

Success response (never include the provider request ID, OTP, password, or
password hash):
```json
{
  "success": true,
  "challengeId": "opaque-server-generated-id",
  "expiresAt": "ISO-8601 timestamp",
  "resendAfter": "ISO-8601 timestamp"
}
```

### Resend a registration challenge

`POST /api/v1/auth/registration-otp/resend`

Request JSON:
```json
{
  "challengeId": "opaque-server-generated-id",
  "phone": "9876543210",
  "role": "CUSTOMER"
}
```

Enforce the stored resend cooldown, the phone/IP hourly limits, duplicate
account checks, and the approved spend reservation. A retry after an ambiguous
provider timeout must reuse the exact same idempotency key for the same send
operation; a deliberate new resend is a new operation and must reserve a new
cost. Do not invalidate the previous usable challenge until a replacement
provider request has succeeded and the new challenge is durably stored.

### Verify and complete registration

`POST /api/v1/auth/registration-otp/verify`

Request JSON:
```json
{
  "challengeId": "opaque-server-generated-id",
  "phone": "9876543210",
  "role": "CUSTOMER",
  "code": "123456"
}
```

On a valid CUSTOMER code, create the active customer account and issue the
same `user`, `accessToken`, `tokenType`, and `expiresIn` fields currently
expected by the Android CUSTOMER login flow. On valid SELLER or DELIVERY code,
create the inactive account and profile with `approvalStatus: "PENDING"` and
`loginEnabled: false`; do not issue an access token. Account/profile creation
and challenge consumption must be one synchronous SQLite transaction.

### Required shared error behavior

Return a stable `success: false` response with a safe user-facing message for
invalid/expired/consumed challenge, incorrect code, rate limit, duplicate
phone, provider trial restriction, provider unavailable, and spend cap reached.
Do not return raw provider response bodies, internal exception text, request
IDs, or secret/configuration values. Keep provider failures distinguishable in
server-side structured logs without logging OTPs or full request payloads.

### Cutover guardrails

- Keep the three existing legacy registration endpoints unchanged until all
  three Android flavors call and pass integration tests against the new flow.
- Before cutover, add negative tests that the legacy CUSTOMER endpoint cannot
  create an active unverified account or issue a token; test SELLER/DELIVERY
  pending approval separately.
- Add backend route integration tests for all roles, resend cooldown, duplicate
  phone races, IP/phone throttles, provider trial restriction, spend-cap denial,
  provider timeout/idempotent retry, wrong-code lockout, and transaction
  rollback.
- This contract is documentation only. It does not mount routes, enable DiOTP,
  or send SMS.
