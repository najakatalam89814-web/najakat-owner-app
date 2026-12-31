# NAJAKAT EXPRESS — AI-first inbound company calls

## Required caller experience

Every inbound call to the approved company contact number 8095915180 must be answered by the NAJAKAT EXPRESS voice AI first. This applies to every caller, including customers, sellers, delivery partners, parcel-booking callers, people seeking help or making complaints, and callers asking about future vehicle services.

The caller must not hear another caller's private or service-specific recording. After the greeting, the AI asks what the caller needs, understands a spoken answer, and routes the conversation to the matching service flow. Keypad input may be offered as a fallback for callers who prefer it.

## Service flows

1. Customer service: account, booking status, delivery status, and general customer questions.
2. Seller service: seller registration, pickup, parcel handover, and seller account questions. Seller activation remains subject to Owner approval.
3. Delivery partner service: onboarding, assigned parcels, pickup/drop status, and earnings questions.
4. Booking and parcel: new parcel booking guidance, prohibited-item screening, tracking, and service-area checks. Launch scope remains parcel delivery only.
5. Help and complaint: capture the issue, create or locate a support case, provide its reference, and escalate unresolved cases.
6. Auto/four-wheeler: explain that passenger/vehicle booking is not currently live; do not accept a booking or promise availability.

## Safety, privacy, and escalation

- AI must not disclose one caller's account, parcel, payment, or complaint information to another caller.
- Verify the caller and authorization before reading or changing account-specific information.
- Do not ask callers to disclose UPI PIN, OTP used for login, passwords, or full payment credentials.
- Never treat 8095915180 as a UPI ID or payment address.
- Escalate payment disputes, refund decisions, safety incidents, threats, legal requests, identity uncertainty, and unresolved complaints to the Owner or designated human reviewer.
- AI may explain policies and collect facts, but must not approve refunds, change pricing, activate sellers, or make other Owner-controlled decisions.
- Record call time, caller-provided category, case reference, escalation reason, and outcome with access controls and retention limits. Do not retain full audio/transcripts unless a lawful, disclosed, approved retention policy is in place.
- Provide a clear fallback if speech recognition, AI, network, or backend services fail; never silently disconnect callers.

## Telephony and release dependencies

This document defines the intended behavior; it does not make the number an active AI helpline. Before live calls can be answered, the company must:
1. Select and provision a compliant inbound telephony/IVR provider and verify ownership/control of 8095915180.
2. Configure call forwarding or number hosting, inbound webhook, call recording disclosure (if recording is enabled), and service-specific routing.
3. Connect an approved voice-AI provider and backend with secure credentials stored only as deployment secrets.
4. Configure Hindi-first speech with an option to switch language, interruption handling, DTMF fallback, rate limits, and human escalation destination.
5. Test all six flows, caller isolation, outages, escalation, and call charges using controlled test calls.
6. Obtain Owner approval for provider, privacy/recording policy, and monthly spend before enabling production traffic.

No telephony provider, AI voice credentials, call forwarding, or production call routing is assumed to be configured by this specification. Until those dependencies are provisioned and tested, callers may continue to reach the existing phone service outside this app change.
