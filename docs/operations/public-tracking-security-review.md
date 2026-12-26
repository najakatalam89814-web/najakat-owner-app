# Public parcel tracking security review

Review date: 2026-12-22
Repository: `najakatalam89814-web/najakat-owner-app`
Reviewed branch: `work/owner-delivery-finance-operations`

## Current implementation verified in source

- New bookings receive a cryptographically random 256-bit public tracking token. Only its SHA-256 hash is stored in the parcel row; the plaintext is returned once in the authenticated booking response.
- An authenticated Owner, Customer, or Seller who owns the parcel can issue/rotate a token. Rotation invalidates the previous token; the plaintext is returned once.
- Public secure lookup is `GET /api/v1/parcels/track/token/:token`. It returns limited parcel status/timestamps and event type/timestamps only. It does not expose phone numbers, full addresses, event descriptions, or locations.
- The legacy public NRK lookup remains enabled for compatibility. NRK is sequential and therefore guessable; the legacy endpoint is still a privacy risk and must be retired only after an agreed transition for printed labels and old customers.
- Public tracking routes share a dedicated limit of 20 requests per 15 minutes per Express rate-limit key. The current default in-memory store is process-local and resets on restart; production multi-instance deployment needs a shared store and verified trusted-proxy configuration.
- Android tracking accepts either an NRK ID or the 43-character secure token. The secure-token issue screen now generates a QR image containing the token itself, and the app tracking screen can scan that token QR and look up the parcel.

## QR and link behavior — important limitation

- The QR payload is the raw 43-character secure token, not a public HTTPS URL.
- The QR is intended to be scanned from the NAJAKAT EXPRESS app's secure Tracking QR scan control. A generic phone camera will show token text and will not automatically open a browser tracking page.
- No verified production public HTTPS tracking domain or web tracking page is configured. Do not create or display a fabricated share URL.
- Until a real HTTPS domain and web route are deployed and verified, share the token QR only with the intended receiver and explain that scanning currently requires the NAJAKAT EXPRESS app.
- The token is a bearer secret: anyone who obtains it can view the limited public parcel status. Do not print it where unrelated people can photograph it or place it in public posts.

## Remaining work before public launch

1. Agree and implement a transition/expiry plan for the legacy guessable NRK public endpoint and existing labels.
2. Configure a real HTTPS tracking domain and browser route before adding WhatsApp/browser share links. Verify TLS, host routing, and the API endpoint end to end.
3. Add shared rate-limit storage and configure trusted proxy IP handling for the actual production host.
4. Test token rotation, QR display, scan success, malformed QR rejection, revoked-token behavior, and privacy on physical Android devices.
5. Verify that screenshots, logs, analytics, and support tooling never expose token values unnecessarily.
6. Revisit token rotation permissions and customer-support recovery policy before operational use.

## Release decision

Secure token lookup and an app-readable token QR are implemented in the current branch, but the QR is not yet a universal HTTPS share link. Legacy NRK public lookup remains enabled. Physical-device acceptance, production hosting, shared rate limiting, and the transition policy remain outstanding. Do not describe public tracking as fully production-ready until these gates pass.
