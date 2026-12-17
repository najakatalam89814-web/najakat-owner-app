# NAJAKAT EXPRESS Android release signing

The normal pull-request workflow builds **debug/test APKs** only. A production release must be signed with one permanent company-controlled Android signing key.

## Required GitHub configuration

Before running the protected release workflow, configure these repository secrets:

- `ANDROID_KEYSTORE_BASE64`: Base64-encoded contents of the permanent Android signing keystore.
- `ANDROID_KEYSTORE_PASSWORD`: Keystore password.
- `ANDROID_KEY_ALIAS`: Key alias.
- `ANDROID_KEY_PASSWORD`: Key password.

Configure this repository variable:

- `NAJAKAT_API_BASE_URL`: the final HTTPS backend origin, for example `https://api.example.com` (replace with the actual deployed service URL).

Never commit the keystore, passwords, JWT secret, or payment credentials. Do not paste them into ChatGPT, issues, or pull-request comments.

## Permanent-key precautions

1. Generate the signing key on a trusted device or computer controlled by NAJAKAT EXPRESS.
2. Keep at least two encrypted offline backups of the keystore and its passwords.
3. Do not regenerate the key for each build. Losing or changing it can prevent existing installs from receiving normal in-place updates.
4. Restrict repository access and use GitHub Actions secrets, not ordinary repository files.
5. Do not run the release workflow until the production backend URL is live and verified over HTTPS.

## Release workflow

Run **Actions → Build signed NAJAKAT EXPRESS release APKs → Run workflow** only after all required secrets and the HTTPS API URL are configured.

The workflow intentionally fails closed if any signing secret or the HTTPS API URL is missing. It builds four separate signed APKs: Owner, Seller, Delivery, and Customer. Sensitive signing values are scoped to only the steps that require them, and the temporary keystore is removed at the end of the job.

A successful signed build is not by itself proof of production readiness. Complete real-device login, role authorization, booking, tracking, payment, delivery OTP, privacy, and operational tests before public distribution.
