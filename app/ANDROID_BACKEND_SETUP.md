# Android Backend Connection

The four Android app flavors (Owner, Seller, Delivery, and Customer) share an HTTPS-only API client.

## Current test connection

The GitHub Actions test APK build supplies this Render test backend URL:

`https://najakat-express-api-free-test.onrender.com`

This URL is for connectivity and API testing only. The Render Free service may sleep and its local filesystem is ephemeral. Do not use it for live parcel operations, customer records, payment records, or production data.

## Production connection

For a production release, deploy and verify a production backend with persistent storage and appropriate backups first. Then build with the Gradle property `NAJAKAT_API_BASE_URL` set to the production HTTPS origin only (without `/api/v1`). Do not reuse the free test URL for production.

The client adds `/api/v1` itself, accepts a caller-supplied Bearer access token, does not persist credentials, applies connection/read timeouts, and returns callbacks on the Android main thread. Never place JWT secrets, database credentials, or Owner passwords in the Android app.
