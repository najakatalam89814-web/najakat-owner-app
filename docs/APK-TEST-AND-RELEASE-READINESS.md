# NAJAKAT EXPRESS — APK Test and Release Readiness

## Verified artifact

GitHub Actions run: https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50513244027

Artifact: `Najakat-Express-APKs` (four separate APK files)

The workflow completed successfully and verified these application IDs:
- Owner: `com.najakat.express.owner`
- Seller: `com.najakat.express.seller`
- Delivery: `com.najakat.express.delivery`
- Customer: `com.najakat.express.customer`

## Important: these are test/debug APKs, not production releases

The workflow log confirms that the build used the `Debug` variants:
- `app-owner-debug.apk`
- `app-seller-debug.apk`
- `app-delivery-debug.apk`
- `app-customer-debug.apk`

The same workflow log shows `NAJAKAT_API_BASE_URL` was empty. Therefore these APKs are not configured to connect to a deployed NAJAKAT EXPRESS API. Login, booking, tracking, and other server-backed features cannot be accepted as working from this artifact.

The APK signature check confirms APK integrity/signature structure only. It does not mean the apps have a production release signature. Production signing, API endpoint configuration, and device testing are still required.

## Safe phone test

1. Open the Actions run above.
2. In the **Artifacts** section, download `Najakat-Express-APKs`.
3. Extract the ZIP. It should contain the four APKs listed above.
4. If testing, install only from this exact GitHub Actions artifact and keep Google Play Protect enabled.
5. Open each app and check that it launches and shows the correct role-specific name/menu.
6. Do not enter real customer details, passwords, OTPs, payment information, or live parcel data.
7. If Android warns that the app is unsafe or blocks installation, stop and share a screenshot. Do not disable Play Protect or bypass a security warning just to install a test build.

## Required before any production release

- Set a verified HTTPS API base URL through the protected build configuration.
- Complete persistent production database and backup/restore setup.
- Configure and protect production signing keys outside source control.
- Build signed release APKs/AABs and verify signatures.
- Test all four apps on real Android devices, including role isolation, login, network failure, and parcel flows.
- Complete privacy, security, and operational readiness checks.
- Keep district-wide live bookings disabled until village/PIN mapping and staffing coverage are verified.

A successful CI build proves that the source compiled and the configured checks passed. It does not prove that the apps are production-ready or that the live parcel service is operational.
