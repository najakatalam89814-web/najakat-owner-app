# Mobile screen implementation backlog

Audit date: 2026-12-20
Branch: work/owner-delivery-finance-operations
Verified implementation through commit a44f89c7b04784a811307af82f198ae410e97360.

## Current verified screen routing

The four app flavors share MainActivity.kt and select role-specific menus using BuildConfig.APP_ROLE.

- Customer: parcel booking, parcel tracking, authenticated booking/payment/status list.
- Seller: parcel booking, parcel tracking, own parcel list, seller payment view, offline written Seller Tutor, authenticated Pickup Address profile screen, server-persisted Packing & Weight record submission.
- Delivery: assigned delivery tasks, pickup/hub/delivery actions from the task list, delivery history, earnings.
- Owner: dashboard, parcel management, seller/delivery approval, approved delivery partner directory, delivery OTP issue, pricing, payout review, Owner Hub scan actions, and Packing Weight Review.

## Verified Seller packing workflow

- Seller selects one of their own existing parcels and submits actual packed weight, dimensions, and checklist confirmations to the authenticated Seller packing endpoint.
- Backend validates ownership and permitted parcel state, persists the record, and resets any previous Owner review to PENDING when Seller updates it.
- A booked-versus-actual weight difference is flagged for Owner review. Seller submission does not silently change the booked parcel weight or customer price.
- Owner has a dedicated Packing Weight Review screen. It lists pending packing discrepancies and allows an Owner to mark a record REVIEWED or RECHECK_REQUIRED with a required note.
- Owner review is audit logged. The review action does not itself change parcel weight, price, or parcel status.
- Backend tests cover Owner-only access, review decision, audit event, and safeguards against price/weight changes.

## Remaining functional gaps

- Owner Hub Management does not yet have a dedicated hub screen; it reuses Owner Parcel Management and exposes server-validated hub receipt/dispatch actions for eligible parcel statuses.
- Owner AI Manager remains informational only. No voice assistant, AI action execution, or owner audit conversation workflow is integrated.
- Customer Help & Support, Seller Help & Support, and Delivery Help & Support remain informational pages. No support case endpoint or live helpline is integrated.
- Seller Tutor is an offline written lesson screen, not a voice tutor or AI tutor.
- Seller Pickup Address is connected to authenticated GET/PATCH backend endpoints. Changing an address or service area moves the Seller profile to PENDING, disables Seller login, and requires Owner re-approval.
- A damaged or repack-required parcel received at the hub remains held; no approved repair/reinspection workflow is implemented. It must not be dispatched by simply changing the condition.

## Next implementation order

1. Dedicated Owner Hub Management screen: expose hub receipt/dispatch and scan history clearly; retain backend state validation, damaged/repack hold, and audit trail.
2. Help & Support: implement only after an authenticated support endpoint, case status, and Owner review workflow exist. Do not invent a phone number or claim live support.
3. Owner AI Manager: keep Owner-only and informational until a real, audited AI action service with explicit confirmation is integrated.
4. Review end-to-end Seller packing and Owner discrepancy handling on a test backend, including stale/repeated submissions and parcel state transitions.

## Latest CI verification

GitHub Actions run [50654338671](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50654338671), for commit a44f89c7b04784a811307af82f198ae410e97360, completed successfully:
- Backend tests: success.
- Android build: success for Owner, Seller, Customer, and Delivery Debug variants.
- The workflow produced artifact `Najakat-Express-Test-APKs` (artifact ID `17377402819`). Downloaded ZIP contains the manifest, SHA-256 file, and four APKs. Local `sha256sum -c SHA256SUMS.txt` passed for all four APKs. Manifest identifies the PR merge-ref build commit `3c74261bfc0b3e94c3d2f1a50cf607cd45296039`; the workflow run head commit is `a44f89c7b04784a811307af82f198ae410e97360`.

## Release safety

- Keep PR #14 Draft until the latest CI is green and the changed screens are reviewed.
- Do not add production credentials, payment secrets, or signing keys to source control.
- Do not label informational or local-only screens as server-backed operational features.
- Do not claim live voice tutoring, WhatsApp, payment gateway, or customer support without an integrated and tested provider.
- Debug APKs are test artifacts, not production releases.
