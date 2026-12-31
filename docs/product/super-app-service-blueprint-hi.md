# NAJAKAT EXPRESS — Super App Service Blueprint

**Status:** Product direction / planning baseline (not a claim that every service is implemented or launch-approved).  
**Last updated:** 2027-01-01

## 1. Product direction

NAJAKAT EXPRESS will use one brand and four role-based Android apps. The Customer app is the single customer entry point for all supported services. Do not create a separate customer app for each service.

## 2. Four-app structure

| App | Display name | Primary users | Responsibilities |
|---|---|---|---|
| Owner | NAJAKAT EXPRESS OWNER | Business owner | Company-wide control, approvals, tariffs, service areas, finance, disputes, compliance, audit and AI Manager |
| Customer | NAJAKAT EXPRESS | Customers | Shopping, food, parcel, passenger rides, goods transport, tracking, support and payment |
| Seller | NAJAKAT EXPRESS SELLER | Shops and restaurants | Seller onboarding, documents, catalog/menu, price, stock, orders, preparation and settlement records |
| Partner | NAJAKAT EXPRESS PARTNER | Delivery partners and drivers | Availability, assigned jobs, navigation, pickup/drop proof, trip/delivery status, earnings and safety support |

Keep the existing four application IDs unless a reviewed technical migration is specifically required.

## 3. Customer app service catalogue

The Customer home screen should provide clear service tiles:
- **Shopping:** groceries, fruits, vegetables, household products, clothing, footwear, electronics, stationery, hardware and other lawful categories.
- **Food delivery:** restaurant discovery, menu, item details, cart, order status and delivery tracking.
- **Parcel:** send/receive, pickup/drop addresses, parcel details, price quote, tracking and proof of delivery.
- **Bike ride:** pickup/drop, fare estimate, driver and vehicle details, trip tracking and safety support.
- **Auto ride:** pickup/drop, fare estimate, driver/vehicle details, trip tracking and safety support.
- **Car/Taxi:** pickup/drop, vehicle class, fare estimate, driver/vehicle details and trip tracking.
- **Goods transport:** suitable vehicle selection, goods description, quote, pickup/drop, tracking and delivery proof.

Shared customer features: search, category filters, cart where relevant, order/ride history, saved addresses, notifications, CASH/UPI QR payment options (only after the relevant payment flow is verified), help/complaints, ratings, profile and contextual how-to videos.

## 4. Shared operational rules

- One account can access only its authorized role and data.
- Seller and Partner accounts remain pending until Owner approval and required checks are complete.
- Service-area availability must be based on verified locality coverage, not PIN format alone.
- Show a fare/price estimate and material conditions before customer confirmation.
- Record status changes, timestamps, responsible account and proof where appropriate.
- Protect phone numbers, addresses, identity documents and location data; collect only what is necessary.
- Provide cancellation, refund, grievance and safety escalation paths.
- No service should appear as bookable in a location until supply, operational coverage and legal gates are met.

## 5. AI-first operations — with human accountability

AI may handle routine FAQs, guided onboarding, order status, task recommendations, reminders, basic triage, reports and anomaly alerts. AI must not be represented as physically completing pickup, cooking, driving, inspecting goods or responding physically to emergencies.

Require Owner approval or an authorized human decision for high-impact actions, including seller/partner activation, tariff changes, refunds/payment disputes, account suspension, legal matters and safety incidents. Keep audit logs. Do not activate paid AI providers, messaging, OTP or other paid services without explicit Owner approval and a spending cap.

## 6. Compliance and launch gates by service

| Service | Minimum gate before enabling |
|---|---|
| Shopping | Seller identity/business checks, category restrictions, accurate listing/price, invoices/tax review, consumer and e-commerce terms |
| Food | Applicable FSSAI registration/licence for food businesses, hygiene/handling responsibilities, restaurant verification and food complaint process |
| Parcel | Restricted/prohibited goods policy, package declaration, weight/dimension and delivery proof, courier/transport responsibility review |
| Bike/Auto/Car rides | Written review of current Bihar transport/aggregator requirements, permits/licences, vehicle fitness/insurance, driver verification, safety and emergency process |
| Goods transport | Vehicle class and permit/fitness/insurance checks as applicable, goods restrictions, load and liability terms, delivery proof |

A legal checklist is a planning aid, not a substitute for confirmation from the relevant Bihar authority and qualified Indian legal/tax professionals. Do not infer that one registration authorizes every service.

## 7. Contextual training videos

Each app should include a visible **Help / Watch video** entry on relevant screens:
- Customer: signup, shopping, food, rides, parcel, transport, payment, cancellation and complaints.
- Seller: onboarding, required documents, listing/menu, stock, order preparation, cancellation and settlement.
- Partner: document submission, availability, accepting jobs, pickup/drop, navigation, proof, safety and earnings.
- Owner: approvals, service-area setup, tariffs, finance, complaints, compliance, audit and AI controls.

Videos should use simple Hindi first, with Urdu support where available, captions, chapters and a written checklist. Display the applicable policy/version and review date. Videos explain a process; they do not replace required consent, document verification or legal compliance.

## 8. Phased delivery

1. **Foundation and limited pilot:** verify existing parcel flows, role access, service-area mapping, Owner controls, support, payment records and real-device tests.
2. **Shopping:** complete seller catalog, stock, cart, checkout, order lifecycle and settlement records.
3. **Food:** add restaurant/menu/order/preparation flow after food-business checks.
4. **Passenger rides:** build bike/auto/car trip lifecycle and safety controls only after transport-law review and partner/vehicle supply checks.
5. **Goods transport:** add vehicle matching, load details, quotes, trip tracking and proof of delivery.
6. **AI expansion:** add AI workflows incrementally after access control, audit, privacy, quality and spending controls are tested.

Do not promise a launch date from this blueprint. Each phase needs implementation, automated tests, physical-device acceptance, operational supply and legal sign-off.

## 9. Acceptance principle

A feature is not “complete” merely because a menu tile or screen exists. It is complete only when the end-to-end customer, seller/partner and Owner workflows work against the backend, permissions and failure cases are tested, costs are understood, and required legal/operational gates are satisfied.
