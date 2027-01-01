# NAJAKAT EXPRESS — CASH + UPI payment readiness review

Review date: 2027-01-01  
Branch: `work/owner-delivery-finance-operations`  
Reviewed source: `f8b4ef630e63e83408adcdb2b626ac98a5d05084`

## Decision already in scope

Launch payment methods remain CASH and UPI QR only. Do not add cards, wallets, or netbanking. Do not use the approved company contact phone number as a UPI ID or payment address. No real provider, merchant QR, bank account, or settlement credential is configured by this code review.

## What the backend currently has

- Parcel records store `payment_method` as CASH or UPI and a payment status.
- Payment ledger records amount in integer paise, method, status, transaction reference, verifier, and verification timestamp.
- Authenticated users can inspect payment status only for parcels they are authorized to access.
- Owner has a read-only payment register with status/method filters and totals.
- Customers can submit refund requests for Owner review. Owner review records APPROVED or REJECTED; it does not transfer funds.
- The payment route explicitly warns that screenshots or customer claims are not proof of UPI payment.

## Gaps that prevent claiming live payment is enabled

1. The current payment register is read-only; no complete, tested CASH collection confirmation workflow was found in the inspected route.
2. No verified UPI merchant QR / payment address is configured.
3. No payment provider order creation, signed webhook verification, bank reconciliation integration, or verified UPI callback is present in the inspected payment route.
4. Android screens have not yet been proven end-to-end against all payment state transitions on physical devices.
5. Refund review is present, but an actual refund transfer workflow is not integrated.
6. No production settlement account, provider credentials, or provider tariff was verified.

## Required safe implementation order

### A. CASH collection
- Add a dedicated authenticated collection confirmation endpoint.
- Permit only the assigned Delivery Partner or Owner to record collection for the correct parcel.
- Re-read parcel and payment state inside a database transaction.
- Require the exact payable amount, prevent over/under collection, reject already-paid parcels, and enforce idempotency.
- Record actor, time, method, amount, tracking ID, and receipt/audit event.
- Keep customer/seller/delivery views role-scoped.
- Add tests for unauthorized actors, duplicate requests, wrong amount, concurrent collection, wrong parcel, and already-paid status.

### B. UPI QR
- Do not hardcode an unverified personal UPI ID or phone number.
- Owner must provide/verify the business merchant QR or approved merchant UPI handle and confirm its legal ownership.
- Display the amount and order/tracking reference with clear pending status.
- Do not mark PAID from a QR scan, app return intent, screenshot, or user tap.
- Mark paid only after a verified provider callback or controlled bank reconciliation, with signature verification, amount/order matching, replay protection, and unique transaction reference.
- Until then, UPI stays PENDING and customer support instructions explain how to request reconciliation.

### C. Refunds and reconciliation
- Keep refund request, Owner approval, and actual transfer as separate states/actions.
- Require explicit Owner approval before any real refund transfer.
- Reconcile daily CASH collection, UPI confirmed amount, outstanding amount, refunds, seller/delivery payable, provider fees, and company commission.

## Spend and activation guardrails

- Code work and sandbox testing may proceed without purchasing services.
- Do not activate a paid gateway, top up a wallet, pay setup fees, or deploy production credentials until exact provider pricing, settlement terms, required compliance, and a clear spend cap are reviewed with the Owner.
- Use a pay-as-you-go arrangement only if the provider actually offers it; verify fixed fees, minimum commitments, taxes, per-transaction charges, settlement fees, and refund/chargeback fees before acceptance.
- Never store provider secrets in source control, APKs, or chat.
- Keep live payment disabled until provider configuration and physical-device acceptance tests pass.

## Release acceptance checklist

- [ ] CASH confirmation endpoint and transaction tests pass.
- [ ] UPI merchant identity and QR are verified by the Owner.
- [ ] UPI server-side confirmation/reconciliation is implemented and tested.
- [ ] Customer, Seller, Delivery, and Owner screens show consistent payment state.
- [ ] Duplicate payment/collection and replay tests pass.
- [ ] Receipts and audit logs are correct.
- [ ] Refund and daily reconciliation procedures are documented and tested.
- [ ] Provider tariffs, pay-as-you-go terms, settlement account, and spend cap are approved.
- [ ] Production credentials are stored only in the hosting secret manager.
- [ ] Production activation is explicitly authorized after test acceptance.

## Current status

**Payment framework partly implemented; live CASH and UPI collection are not yet verified as ready.** This review is documentation only and does not enable any live collection or incur any charge.
