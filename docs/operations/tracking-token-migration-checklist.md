# Public tracking token migration checklist

Review date: 2026-12-22
Repository: `najakatalam89814-web/najakat-owner-app`
Reviewed branch: `work/owner-delivery-finance-operations`

## Confirmed client and QR contract

The current Android source was reviewed directly:

- Customer tracking accepts either a legacy `NRK-YYYY-XXXXXX` ID or a 43-character secure public token. NRK uses the legacy public endpoint; secure tokens use `GET /api/v1/parcels/track/token/:token`.
- Successful parcel booking displays the one-time secure token and generates a QR containing that token. Token rotation also displays a QR for the replacement token.
- The Customer-facing secure Tracking QR scanner reads the token and looks up the parcel. The Owner Hub scanner remains a separate operational flow that accepts raw NRK IDs and calls the authenticated parcel endpoint.
- The QR payload is the raw bearer token, not an HTTPS URL. Generic camera apps do not open a browser tracking page; scanning currently requires the NAJAKAT EXPRESS app.
- NRK is also used by Seller packing, Owner hub operations, delivery workflows, and parcel history. It remains the operational reference and must not be replaced.

Relevant source at review time:
- `app/src/main/java/com/najakat/express/MainActivity.kt`
- `backend/src/routes/bookingRoutes.js`
- `backend/src/routes/parcelRoutes.js`
- `backend/src/config/database.js`

## Migration design

### Database

- Add nullable `public_tracking_token_hash` to `parcels` using an additive migration.
- Add a unique index for non-null hashes.
- Generate a 32-byte cryptographically random token (URL-safe encoding) for every new booking.
- Persist only SHA-256(token) or a keyed hash; do not persist the plaintext token.
- Backfill existing rows with independently generated random tokens in a transaction-safe one-time migration. Verify every existing parcel receives a unique hash.
- Do not derive tokens from NRK, parcel IDs, customer data, phone numbers, timestamps, or other predictable fields.

### Booking response and customer app

- Return the plaintext public token once in the authenticated booking-creation response, alongside the unchanged NRK tracking ID. Never include it in logs or general parcel-list responses.
- Construct a shareable tracking URL in the Android client from the configured HTTPS origin and the returned token; avoid embedding the token in analytics, crash reports, or debug logs.
- Customer tracking should accept either a token-bearing URL/deep link or a pasted token. It should not send NRK to the new public token endpoint.
- Keep NRK visible in booking history and customer support references.
- Provide a clear copy/share action only after the token is returned by the server. Do not invent a URL host; use the configured production/test API origin.

### Public API

- Add a token lookup route that hashes the supplied token and performs an indexed lookup.
- Return only the existing privacy-safe public parcel fields and event type/timestamps.
- Use the same 404 response for unknown, malformed, or expired tokens where practical to reduce probing signals.
- Keep role-authenticated NRK routes unchanged for Owner, Seller, Delivery, and authorized Customer access.
- Keep Owner Hub QR scan accepting the existing raw NRK code so warehouse operations remain compatible.

## Legacy QR and rollout policy

- Existing physical labels currently contain (or are expected by the Owner scanner to contain) a raw NRK value. Do not silently change the scanner to require a token.
- During migration, old NRK labels must continue to work for authenticated operational scanning.
- Public NRK lookup should not be removed until customer tracking links/QR labels using secure tokens are issued and a defined transition window has passed.
- Before disabling public NRK lookup, decide whether old printed labels can be reissued, whether customer support can issue a fresh secure link, and the explicit sunset date. Do not leave a permanent sequential-ID public fallback.
- If a temporary legacy public route is retained, document the exposure and apply strict shared rate limiting and monitoring; rate limiting does not make sequential identifiers secret.

## Required tests and release gates

- Migration is idempotent and preserves all existing parcel rows and NRK values.
- Every existing and newly created parcel has one unique token hash after migration.
- Plaintext token is never stored in SQLite, returned by list/detail APIs, or written to logs.
- Booking response includes the token only for the authenticated booking operation.
- Correct token resolves the parcel; unknown, malformed, and expired tokens do not disclose parcel existence.
- Public response remains free of phone numbers, full addresses, free-text descriptions, and internal location details.
- Public token route has dedicated rate-limit tests, including limit behavior.
- Customer app accepts the secure token/link and renders the same status history.
- Owner Hub QR scan still accepts legacy NRK labels and uses the authenticated operational API.
- Seller packing, Delivery tasks, Owner parcel lookup, and support-case NRK references remain unchanged.
- Test upgrade from a copy of a pre-migration SQLite database and verify backup/restore.
- Run backend tests and all four Android builds after the API and client changes land together.

## Implementation status — 2026-12-22

The secure-token foundation and app-readable QR generation/scanning are implemented on the working branch:

- `backend/src/config/database.js` adds nullable `public_tracking_token_hash` and a partial unique index without changing existing NRK values.
- New bookings generate a 32-byte random URL-safe token, store only its SHA-256 hash, and return the plaintext token once in the authenticated booking response.
- `GET /api/v1/parcels/track/token/:token` hashes the supplied token for indexed lookup and returns only status/category/timestamps and event type/timestamps. Phone numbers, addresses, descriptions, and internal event locations are excluded.
- `POST /api/v1/parcels/:trackingId/tracking-token` allows the Owner or the parcel's authenticated Customer/Seller to issue a new token. It rotates the old token, stores only the hash, and writes an audit entry. The plaintext is returned once.
- The Customer Tracking screen accepts either the legacy NRK ID or the 43-character secure token. Booking success displays the token and its QR. Customer/Seller/Owner users with an authenticated session can explicitly request token rotation; the app warns that the previous token will stop working and shows the replacement token and QR once.
- Build #797 (push run `50979690170`, source commit `7585e97c49e5a4718160f96bc4fd731069e4d89a`) passed backend tests and all four Android Debug/Test builds with QR generation and scanner integration. Build #798 PR validation also passed. CI does not replace physical camera/device acceptance.
- Regression tests cover token storage, privacy-safe responses, malformed/unknown token handling, authentication, ownership checks, token rotation, and invalidation of the previous token.
- The legacy public NRK endpoint remains available for transition and backward compatibility. It now returns only event type and timestamps, but sequential NRK identifiers are still guessable; rate limiting is not a substitute for secret tokens. Do not treat this as fully resolved until a transition/sunset policy is approved and implemented.
- Owner Hub QR scanning continues to use authenticated NRK lookup. Shareable HTTPS URL/deep-link generation, existing-record token backfill, and physical-device acceptance remain outstanding.

Build #797 (push run `50979690170`) and Build #798 (PR validation run `50979699969`) passed backend tests, backend container build, and all four Android Debug APK builds including secure Tracking QR generation and scan integration. Artifacts are Debug/Test only; physical-device acceptance is still pending.

## Remaining release gates

1. Configure and verify a real HTTPS customer tracking URL/deep-link origin, then make customer QR payloads open that URL without changing the Owner Hub's existing NRK scanner contract.
2. Decide how older parcels receive secure tokens and how customers receive them. Token rotation currently requires an authenticated Customer/Seller/Owner session.
3. Define the sunset date and customer support process for public NRK lookup; retain authenticated NRK operational routes.
4. Test token issuance, copy/share, tracking, old-label operations, and session access on physical Android devices.
5. Do not claim the public tracking risk is fully resolved or disable legacy tracking until the migration and transition gates above are complete.

## Follow-up audit — 2026-12-24

The latest source review confirms the migration is still in a transition state, not a completed retirement:

- The Customer/Owner/Seller tracking screen still accepts sequential NRK IDs and sends them to the legacy public route. Secure 43-character tokens use the token route.
- The legacy public NRK route is now separately limited to **5 requests per IP per 15 minutes**. The secure-token route retains its own limiter. This is a mitigation only; NRK values remain sequential and must not be treated as secrets.
- The authenticated token-issue endpoint checks parcel ownership for Customer and Seller roles (Owner can access all parcels). Issuing a replacement invalidates the previous token immediately; the new plaintext is returned once.
- Booking success currently displays the secure token and a QR in the app. The tracking screen can scan the QR. The QR contains the raw token, so it is intended for scanning inside NAJAKAT EXPRESS, not a generic browser camera.
- The current tracking screen's manual token rotation is a destructive action for the old link; keep the confirmation dialog and make the replacement QR available immediately.
- No customer HTTPS deep-link host, shareable web tracking page, or physical-device QR acceptance has been verified.

### Next implementation sequence

1. Add secure-token copy/share and a customer-friendly recovery path without putting tokens in logs, analytics, notifications visible to unrelated users, or ordinary parcel-list responses.
2. Verify authenticated Customer parcel history can recover a missing token by rotating it only for that customer's own parcel; explain clearly that previously shared tokens stop working.
3. Introduce HTTPS deep links only after the production host is confirmed. Keep the QR payload and app scanner contract backward compatible during rollout.
4. Measure remaining use of the legacy public NRK route using privacy-safe aggregate counters; do not log raw tracking IDs or tokens.
5. Set a customer communication window and sunset date, then disable public NRK lookup while retaining authenticated NRK operational lookup for Owner, Seller, Delivery, and parcel support.
6. Run migration/restore tests and physical Android acceptance before changing the production route.

Build #1097 (push run `51622394601`, source commit `88a363339ee14fac276197f377143f0584a17576`) passed backend tests, production-container build, and all four Android Debug/Test APK builds. The artifact ZIP and all four APK checksums were independently verified. These are test builds, not production-signed releases, and do not establish physical-device acceptance.
