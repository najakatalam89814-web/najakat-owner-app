# Build 1594 verification

Date: 2026-12-28
Branch: `work/owner-delivery-finance-operations`
Source commit: `5ccfcee29bdcf8ffacb0b0b8e7840ee9e8b14524`
GitHub Actions run: [52255658532](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52255658532)

## CI result

- Backend-test job: success.
- Android build job: success.
- Backend JavaScript syntax checks, complete backend test suite, and production-container build passed.
- Owner, Customer, Seller, and Delivery Debug/Test APK builds passed.
- APK manifest/checksum generation and artifact upload passed.
- The tracking-token rotation rate-limit regression test is included in the passing backend test suite.

## Downloaded artifact verification

- Artifact: `Najakat-Express-Test-APKs`
- Artifact ID: `18032784500`
- Size: 10,568,704 bytes
- GitHub SHA-256: `6030fe5e8cf34f8197a25808ef00c480da9a64c0db949e6a64d2628fd3aaf4b6`
- Downloaded ZIP SHA-256 matched GitHub.
- ZIP integrity test passed.
- All four APK checksum entries matched `SHA256SUMS.txt`.

| APK | SHA-256 |
|---|---|
| Customer | `1bd1ce3d506fe98f80e9d4f5d042959db58b5a91008abb181ad7cc945c349758` |
| Delivery | `25689572cb96ecc0ab2aaca17a0dae2694c605305fa28c460967f44c710c6519` |
| Owner | `6d6c857196832ced93647443086ae93d800e00f14a12ab7a239daf6a522b0758` |
| Seller | `ad96cdfedd79648b35dcaaf31811975c097d6bd018dbd80a9c9094db49ba3665` |

## Release and safety status

- The manifest identifies all four files as Debug/Test APKs, not production-signed releases.
- CI does not replace physical-device installation and acceptance testing.
- No production deployment, paid provider activation, payment transfer, signing-key change, or Play Store publication was performed.
- PR #14 remains Draft and unmerged.
