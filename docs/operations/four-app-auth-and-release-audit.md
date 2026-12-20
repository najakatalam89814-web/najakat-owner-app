# Four-App Identity, Authentication, and Release Audit

Audit date: 2026-12-20
Audited branch: `work/owner-delivery-finance-operations`
Audited commit: `7d60e6af4cdd4de399bb27f638f513b54379d42f`

## Verified implementation

### Four separately installable Android package identities

The Android module defines four product flavors with distinct application IDs:

| App | Flavor | Application ID | Runtime role |
|---|---|---|---|
| Owner | `owner` | `com.najakat.express.owner` | `owner` |
| Seller | `seller` | `com.najakat.express.seller` | `seller` |
| Delivery | `delivery` | `com.najakat.express.delivery` | `delivery` |
| Customer | `customer` | `com.najakat.express.customer` | `customer` |

The CI workflow builds `assembleOwnerDebug`, `assembleSellerDebug`, `assembleDeliveryDebug`, and `assembleCustomerDebug`. These are four separate Debug APK outputs. They currently share one Android module and the same `MainActivity.kt`; menus, login titles, and supported actions are selected using the flavor's `BuildConfig.APP_ROLE`. This is a role-separated multi-flavor project, not four independent source-code projects.

### Authentication and approval

- The app login screen sends credentials to the common backend login endpoint and checks that the returned account role matches the app flavor before showing that app's home screen.
- The Owner flavor has no public registration route in the app UI; Owner access depends on a pre-provisioned Owner account.
- Customer self-registration creates a Customer account.
- Seller and Delivery self-registration create inactive accounts with `PENDING` approval status. The backend login rejects inactive accounts.
- Owner-only approval routes activate or reject Seller and Delivery applications. The current backend test covers pending registration, blocked login before approval, approval, and successful role-specific login afterward.
- Backend routes use authentication and role middleware; the booking route permits only Customer and Seller roles and also checks that the account is active.

## Current limitations to close before production

1. **Debug, not production release:** the current CI workflow builds Debug APKs and uploads them as test artifacts. It does not build or sign production Release APKs.
2. **Shared Android source:** all four packages share one activity/source tree. Role-specific menus exist, but the apps are not four separately maintained Android projects.
3. **Some screens are informational placeholders:** the home screen itself tells users that some menu items only show information and are not fully active. These must be replaced with working screens or clearly disabled before launch.
4. **Session persistence:** the current activity keeps the access token in an in-memory field. App process restart loses that session; secure session persistence and logout/expiry handling still need review.
5. **Backend URL configuration:** the Gradle property defaults to an empty API URL. CI injects the Render test URL for Debug builds. A production HTTPS endpoint and release configuration are not yet established.
6. **No production credentials or signing keys:** do not add secrets to source control. Production signing must use protected CI secrets and a controlled release process.
7. **UI technology:** the current activity builds its UI with Android Views programmatically. Jetpack Compose is not yet implemented.
8. **Operational readiness:** successful compilation and automated backend tests do not prove that live hosting, durable database storage/backups, payment gateway verification, OTP delivery, WhatsApp, or real-world pickup/delivery operations are production-ready.

## Latest CI verification at audit time

The GitHub Actions run for commit `7d60e6af4cdd4de399bb27f638f513b54379d42f` completed the backend-test job successfully. The Android build job completed all four Debug APK build and upload steps successfully. The run-level status should be checked again after GitHub finishes finalizing the workflow.

## Release gate

Keep the pull request in Draft. Do not publish or describe the test APKs as production-ready. Before production release, complete the working screens and end-to-end role workflows, secure session handling, verified production backend and durable storage, production payment/OTP integrations as applicable, release signing, and a final Release build/test review.
