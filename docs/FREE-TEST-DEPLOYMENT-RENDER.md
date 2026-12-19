# NAJAKAT EXPRESS — Free API Test Deployment (Render)

This guide is for a temporary connectivity test only. It is not approval to accept real bookings.

## Cost and safety

- Use only the **Free** web-service plan and confirm the dashboard shows **$0** before creating anything.
- Use the `render-free-test.yaml` blueprint only. Do not select the paid `render.yaml` blueprint.
- Do not add a payment method or upgrade a service.
- Render Free web services sleep after inactivity and can take time to wake.
- The filesystem is temporary. The SQLite database can be erased on sleep, restart, redeploy, or instance replacement.
- Use only dummy/test records. Never enter real customer names, phone numbers, addresses, parcel records, payment records, or production secrets.
- Do not use this test service for live parcel operations.

## Create the free test service

1. Open the Render Dashboard and choose **New → Blueprint**.
2. Connect the GitHub repository `najakatalam89814-web/najakat-owner-app`.
3. Select branch `feature/full-purnia-district-coverage`.
4. Set the Blueprint Path to `render-free-test.yaml`.
5. Review the proposed service. It must be named `najakat-express-api-free-test`, use the **Free** plan, and show **$0**.
6. Confirm the Docker runtime, backend root directory, and health-check path `/api/v1/health`.
7. Confirm the generated `JWT_SECRET` is managed by Render. Never paste it into GitHub, screenshots, or chat.
8. Only after every detail is verified as free and test-only, create the Blueprint. If any paid plan or charge appears, stop and do not deploy.

## Verify

Open the service's HTTPS URL with `/api/v1/health` appended. A successful test returns JSON with `success: true`, `app: "NAJAKAT EXPRESS"`, and `status: "OK"`.

If deployment fails, inspect the Render deploy logs and share only the error text; never share secret values. Do not upgrade to a paid plan to fix it automatically.

## Before any real pilot

A persistent database and backup/restore plan, secure Owner provisioning, real-device testing of all four separate APKs, verified mobile OTP and payment-provider integrations, privacy/legal review, and end-to-end parcel workflow tests are still required. A successful health check only proves that the API process is responding.
