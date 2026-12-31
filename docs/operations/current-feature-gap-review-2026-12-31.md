# Current feature gap review — 2026-12-31

## Scope and evidence

This review is based on PR #14 head `493c7652603073fd8246923f3c8b8fb279c9389f`. It covers the shared Android registration path, backend authentication routes, OTP-related service foundations, and registration-payload encryption tests.

This is a source-code and CI review. It does not represent physical-device acceptance, production security approval, or a live-service test.

## Confirmed working foundations

- The shared Android API client accepts only HTTPS base URLs, rejects redirects, applies connection/read timeouts, and sends bearer tokens only when supplied.
- Role-specific Android entry points and several operational screens are present.
- Seller and Delivery Partner registration creates inactive, pending accounts; login rejects inactive accounts.
- Owner approval UI and backend approval workflow are present.
- Registration OTP foundations include challenge/usage storage, throttling, secure code hashing, encrypted pending payloads, and append-only spend reservations.
- Registration-payload encryption uses AES-256-GCM, a fresh nonce, authenticated context (challenge ID, phone, and purpose), and strict envelope/key encoding checks.
- Commit `493c7652603073fd8246923f3c8b8fb279c9389f` passed GitHub Actions Build #1911 (run `52987185249`): backend syntax/tests and production-container build passed; all four Android Debug APKs built and the artifact uploaded. The artifact's four APK SHA-256 checksums were verified after download.

CI proves automated tests and compilation only. It does not prove a working production OTP provider, physical-device acceptance, or production readiness.

## Release-blocking gaps

### 1. Registration phone verification is not end-to-end

- Android registration still submits directly to `auth/register`, `auth/register-seller`, or `auth/register-delivery`.
- Customer registration currently creates an active account and returns a bearer token without a phone-verification step.
- Seller and Delivery Partner applications are stored as pending without phone verification.
- There is no complete public challenge-to-provider-to-verified-account flow wired to the Android registration screen.
- The OTP sender remains fail-closed; no SMS provider is active and no SMS should be sent or paid balance added without explicit Owner approval.

**Required completion:** define and implement one coherent challenge lifecycle; connect Android screens to request, enter, resend, and verify OTP; create or activate an account only after successful verification; enforce verified-phone policy on login and protected account actions; migrate existing accounts safely; and add API plus Android end-to-end tests. Do not disable existing registration routes until the replacement flow is fully implemented and tested.

### 2. Registration encryption key rotation is not production-ready

- The current encrypted payload envelope is `v1` and does not include a key identifier.
- Decryption reads one environment key only. Replacing that key while pending encrypted challenges exist makes those payloads unreadable.
- The operational runbook therefore requires key-versioned selection, overlapping read keys, retention-aware retirement, recovery tests, and rollback design before production use.

**Required completion:** implement and test a versioned envelope/key-selection design before any production registration payload is stored. Keep OTP registration disabled until key custody, backup/restore, and rotation are approved.

### 3. Some menu entries are information-only

- Known operational screens route to dedicated implementations.
- Unmatched menu entries fall back to a generic information page that states the feature is not active in the test version.
- The home screen also discloses that some menu items are informational only.

**Required completion:** maintain a role-by-role feature matrix, connect each promised launch feature to a real API and screen, or hide/disable it with a clear explanation until implemented. Do not present informational pages as completed features.

### 4. Production operations remain unapproved

- Debug APKs are not signed production releases.
- Physical Android-device installation, role isolation, QR scanning, network recovery, and the full parcel lifecycle remain to be accepted on real devices.
- Production database persistence, backup/restore drills, payment reconciliation, OTP provider configuration, production secrets, and release signing require independent validation.
- Cash and UPI QR remain the launch payment methods. A payment screenshot alone must never be treated as proof of UPI payment.

## Safe implementation order

1. Finish the OTP API contract and backend integration without enabling an external provider.
2. Add Android OTP registration screens and API error/retry handling against a non-sending test adapter.
3. Add end-to-end tests proving unverified accounts cannot receive a usable session and verified registration is idempotent.
4. Reconcile legacy accounts and routes with an explicit migration plan; preserve existing approved accounts.
5. Implement and test key-versioned encryption before enabling pending registration payload storage in production.
6. Complete the role-by-role feature matrix and remove or clearly disable unfinished launch menus.
7. Run CI on the exact final head, then perform physical-device acceptance.
8. Only after Owner review, configure paid providers, production secrets, production hosting, signing, and public release.

## Approval boundaries

This review authorizes no spending, SMS/WhatsApp activation, payment-provider activation, production deployment, signing-key creation, PR merge, or public app release.
