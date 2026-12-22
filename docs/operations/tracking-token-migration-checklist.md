# Public tracking token migration checklist

Review date: 2026-12-22
Repository: `najakatalam89814-web/najakat-owner-app`
Reviewed branch: `work/owner-delivery-finance-operations`

## Confirmed client and QR contract

The current Android source was reviewed directly:

- Customer tracking screen accepts only `NRK-YYYY-XXXXXX` and calls the unauthenticated `GET /api/v1/parcels/track/:trackingId` endpoint.
- Booking success currently displays the NRK tracking ID only; it does not receive or display a public token or shareable URL.
- The Owner Hub QR scanner accepts a raw NRK value, validates the NRK format, then calls the authenticated `GET /api/v1/parcels/:trackingId` route.
- The reviewed Android source contains an Owner Hub QR scanner, but no QR-code generation or customer share-link implementation was found in that source.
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

## Current status

This file is a design and release checklist only. No token column, token generator, endpoint, QR label, Android screen, or production database has been changed by this review. Implementation must be coordinated across backend, database migration, customer app, and QR/label workflow. Do not claim the public tracking issue is fixed until all release gates pass.
