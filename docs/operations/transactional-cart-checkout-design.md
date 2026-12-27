# Transactional customer cart checkout design

Status: design only; checkout is not implemented or enabled by this document.

## Why checkout is intentionally separate

The Customer catalog/cart currently stores a mutable shopping cart. Parcel booking creates a parcel quote request. They are different business operations and must not be joined by a UI-only shortcut. A catalog purchase may contain products from multiple Sellers, while parcel delivery needs a separately addressable shipment and tracking lifecycle.

## Required order model

Implement a durable order aggregate before exposing a Place Order button:

- One customer checkout request creates one parent customer order with an idempotency key, immutable address/contact snapshot, currency INR, server-calculated totals, and a lifecycle state.
- Split the parent order into Seller fulfilment groups. Each group must become its own Seller order and, when parcel dispatch is requested, its own parcel/tracking record. Never silently assign one Seller's goods or payout to another Seller.
- Snapshot product name/SKU (if present), Seller ID, unit price in paise, quantity, tax fields only when legally configured, and line total. Later catalog edits must not rewrite historical orders.
- Store money as integer paise. The server calculates all prices and totals; ignore client-supplied prices, discounts, delivery charges, payout values, or payment success flags.
- Keep order, seller-order, inventory reservation, parcel, payment and ledger records linked by stable IDs.

## Atomic checkout transaction

Within one database transaction:

1. Authenticate a CUSTOMER and validate the idempotency key.
2. Load that customer's cart from the database; reject an empty cart.
3. Re-read every product and Seller; require active product, active Owner-approved Seller, valid quantity and sufficient stock.
4. Recompute line totals and the checkout summary from current server prices.
5. Validate the delivery address and serviceability using an authoritative locality mapping, not PIN-format validation alone.
6. Create the parent order and per-Seller fulfilment orders with immutable line/address snapshots.
7. Reserve inventory (or decrement it with a fully specified cancellation/refund restock policy) using conditional stock updates so concurrent checkouts cannot oversell.
8. Create a payment record in PENDING state for CASH or UPI. CASH is not collected merely because it was selected. UPI is not PAID until verified provider confirmation or Owner-reviewed reconciliation.
9. Create a parcel per Seller fulfilment only after the shipment's parcel quote, pickup/drop coverage, weight and parcel category have been validated. If shipping quote is not ready, keep the fulfilment in an explicit awaiting-shipping-quote state; do not invent a zero charge.
10. Clear only the cart lines successfully included in this idempotent checkout, then commit.

Any failure before commit rolls back order rows, inventory changes, payment rows and cart mutation together. A retry with the same idempotency key returns the original result and must not create duplicate orders, reserve stock twice, or duplicate parcels.

## Payment rules

- Supported methods at launch remain CASH and UPI QR only.
- Selecting CASH means payment due/collection pending; record who collected it, amount, time and proof/reference only when collection is actually confirmed.
- Selecting UPI means awaiting payment. A QR display or customer screenshot is not proof of settlement.
- UPI can transition to PAID only from a verified provider callback with signature/idempotency checks, or a documented Owner reconciliation action with audit trail and reference. No provider is configured by this design.
- Never store card details or add wallet/card methods.
- Refunds, partial payments, failed payments, COD remittance and Seller payout release need explicit ledger rules before enabling the relevant actions.

## Inventory and cancellation

- Use conditional updates such as stock >= requested quantity in the same transaction; verify affected row count.
- Define reservation expiry and release behavior before adding expiring holds.
- Cancellation must be role- and state-checked, idempotent, audited and must restore stock exactly once.
- Once a parcel is handed to a Delivery Partner or scanned at a hub, cancellation requires an operations exception flow rather than a silent stock restore.

## Seller settlement and company finance

- Calculate Seller payable, company commission and Delivery Partner payout from versioned server-side pricing rules, never from client inputs.
- Create append-only ledger entries with source order/parcel IDs, amount in paise, beneficiary, reason, status and timestamps.
- Do not mark Seller or Delivery Partner balances payable until the corresponding collection/payment and delivery conditions are satisfied.
- Reconciliation must detect missing, duplicate and mismatched payment/ledger records. Corrections use compensating ledger entries, not destructive edits.

## API and UI contract

Suggested endpoints (names are proposals, not existing routes):

- `POST /api/v1/customer/checkout` — idempotent checkout request; accepts address reference/snapshot and CASH or UPI only.
- `GET /api/v1/customer/orders` and `GET /api/v1/customer/orders/:orderId` — customer-owned order history/details.
- Seller-scoped order list/detail and fulfilment actions — only for the authenticated Seller's own orders.
- Owner finance/reconciliation endpoints — Owner-only, paginated and audited.

The client should show a server-generated final review before submission: item subtotal, per-Seller shipment/quote status, delivery fee only when quoted, amount due, payment method, and any unavailable line. Disable submission while the request is in flight. Show a durable order/tracking reference only after the server confirms commit.

## Required automated tests

- unauthenticated and non-Customer access rejected; customer A cannot read/update customer B's order.
- inactive/unapproved Seller, inactive product, empty cart, invalid quantity, insufficient stock and unserviceable locality rejected.
- price/stock changes between cart display and checkout are re-read; client price/totals/payment state are ignored.
- concurrent checkouts cannot oversell; transaction failure leaves no partial order, inventory, payment or cart mutation.
- duplicate idempotency key returns one order and one inventory movement only.
- multi-Seller cart produces correctly isolated Seller orders and parcel references.
- CASH remains due until collection confirmation; UPI remains pending until verified reconciliation/callback.
- cancellation/restock, delivery-partner assignment, ledger postings and audit history are state-checked and idempotent.

## Release gates

Do not expose checkout to customers until schema migrations, rollback behavior, all tests, API/client integration, multi-Seller shipment handling, authoritative Purnia locality coverage, payment reconciliation, inventory cancellation policy, Owner/Seller screens, privacy review and physical-device acceptance are complete. Keep the existing catalog/cart read and edit functions available while checkout is disabled.

## Repository implementation audit (2026-12-27)

The current repository was inspected before implementation planning:

- `customer_cart_items` and the Customer cart endpoints exist. Cart reads recalculate current catalog prices and availability; cart writes are Customer-scoped and transactional.
- The current database schema does not yet define parent customer orders, Seller fulfilment orders, order-line snapshots, inventory reservations, or order idempotency records.
- The current API server mounts catalog, cart, parcel booking, and payment routes; it does not mount a Customer checkout or order-history route.
- Parcel booking is a separate operation with its own serviceability and parcel quote workflow. It must not be silently reused as a catalog checkout.
- The `payments` table constrains launch methods to CASH and UPI. The separate `payment_attempts` table currently has a broader legacy method constraint (UPI, CARD, NET_BANKING, WALLET); no checkout should use that table to expose additional methods. A future migration must reconcile this schema with the CASH/UPI-only launch policy before any gateway integration.
- Existing payment/refund records and payout ledger are parcel-linked. Catalog order settlement must not write to these ledgers until explicit order-linked ledger semantics and reconciliation tests exist.

## Safe implementation sequence

1. **Schema and migration foundation:** introduce versioned, restart-safe migrations for parent orders, Seller orders, immutable order lines/address snapshots, idempotency, inventory movement/reservation, and order-linked payment records. Add foreign keys, uniqueness constraints, and integer-paise checks. Do not modify existing parcel payment history.
2. **Read-only order APIs:** add authenticated Customer-owned order list/detail and Seller-owned fulfilment list/detail. Test cross-account and cross-Seller isolation before any write endpoint.
3. **Checkout transaction:** implement server-priced, idempotent checkout with conditional stock reservation and atomic cart clearing. Reject unapproved Sellers, unavailable products, changed stock, and unserviceable delivery addresses. Do not create a parcel until a real parcel quote and pickup/drop serviceability are confirmed.
4. **Payment collection:** persist CASH/UPI as pending. Add audited Owner cash-collection confirmation and UPI reconciliation only after the exact operational workflow is defined. Screenshots and client-supplied paid flags never settle an order.
5. **Fulfilment and accounting:** Seller packing, parcel creation, hub scans, delivery assignment, cancellation/restock, and append-only Seller/company/Delivery Partner ledger entries must each have state-transition and duplicate-action tests.
6. **Mobile integration and release acceptance:** connect Customer, Seller, and Owner screens only after API tests pass; then run all four APK builds and the physical-device checklist. Keep checkout hidden until all release gates are met.

This audit is a planning record, not evidence that checkout or order history is implemented. The current Customer cart remains available while checkout is disabled.

## Repository implementation audit (2026-12-27, follow-up)

The first safe schema foundations have now been committed on the feature branch:

- Migration v1 creates parent catalog orders, Seller fulfilment groups, and immutable order-line snapshots.
- Migration v2 adds database guards for Seller/product ownership and historical order/address/financial snapshot immutability.
- Migration v3 adds order-linked CASH/UPI payment records. New records remain PENDING; a database guard requires an active OWNER identity before a record can be marked PAID. Payment records cannot be deleted and their financial identity cannot be rewritten.
- Migration v4 adds order-line-linked inventory reservations and append-only inventory movement records. Reservations have explicit HELD, RELEASED, and CONSUMED states with guarded one-way transitions. Movement keys are unique to prevent duplicate stock events.
- Automated database tests cover reservation/order-line ownership, duplicate movement rejection, invalid state transitions, and append-only history.
- Customer and Seller order-history read APIs are mounted and have account-isolation tests.

GitHub Actions run [52138291465](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52138291465) completed successfully on 2026-12-27: backend tests and production-container build passed; all four Android Debug/Test APK builds and artifact upload passed.

These are schema and read-API foundations only. No checkout write endpoint, inventory decrement, cancellation/restock action, payment collection, parcel creation, or Seller fulfilment action is enabled. The next implementation stage must add one atomic checkout service and explicit cancellation/fulfilment state machine, with concurrency, rollback, serviceability and duplicate-action tests, before any Customer-facing Place Order control is exposed.

## Repository implementation audit (2026-12-27, inventory v5 and checkout safety)

Migration v5 adds database-level checks that a RESERVED movement must match a HELD reservation and carry the exact negative reserved quantity, and a RELEASED movement must match a RELEASED reservation and carry the exact positive release quantity. It also prevents duplicate RESERVED or RELEASED movements for the same reservation. The four-app Debug/Test workflow passed for the v5 commit.

**Important implementation boundary:** these records currently provide an auditable reservation/movement *schema*, not a functioning stock reservation service. The current implementation does not yet decrement or otherwise reconcile `catalog_products.stock_quantity` when a reservation/movement is written. A checkout endpoint must not treat a reservation row alone as proof that stock has been held. The atomic service must update product stock conditionally in the same transaction, verify affected row counts, and ensure reservation, movement, order and cart updates either all commit or all roll back.

Additional release blockers confirmed by the current code:

- The parcel booking flow has a separate, verified-locality coverage check and a quote-pending workflow. Catalog checkout does not yet have a proven mapping from a Customer delivery address to an active serviceable locality, nor a multi-Seller pickup-to-delivery shipping quote.
- Product prices and stock are available from the catalog, but delivery fees and Seller/company/Delivery Partner settlement rules for catalog orders are not yet configured as a complete server-side pricing contract.
- Seller order history is read-only. No Seller accept/pack/ready-for-handover transition or Owner exception workflow is enabled.
- No catalog checkout write route is mounted. No order-linked parcel, payment collection, payout, cancellation or restock action is enabled.

Therefore, do not expose a Place Order button or represent inventory as reserved until the conditional stock update, verified locality and shipping quote, idempotent checkout, payment-pending semantics, and cancellation/restock rules are implemented and tested together. Keep CASH and UPI QR as the only intended launch methods; neither selection itself marks an order paid.

## Seller fulfilment state machine and action rules (2026-12-27)

The database currently permits these Seller fulfilment labels: `AWAITING_CONFIRMATION`, `ACCEPTED`, `PACKING`, `READY_FOR_PICKUP`, `PARCEL_CREATED`, `COMPLETED`, and `CANCELLED`. The labels alone do not enforce a safe workflow. The future service must enforce the following directed transitions; clients must not submit arbitrary target states.

| Current state | Allowed next state | Required server-side checks |
| --- | --- | --- |
| AWAITING_CONFIRMATION | ACCEPTED | Authenticated, active, Owner-approved Seller owns this fulfilment; parent order is confirmed and payment policy permits processing. |
| AWAITING_CONFIRMATION | CANCELLED | Seller rejection reason required; parent order recalculated; inventory release is atomic and only if a hold actually exists. |
| ACCEPTED | PACKING | Same Seller ownership; order not cancelled/refund-blocked; action audited. |
| PACKING | READY_FOR_PICKUP | All lines still valid; packed quantity equals ordered quantity; parcel category/weight/packaging checks pass; action audited. |
| READY_FOR_PICKUP | PARCEL_CREATED | Only after the parcel service accepts a valid, serviceable pickup/delivery request and returns a real tracking ID; link the parcel exactly once. |
| PARCEL_CREATED | COMPLETED | Only after parcel delivery is confirmed by the parcel workflow; Seller cannot self-assert delivery. |
| Any terminal state | No direct transition | Corrections require a separate Owner-authorized, reasoned and audited exception workflow; never overwrite history. |

Additional invariants for the future implementation:

- A Seller can act only on their own `seller_fulfilment_orders`; Customer address/phone are exposed only to the Seller responsible for those lines and only while needed for fulfilment.
- Multi-Seller orders are independent suborders. Parent status is derived from all suborders and payment/refund state; one Seller completing their package must not mark the entire Customer order fulfilled.
- Repeated requests must be idempotent. Use a client action key and a conditional state update inside one immediate transaction; append an audit event only when the state actually changes.
- Seller rejection/cancellation must not release stock unless the matching reservation is HELD. A release movement and stock increment must be committed together exactly once. No automatic restock after a parcel has been handed to the hub or delivery network.
- Payment status is separate from fulfilment status. CASH is collected only at the configured operational collection point and reconciled by an authorized role; UPI is marked PAID only after verified transaction evidence/reconciliation. Choosing CASH or UPI never marks payment as received.
- Seller transitions must not create or alter a parcel directly in SQLite. The parcel booking/quote/assignment workflow remains authoritative for tracking, serviceability, pickup, delivery, and delivery-partner assignment.
- Owner overrides require an explicit reason, actor identity, before/after values, timestamp, and audit record. No silent edits to historic order items, financial snapshots, or movement records.

These are implementation requirements, not active API capabilities. The current Seller order endpoints remain read-only until transition, stock, parcel-linking, and concurrency tests are implemented.

## Repository implementation audit (2026-12-27, serviceability and catalogue compatibility)

A further source review of `catalogRoutes.js`, `bookingRoutes.js`, `cartRoutes.js`, `catalogOrderRoutes.js`, and the database schema confirms these additional integration constraints:

- Seller catalogue product categories currently include clothing, footwear, home living, books, toys, and OTHER, while the parcel booking API accepts only eight non-perishable parcel categories. A catalog checkout must not assume every catalog category is eligible for dispatch. Before launch, define an explicit, tested mapping from allowed catalog categories to parcel categories; reject unsupported or unmapped items rather than silently assigning a generic parcel category.
- Parcel booking requires an exact active locality tuple (locality, block, post office, PIN) for both pickup and delivery. A PIN-format check or broad block selection is not sufficient.
- Seller-originated parcel booking additionally requires the Seller's exact Owner-approved pickup address and service area. A multi-Seller cart therefore cannot be converted into one parcel or use the Customer's address as every Seller's pickup point.
- The existing parcel booking endpoint creates a `QUOTE_PENDING` parcel with zero quoted amount and explicitly awaits Owner price confirmation. It does not provide a completed catalog shipping quote. Checkout must not present zero delivery fee or treat the parcel request as a confirmed shipment.
- Cart APIs enforce current product/Seller availability and quantity against current stock when cart lines are changed, but cart contents can become stale afterward. Checkout must repeat all checks under its own immediate transaction and conditionally decrement product stock before writing reservation/movement records.
- The existing catalog order detail API exposes delivery contact/address details to the Seller responsible for that Seller suborder. Any future fulfilment action must keep this Seller scoping and must not widen address visibility to other Sellers.

**Next safe engineering gate:** build a read-only checkout preflight contract that reports product/Seller eligibility, stock changes, required delivery locality fields, Seller pickup readiness, category mapping, and whether a real shipment quote exists. It must not create orders, reserve/decrement stock, clear carts, mark payments paid, or create parcels. Only after this preflight and the missing pricing/coverage policy are verified should the atomic checkout write service be implemented.

## Read-only checkout preflight implementation (2026-12-27)

A Customer-only `POST /api/v1/customer/checkout/preflight` endpoint is now implemented in `backend/src/routes/cartRoutes.js`. It validates the submitted destination against one exact ACTIVE verified locality tuple, re-reads the current cart/product/Seller/stock values, reports parcel-category compatibility, and identifies Seller pickup verification and shipping-quote blockers. The response is explicitly marked `preflightOnly: true` and `canPlaceOrder: false`; delivery fee and total remain null when no real quote exists.

The endpoint is intentionally non-mutating: it does not create an order, payment, parcel, inventory reservation or movement; it does not decrement stock or clear cart lines. The new `backend/test/checkoutPreflight.test.js` checks verified and unverified destinations, unsupported catalog categories, authentication/role validation, and that cart quantities, product stock, orders and reservation counts remain unchanged.

This is a readiness diagnostic, not checkout. Exact Seller pickup locality records and per-Seller shipping quotes are still missing; do not enable Place Order based on this endpoint. CI for the implementation commit must pass before considering the endpoint verified.

## Seller pickup locality verification gate (2026-12-27)

The next implementation step before any writable catalog checkout is a structured, Owner-reviewed Seller pickup location. The current Seller profile stores only free-text `pickup_address` and `service_area`; this is not sufficient to prove that a parcel can be collected from a specific active locality.

### Required data and workflow

- Add a separate Seller pickup-location record linked by foreign key to the exact `serviceable_localities.id` tuple (locality, block, post office, PIN). Do not infer or match by PIN alone, block name alone, or free-text address.
- Keep the street/building/shop address as a separate required address snapshot. The selected locality record supplies the verified locality/block/post-office/PIN tuple.
- New and legacy free-text Seller pickup addresses remain `PENDING` until the Seller explicitly selects an exact active locality and an Owner approves the address. Never auto-approve legacy profiles.
- A Seller may submit or edit their proposed pickup location, but cannot approve it. Any material address/locality change invalidates prior approval and pauses Seller catalog purchasing until Owner review is complete.
- Owner review must show the complete proposed address and exact locality tuple, allow APPROVED/REJECTED/SUSPENDED with a reason, and write an audit event with actor, Seller, old/new locality IDs, status, reason and timestamp.
- Approval must fail closed if the linked serviceable locality is no longer ACTIVE. Pausing a locality must make the Seller pickup ineligible for new checkout preflight even if the Seller approval flag remains APPROVED.
- Customer checkout preflight must return a per-Seller blocker unless every cart Seller has an active approved pickup-location record. It must not expose another Seller's pickup details to the Customer.
- Seller order fulfillment must snapshot the approved pickup address and locality tuple at order creation; later profile edits must not rewrite historic order addresses.

### API and test acceptance criteria

- Seller-only read and submit endpoints; Owner-only pending-review list and decision endpoint. Enforce role checks server-side.
- Validate exact locality ID and confirm it is ACTIVE at submission and again at approval. Reject stale, paused, nonexistent, or mismatched locality data.
- Make submit/approval operations transactional and idempotent where practical; audit all state changes.
- Tests must cover Seller cannot approve, Customer cannot read private pickup data, Owner can approve/reject with reason, stale locality cannot be approved, locality pause blocks preflight, address edits revoke approval, legacy free-text-only Seller blocks checkout, and one Seller cannot alter another Seller's pickup record.
- Keep checkout preflight read-only until these checks and a real per-Seller delivery quote are complete. No stock reservation/decrement, order creation, payment capture, parcel creation, or payout is enabled by this gate.

This gate is a prerequisite, not a declaration that the Seller pickup workflow is already implemented.

## Seller pickup locality implementation audit (2026-12-28)

- SQLite migration v6 adds `seller_pickup_locations`, linked to a Seller and an active `serviceable_localities` record. Legacy free-text Seller pickup addresses are not auto-approved.
- Seller-only `POST /api/v1/seller/pickup-location` submits a pending structured location. Owner-only list and review endpoints allow an explicit APPROVED or REJECTED decision with a required note.
- The current pickup record is unique per Seller. A replacement supersedes the prior current record and must be reviewed again. Submitted identity/address fields and history are protected against rewrite/deletion.
- Submission and Owner decisions are audit logged. Approval is rejected if the linked locality is inactive.
- Customer checkout preflight now recognizes a pickup only when the current record is Owner-approved and its linked locality remains active. A regression test checks both approved and rejected states.
- This is still not an order checkout implementation: preflight is read-only, delivery quote remains unavailable, `canPlaceOrder` remains false, and no stock, cart, payment, order or parcel is changed.
- CI run `52143903735` passed backend tests and all four Android Debug/Test builds for the initial pickup workflow commit. The follow-up regression-test and documentation commits are awaiting their own CI run; do not mark those latest commits verified until that run succeeds.


## Seller fulfilment transition implementation (2026-12-28)

- SQLite migration v7 adds an append-only `seller_fulfilment_events` ledger with per-Seller-order idempotency keys, before/after states, required notes, actor identity and timestamp. Database guards prevent event rewrite/deletion and reject Seller/order ownership mismatches.
- Seller-only `PATCH /api/v1/seller/orders/:orderId/fulfilment` now supports only `AWAITING_CONFIRMATION -> ACCEPTED/CANCELLED`, `ACCEPTED -> PACKING`, and `PACKING -> READY_FOR_PICKUP`.
- Each action requires an expected current status, an idempotency key and a reason note. State changes, event insert and general audit log are committed in one immediate transaction. Duplicate identical requests replay safely; stale state and key reuse with different content are rejected.
- The READY_FOR_PICKUP transition requires the Seller's current Owner-approved pickup location and an active serviceable locality, plus at least one verified order item line. It does not create a parcel or tracking ID.
- Seller cannot modify another Seller's suborder; Customer and other roles are denied. No terminal-state override, parcel creation, Delivery Partner assignment, stock decrement/restock, payment receipt, or payout is exposed by this endpoint.
- This is a controlled fulfilment foundation, not an end-to-end checkout or delivery release. Keep Place Order disabled until real shipping quotes, atomic stock reservation/decrement/release, cancellation/restock, parcel workflow integration, and payment reconciliation are complete and verified by tests.
