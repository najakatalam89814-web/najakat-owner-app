# Phone OTP verification — implementation plan and release gates

Date: 2027-01-01
Repository branch: work/owner-delivery-finance-operations

## Current verified state

- The users table already has nullable `phone_verified_at`.
- Public customer registration currently creates an active CUSTOMER account and returns an access token without verifying control of the phone number.
- Seller and Delivery Partner registration create inactive accounts pending Owner approval, but their phone numbers are also not OTP-verified.
- Login checks password and `is_active`; it does not currently require `phone_verified_at`.
- The SMS adapter is opt-in only: provider credentials do not enable sending unless `SMS_SEND_ENABLED=true`.
- The existing delivery OTP flow is for parcel handover and must not be reused as account phone verification.
- Existing accounts may have NULL `phone_verified_at`; immediately blocking them would risk locking out legitimate users.

## Required account verification flow

1. Registration validates the Indian mobile number and password as it does today.
2. Create a short-lived phone verification challenge with a cryptographically random six-digit code, per-challenge salt, HMAC hash, expiry, attempt counter, and consumed timestamp. Store no plaintext OTP.
3. Do not activate a new customer account or issue an authenticated token until the challenge is successfully verified.
4. Seller and Delivery Partner remain pending Owner approval even after phone verification. Phone verification must never auto-approve either role.
5. Verify endpoint must bind challenge to the exact account and phone number, use constant-time hash comparison, expire after a short interval, cap attempts, and consume exactly once in a transaction.
6. Resend must rotate the challenge, invalidate the old code, and be rate-limited per account and IP. Avoid revealing whether a phone number is registered.
7. Record issuance, successful verification, failed attempts, resend, and lockout in audit logs without logging OTP, password, access token, or full provider credentials.
8. Login policy for legacy accounts must be handled by a controlled migration/grace policy. Do not block all existing NULL verification timestamps until a verified recovery path and owner-approved migration are available.
9. SMS delivery must remain disabled by default. A test-only development adapter may expose OTP only in isolated test mode; never return OTP in production responses.
10. Provider submission is not proof of handset delivery. UI copy must distinguish SENT/SUBMITTED from DELIVERED/VERIFIED.

## Security and cost controls

### Implemented in the current OTP service

- OTP lifetime: 5 minutes.
- Maximum incorrect attempts: 5 per challenge; expired, consumed, invalidated, or exhausted challenges are rejected.
- Resend cooldown: 60 seconds. Each resend rotates the challenge and invalidates the previous code.
- Durable hourly issuance/resend limits: 3 events per phone hash and 10 events per IP hash, shared across registration purposes.
- OTP values are six digits; only an HMAC is stored. Registration payloads are encrypted before storage.
- OTP provider sending remains fail-closed: disabled by default, and even configured credentials do not send until a reviewed provider adapter exists.
- A lifetime spend reservation cap is enforced by the service when configured; the current initial cap used in service tests is ₹1,000 total, not a monthly allowance.

### Still required before production activation

- Add account-level attempt policy and audit coverage for all request, resend, failed verification, successful verification, and provider-failure events.
- Use generic responses to prevent phone enumeration.
- Confirm provider price, template approval, account balance/usage alerts, and an explicit owner-approved spending cap before enabling paid SMS.
- Reconcile the final resend policy with product requirements; do not describe the current hourly limit as a 30-minute limit.
- Do not use the company contact number as an OTP destination or payment address unless it is the account holder's own verified number and the user explicitly requests it.

## Implementation sequence

1. Add phone verification challenge table and migration-safe initialization.
2. Add request/resend and verify endpoints with unit/integration tests for expiry, replay, wrong code, rate limits, account binding, and concurrency.
3. Integrate opt-in SMS sender using a dedicated phone-verification template, separate from parcel delivery OTP.
4. Update customer, seller, and delivery registration UI to show pending verification and allow resend/verify.
5. Update login and legacy-account recovery policy only after migration and compatibility tests.
6. Test provider sandbox without charging real money; activate paid SMS only after owner approval of provider, unit price, monthly cap, and credentials.
7. Build and test all four APKs; verify on physical devices before release.

## Acceptance criteria

- No new customer token is issued before phone verification.
- Seller/Delivery Partner cannot log in until both phone verification and Owner approval are complete.
- Wrong, expired, replayed, or old OTP never verifies an account.
- Parallel verification attempts cannot consume a challenge twice.
- Existing legitimate accounts remain recoverable; no silent lockout.
- SMS is not sent when feature flag is off, even if credentials are configured.
- Automated tests pass and physical device flow is recorded before production rollout.

## Not activated by this document

This plan does not activate SMS, purchase a provider plan, change production environment variables, migrate/lock existing accounts, or approve production launch.
