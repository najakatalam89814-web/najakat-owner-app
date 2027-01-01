# Wallet API implementation note

Date: 2027-01-01
Branch: `work/owner-delivery-finance-operations`
Implementation commit: `863bd898908427c16469d5edc6ec05bb796cc4f1`
Route mount commit: `fa916befc1df7a51a434d1bb8cd3b8f749cc91ae`

## Endpoint

`GET /api/v1/wallet?limit=25&offset=0`

Requires a valid authenticated account. Limit is 1–100; offset is 0–100000.

## Role behavior

- CUSTOMER: reads only payments and refunds belonging to parcels where `customer_id` equals the authenticated user. Only SUCCEEDED refunds contribute to verified refund totals. No spendable balance is returned.
- SELLER: reads only the authenticated user's `payout_ledger` entries and separates PENDING, APPROVED, PAID and REVERSED totals.
- DELIVERY: same role isolation as Seller, with delivery earnings entries only for that user's ledger.
- OWNER: receives aggregate payout-ledger totals grouped by status and entry type, plus a paginated ledger including user/role identity.

## Safety

- No request body and no write operation.
- No top-up, transfer, withdrawal, wallet-funded parcel payment, or automatic payout.
- Balance is never accepted from a client and `spendableBalancePaise` is explicitly null.
- Customer and partner SQL queries are scoped to authenticated user ID.
- Amounts remain integer paise.
- Owner data is available only under OWNER role.

## Verification still required

This commit is an initial API implementation, not a complete UI or production release. Add automated route tests for role isolation and aggregation, run backend CI, connect the four Android screens, and perform physical-device acceptance tests. Do not represent the ledger as a regulated or spendable wallet. Any stored-value, cash-in, transfer or withdrawal feature remains disabled pending legal and provider review.
