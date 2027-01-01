# NAJAKAT EXPRESS — Wallet feature design and safety scope

Date: 2027-01-01
Branch: `work/owner-delivery-finance-operations`

## Decision

Add a Wallet area to the Customer, Seller, Delivery Partner, and Owner apps, but separate a displayed ledger from a regulated stored-value/payment instrument.

The first implementation must be a **read-only wallet and earnings ledger UI** backed by existing verified records. It must not accept deposits/top-ups, hold customer funds, transfer money between users, permit cash withdrawal, or settle funds automatically.

## Role-specific views

- **Customer:** parcel payment history, verified refunds and adjustments, receipts, and available service-credit balance only if a legally reviewed credit model is approved. Do not show a spendable balance until that model is approved.
- **Seller:** pending and approved parcel earnings, commission deductions, paid settlement history, and downloadable/visible settlement references.
- **Delivery Partner:** pending and approved delivery earnings, completed settlements, and settlement references.
- **Owner:** consolidated ledger, filters by user/role/status/date, reconciliation totals, adjustment review, and audit trail.

## Source of truth

- Parcel payments remain in the existing `payments` ledger and must be marked PAID only after verified collection.
- Seller and Delivery Partner earnings remain in `payout_ledger`; PENDING/APPROVED/PAID/REVERSED must remain distinct.
- A displayed wallet total must be calculated from ledger entries, never accepted from a client-supplied balance.
- All amounts are integer paise. No floating-point currency arithmetic.
- Every adjustment needs a reason, actor, timestamp, reference, and append-only audit event.
- Prevent duplicate posting with unique source references/idempotency keys and database transactions.

## Explicitly out of scope until legal/provider review

- Customer or partner cash-in/top-up.
- Customer-to-customer or partner-to-partner transfer.
- Cash withdrawal or instant bank payout.
- Spendable stored value or wallet-funded parcel payments.
- Automatic refunds to a wallet.
- Any payment gateway wallet product or third-party wallet integration.

These functions can create a regulated Prepaid Payment Instrument (PPI) or other payment activity. Before enabling them, obtain a written compliance assessment for the exact business model and confirm the applicable RBI authorization/partner arrangement, KYC/AML duties, safeguarding/escrow and settlement rules, grievance handling, limits, fees, and tax treatment. Do not represent an internal ledger as an RBI-authorized wallet.

## Implementation sequence

1. Add role-scoped read-only ledger endpoints using existing `payments` and `payout_ledger` records.
2. Add Customer, Seller, Delivery Partner, and Owner wallet screens showing separate pending, approved, paid, and reversed totals.
3. Add pagination, date/status filters, receipts/references, and audit visibility.
4. Add automated tests for role isolation, amount aggregation, duplicate source entries, reversed entries, and concurrent reads/updates.
5. Only after legal review, design any customer service-credit or spendable-wallet feature as a separate change with explicit Owner approval.
6. Only after provider pricing, settlement terms, and spend cap are confirmed, integrate a paid provider. No service is activated or purchased by this design document.

## Release guardrails

- Do not call the feature a live money wallet in customer-facing screens until legally and operationally approved.
- Display clear wording such as “Earnings & settlement ledger” for Seller/Delivery Partner until funds are actually settled.
- Never infer a successful payment from a screenshot, QR scan, or client callback.
- Never expose another user's balance or transaction details.
- No production financial activation from a code merge alone.

## Current status

Design and scope only. No money is accepted, held, transferred, withdrawn, or refunded by this document. Existing CASH/UPI payment readiness work remains separate.
