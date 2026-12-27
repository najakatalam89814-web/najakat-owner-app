# Contextual video help and identity-verification guidance

Status: product specification only. This document does not claim that video assets, a player, Aadhaar verification, or a KYC provider are implemented.

## Product goal

Every NAJAKAT EXPRESS app should explain the task the person is currently doing. Help must be available at the point of need, not only in a separate FAQ.

## App audiences and initial lesson catalogue

- Customer: create an account; book a non-perishable parcel; enter pickup and delivery addresses; pack and label a parcel; understand quote and weight; choose CASH or UPI QR; track a parcel; report a problem.
- Seller: request seller activation; submit business and pickup details; add/edit products; understand stock and price; receive and prepare a parcel; hand over parcels at the hub; view settlement information.
- Delivery Partner: apply and complete KYC; understand assigned work; collect and scan a parcel; follow hub hand-off; update delivery progress; capture proof of delivery; report failed delivery; understand cash handling and settlement.
- Owner: approve sellers and delivery partners; configure service areas and rates; assign delivery partners; process hub scans and exceptions; reconcile CASH/UPI collections; review refunds, payouts, audit history and support cases.

## Contextual experience

1. Put a clearly labelled “वीडियो देखकर सीखें / ویڈیو دیکھ کر سیکھیں” help entry beside relevant screens, fields and actions.
2. Open the exact lesson for the current task. Also provide search/browse help by role and topic.
3. Never autoplay. The user starts playback and can pause, resume, replay, change captions and close the player.
4. Provide Hindi and Urdu narration/captions, with a transcript and clear step-by-step text alternative.
5. Offer low-data playback and show approximate data usage before streaming where the provider supports it. Remember the user's chosen language and playback quality locally only if privacy review approves.
6. Videos must not block task completion. Provide a text alternative for users with slow internet, hearing or visual accessibility needs.
7. Keep help content role-scoped. A Customer must not see Owner-only operational procedures or sensitive internal workflows.

## Content catalogue and publishing

Each lesson record should include: stable lesson ID, role, task/screen key, title, language, duration, poster, hosted video URL, captions/transcript, low-data variant URL if available, version, publication state, last-reviewed date and content owner.

Only approved, reviewed content may be published. Owner/admin content publishing should be audited; simply watching a video must not require Owner approval. Never commit fake/example video URLs as if they were real. Until approved assets are hosted, show the text help fallback and a clear “वीडियो जल्द उपलब्ध होगा” state.

## Aadhaar and KYC safety

- A tutorial may demonstrate the official user-facing process, but it must never ask a person to send an Aadhaar OTP, share biometrics with staff, or disclose credentials in chat or to NAJAKAT EXPRESS support.
- Do not build an unofficial Aadhaar scanner or collect Aadhaar numbers, full Aadhaar images, OTPs or biometric data merely for convenience.
- Before any Aadhaar flow is activated, obtain legal/privacy review and use an appropriate UIDAI-permitted verification route: a compliant offline verification mechanism (such as a valid digitally signed offline e-KYC document or supported secure QR/credential flow with consent), or an authorized AUA/KUA/ASA/sub-AUA provider route for online authentication.
- Follow purpose limitation, explicit consent, data minimization, secure handling, retention/deletion and applicable UIDAI restrictions. Do not retain authentication data or Aadhaar details beyond what the applicable rules permit.
- Aadhaar should not be demanded for ordinary Customer parcel booking unless a documented lawful necessity exists. Offer proportionate alternative KYC methods where permitted.
- Keep verification status separate from tutorial completion. Watching a video is never proof of identity.

## Privacy, security and reliability

- Use HTTPS-hosted assets from an approved provider; validate allowed hosts and content types.
- Do not put personal documents, phone numbers, parcel addresses, tokens or KYC data in video URLs, analytics events, captions or logs.
- Analytics should be minimal and aggregate (lesson opened/completed, language, app version); do not record screen contents or sensitive field values.
- Provide content versioning and a review/expiry process so outdated screenshots or policy guidance can be withdrawn.
- Test playback on low-end Android devices, slow/unstable networks, interrupted streams, screen readers, captions and all four app roles.

## Delivery phases and release gates

1. Inventory current screens and map each user task to a lesson ID.
2. Write and review scripts in Hindi and Urdu; have operational and compliance reviewers approve them.
3. Record/create genuine demonstrations using test data only; host approved assets and captions.
4. Implement a shared Android help component and role-scoped catalogue with text fallback.
5. Add Owner/admin content publishing and audit controls only after access-control tests.
6. Test links, permissions, offline/low-data fallback, accessibility, privacy and playback on physical devices.
7. Release video help independently from Aadhaar verification. Aadhaar integration remains disabled until provider authorization, legal review, consent UX, security tests and explicit Owner approval are complete.

## Acceptance criteria

- Every listed task has a mapped help entry or an explicitly documented “not yet available” state.
- No lesson autoplays; play, pause, replay, captions and transcript work.
- Hindi and Urdu text/caption paths are available; video absence never blocks the task.
- Role access is enforced server-side where content is restricted.
- No test, demo or production screen asks users to share OTPs or biometrics with NAJAKAT EXPRESS.
- KYC completion is determined only by the approved verification workflow, never by watching a tutorial.
- No production Aadhaar integration, paid video hosting, paid AI, SMS or other paid service is enabled without explicit approval.
