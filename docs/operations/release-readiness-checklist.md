# NAJAKAT EXPRESS Release Readiness Checklist

Audit date: 2026-12-21
Scope: parcel-only launch; Owner, Customer, Seller, and Delivery Android apps.
Current branch: `work/owner-delivery-finance-operations`
Current verified source head: `7decda09a3bb3b0407a6409fb5bb737a02e220c8`

## Current evidence

- GitHub Actions Build #536 (run `50761671095`) passed both jobs: backend syntax/tests/container build and all four Android Debug APK builds.
- Artifact `Najakat-Express-Test-APKs` (ID `17420524572`) contains four Debug/Test APKs and a SHA-256 manifest. All four APK checksum entries were verified.
- Four installable Android application IDs are configured:
  - Owner: `com.najakat.express.owner`
  - Customer: `com.najakat.express.customer`
  - Seller: `com.najakat.express.seller`
  - Delivery: `com.najakat.express.delivery`
- The apps share one Android module and role-specific product flavors. They are separately installable, not four independently maintained source repositories.
- PR #14 is open, Draft, mergeable, and unmerged.

## No-go gates before signed release

- [ ] **Production backend:** deploy the backend to an approved HTTPS domain and verify health, TLS, monitoring, alerting, log retention, and rollback.
- [ ] **Durable database:** configure persistent storage for SQLite at `DATABASE_PATH`; verify data survives restart and redeploy. Configure scheduled encrypted backups and complete a restore drill. Do not use an ephemeral container filesystem.
- [ ] **Production secrets:** generate and safeguard a long-lived Android upload keystore offline; retain encrypted backups. Configure GitHub Actions secrets `NAJAKAT_UPLOAD_KEYSTORE_BASE64`, `NAJAKAT_UPLOAD_STORE_PASSWORD`, `NAJAKAT_UPLOAD_KEY_ALIAS`, and `NAJAKAT_UPLOAD_KEY_PASSWORD`. Never commit or paste the private key/passwords into source or chat.
- [ ] **Production API setting:** configure repository variable `NAJAKAT_PRODUCTION_API_BASE_URL` to the final HTTPS API origin only (no path or trailing slash). Confirm the Android app's compiled API URL points to this service.
- [ ] **Versioning:** confirm the next `versionCode` is greater than every previously uploaded Play Store version code and choose the release `versionName`.
- [ ] **Payment operations:** document cash collection/reconciliation and implement a reliable UPI verification procedure. A QR display or customer assertion is not proof of payment. Never assign or dispatch a parcel as paid without the server's verified payment record.
- [ ] **OTP/notifications:** connect a lawful SMS/WhatsApp provider, validate delivery reports, consent, rate limits, retry/failure handling, and Owner escalation. Until then, do not claim OTP or notifications were sent.
- [ ] **App completeness:** classify every screen/action as operational or disabled. Complete or hide launch-critical placeholders; Owner AI Manager must not be represented as a working AI assistant. Seller Tutor is currently written/offline, not voice/AI.
- [ ] **Physical-device acceptance:** install and test all four signed APKs on supported Android devices. Verify login, role access, booking, tracking, payment states, Seller packing/pickup address, Delivery tasks/OTP, Owner approvals/Hub scan, support cases, app update/install behavior, and failure/recovery cases.
- [ ] **Privacy/legal/store:** publish accurate privacy policy and terms, support contact, Play Console data-safety and app-content declarations, icons/screenshots, and complete applicable business/regulatory review for the actual parcel-only service.
- [ ] **Final release review:** inspect APK/AAB signatures, application IDs, permissions, network security, checksums, version codes, and the production rollback plan.

## Controlled signed candidate workflow

Workflow: `.github/workflows/android-release.yml`

After the required production API variable and upload-key secrets are securely configured, run the workflow from the reviewed default branch. It runs backend tests, builds four signed Release APKs and four Play Store AABs, checks artifact counts, and creates SHA-256 checksums. It uploads a release-candidate artifact only; it does not deploy the backend or publish to Google Play.

Do not run this workflow with a placeholder/test backend or throwaway signing key. A successful signed build is not approval for public launch.

## Explicitly not completed

- No production backend or durable production database is deployed by this repository workflow.
- No real UPI payment gateway/reconciliation provider or SMS/WhatsApp OTP provider is configured here.
- No production signing keystore has been created or supplied.
- No physical-device acceptance test has been recorded.
- No Play Store publication, production deployment, or paid service activation has been performed.
- Debug APKs are not production releases.

## Release decision

**Status: NOT READY FOR PUBLIC RELEASE.** The codebase has a passing Debug CI build and a prepared signed-release workflow. The no-go gates above must be closed and evidenced before a signed candidate is approved for internal testing, and public rollout requires a separate explicit Owner approval.
