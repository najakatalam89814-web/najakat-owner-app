# Connect the four Android apps to the verified API

This guide is intentionally separate from the Render deployment guide. Do not configure the Android build with a guessed URL.

## Current build behavior

- The four app flavors share `ApiClient.kt`.
- The API base URL is compiled into each APK as `BuildConfig.API_BASE_URL`.
- The Gradle property name is `NAJAKAT_API_BASE_URL`.
- The GitHub Actions workflow reads the optional repository variable with the same name.
- If the variable is empty, APKs still build, but the apps correctly report that the backend is not configured.

## Safe order

1. Create the Render **Free** Web Service using `docs/FREE-TEST-DEPLOYMENT-RENDER.md`.
2. Wait until Render reports the deployment as live.
3. Open `https://YOUR-SERVICE.onrender.com/api/v1/health` in a browser. Replace the hostname with the exact HTTPS hostname Render assigned.
4. Continue only if the response reports `success: true`, app `NAJAKAT EXPRESS`, and status `OK`.
5. In GitHub, open repository **Settings → Secrets and variables → Actions → Variables** and create a repository variable:
   - Name: `NAJAKAT_API_BASE_URL`
   - Value: the exact HTTPS origin Render assigned, for example `https://YOUR-SERVICE.onrender.com` (no trailing slash and no `/api/v1` suffix).
6. Run the **Build Najakat Express APKs** workflow using **Actions → Build Najakat Express APKs → Run workflow**. Download the `Najakat-Express-APKs` artifact from that run.
7. Install and test each APK on a test device. Check login, role isolation, API connectivity, and logout.

## Important safety limits

- Never put `JWT_SECRET`, passwords, signing keys, or other secrets in a GitHub variable, source file, issue, or chat. The JWT secret belongs only in Render's private environment settings.
- The Free Render service and its temporary SQLite filesystem are for connectivity testing only. Do not enter real customer, seller, delivery-partner, parcel, address, OTP, or payment data.
- Free instances can sleep and their local database can be lost on restart, sleep, or redeploy. A successful health response does not make this a production service.
- The current APK workflow creates debug APKs. It does not create production-signed releases.
- Do not start real parcel operations until persistent database storage, backups and restore testing, secure Owner account provisioning, real OTP/payment integrations, and end-to-end device tests are complete.

## If the health check fails

Do not add the URL as a GitHub variable yet. Check the Render deployment logs and environment settings against the free deployment guide. Keep secrets private.
