# Mobile screen implementation backlog

Audit date: 2026-12-20
Branch: work/owner-delivery-finance-operations

## Current verified screen routing

The four app flavors share MainActivity.kt and select menus using BuildConfig.APP_ROLE. The following menu items have live screen routing in the current branch:

- Customer: parcel booking, parcel tracking, authenticated booking/payment/status list.
- Seller: parcel booking, parcel tracking, own parcel list, seller payment view.
- Delivery: assigned delivery tasks, pickup/hub/delivery actions from the task list, delivery history, earnings.
- Owner: dashboard, parcel management, seller/delivery approval, approved delivery partner directory, delivery OTP issue, pricing, payout review.

## Items still informational or incomplete

The current generic showDetail fallback displays an information page and explicitly says that the feature is not active. The following menu items currently fall through to that generic page:

- Customer: Help & Support.
- Seller: Pickup Address, Packing & Weight, Help & Support.
- Delivery: Help & Support.
- Owner: Hub Management, Owner AI Manager.

The Seller Tutor menu also needs an explicitly routed learning screen. The generic detail page is not a training experience.

## Implementation order

1. Seller Tutor: implement an offline, Hindi-first set of lessons covering account approval, allowed non-perishable goods, item details, packing, booking/pickup, NRK tracking, OTP safety, and Cash/UPI reconciliation. Clearly label it as written offline training until any voice/AI tutor is actually integrated.
2. Seller Pickup Address: connect to an authenticated backend profile/address endpoint; do not create a local-only address that appears saved to the server.
3. Help & Support: add a clear support request flow only after an authenticated support endpoint, case status, and owner review workflow exist. Do not invent a phone number or claim live support.
4. Packing & Weight: use actual parcel booking fields and server-side weight/pricing validation; do not duplicate or locally override server pricing.
5. Owner Hub Management: connect only to verified hub scan endpoints and enforce assigned parcel/status checks.
6. Owner AI Manager: keep Owner-only and disabled until a real, audited AI action service with explicit confirmation is integrated.

## Release safety

- Keep PR #14 Draft until the latest CI is green and the changed screens are reviewed.
- Do not add production credentials, payment secrets, or signing keys to source control.
- Do not label informational screens as operational.
- Do not claim live voice tutoring, WhatsApp, payment gateway, or customer support without an integrated and tested provider.
- Debug APKs are test artifacts, not production releases.
