# NAJAKAT EXPRESS — Free API Test Deployment (Render)

This guide is for a temporary connectivity test only. It is not approval to accept real bookings.

## Cost and safety

- Select **Free** for the web service compute plan.
- Do not select the paid `render.yaml` blueprint for this test.
- Do not add a payment method or upgrade a service.
- Render Free web services sleep after 15 minutes without traffic and can take about one minute to wake.
- The filesystem is temporary. The SQLite database used below can be erased on sleep, restart, or redeploy.
- Use only dummy/test records. Never enter real customer names, phone numbers, addresses, parcel records, payment records, or production secrets.
- Do not use this test service for live parcel operations.

## Create the free test service

1. Open the Render Dashboard and choose **New → Web Service**.
2. Connect the GitHub repository `najakatalam89814-web/najakat-owner-app`.
3. Select branch `fix-seller-delivery-registration`.
4. Choose **Docker** as the runtime.
5. Set **Root Directory** to `backend`.
6. Set **Dockerfile Path** to `./Dockerfile` (relative to the backend root).
7. Choose the **Free** instance plan. Check the displayed price before creating; it must show $0.
8. Set Health Check Path to `/api/v1/health`.
9. Add these environment variables:
   - `NODE_ENV` = `production`
   - `DATABASE_PATH` = `/tmp/najakat-express-test.sqlite`
   - `JWT_SECRET` = generate a new secret of at least 32 characters in Render's environment editor; never paste it into GitHub or chat.
   - `RATE_LIMIT_WINDOW_MS` = `900000`
   - `RATE_LIMIT_MAX` = `100`
10. Create the service and wait for the deploy to finish.

## Verify

Open the service's HTTPS URL with `/api/v1/health` appended. A successful test returns JSON with `success: true`, `app: "NAJAKAT EXPRESS"`, and `status: "OK"`.

If deployment fails, inspect the Render deploy logs and do not upgrade to a paid plan to fix it automatically. Share only the error text; never share secret values.

## Before any real pilot

A persistent database and backup/restore plan, secure Owner provisioning, real-device testing of all four APKs, verified mobile OTP and payment-provider integrations, privacy/legal review, and end-to-end parcel workflow tests are still required. A successful health check only proves that the API process is responding.
