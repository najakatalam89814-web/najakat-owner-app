# GitHub Production Environment — manual setup guide

This repository's signed Android release job is restricted in `.github/workflows/android-release.yml` to `refs/heads/main` and the GitHub environment named `production`. The workflow does not create that environment or its protection rules automatically.

## Current verified state

- Repository visibility is public and the default branch is `main`.
- The repository's visible rulesets endpoint returned an empty list. Branch protection could not be inspected with the connected GitHub integration, so do not assume that `main` is protected.
- The `production` environment was not visible through the available GitHub integration when checked on 2026-12-23. Treat it as not configured until an administrator verifies it in Settings.
- No production API URL, signing keystore, signing passwords, or key alias were created or stored by this work.
- Do not start a production release until all release gates in `release-readiness-checklist.md` are closed.

## Steps for the repository owner

1. Open the repository: https://github.com/najakatalam89814-web/najakat-owner-app
2. Open **Settings → Environments → New environment**.
3. Create the environment with the exact name `production` (lowercase).
4. Under **Deployment protection rules**, enable **Required reviewers** and select a trusted second reviewer if one is available. Do not assume self-approval is an adequate independent control. If no second reviewer is available, leave production release disabled until a safe review arrangement exists.
5. Enable **Prevent self-review** if GitHub offers it for this repository.
6. Save the environment settings. Do not add any secrets in a public comment, issue, chat, or source file.

## Required protected environment configuration

Add these under the `production` environment, not in source code:

### Variable

- `NAJAKAT_PRODUCTION_API_BASE_URL`: the final production API HTTPS origin only, for example `https://api.your-domain.example`. It must have no path and no trailing slash. Do not use the free test Render URL. The production domain and backend deployment must first be selected, configured, and verified.

### Secrets

- `NAJAKAT_UPLOAD_KEYSTORE_BASE64`: base64-encoded Android upload keystore.
- `NAJAKAT_UPLOAD_STORE_PASSWORD`: keystore password.
- `NAJAKAT_UPLOAD_KEY_ALIAS`: upload key alias.
- `NAJAKAT_UPLOAD_KEY_PASSWORD`: upload key password.

Create and back up the upload key securely before setting these secrets. Keep an offline protected backup. Never commit the keystore or passwords to Git. Do not reuse a debug key. Do not paste secret values into this document or chat.

## Protect the main branch

In **Settings → Branches** (or **Settings → Rules → Rulesets**, depending on the GitHub UI):

- Require pull requests before merging.
- Require the repository's backend-test and Android build status checks to pass.
- Block force pushes and branch deletion.
- Keep production signing restricted to the `main` branch and the protected `production` environment.
- Avoid enabling a rule that prevents the repository owner from fixing a failed build without an available reviewer.

The exact status-check names should be selected from successful recent workflow runs; do not guess their display names.

## Safe verification procedure

1. Confirm the `production` environment exists and its required reviewer protection is active.
2. Confirm the main-branch rules are active.
3. Confirm the production API URL is a real, tested HTTPS endpoint and durable storage/backups have passed restore testing.
4. Confirm the four signing secrets are present without revealing their values.
5. Run a release workflow only after the Owner explicitly authorizes a release candidate. A successful build creates signed APK/AAB artifacts; it does not publish them to the Play Store or authorize public launch.
6. Review the artifacts and their checksums before any store upload.

## Important

This guide is a checklist for manual GitHub Settings actions. A commit adding this guide does not create the environment, protection rules, secrets, production server, or signing key.
