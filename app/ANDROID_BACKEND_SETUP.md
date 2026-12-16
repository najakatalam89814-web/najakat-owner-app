# Android Backend Connection

The four Android app flavors share an HTTPS-only API client. The backend address is intentionally unset until NAJAKAT EXPRESS has a deployed HTTPS server; the apps must not use a fake or demo server address.

When the production API is deployed, build with the Gradle property `NAJAKAT_API_BASE_URL` set to the HTTPS origin only (for example, `https://api.example.com`, without `/api/v1`). The client adds `/api/v1` itself.

The client accepts a caller-supplied Bearer access token, does not persist credentials, applies connection/read timeouts, and returns callbacks on the Android main thread. Never place JWT secrets, database credentials, or Owner passwords in the Android app.
