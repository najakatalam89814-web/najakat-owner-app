# NAJAKAT EXPRESS Owner AI Manager — implementation specification

Status: guarded foundation only; provider integration and AI conversations are disabled.

## Product boundary
- AI Manager is an Owner-only capability inside the OWNER app.
- It must not be rendered, exposed, or invoked from CUSTOMER, SELLER, or DELIVERY apps or their API roles.
- Keep it separate from customer/shopkeeper WhatsApp automation and any public helpline assistant.
- Owner interaction is planned for both typed and spoken Hindi/Urdu input, with written and spoken responses.
- Provide selectable male and female speech voices where the chosen speech provider and device support them; disclose that voice availability and language quality depend on the device/provider.
- Voice input must be opt-in through Android microphone permission at runtime. Do not listen in the background or retain raw voice recordings by default.
- Voice output must include a text transcript/visible answer so important information is not audio-only. Provide stop/replay controls and a clear listening state.
- Voice identity is never authentication: every sensitive action still requires the normal Owner login/session and explicit confirmation. High-risk actions also require an on-screen confirmation.
- Before activation, separately approve microphone permission, provider/data-processing terms, API spending limit, and any optional voice/telephony service. No permission or paid service is enabled merely because the UI is prepared.

## Current verified implementation
- `GET /api/v1/owner/ai-manager/status` is protected by authentication and Owner-role authorization.
- Status truthfully reports `available: false`, `providerConfigured: false`, `mode: DISABLED`, `externalRequestsEnabled: false`, and `writeActionsEnabled: false`.
- `backend/src/services/aiManagerService.js` classifies proposed actions and records decisions; it does not execute business actions.
- `AI_MANAGER_POLICY` separates routine actions eligible for future rule validation, actions requiring Owner approval, and actions never autonomous.
- Existing tests cover Owner access, denial for unauthenticated/Customer/Seller/Delivery callers, and rejection of a forged Owner role for a Customer account.

## Required interaction and approval flow
1. Owner opens the AI Manager from the Owner app after normal authentication.
2. The assistant may explain data and provide recommendations using only data the Owner is authorized to view.
3. For any write or operational action, show a clear preview: exact action, affected parcel/account, amount or message, reason, and consequences.
4. Require a separate explicit Owner confirmation immediately before execution. A spoken "yes" may count only when the authenticated Owner session is active and the complete preview was read back; high-risk actions should require an on-screen confirmation as well.
5. Re-check authorization, current record state, and business rules on the server at execution time. Never trust model output or client-side role claims.
6. Record proposal, decision, confirmation, execution result, actor, entity, timestamp, and correlation ID in append-only audit records. Failed and cancelled actions should also be auditable.
7. If context is missing, conflicting, uncertain, or outside approved rules, do not act. Explain the uncertainty and route it to the Owner for a decision.

## Action boundaries
- Future rule-limited candidates: booking data checks, parcel status summaries, routine operational notifications, daily operational reports, price recommendations, and complaint intake/classification.
- Always require Owner approval: out-of-rule final pricing, refunds/payment reversals, disputed payments, account suspension, policy changes, unusual/high-value transactions, and legal/safety escalations.
- Never autonomously: change bank or payout destinations; disclose passwords, OTPs, or private secrets; mark UPI paid without authoritative verified gateway evidence; bypass hub scans or delivery OTP; delete audit/payment records; or claim guaranteed correctness.
- AI must not initiate payments, transfers, refunds, account suspensions, customer promises, or policy changes on its own.
- Existing parcel OTP is for parcel handover only; it is not phone-number ownership verification.

## Privacy and provider requirements before activation
- No provider is selected or configured. No external AI requests, API keys, paid subscription, or recurring charge may be enabled without Owner approval.
- Before provider selection, document data sent, processing location, retention, training-use policy, subprocessors, deletion controls, incident process, and applicable contractual terms.
- Send only the minimum necessary data. Mask phone numbers, addresses, payment references, and other personal data unless essential to a specific Owner-approved task.
- Never send passwords, login tokens, OTP values, bank credentials, or signing secrets to a model.
- Define chat-history retention and Owner-accessible export/deletion controls before storing conversations. Do not silently persist raw voice recordings.
- Establish hard monthly spending limits, request limits, alerts, and a kill switch before any paid provider is enabled.
- Provider outage, timeout, invalid output, policy refusal, or malformed response must fail closed without executing an action.

## Owner audit and observability
- Audit AI conversation/session metadata and action lifecycle without unnecessarily retaining sensitive prompt contents.
- Capture actor ID, session/correlation ID, proposed action, policy decision, explicit confirmation, target entity, result, timestamp, and error category.
- Restrict audit access to Owner; protect logs from modification/deletion through normal application APIs.
- Provide filters for date, action, parcel tracking ID, outcome, and escalation status.

## Release gates
- Keep AI Manager status DISABLED until provider, privacy, cost, security, and operational reviews are approved.
- Add tests for cross-role UI/API denial, prompt-injection attempts, data minimization, action preview/confirmation, stale-state revalidation, duplicate requests, audit completeness, provider outage, spending cap, and kill switch.
- Complete physical-device testing on the Owner app.
- Do not describe the AI Manager as live or autonomous until an approved provider is configured and end-to-end tests pass.
