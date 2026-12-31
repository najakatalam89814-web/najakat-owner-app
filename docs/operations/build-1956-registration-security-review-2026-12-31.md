# Build 1956 and registration security review — 2026-12-31

## Exact source and CI evidence

- Reviewed PR #14 head commit: `a7d2920903af43c2bd5c4929e0ac4d2514824aca`.
- GitHub Actions push Build #1955 (run `53000848504`) and pull-request Build #1956 (run `53000854291`) both completed successfully.
- Build #1956 backend-test job passed Node.js setup, dependency installation, JavaScript syntax checks, the complete backend test suite, and the production-container build.
- Build #1956 Android job passed the four Debug APK builds, checksum-manifest generation, and artifact upload.
- Artifact `Najakat-Express-Test-APKs` (ID `18344561916`) was downloaded and inspected. It contains:
  - `owner/debug/app-owner-debug.apk`
  - `customer/debug/app-customer-debug.apk`
  - `seller/debug/app-seller-debug.apk`
  - `delivery/debug/app-delivery-debug.apk`
  - `SHA256SUMS.txt` and `TEST-INFO.txt`
- All four APK SHA-256 values were independently recomputed from the ZIP contents and matched `SHA256SUMS.txt`.
- Artifact expiry reported by GitHub: 2027-03-31. These are Debug/Test APKs, not production-signed releases.

## Registration security findings rechecked at this head

- Android registration still uses the legacy `auth/register`, `auth/register-seller`, and `auth/register-delivery` endpoints.
- Public Customer registration currently creates an active account and returns an access token without phone verification.
- Seller and Delivery Partner registration create inactive, pending accounts; Owner approval is still required, but this is not phone-number verification.
- The registration challenge/resend/verify API remains a documented target contract. Those routes are not mounted as an end-to-end Android registration flow.
- The registration OTP sender remains fail-closed unless explicit server-side enablement and provider configuration are supplied. No provider was enabled in this work.
- No positive SMS spend cap has been approved or configured. Spend-reservation primitives are not connected to a live provider send path.
- Production registration encryption keys, paid SMS, live deployment, signing keys, and Play Store release were not configured or changed.

## PR and merge safety

- PR #14 remains open, Draft, and unmerged. GitHub currently reports it mergeable.
- The branch comparison reports 876 commits ahead and 0 behind `main`. This is a large review surface; a green CI run does not establish that the full PR is safe to merge.
- Do not merge this PR solely because Build #1956 passed. Continue reviewing the complete change set and resolve release-blocking gaps first.

## Next safe engineering steps

1. Implement and test the registration challenge API without enabling a paid provider; use an explicit non-sending test adapter for automated tests.
2. Build the Customer, Seller, and Delivery OTP registration UI against that API, preserving pending Owner approval for Seller and Delivery.
3. Add end-to-end tests proving no account/session is created before successful OTP verification and that replay, expiry, throttling, and provider failure are handled safely.
4. Plan legacy-account migration and only disable old routes after coordinated API and Android acceptance.
5. Keep the release blocked until provider, spend cap, production key management, persistent database/backups, UPI reconciliation, physical-device testing, and signed release gates are explicitly reviewed.

## Approval boundary

This review authorizes no paid messaging, SMS balance top-up, production deployment, production signing, PR merge, or public release.

## Follow-up CI verification — 2026-12-31
- The documentation commit `73408778ef34c2ed877286f448abef5797b929a8` was subsequently validated by GitHub Actions:
  - Push Build #1957 (run `53001832588`): backend-test and four-app Android build jobs both succeeded.
  - Pull-request Build #1958 (run `53001841480`): backend-test and four-app Android build jobs both succeeded.
- Both runs completed backend syntax checks, backend tests, production-container build, all four Android Debug/Test APK builds, checksum-manifest creation, and artifact upload.
- This validates CI for the documentation commit and the checked-out branch source. It does not close the registration OTP integration gap: current public Customer registration still creates an active account without phone verification; Seller and Delivery registrations remain pending Owner approval but are also not phone-verified.
- The registration challenge endpoints remain specification-only and are not mounted. No SMS provider, approved positive spend cap, production encryption key ring, live deployment, or production signing has been enabled.
- PR #14 remains open, Draft, and unmerged. GitHub currently reports it mergeable; no merge was performed.
