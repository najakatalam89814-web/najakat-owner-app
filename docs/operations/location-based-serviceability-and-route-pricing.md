# NAJAKAT EXPRESS location, serviceability and route-based pricing

## Purpose

Make pickup and delivery eligibility and parcel distance available inside the four Android apps. The server, not the handset, is authoritative for serviceability and fare calculations.

## Current verified baseline

- Booking currently recognises all 14 Purnia district block keys (Purnia East, Kasba, Amour, Baisa, Baisi, Banmankhi, Barhara Kothi, Bhawanipur, Dagarua, Dhamdaha, Jalalgarh, Krityanand Nagar, Rupauli and Srinagar). This is a block selector only, not proof that every locality is serviceable.
- The API requires both pickup and delivery to match exactly one `ACTIVE` `serviceable_localities` record by locality, block, post-office name and six-digit PIN. Pending, paused, unknown and ambiguous matches fail closed.
- Six-digit PIN validation is format-only; a PIN alone does not prove a village/ward is served. A partial India Post reference list is documented in `purnia-launch-pin-verification.md`; it is explicitly not a complete allowlist.
- Seller parcel booking additionally requires an active, Owner-approved Seller profile and the exact approved pickup address and service area.
- The current pricing workflow requires an Owner-supplied distance and Owner approval. Do not show a customer quote when tariff or verified route distance is missing.
- No route/maps provider or API key is configured.

## Required serviceability model

Create an Owner-managed coverage register with one record per locality/post-office combination:

- district and administrative block key;
- village/ward/locality name;
- official post-office name and six-digit PIN;
- source/reference and verification date;
- operational state: `PENDING_VERIFICATION`, `ACTIVE`, or `PAUSED`;
- approving Owner and approval timestamp.

Only `ACTIVE` records may pass the booking coverage check. PIN alone must never select a block because a PIN can span multiple settlements. Unknown or ambiguous locality matches must fail closed and direct the customer to select a more precise locality or contact support. Owner changes must be audited.

## Required route-distance contract

A route adapter must return:

- provider and provider route identifier;
- origin and destination coordinates;
- road-route distance in metres;
- estimated duration in seconds when available;
- retrieval timestamp and route profile;
- a status distinguishing `VERIFIED`, `NO_ROUTE`, `PROVIDER_UNAVAILABLE`, and `INVALID_RESULT`.

Validate finite coordinates and positive bounded route distance on the server. Never accept a client-submitted distance as authoritative. Never substitute straight-line distance when road routing fails. Keep exact coordinates and addresses private; public tracking must not expose them.

## Fare calculation sequence

1. Resolve and validate both pickup and delivery localities against active coverage.
2. Obtain a verified road route from the configured route adapter.
3. Load the current Owner tariff.
4. Calculate base, route-distance, weight, handling, packaging and commission components using integer paise and documented rounding.
5. Save the route evidence and tariff version with the suggestion for auditability.
6. Return a breakdown marked `READY_FOR_OWNER_REVIEW`; do not expose it as a payable customer quote.
7. Owner approves the final amount. Only then may the Customer/Seller app display the final payable amount.

If coverage, route, tariff or measurements are unavailable, return a clear pending/error state and do not invent a price.

## Provider and privacy gates

- Keep the route adapter provider-neutral.
- Do not commit API keys or expose them to Android apps.
- Do not activate a paid provider or incur usage charges without explicit Owner approval of provider and monthly spend limit.
- Before provider activation, document data retention, rate limits, terms, expected costs and a no-provider fallback.
- GPS is optional and permission-based. Provide address/locality search and map-pin selection as alternatives; do not silently collect background location.

## Acceptance tests before integration

- active locality passes; pending/paused/unknown locality fails closed;
- same PIN assigned to two post offices does not create an ambiguous approval;
- malformed, out-of-range and swapped coordinates are rejected;
- client-supplied distance is ignored;
- no route/provider timeout produces no customer price;
- straight-line fallback is never used;
- route evidence is persisted and tied to the parcel quote;
- missing tariff or weight produces no price;
- tariff arithmetic and paise rounding are deterministic;
- only Owner can change coverage/tariff or approve final price;
- public tracking never returns precise coordinates or full addresses.

## Rollout order

1. Complete the official village/ward/post-office/PIN mapping for all 14 Purnia blocks.
2. Have the Owner approve actual operational coverage locality by locality.
3. Integrate and test the route adapter in non-production.
4. Connect route evidence to the pricing calculator and Owner review screen.
5. Connect the Customer/Seller booking screens only after end-to-end tests pass.

Araria remains out of scope until Purnia operations are stable. No live bookings, paid maps, production deployment or public release are authorized by this specification.
