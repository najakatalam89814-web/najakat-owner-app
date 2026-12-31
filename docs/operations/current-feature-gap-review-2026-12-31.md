# Current feature gap review — 2026-12-31

## Scope and evidence

This review is based on the current PR #14 head `9638113ae1ca3f8e028091300b1e7ed8ff63702a`, including the shared Android activity, API client, Android manifest, and backend authentication routes.

This is a source-code review only. It does not represent physical-device acceptance, production security approval, or a live-service test.

## Confirmed working foundations

- The shared Android API client accepts only HTTPS base URLs, rejects redirects, applies connection/read timeouts, and sends bearer tokens only when supplied.
- The app has role-specific entry points and menu routing for several operational flows.
- Seller and Delivery Partner registration creates inactive, pending accounts; login rejects inactive accounts.
- The Owner approval UI and backend approval workflow are present.
- The current debug CI build has passed for the reviewed head; this proves compilation and automated checks only.

## Release-blocking gaps

### 1. Registration phone verification is not end-to-end

- Android registration submits directly to `auth/register`, `auth/register-seller`, or `auth/register-delivery`.
- Customer registration currently creates an active account and returns a bearer token without a phone-verification step.
- Seller and Delivery Partner applications are stored as pending without phone verification.
- The backend has OTP challenge, encrypted pending-payload, and spend-reservation building blocks, but no complete public challenge-to-provider-to-verified-account flow is wired to the Android registration screen.
- The OTP provider is intentionally not activated. No SMS should be sent and no paid balance should be added without explicit Owner approval.

**Required completion:** implement a single coherent challenge lifecycle; connect the Android UI to request, enter, resend, and verify OTP; create or activate the account only after successful verification; enforce verified-phone policy on login and protected account actions; migrate existing accounts safely; and add end-to-end API and Android tests. Do not disable the existing routes until the replacement flow is fully implemented and tested.

### 2. Some menu entries are information-only

- The Android activity routes known operational screens to dedicated implementations.
- Unmatched menu entries fall back to a generic information page that explicitly says the feature is not active in this test version.
- The home screen also discloses that some menu items are informational only.

**Required completion:** maintain a role-by-role feature matrix, connect each promised launch feature to a real API and screen, or hide/disable it with a clear explanation until implemented. Do not present informational pages as completed features.

### 3. Production operations remain unapproved

- Debug APKs are not signed production releases.
- Physical Android-device installation, role isolation, QR scanning, network recovery, and full parcel lifecycle acceptance remain outstanding.
- Production database persistence, backup/restore drills, payment reconciliation, OTP provider configuration, production secrets, and release signing must be independently validated.
- Cash and UPI QR must remain the only launch payment methods unless the Owner later changes the scope. A screenshot alone must never be treated as proof of UPI payment.

## Safe implementation order

1. Finish the OTP contract and backend integration without enabling an external provider.
2. Add the Android OTP registration screens and API error/retry handling against a test adapter.
3. Add end-to-end tests proving unverified accounts cannot receive a usable session and that verified registration is idempotent.
4. Reconcile legacy accounts and routes with an explicit migration plan; preserve existing approved accounts.
5. Complete the role-by-role feature matrix and remove or clearly disable unfinished launch menus.
6. Run CI on the exact final head, then perform physical-device acceptance.
7. Only after Owner review, configure paid providers, production secrets, production hosting, signing, and public release.

## Approval boundaries

This review authorizes no spending, SMS/WhatsApp activation, payment-provider activation, production deployment, signing-key creation, PR merge, or public app release.
