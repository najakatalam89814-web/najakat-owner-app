# Backend rate-limit deployment review

Review date: 2026-12-21
Repository branch: `work/owner-delivery-finance-operations`
Reviewed PR branch head: `39976441934f20e8b5efc8ea073934b64a291408`

## Verified controls

- The API applies a global request limit, configured by `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX`.
- Public parcel tracking has a dedicated route limiter of 20 requests per 15 minutes per Express rate-limit key, in addition to the global limiter. This reduces bulk probing but does not make sequential NRK IDs secret.
- Secure public tracking tokens are 256-bit random bearer tokens; only SHA-256 hashes are stored. The secure token route shares the dedicated public tracking limiter.
- Password login has an additional limit of five attempts per 15-minute window per limiter key (currently the Express request IP).
- `backend/test/authLoginRateLimit.test.js` checks that five failed password attempts return 401 and the next attempt returns 429.
- GitHub Actions run #548 (`50771839271`) passed backend syntax checks, backend tests, the production container build, and the four Android Debug/Test APK builds. The uploaded test artifact was inspected and all four APK checksums were verified.

## Deployment caveats — not yet closed

1. **Reverse-proxy IP handling:** `backend/src/server.js` does not configure Express `trust proxy`. Behind a reverse proxy, Express may see the proxy address as `req.ip`, causing unrelated clients to share a rate-limit bucket. Do not set `trust proxy=true` blindly: trusting arbitrary forwarded headers can let clients spoof their IP and bypass limits. Before production, identify the hosting provider's documented proxy topology and configure only its trusted proxy addresses/hops, then verify the observed client IP in a controlled deployment test.
2. **In-memory counters:** the default rate-limit store is process-local. Counters reset on restart and are not shared across multiple API instances. A production multi-instance deployment should use a supported shared store and verify its failure behavior.
3. **Registration abuse:** a shared per-IP registration limiter applies across customer, seller, and delivery sign-up endpoints (10 attempts per 15 minutes) with regression coverage. This is still an in-memory per-process limiter; phone verification, distributed abuse monitoring, and shared-store behavior remain open before public launch.
4. **Operational monitoring:** monitor repeated 429 responses and authentication failures without logging passwords, access tokens, or other credentials.

## Latest CI status (2026-12-21)

- GitHub Actions Build #564 (run `50840645738`) completed successfully: backend test/container job and Android build job both passed. The artifact listing returned no artifact for this run, so no APK deliverable is claimed from it.
- GitHub Actions Build #565 (run `50840653264`) completed successfully: backend syntax, all backend tests, production-container build, and Android build all passed.
- Build #565 artifact `Najakat-Express-Test-APKs` (ID `17454318454`) was downloaded and inspected. Its ZIP digest is `sha256:22904fa8a2505e26fc637d68cb58c83e3c423b67943f2f3816d539f18433697a`; all four APK checksum entries in `SHA256SUMS.txt` verified successfully.
- Build #565 manifest records validation commit `cab7c068ddb2200756357083ed8676647f58258d`; the PR branch head at review is `39976441934f20e8b5efc8ea073934b64a291408`. PR #14 remains open, Draft, and unmerged.
- The Android workflow concurrency rule remains enabled to cancel stale runs for the same Git ref. Always inspect the newest run's final result and artifact; an in-progress run is not a release artifact.

## Release decision

The login limiter and regression test are CI-verified on the earlier Build #548 commit. The registration limiter has passed the backend test step in the listed newer runs, but final workflow completion and four-APK artifact verification are still pending. This document does **not** certify the backend as production-hardened. Proxy trust, shared rate-limit storage, registration abuse controls, deployment verification, persistent database/backup validation, and the other release gates remain open.

Do not enable public production traffic based solely on the successful CI run. Do not place secrets in source control or chat.


## Updated review — 2026-12-22

- Source review confirms `backend/src/server.js` still does not set `trust proxy`; the correct value cannot be selected until the production host's proxy topology is known. Do not set it to `true` as a guess.
- The dedicated public tracking limiter is configured in `backend/src/routes/parcelRoutes.js` at 20 requests per 15 minutes. Its default store is process-local; this is not sufficient as the only control for a multi-instance production deployment.
- Builds #797 (push run `50979690170`) and #798 (PR validation run `50979699969`) passed backend tests and all four Android Debug/Test builds. Secure tracking QR changes are included, but CI does not close the deployment proxy/shared-store caveats.
- Build #801 (push run `51003757820`) and #802 (PR validation run `51003765688`) also completed successfully after the physical-device checklist update. Their CI result does not certify a production host or real-world rate-limit behavior.

## Production action items still open

1. Select the hosting provider and document its actual proxy chain before setting `trust proxy`.
2. Select and configure a shared rate-limit store for multi-instance production, including behavior during store outage.
3. Deploy a staging instance and verify `req.ip`, forwarded-header handling, 429 behavior, and counters across restarts/instances using controlled test clients.
4. Monitor rate-limit events without recording passwords, OTPs, tokens, full addresses, or other sensitive request data.
5. Keep public launch blocked until these checks and the other release gates are evidenced.
