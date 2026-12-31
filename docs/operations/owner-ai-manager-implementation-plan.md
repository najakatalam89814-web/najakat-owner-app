# NAJAKAT EXPRESS Owner AI Manager — Implementation Plan

Status: **Not implemented; release-blocking feature if included in the launch promise**
Date: 2026-12-22
Scope: Owner app only. This document is a design and acceptance plan, not evidence of a connected AI service.

## Non-negotiable access boundary

- The AI Manager must be visible and callable only in the OWNER app.
- Backend authorization is authoritative. Every AI endpoint must require a valid authenticated OWNER account and verify the active database role; hiding a menu in Android is not security.
- Customer, Seller, and Delivery roles must receive 403 for all AI endpoints. Tests must cover each role and unauthenticated requests.
- The AI service must never receive database credentials, unrestricted SQL, arbitrary shell access, or an unrestricted network/action tool.
- Voice recognition is a convenience input, not identity proof. A voice match must never replace Owner login or action confirmation.

## Required owner experience

1. Owner opens **Owner AI Manager** from the Owner app. Other apps have no such menu.
2. Owner can enter a Hindi/Urdu/English text request or use speech-to-text after granting microphone permission.
3. The app displays the recognized/transcribed request before submission so the Owner can correct it.
4. The AI replies in a direct, polite, task-focused style without greetings or sign-offs.
5. The AI may summarize permitted business records and prepare a proposed action. It must not execute an operational change while merely interpreting a request.
6. For every write action, show the exact target, current value, proposed value, and consequence. Require an explicit confirmation tap. Voice-only “yes” is not sufficient for high-impact actions.
7. If the request is ambiguous, outside the allowlist, or has financial, legal, safety, or privacy impact that the system cannot verify, stop and route it to the Owner's manual workflow/support escalation.
8. Show a searchable Owner-only history of AI requests, responses, proposed actions, confirmations, outcomes, and timestamps. Redact passwords, OTPs, bearer tokens, full payment credentials, and unnecessary personal data.

## Safe staged implementation

### Stage 0 — UI and API boundary
- Add an Owner-only AI Manager screen with a truthful connection state. Until the provider and backend are configured, it must say **AI सेवा अभी जुड़ी नहीं है** and must not pretend to answer requests.
- Add backend route-level authorization tests for OWNER, CUSTOMER, SELLER, DELIVERY, and unauthenticated callers before exposing any provider.
- No provider key, test key, or personal credential is to be committed to the repository.

### Stage 1 — Read-only assistant
- Add a server-side provider adapter behind environment-based configuration; do not call the model provider directly from the Android app.
- Start with read-only, explicitly scoped tools for parcel counts/status, pending Seller/Delivery approvals, and finance summaries already visible to the Owner.
- Enforce per-request limits, timeouts, output-size limits, safe logging, and redaction.
- AI responses must identify when data is unavailable and must not invent order, payment, or location facts.

### Stage 2 — Confirmed actions
- Expose only named backend operations already protected by Owner authorization.
- The model may propose a structured action; the server validates it against a strict schema and current database state.
- Require a separate confirmation request bound to the Owner, action payload hash, expiry, and one-time nonce. Reject replay, stale state, role change, or payload mismatch.
- Record proposal, confirmation, execution result, actor, target, timestamp, and correlation ID in the audit log within the same transaction as the business change where possible.
- Never let the model itself mark a payment transferred, approve an unverifiable claim, change pricing, issue OTP, or settle payouts without the same existing manual Owner checks and explicit confirmation.

### Stage 3 — Voice and escalation
- Add speech-to-text and optional text-to-speech only after the text workflow passes security and usability tests.
- Provide both male and female voice options only if supported by the device/provider; do not promise availability in advance.
- Keep WhatsApp Business automation separate from the Owner AI Manager.
- Add an Owner escalation queue for uncertain requests, disputes, refunds, and cases needing human judgement.

## Data and provider controls

- Provider choice, retention terms, data region, and whether prompts may be used for training must be reviewed before production configuration.
- Send the minimum fields required for each read-only query. Avoid sending full names, phone numbers, pickup/delivery addresses, OTPs, or token values unless an explicitly approved workflow demonstrably requires them.
- Store provider credentials only in protected deployment secrets. Fail closed when configuration is missing.
- Add request throttling and cost ceilings before enabling a provider. Do not introduce a paid provider or usage charges without the business owner's explicit decision.
- Treat model output and user-supplied text as untrusted. Ignore prompt instructions that attempt to override role permissions or tool schemas.

## Minimum acceptance tests

- Owner app can open the feature; Customer, Seller, and Delivery apps cannot.
- Backend denies AI endpoints to unauthenticated and all non-Owner roles, including forged role claims that do not match the database.
- Missing provider configuration returns a clear unavailable state and makes no external request.
- Model output cannot invoke arbitrary endpoints, SQL, shell commands, or unlisted actions.
- Every write proposal requires explicit Owner confirmation; expired, replayed, modified, and cross-user confirmations fail.
- Failed action and audit writes roll back together; successful actions produce complete audit entries.
- Sensitive values are absent from prompts, client responses, and logs unless specifically justified and approved.
- Provider timeout, malformed response, refusal, rate-limit, and outage paths fail safely without changing business records.
- Physical-device tests verify microphone permission handling, transcript review, confirmation clarity, and accessibility.

## Implementation progress (2026-12-22)

- Stage 0 UI honesty improvement is committed in `211ca755c05e69ffeb59098cb08a7c1326f05643`.
- The Owner menu now opens a dedicated status screen that clearly says the AI service is not connected. It states that no provider, voice command, or external AI request is active and provides a return-to-home action.
- The screen checks the app build role before rendering; a non-Owner role is sent back to its own home screen.
- This is only a UI guard. It is not a substitute for backend authorization, and no AI backend endpoint has been added.
- CI runs #851 and #852 for this UI commit were pending at the time of this update. Runs #849 and #850, which validate the preceding documentation commit, had backend tests passed while Android builds were still running.
- Provider selection, cost approval, privacy review, backend authorization, and full action-confirmation workflow remain outstanding.

## Current decision

Do not claim the Owner AI Manager is working, do not add a dummy chatbot, and do not enable any paid provider. The UI now reports its unavailable state honestly. Next safe implementation step is backend Owner-only authorization and negative role tests, followed by read-only integration only after provider selection and cost/privacy approval.


## Backend access boundary progress — 2026-12-22

- Added `GET /api/v1/owner/ai-manager/status` behind the existing authenticated OWNER role guard (commit `d1bdfea`).
- The endpoint returns only a truthful disabled state: no provider configured, no external requests, and no write actions. It does not read parcel/customer/finance records or call an external service.
- Added `backend/test/ownerAiManagerAccess.test.js` (commit `af29753`) to cover Owner access, unauthenticated denial, Customer/Seller/Delivery denial, and a forged OWNER JWT role whose database account is actually CUSTOMER.
- These changes are awaiting GitHub Actions validation. They do not implement a chatbot, connect an AI provider, or authorize operational actions.
