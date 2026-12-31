# Current feature gap review — 2026-12-31

## Scope and evidence

This review was refreshed against PR #14 head `a49286fa0b19aa8a22f80ce82e6fc675fb807d3a` on 2026-12-31. The OTP/auth source findings below were checked against the branch files; the latest head includes a documentation-only refresh after the source commit `188df59fad3e31a443fa5262b34e4a00e1b37d97`. It covers the shared Android registration path, backend authentication routes, OTP-related service foundations, registration-payload encryption, and current release gates.

This is a source-code and CI review. It does not represent physical-device acceptance, production security approval, or a live-service test.

## Confirmed working foundations

- The shared Android API client accepts only HTTPS base URLs, rejects redirects, applies connection/read timeouts, and sends bearer tokens only when supplied.
- Role-specific Android entry points and several operational screens are present.
- Seller and Delivery Partner registration creates inactive, pending accounts; login rejects inactive accounts.
- Owner approval UI and backend approval workflow are present.
- Registration OTP foundations include challenge/usage storage, throttling, secure code hashing, encrypted pending payloads, and append-only spend reservations.
- Registration-payload encryption now supports a versioned `v2` AES-256-GCM envelope with a key identifier, fresh nonce, authenticated context (envelope version, key ID, challenge ID, phone, and purpose), and strict envelope/key encoding checks. Reads can use retained key-ring entries; legacy `v1` payloads remain readable through the legacy key during migration.
- Production writes require the configured versioned key ring. The active key ID and key-ring JSON are documented in `docs/operations/registration-payload-key-management.md`; no real key material is committed.
- Key-management operations are documented, including secure secret custody, backup, rotation, rollback, old-key retention/retirement, restore drills, and incident response. Actual production secret provisioning and operational drills remain uncompleted.
- Source commit `188df59fad3e31a443fa5262b34e4a00e1b37d97` passed GitHub Actions run #1935 (push, run `52992222925`) and run #1936 (pull request, run `52992227684`). The current branch head `a49286fa0b19aa8a22f80ce82e6fc675fb807d3a` is a subsequent documentation-only commit; no workflow run was returned for that commit, so the current head itself is not claimed as independently CI-verified. In both runs, backend syntax checks, backend tests, and production-container build passed; all four Android Debug APK builds and artifact uploads passed.
- Run #1935 artifact `18340258782` and PR run #1936 artifact `18339614877` each contain Owner, Customer, Seller, and Delivery Debug APKs plus verification files. The downloaded run #1935 artifact was checksum-verified; all four APK SHA-256 entries matched `SHA256SUMS.txt`. Both artifacts are Debug/Test builds, not production-signed releases.

CI proves automated tests and compilation only. It does not prove a working production OTP provider, physical-device acceptance, or production readiness.

## Release-blocking gaps

### 1. Registration phone verification is not end-to-end

- Android registration still submits directly to `auth/register`, `auth/register-seller`, or `auth/register-delivery`.
- Customer registration currently creates an active account and returns a bearer token without a phone-verification step.
- Seller and Delivery Partner applications are stored as pending without phone verification.
- The challenge, resend, and verify routes in `docs/operations/registration-otp-api-contract.md` are a documented target contract, not a completed public Android-to-provider flow.
- The OTP sender remains fail-closed; no SMS provider is active and no SMS should be sent or paid balance added without explicit Owner approval.
- Spend-reservation foundations are not wired to a provider send path and no positive monthly budget has been approved.

**Required completion:** implement one coherent challenge lifecycle; connect Android screens to request, enter, resend, and verify OTP; create or activate an account only after successful verification; enforce verified-phone policy on login and protected account actions; migrate existing accounts safely; and add API plus Android end-to-end tests. Do not disable existing registration routes until the replacement flow is fully implemented and tested.

### 2. Registration encryption operations are not production-ready

- The versioned v2 envelope and key-ring selection are implemented and covered by backend tests; this supersedes the earlier single-key-only v1 design.
- Production key-ring values have not been provisioned in a secure production secret store.
- Key custody, backup/restore, rotation and rollback drills, retention-based retirement, and incident-response readiness have not been performed in production.

**Required completion:** provision and protect the key ring through an approved secret-management process, complete backup/restore and rotation drills, and obtain Owner approval before storing production registration payloads. Keep registration OTP disabled until these operational controls are validated.

### 3. Some menu entries are information-only

- Known operational screens route to dedicated implementations.
- Unmatched menu entries fall back to a generic information page that states the feature is not active in the test version.
- The Owner AI Manager is not a working autonomous AI service; provider actions, voice workflow, confirmation flow, and AI action auditing are not connected.
- The home screen discloses that some menu items are informational only.

**Required completion:** maintain a role-by-role feature matrix, connect each promised launch feature to a real API and screen, or hide/disable it with a clear explanation until implemented. Do not present informational pages as completed features.

### 4. Production operations remain unapproved

- Debug APKs are not signed production releases.
- Physical Android-device installation, role isolation, QR scanning, network recovery, and the full parcel lifecycle remain to be accepted on real devices.
- Production database persistence, backup/restore drills, payment reconciliation, OTP provider configuration, production secrets, and release signing require independent validation.
- Cash and UPI QR remain the launch payment methods. A payment screenshot alone must never be treated as proof of UPI payment.
- The current test backend and its deployment are not a production service commitment.

## Safe implementation order

1. Complete the Android registration OTP screens and a non-sending test path against the documented challenge contract.
2. Add end-to-end tests proving unverified accounts cannot receive a usable session and verified registration is idempotent.
3. Reconcile legacy accounts and routes with an explicit migration plan; preserve existing approved accounts.
4. Provision and test versioned encryption keys through an approved secure process before enabling production pending-payload storage.
5. Complete the role-by-role feature matrix and remove or clearly disable unfinished launch menus.
6. Run CI on the exact final head, then perform physical-device acceptance.
7. Only after Owner review, configure paid providers, production secrets, production hosting, signing, and public release.

## Approval boundaries

This review authorizes no spending, SMS/WhatsApp activation, payment-provider activation, production deployment, signing-key creation, PR merge, or public app release.


## Branch refresh — 2026-12-31

- PR #14 current head is `a49286fa0b19aa8a22f80ce82e6fc675fb807d3a`; PR remains open, Draft, and unmerged.
- The two successful CI runs cited above validate source commit `188df59fad3e31a443fa5262b34e4a00e1b37d97`, not the later documentation-only head. No CI run was returned for the documentation-only refresh commit.
- Rechecked the current branch authentication route: public Customer registration still creates an active account and returns a bearer token without phone verification. Seller and Delivery Partner registration remain pending Owner approval. The OTP challenge routes remain a documented target contract and are not mounted in the API server.
- Therefore, do not represent phone verification as implemented. Keep the public release blocked until the Android/API challenge lifecycle and a real approved delivery provider are completed and tested, or an explicitly approved alternative verification method is adopted.
- No runtime code, provider configuration, production secret, paid service, deployment, or PR merge was changed by this refresh.


## Atomic registration completion and latest CI verification — 2026-12-31

- Added an optional synchronous completion callback to `consumeRegistrationChallenge`. When supplied, challenge consumption and the callback's account/profile database writes execute inside the same SQLite transaction. If account creation fails, the transaction rolls back and the challenge remains unconsumed; asynchronous callbacks are rejected.
- Added backend regression tests for successful atomic account creation and rollback after a simulated account-creation failure. Updated `docs/operations/registration-otp-api-contract.md` to require this transaction pattern when the future verify route creates or activates an account.
- Exact branch head `915dfbf84326ce87bedbfa23e5708c21b1addbc1` passed GitHub Actions Build #1945 (push, run `52993400736`): backend syntax checks, all backend tests, production-container build, all four Android Debug APK builds, manifest generation, and artifact upload succeeded.
- Artifact `Najakat-Express-Test-APKs` (ID `18341242550`) was downloaded. It contains Owner, Customer, Seller, and Delivery Debug APKs plus `SHA256SUMS.txt`; all four APK SHA-256 entries were independently verified against the archive contents. These remain Debug/Test APKs, not production-signed releases.
- PR #14 remains open, Draft, and unmerged. The new atomic callback is a tested service foundation only: the OTP challenge routes are still not mounted, Android still has no OTP registration flow, and no SMS provider is configured. Do not represent end-to-end phone verification as complete.
- No paid provider, production secret, deployment, signing key, billing, or public release was enabled or changed.


## Synchronous completion callback guard and Build #1950 verification — 2026-12-31

- Added a regression test proving that a completion callback returning a thenable (including a Promise) is rejected and the SQLite transaction rolls back both the attempted account insert and challenge consumption.
- Exact PR head: `c4d0bc99aaa2733fccdff03aacda3c484e5eaaf7`.
- GitHub Actions Build #1949 (push, run `52994337963`) and Build #1950 (pull request, run `52994344007`) both completed successfully. For each run, the backend-test job passed syntax checks, the full backend test suite, and production-container build; the Android build job passed all four Debug APK builds and artifact upload.
- PR artifact `Najakat-Express-Test-APKs` (ID `18341442503`) was downloaded. It contains Owner, Customer, Seller, and Delivery Debug APKs plus `SHA256SUMS.txt`; all four APK hashes independently matched the manifest.
- Build #1950's workflow checkout is merge commit `1e6eaef441b0b2c47e606104a9dbb60fc004ba7b`, which includes the PR head above. This is CI verification, not physical-device acceptance or a signed production release.
- PR #14 remains open, Draft, and unmerged. The OTP completion callback remains a service foundation; challenge routes are not mounted, Android registration still lacks the OTP flow, and no SMS provider is configured.
- No paid provider, production secret, deployment, signing key, billing, or public release was enabled or changed.
