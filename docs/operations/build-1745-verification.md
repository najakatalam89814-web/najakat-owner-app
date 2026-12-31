# Build 1745 verification

- Workflow run: [Build 1745](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52443607177)
- Source branch: `work/owner-delivery-finance-operations`
- Source commit: `ac4741007f5dbd1330cd0eccb54e138a83042538`
- Verification date: 2026-12-29 (UTC)

## Automated results

| Job | Result |
|---|---|
| Backend syntax and tests | Passed |
| Backend production container build | Passed |
| Four Android test APK builds | Passed |
| APK manifest and checksum generation | Passed |
| Artifact upload | Passed |

The backend test job completed successfully, including JavaScript syntax validation, the full backend test command, and the production container build. The Android job completed all four test APK builds and uploaded the verification files.

## Artifact

- Name: `Najakat-Express-Test-APKs`
- Artifact ID: `18112487733`
- GitHub artifact SHA-256 digest: `5dbe3d39e00ea9c20caf0cefd1bedf25fc0bb7d7b7455f6c3add8ac7bacf44ad`
- Created: 2026-12-29 03:49 UTC
- Expires: 2027-03-29 (GitHub artifact retention)

The archive contains the Owner, Customer, Seller, and Delivery debug/test APKs plus `TEST-INFO.txt` and `SHA256SUMS.txt`.

## Scope and limitations

This is automated CI evidence only. It does not establish successful installation or end-to-end operation on a physical Android device. It is not a production-signed release and does not authorize production deployment, paid services, live customer data, or payment collection.

Before production launch, complete the physical-device acceptance checklist, production environment and persistent-storage setup, security/rate-limit deployment review, encrypted off-host backup and restore rehearsal, approved OTP/payment-provider setup, and release signing checks. Keep PR #14 in Draft until these gates are independently verified.
