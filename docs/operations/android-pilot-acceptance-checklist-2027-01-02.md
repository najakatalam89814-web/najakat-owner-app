# NAJAKAT EXPRESS — Android Pilot Acceptance Checklist
Date: 2027-01-02
Branch: work/owner-delivery-finance-operations

## Purpose
Use this checklist to validate the four test APKs on real Android phones before any customer-facing pilot. A green CI build proves compilation and automated checks only; it does not prove device, network, camera, GPS, notification, or real-world handover behavior.

## Test setup and safety
- Install the same CI artifact build for OWNER, CUSTOMER, SELLER, and DELIVERY; record APK version/commit and phone Android version.
- Use test accounts and test parcels only. Do not enter real customer identity documents or payment credentials in a test.
- Confirm API base URL is the intended test backend, not a production endpoint.
- Keep paid SMS, WhatsApp, payment gateway, wallet top-up/transfer, and production deployment disabled unless separately approved.
- Never use the company contact phone number as a UPI ID or payment address.

## End-to-end parcel test
1. CUSTOMER: register/login, create a parcel booking in a verified ACTIVE locality, grant GPS only when prompted, and confirm the booking screen does not request background location.
2. CUSTOMER: verify tracking ID and secure tracking share flow. Public tracking must not reveal full addresses, phone numbers, OTP, or internal token hashes.
3. OWNER: find the booking, review the quoted/final price, and confirm the payment method and status.
4. CASH only: physically receive the full test cash amount before using Owner cash confirmation. Confirm one payment record is created; retry must be rejected as duplicate.
5. OWNER: assign an active, approved Delivery Partner whose approved service area matches the pickup block. Wrong-area, inactive, unapproved, unpaid, or already-assigned cases must be rejected.
6. DELIVERY: verify the parcel appears only in the assigned partner's task list. Confirm pickup against the tracking ID and package.
7. DELIVERY or OWNER: record hub receipt with the actual hub, measured weight, and observed package condition. A second receipt scan must be rejected.
8. DELIVERY or OWNER: dispatch only after a GOOD receipt. DAMAGED or REPACK_REQUIRED receipt must remain on hold; changing the dispatch request to GOOD must not bypass the hold.
9. OWNER: issue delivery OTP only after the parcel is OUT_FOR_DELIVERY. Confirm the OTP is not exposed in public tracking or non-owner views.
10. DELIVERY: assigned partner enters the receiver's OTP. Wrong, expired, reused, or other-partner confirmation must fail. A successful confirmation must create one DELIVERED event.
11. CUSTOMER: refresh secure tracking and verify that parcel progress updates without exposing private contact/address data.
12. OWNER: reconcile the payment register and wallet/payout ledger views. Confirm amounts and status are clearly labelled as records, not spendable wallet balance or actual payout.

## Four-app smoke tests
- OWNER: dashboard, parcel list, serviceable-locality review, delivery-partner approval, parcel pricing, payment register, cash confirmation, OTP issue, hub scan/history, payout review.
- CUSTOMER: registration notice, login, active-locality booking, one-time GPS consent, tracking, UPI QR intent (do not mark paid without provider confirmation), support/contact.
- SELLER: registration and Owner approval state, seller parcel booking/list, packing details, parcel tracking.
- DELIVERY: registration and Owner approval state, assigned task list, pickup confirmation, hub scan, OTP delivery confirmation, earnings view.

## Record each result
For every step record: PASS / FAIL / NOT TESTED, APK build number, phone model + Android version, date/time, tracking ID (test data only), and a screenshot or exact error text. Never include OTP, access token, full phone number, or full address in screenshots shared for debugging.

## Current known limitations — do not treat as launch-ready
- Registration OTP sending is not connected to a reviewed SMS provider; the registration UI warns that phone ownership is not verified.
- Delivery OTP SMS/WhatsApp delivery is not connected. Owner must securely communicate the OTP during controlled testing.
- UPI gateway/merchant confirmation is not connected; a customer launching a UPI app is not proof of payment.
- Wallet is a read-only ledger view; stored-value top-up, transfers, withdrawal, and automatic payout are not enabled.
- Only verified ACTIVE localities are bookable. Having all 14 Purnia block names in a dropdown does not mean every village/post office/PIN is serviceable.
- Hub scans currently use Owner or the assigned Delivery Partner account; a separate hub-operator role/account is not implemented.
- Test APKs are not signed production release APKs and have not been verified on the user's physical devices.

## Pilot gate
Do not announce district-wide coverage or accept real paid orders until the real-device end-to-end test passes, active localities are verified, payment collection/reconciliation is operational, and support/escalation procedures are tested. Start with a small controlled parcel-only pilot.

## Additional account-security finding — registration phone verification
- The Android registration screen clearly tells the user that mobile OTP is not currently sent and phone ownership is not verified.
- Backend customer self-registration nevertheless creates an active CUSTOMER account and returns an access token immediately. Login also does not require `phone_verified_at`.
- Seller and Delivery Partner accounts remain inactive pending Owner approval, but their submitted mobile numbers are also not OTP-verified.
- This is a known, explicit trust limitation: a correctly formatted number is not proof that the registrant controls that number. Do not describe registration as OTP-verified or treat the number as verified customer identity.
- Before open public launch, add and test a real provider-backed phone verification flow, then enforce verified-phone status server-side for the intended account actions. Keep the production SMS feature disabled until a provider adapter, privacy/cost review, and owner approval are complete.
- Until then, use controlled test accounts for device acceptance. If a small real-world pilot is separately approved, manually confirm participant contact details outside the app and keep the pilot limited; do not represent that manual check as app-based OTP verification.
