# NAJAKAT EXPRESS Musical IVR and Service Readiness

## Approved musical identity
- Use the approved Grand Musical Intro with flute, shehnai, piano and orchestra.
- Two female singers only: Voice 1 sweet/royal/melodious; Voice 2 deep/powerful/melodious.
- All welcome lines, service descriptions, keypad instructions and ending are sung in tune. No male voice and no plain spoken narration.
- Keep the approved lyrics unchanged unless the Owner explicitly requests a revision.

## Telephone menu mapping
| Key | Caller intent | Readiness rule |
|---|---|---|
| 1 | Customer service | Route to customer help/booking support when the channel is configured and tested. |
| 2 | Shopkeeper/Seller service | Route to seller onboarding and booking support. Seller activation remains Owner-approved. |
| 3 | Delivery Partner | Route to delivery-partner support and order information. |
| 4 | Booking and parcel | Route to parcel booking/tracking support. |
| 5 | Help and complaints | Route to support-case intake/escalation. |
| 6 | Auto and four-wheeler service | Announce as a planned service option; do not accept live vehicle bookings until the vehicle module, driver onboarding, availability, fare calculation, safety checks and support process are operational and approved. |

## Launch boundaries
- Current launch focus remains non-perishable parcel delivery.
- Auto, car and other four-wheeler rides/transport must not be advertised as currently bookable until the complete service is ready.
- A sung IVR recording alone does not create a working telephone menu. A cloud telephony/IVR provider, uploaded audio, keypad routing, fallback handling and end-to-end call tests are required.
- Do not activate paid telephony, paid voice generation, SMS/OTP or other recurring services without explicit Owner approval of provider and cost.
- Keep a clear fallback path for callers when a menu route is unavailable; never leave a caller in a dead end.

## Acceptance checklist before enabling the live IVR
- [ ] Final two-female-voice recording reviewed by Owner.
- [ ] Audio is clear on ordinary mobile calls and all keypad numbers are understandable.
- [ ] Keys 1–6 route to the correct destination.
- [ ] Invalid input, no input, busy destination and disconnected-call cases have tested fallbacks.
- [ ] Customer, Seller, Delivery Partner and support routes respect role permissions.
- [ ] Key 6 remains unavailable for live vehicle booking until the vehicle service readiness gate is signed off.
- [ ] Provider pricing, monthly minimums and call charges are reviewed and approved before activation.
- [ ] End-to-end test calls completed before public advertising.

This document records an implementation specification only. It does not claim that a telephone IVR provider, recorded vocal track, vehicle booking service or live call routing is configured.
