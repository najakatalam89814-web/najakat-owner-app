# NAJAKAT EXPRESS — Company Contact Policy

## Approved public contact number

Use **8095915180** as the single approved NAJAKAT EXPRESS company contact number wherever a company phone or WhatsApp contact is required, including:

- Owner, Customer, Seller, and Delivery app contact/help screens
- Company helpline and support information
- Booking, parcel, seller, and delivery-partner assistance
- Complaint and escalation contact details
- Website, public business information, and WhatsApp Business contact

## Payment safety

- This number is a contact number only.
- Never present 8095915180 as a UPI ID, payment address, or bank/payment destination.
- Do not infer or generate a UPI ID from this phone number.
- Payment instructions must use only the separately verified payment configuration.

## Implementation and release note

This document records the Owner-approved contact policy. It does not by itself update app screens, configure WhatsApp Business, provision a telephone/IVR service, or activate a live helpline. The Android apps now use the shared `NajakatCompanyContact` constants for the Help & Support screen in the common app activity, so the same approved phone and WhatsApp destinations are used by the Owner, Customer, Seller, and Delivery app flavors. This is a code-level implementation; it still requires install/device testing in all four app flavors before release. Website/API contact surfaces and live telephony routing must be checked/configured separately.
