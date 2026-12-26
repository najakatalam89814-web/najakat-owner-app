# NAJAKAT EXPRESS Production Release Runbook

Status: release pipeline prepared; production release is NOT yet approved.
Scope: four Android apps for the parcel-delivery launch.

## Four Android package identities

| App | Application ID | Release tasks |
|---|---|---|
| Owner | `com.najakat.express.owner` | `assembleOwnerRelease`, `bundleOwnerRelease` |
| Customer | `com.najakat.express.customer` | `assembleCustomerRelease`, `bundleCustomerRelease` |
| Seller | `com.najakat.express.seller` | `assembleSellerRelease`, `bundleSellerRelease` |
| Delivery | `com.najakat.express.delivery` | `assembleDeliveryRelease`, `bundleDeliveryRelease` |

The four app identities are Android product flavors in one Android module. They are separately installable packages, not four independently maintained Android repositories.

## Release automation added

Workflow: `.github/workflows/android-release.yml`

It can be started only manually from GitHub Actions. Automatic version-tag triggers are intentionally disabled so an unreviewed tag cannot start a workflow that has access to the Android signing secrets. The operator must enter both `version_code` and `version_name` explicitly. The workflow first runs backend syntax checks and the complete backend test suite, then builds all four Release APKs and all four Play Store AAB bundles. It verifies artifact counts and signatures and writes SHA-256 checksums. It uploads a 90-day Actions artifact and also creates a GitHub Draft Release containing the APKs, AABs, release information, and checksums. The draft is not automatically published to the public release page or Google Play, and the workflow does not deploy the backend. Draft-release assets remain attached until the draft/release is deleted; repository access controls still apply.

The workflow deliberately fails closed unless the production API URL and all Android upload-signing secrets are configured.

## Required GitHub configuration

Set these under repository Settings -> Secrets and variables -> Actions.

Repository variable:
- `NAJAKAT_PRODUCTION_API_BASE_URL`: the final live HTTPS backend origin only (example: `https://api.example.com`, without `/api/v1`; the Android client appends `/api/v1/` itself). Never point this at the free test service.

Repository secrets:
- `NAJAKAT_UPLOAD_KEYSTORE_BASE64`: base64 text of the Android upload keystore file.
- `NAJAKAT_UPLOAD_STORE_PASSWORD`: keystore password.
- `NAJAKAT_UPLOAD_KEY_ALIAS`: upload key alias.
- `NAJAKAT_UPLOAD_KEY_PASSWORD`: upload key password.

Create the upload keystore offline on a trusted computer and keep an encrypted offline backup. Never commit the keystore, passwords, or private key to GitHub source files, chat, issue comments, or build logs. Do not generate a throwaway key for a Play Store app that may need future updates: losing the upload key can block updates unless Play App Signing recovery is available.

## Start a release candidate

1. Confirm the production backend and database are deployed and healthy.
2. Configure the variable and four secrets above.
3. Confirm the release versionCode is greater than the last uploaded Play Store versionCode and record the intended version name.
4. Open GitHub Actions -> NAJAKAT EXPRESS Production Android Release -> Run workflow. Enter both version inputs explicitly; automatic tag-triggered releases are disabled.
5. Open the repository Releases page and confirm the new `candidate-...` Draft Release exists. It contains four signed APKs, four AABs, `RELEASE-INFO.txt`, and `SHA256SUMS.txt`. Do not publish the draft until the Owner has reviewed and approved it.
6. The matching Actions artifact `NAJAKAT-EXPRESS-SIGNED-RELEASE-...` is a temporary 90-day convenience copy. Download it if needed, but use the Draft Release as the longer-lived repository copy. Also keep an encrypted offline backup of the final signed files and signing-key recovery material.
7. Verify `SHA256SUMS.txt`, install each APK on test devices, and test all role workflows against the production-like environment before public distribution.
8. Upload the matching AABs to Google Play internal testing first. Do not publish the GitHub Draft Release or start public rollout until the release gate below is signed off.

## Production blockers to close before public launch

- **Backend hosting and durable data:** current backend uses SQLite. Production hosting must provide a persistent disk mounted at the configured `DATABASE_PATH`, tested restart/deploy persistence, scheduled encrypted backups, and a tested restore procedure. An ephemeral container filesystem is not acceptable for customer/order/payment records.
- **Live service URL and monitoring:** establish the final HTTPS API domain, health monitoring, alerting, log retention, and an incident/rollback procedure.
- **Payments:** CASH can be operationally reconciled; UPI must not be marked paid merely because a QR was displayed or a customer says they paid. Define a verifiable UPI reconciliation/confirmation process before accepting live UPI orders.
- **OTP and customer notifications:** configure and test a lawful SMS/WhatsApp delivery provider, delivery reports, rate limits, consent, and failure escalation. Do not claim OTP was sent if no provider integration confirms it.
- **Application completeness:** the existing app audit documents informational placeholder screens. Implement or remove/disable every incomplete launch-critical action; run end-to-end tests for Owner, Customer, Seller, and Delivery.
- **Security and operations:** review authentication/session expiry, owner bootstrap and recovery, least-privilege access, rate limits, audit logs, secret rotation, database access, backup encryption, and privacy/data retention.
- **Legal/store readiness:** prepare privacy policy, terms, support contact, data-safety declarations, app icons/screenshots, Play Console ownership, and any business/regulatory checks applicable to the actual operating model.
- **Release review:** verify signed APK/AAB package IDs, version codes, app permissions, network security, crash-free role flows, and rollback plan. Public release requires explicit Owner approval after the test evidence is reviewed.

## Current honest status

- The Debug CI pipeline has previously produced four test APKs and passed backend tests.
- This new workflow defines a protected signing path but cannot produce a signed release until the repository variable and keystore secrets are configured.
- A successful signed build is a release candidate, not proof that backend hosting, payments, OTP, notifications, privacy compliance, or live operations are ready.
- No production deployment, public Play Store publication, customer-data migration, or paid service activation is performed by this runbook.
