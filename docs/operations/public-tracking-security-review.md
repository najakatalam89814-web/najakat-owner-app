# Public parcel tracking security review

Review date: 2026-12-22
Repository: `najakatalam89814-web/najakat-owner-app`
Reviewed branch: `work/owner-delivery-finance-operations`

## Current implementation verified

- Public lookup is `GET /api/v1/parcels/track/:trackingId`.
- Tracking IDs use the required `NRK-YYYY-XXXXXX` format and are allocated sequentially from a yearly counter.
- The route has a dedicated limit of 20 requests per 15 minutes per Express rate-limit key, in addition to the global API limit.
- Public response fields are restricted to tracking ID, status, item category, created/updated/delivered timestamps, and event type/timestamp. It does not return sender/receiver phone numbers, full pickup/delivery addresses, or free-text event descriptions/locations.
- Regression tests cover the public response field restrictions and the 21st request being rate-limited.

## Remaining risk

The public lookup key is still the sequential NRK tracking ID. A per-IP limit makes simple bulk enumeration harder, but it does not make the identifier unguessable and does not stop distributed probing from many IP addresses. Current rate-limit counters use the default in-memory store, so they are per process and reset on restart. Reverse-proxy trust configuration also remains a deployment-specific open item documented in the backend rate-limit review.

## Safe remediation design — not yet implemented

Do not simply replace the NRK ID in the public URL: NRK is an operational reference used by customers, sellers, delivery partners, QR workflows, Owner screens, and tests.

Before changing the public lookup contract:

1. Add a separate high-entropy public tracking token generated with a cryptographically secure random source at booking creation (at least 128 bits of entropy).
2. Store only a one-way hash of the token in the database; never store or log the plaintext token.
3. Return the plaintext token only in the authenticated booking response to the booking customer/seller, and include it in a customer-shareable tracking link/QR only after the Android UI and QR format are updated.
4. Change public lookup to resolve the token hash, not the sequential NRK ID. Keep NRK visible for parcel operations and authenticated role-scoped lookups.
5. Backfill existing parcels with random tokens in a one-time migration; do not derive tokens from parcel IDs, tracking IDs, phone numbers, or dates.
6. Decide a documented compatibility/expiry policy for existing QR codes and printed labels before disabling the old public NRK lookup. Avoid leaving a permanent insecure fallback.
7. Add tests for token entropy/uniqueness, hash-only storage, token lookup success, invalid-token 404 behavior, rate limiting, and absence of personal data in responses.
8. Add shared rate-limit storage and verify trusted proxy IP handling only after the actual production host topology is known.

## Compatibility checks required before implementation

- The current customer app has a public tracking screen that submits an NRK tracking ID to the current endpoint. It must be changed to accept a secure link/token without breaking existing authenticated booking history.
- Existing QR scanning and operational workflows validate/use NRK IDs. They must continue to do so; a public token must not replace NRK as the internal parcel identifier.
- Existing tests and any printed/demo parcel labels need a deliberate transition plan.

## Decision

This review records a security finding and an implementation plan only. No API contract, database schema, Android screen, QR format, or existing parcel record has been changed by this review. Do not claim public tracking is fully protected or production-ready until the token migration and deployment controls are implemented and tested.
