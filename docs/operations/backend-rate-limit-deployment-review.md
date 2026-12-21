# Backend rate-limit deployment review

Review date: 2026-12-21
Repository branch: `work/owner-delivery-finance-operations`
Reviewed commit: `e04b2d3e66a8b733eae218e6a50edaab9021172f`

## Verified controls

- The API applies a global request limit, configured by `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX`.
- Password login has an additional limit of five attempts per 15-minute window per limiter key (currently the Express request IP).
- `backend/test/authLoginRateLimit.test.js` checks that five failed password attempts return 401 and the next attempt returns 429.
- GitHub Actions run #548 (`50771839271`) passed backend syntax checks, backend tests, the production container build, and the four Android Debug/Test APK builds. The uploaded test artifact was inspected and all four APK checksums were verified.

## Deployment caveats — not yet closed

1. **Reverse-proxy IP handling:** `backend/src/server.js` does not configure Express `trust proxy`. Behind a reverse proxy, Express may see the proxy address as `req.ip`, causing unrelated clients to share a rate-limit bucket. Do not set `trust proxy=true` blindly: trusting arbitrary forwarded headers can let clients spoof their IP and bypass limits. Before production, identify the hosting provider's documented proxy topology and configure only its trusted proxy addresses/hops, then verify the observed client IP in a controlled deployment test.
2. **In-memory counters:** the default rate-limit store is process-local. Counters reset on restart and are not shared across multiple API instances. A production multi-instance deployment should use a supported shared store and verify its failure behavior.
3. **Registration abuse:** commit `78c3099` adds a shared per-IP registration limiter across customer, seller, and delivery sign-up endpoints (10 attempts per 15 minutes) and commit `70faeba` adds a regression test proving the shared limit. This is still an in-memory per-process limiter; phone verification, distributed abuse monitoring, and shared-store behavior remain open before public launch.
4. **Operational monitoring:** monitor repeated 429 responses and authentication failures without logging passwords, access tokens, or other credentials.

## Release decision

The login limiter and regression test are CI-verified on the reviewed commit. This document does **not** certify the backend as production-hardened. Proxy trust, shared rate-limit storage, registration abuse controls, deployment verification, persistent database/backup validation, and the other release gates remain open.

Do not enable public production traffic based solely on the successful CI run. Do not place secrets in source control or chat.
