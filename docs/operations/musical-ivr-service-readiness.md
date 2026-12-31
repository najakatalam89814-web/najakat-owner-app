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


## Approved lyric master

The following text is the Owner-approved lyric master for the recording brief. Preserve the wording and sequence; production may adjust musical tempo, pauses and orchestration without changing the words.

### Grand Musical Intro
Flute, shehnai, piano and orchestra.

### Female Voice 1 – Sweet, Royal and Melodious
आइए… आइए… आपका स्वागत है, NAJAKAT EXPRESS में, खुशियों और भरोसे के, इस प्यारे से सफ़र में।

### Female Voice 2 – Deep, Powerful and Melodious
आपका हर सामान, हमारी ज़िम्मेदारी, समय पर सेवा देना, हमारी है तैयारी।

### Female Voice 1 – Sweet Singing
पार्सल हो या कोई सामान, हम पहुँचाएँ हर अरमान। ऑटो हो या कार की सवारी, हर सफ़र की होगी तैयारी।

### Female Voice 2 – Powerful Singing
तेज़ सेवा, सुरक्षित साथ, भरोसा रखिए हमारे हाथ। फोर व्हीलर हो या ऑटो का काम, NAJAKAT EXPRESS है आपका नाम!

### Both Female Voices – Grand Chorus
NAJAKAT EXPRESS… आपका अपना विश्वास! NAJAKAT EXPRESS… हर मंज़िल, हर बार आपके पास!

### Female Voice 1 – Musical IVR
ग्राहक सेवा के लिए, एक दबाएँ…

### Female Voice 2 – Musical IVR
दुकानदार सेवा के लिए, दो दबाएँ…

### Female Voice 1 – Musical IVR
डिलीवरी पार्टनर के लिए, तीन दबाएँ…

### Female Voice 2 – Musical IVR
बुकिंग और पार्सल के लिए, चार दबाएँ…

### Female Voice 1 – Musical IVR
सहायता और शिकायत के लिए, पाँच दबाएँ…

### Female Voice 2 – Musical IVR
ऑटो और फोर व्हीलर सेवा के लिए, छह दबाएँ…

### Both Female Voices – Grand Musical Ending
NAJAKAT EXPRESS… हर दिल का विश्वास! पार्सल हो या गाड़ी, हमेशा आपके साथ! आपके साथ… हर पल… हर बार… हर बार!

## Recording and routing production notes
- Record Voice 1 and Voice 2 as distinct female performances; use a duet/chorus layer only where marked.
- Keep the keypad digit word prominent and leave a short pause after each instruction so callers can press the key.
- Produce a clean master plus a telephone-optimized version; check intelligibility on a basic mobile speaker and over a real test call.
- The recorded line for key 6 is a menu announcement only. Until vehicle service is operational, route key 6 to a clear planned-service/unavailable message or support contact, never to a live booking flow.
- Keep the music bed under speech/lyrics and duck it during each keypad instruction so every word remains clear.
- Store the final reviewed audio master, telephone mix, recording date, version and Owner approval record before enabling production routing.
