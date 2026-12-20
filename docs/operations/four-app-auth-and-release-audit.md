# Four-App Identity, Authentication, and Release Audit

Audit date: 2026-12-20
Audited branch: `work/owner-delivery-finance-operations`
Audited commit: `6ac4cd774cc36169d9b10307c060c97c69f2b863`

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
3. **Some screens are informational placeholders:** the home screen explicitly tells users that some menu items only show information and are not fully active. These must be implemented or clearly disabled before launch.
4. **Session lifecycle:** encrypted local session restore is implemented, but server-side token expiry/revocation, invalidated Keystore key recovery, and broader session lifecycle need review.
5. **Backend URL configuration:** the Gradle property defaults to an empty API URL. CI injects the Render test URL for Debug builds. A verified production HTTPS endpoint and release configuration are not yet established.
6. **No production credentials or signing keys:** do not add secrets to source control. Production signing must use protected CI secrets and a controlled release process.
7. **UI technology:** the current activity builds its UI with Android Views programmatically. Jetpack Compose is not yet implemented.
8. **Operational readiness:** successful compilation and automated backend tests do not prove that live hosting, durable database storage/backups, payment gateway verification, OTP delivery, WhatsApp, or real-world pickup/delivery operations are production-ready.

## Latest CI verification

GitHub Actions run [50651149296](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50651149296), for commit `6ac4cd774cc36169d9b10307c060c97c69f2b863`, completed successfully:
- Backend dependency install, JavaScript syntax check, backend tests, and production container build: success.
- Four Android Debug APK builds and artifact upload: success.
- Artifact: `Najakat-Express-Test-APKs` (four Debug APKs; artifact ID `17376636026`, 3,563,541 bytes, expires 2027-03-20).
- Downloaded ZIP contents were verified to include `app-owner-debug.apk`, `app-customer-debug.apk`, `app-seller-debug.apk`, and `app-delivery-debug.apk`.
- Backend OTP coverage includes expiry, five-attempt lockout, Owner reissue, assigned-partner confirmation, and single-use replay rejection.

## Release gate

Keep the pull request in Draft. Do not publish or describe these test APKs as production-ready. Before production release, complete working screens and end-to-end role workflows, review session lifecycle, verify production backend and durable storage, implement approved payment/OTP integrations as applicable, configure release signing, and complete a final Release build/test review.
