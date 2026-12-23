## Follow-up audit — Build #872 / current source review (2026-12-23)

- Build #872 (run `51288109615`) completed successfully for backend tests, production-container build, and all four Android Debug/Test APKs. The follow-up documentation commit `085abd70d8f5d6b1d55b8d3e5330b17ce8d50cd0` is being validated separately by Build #873; do not treat that later run as complete until GitHub reports both jobs successful.
- Customer registration currently accepts a syntactically valid Indian mobile number and password and returns an access token without verifying possession of the phone number. Seller and Delivery registration create pending inactive accounts, but likewise do not verify phone ownership. The current login is password-based; no SMS OTP provider is wired into these routes. This is a public-launch identity/abuse-control gap. Do not claim SMS/OTP verification is live.
- Login and registration rate limits are Express in-memory per-process limits. They are useful baseline protections but reset on restart and are not shared across instances. Proxy IP trust is intentionally unset pending confirmation of the hosting provider's proxy topology.
- Production launch remains blocked on phone verification or an approved alternative identity process, durable/shared rate-limit controls appropriate to the chosen hosting topology, payment verification (UPI gateway or audited reconciliation), production API URL and signing secrets, durable database/backups and restore testing, and physical-device end-to-end testing.
- Owner AI Manager provider actions, voice workflow, and WhatsApp operational integration are not connected. Keep any unavailable AI feature explicitly disabled; do not represent it as a working autonomous service.
- PR #14 remains Draft and unmerged. No live deployment, production credentials, payment-provider activation, or public release was performed.

# Four-App Identity, Authentication, and Release Audit

Audit date: 2026-12-22
Audited branch: `work/owner-delivery-finance-operations`
Audited branch head at review: `3eabe0f3b70e6080384d3809880e9227552da05a`

## Verified implementation

### Four separately installable Android package identities

| App | Flavor | Application ID | Runtime role |
|---|---|---|---|
| Owner | `owner` | `com.najakat.express.owner` | `owner` |
| Seller | `seller` | `com.najakat.express.seller` | `seller` |
| Delivery | `delivery` | `com.najakat.express.delivery` | `delivery` |
| Customer | `customer` | `com.najakat.express.customer` | `customer` |

The CI workflow successfully builds `assembleOwnerDebug`, `assembleSellerDebug`, `assembleDeliveryDebug`, and `assembleCustomerDebug`. These are four separately installable Debug APK outputs. They share one Android module and `MainActivity.kt`; menus, login titles, and supported actions are selected using `BuildConfig.APP_ROLE`. This is a role-separated multi-flavor project, not four independent source-code projects.

### Authentication and approval

- Login sends credentials to the common backend endpoint and checks that the returned account role matches the app flavor.
- Owner has no public registration route in the app UI; Owner access depends on a pre-provisioned account.
- Customer self-registration creates a Customer account.
- Seller and Delivery self-registration create inactive accounts with `PENDING` approval status. Backend login rejects inactive accounts.
- Owner-only approval routes activate or reject Seller and Delivery applications.
- Backend role middleware restricts booking to Customer and Seller roles and checks account activity.

### Android session storage

The Android app now stores its access token encrypted using AES/GCM with a key held by Android Keystore. The encrypted token and IV are kept in private app SharedPreferences. On app launch the app attempts to decrypt and restore the session; logout clears the stored token and IV. This is local at-rest protection, not a substitute for server-side token expiry, revocation, or production security review.

## Current limitations to close before production

1. **Debug, not production release:** CI currently builds Debug APKs. It does not build or sign production Release APKs.
2. **Shared Android source:** all four packages share one activity/source tree. Role-specific menus exist, but these are not four separately maintained Android projects.
3. **Owner AI Manager is not implemented:** `showDetail()` routes the Owner AI Manager menu to the generic informational screen, which explicitly says the menu is not active in the test build. No AI provider, owner voice command flow, confirmation workflow, AI action audit integration, or escalation workflow is connected. Do not present this menu as a working AI assistant. It must be implemented and security-tested, or clearly disabled/removed from launch navigation before production. The home screen also warns that informational-only menus are not fully active.
4. **Session lifecycle:** encrypted local session restore is implemented, but server-side token expiry/revocation, invalidated Keystore key recovery, and broader session lifecycle need review.
5. **Backend URL configuration:** the Gradle property defaults to an empty API URL. CI injects the Render test URL for Debug builds. A verified production HTTPS endpoint and release configuration are not yet established.
6. **No production credentials or signing keys:** do not add secrets to source control. Production signing must use protected CI secrets and a controlled release process.
7. **UI technology:** the current activity builds its UI with Android Views programmatically. Jetpack Compose is not yet implemented.
8. **Operational readiness:** successful compilation and automated backend tests do not prove that live hosting, durable database storage/backups, payment gateway verification, OTP delivery, WhatsApp, or real-world pickup/delivery operations are production-ready.

## Latest CI verification

- Build #843 (push run `51113582929`) validated source commit `82749858d7334b7bedfaf70a6247983f7819e7a5`; backend syntax, complete backend tests, production-container build, all four Debug APK builds, checksum generation, and artifact upload passed.
- PR validation #844 (run `51113597890`) passed both backend-test and Android build jobs for the same source commit. PR #14 remains Draft and unmerged.
- Build #843 artifact ID `17569959717`, ZIP size 10,217,319 bytes, SHA-256 `30f90604453fb8ab8d2e35b289f970c6528fc83f8d213c63802d800ea78d2b94`. The downloaded ZIP passed integrity testing and all four APK checksum entries matched `SHA256SUMS.txt`.
- Added concurrent duplicate-registration integration tests for Customer, Seller, and Delivery: each role must create one account/profile and return one `201` plus one `409` under simultaneous same-phone registration.
- Build #845 (run `51115155975`) is validating the documentation update at commit `3eabe0f3b70e6080384d3809880e9227552da05a`; it was still running at the time of this audit update.

## Release gate

Keep the pull request in Draft. Do not publish or describe these test APKs as production-ready. Before production release, complete working screens and end-to-end role workflows, review session lifecycle, verify production backend and durable storage, implement approved payment/OTP integrations as applicable, configure release signing, and complete a final Release build/test review.
