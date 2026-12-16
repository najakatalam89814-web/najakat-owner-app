# NAJAKAT EXPRESS Backend Deployment Checklist

This backend is not live yet. Do not accept real customer bookings or payments until every required item below is completed and verified.

## Current technical baseline

- Node.js 20+
- Express API under `/api/v1`
- SQLite database for initial controlled launch
- JWT authentication; customer self-registration only
- Roles: OWNER, CUSTOMER, SELLER, DELIVERY
- Cash and UPI are the only supported payment methods
- Parcel-only launch; non-perishable categories only
- Tracking IDs use the `NRK-YYYY-000001` format
- Owner-approved parcel quote is required before booking confirmation
- UPI payment must only be confirmed by a verified payment-provider callback

## Deployment steps

1. Choose a managed Node.js hosting provider that supports persistent storage.
2. Deploy the repository's `backend` directory as the service root.
3. Set the start command to `npm start` and use Node.js 20 or newer.
4. Configure environment variables in the hosting provider's secret manager:
   - `NODE_ENV=production`
   - `PORT` (use the port supplied by the host)
   - `DATABASE_PATH` pointing to a persistent writable disk, not an ephemeral filesystem
   - `JWT_SECRET` as a newly generated, high-entropy secret (never use the example placeholder)
   - `JWT_EXPIRES_IN` according to the approved session policy
   - `CORS_ORIGIN` as the exact production app/web origin(s)
   - Rate-limit variables appropriate for the host
5. Restrict database and backup access. Enable encrypted backups and test a restore.
6. Run `npm install`, JavaScript syntax checks, and `npm test` during deployment.
7. Verify the health endpoint, authentication, role restrictions, and audit logging before any pilot.
8. Configure HTTPS, monitoring, error alerts, log retention, and a documented rollback process.

## Required before real operations

- [ ] Production hosting account and persistent database storage selected
- [ ] Production secrets created and stored outside Git
- [ ] HTTPS domain and CORS origins configured
- [ ] Owner account provisioned securely; never expose public Owner registration
- [ ] Owner pricing tariff reviewed and entered; no guessed default prices
- [ ] Verified route-distance source selected; do not trust an unverified client distance
- [ ] UPI provider selected, merchant KYC completed, and signed callbacks verified
- [ ] Cash reconciliation and refund approval process documented
- [ ] Seller and Delivery onboarding/approval process tested
- [ ] Hub receiving, checking, sorting, and dispatch scans tested end-to-end
- [ ] Delivery OTP generation, expiry, attempt limits, and verification tested
- [ ] Customer privacy notice, retention policy, support process, and applicable legal review completed
- [ ] Real-device tests completed for all four separate APK variants
- [ ] Pilot area, parcel acceptance rules, operating hours, and customer pricing published

## Important safety rules

- Never commit a real `.env`, JWT secret, payment key, OTP, or customer data.
- Never ask a customer for a UPI PIN, card PIN, or password.
- A payment screenshot is not proof of payment.
- Never mark UPI paid without a verified provider callback.
- Never dispatch a parcel from the hub without the required scan and package check.
- Never let an AI action bypass Owner approval for refunds, disputed payments, pricing exceptions, account suspension, or policy changes.
- Do not enable insurance, passenger rides, cargo transport, food delivery, or loyalty points in the launch build unless separately approved and implemented.

## Current limitations

The Android APKs are starter/debug builds. The backend code and tests are in the repository, but no production server, SMS/OTP provider, payment gateway, live maps/distance service, WhatsApp integration, or production AI model is connected. The parcel pricing calculator is deterministic and only prepares a recommendation for Owner review; it is not an AI model and does not publish a customer price by itself.
