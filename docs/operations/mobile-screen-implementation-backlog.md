# Mobile screen implementation backlog

Audit date: 2026-12-20
Branch: work/owner-delivery-finance-operations

## Current verified screen routing

The four app flavors share MainActivity.kt and select role-specific menus using BuildConfig.APP_ROLE. Current live routing includes:

- Customer: parcel booking, parcel tracking, authenticated booking/payment/status list.
- Seller: parcel booking, parcel tracking, own parcel list, seller payment view, offline written Seller Tutor, authenticated Pickup Address profile screen, local Packing & Weight checklist and dimension calculator.
- Delivery: assigned delivery tasks, pickup/hub/delivery actions from the task list, delivery history, earnings.
- Owner: dashboard, parcel management, seller/delivery approval, approved delivery partner directory, delivery OTP issue, pricing, payout review. Hub Management currently opens the Owner parcel list, where hub receipt/dispatch actions are available for eligible parcel statuses.

## Remaining functional gaps

- Seller Packing & Weight is not server-persisted. The checklist and dimensions are local UI state; the displayed weight/volume are informational only. No server-side parcel weight update or additional charge is made from this screen. The checklist must be completed before the local calculation can run.
- Owner Hub Management does not yet have a dedicated hub screen; it reuses Owner Parcel Management and exposes the verified hub scan actions there.
- Owner AI Manager remains informational only. No voice assistant, AI action execution, or owner audit conversation workflow is integrated.
- Customer Help & Support, Seller Help & Support, and Delivery Help & Support remain informational pages. No support case endpoint or live helpline is integrated.
- Seller Tutor is an offline written lesson screen, not a voice tutor or AI tutor.
- Seller Pickup Address is connected to authenticated GET/PATCH backend endpoints. Changing an address or service area moves the Seller profile to PENDING, disables Seller login, and requires Owner re-approval.

## Next implementation order

1. Server-persisted Seller packing record: create a separate authenticated Seller-owned packing record linked to an existing parcel; validate dimensions and weight; restrict edits to safe pre-pickup statuses; audit every accepted update. Do not silently change a customer quote or payment amount. Any verified weight difference must enter Owner review before repricing.
2. Dedicated Owner Hub Management screen: keep the existing server-side hub scan validation, damaged/repack hold, and audit trail; do not allow a damaged parcel to dispatch.
3. Help & Support: implement only after an authenticated support endpoint, case status, and Owner review workflow exist. Do not invent a phone number or claim live support.
4. Owner AI Manager: keep Owner-only and informational until a real, audited AI action service with explicit confirmation is integrated.

## Release safety

- Keep PR #14 Draft until the latest CI is green and the changed screens are reviewed.
- Do not add production credentials, payment secrets, or signing keys to source control.
- Do not label informational or local-only screens as server-backed operational features.
- Do not claim live voice tutoring, WhatsApp, payment gateway, or customer support without an integrated and tested provider.
- Debug APKs are test artifacts, not production releases.
