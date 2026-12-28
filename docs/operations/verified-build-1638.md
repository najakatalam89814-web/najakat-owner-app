# Verified four-app test build #1638 — 2026-12-28

## Source and CI

- Source commit: `5107bcdf8209290e1847cbfa1786092eb5d87aaf` on `work/owner-delivery-finance-operations`.
- Push run [#1638](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52316111555) completed successfully.
- Pull-request validation run [#1639](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52316120494) completed successfully.
- Both runs passed backend JavaScript syntax checks, the complete backend test suite, production-container build, and Android builds for Owner, Customer, Seller, and Delivery.
- Both runs completed test manifest/checksum generation and artifact upload.
- The backend request-error regression tests cover oversized JSON (413), oversized URL-encoded bodies (413), and malformed JSON (400).

## Independently inspected artifact

- Artifact: `Najakat-Express-Test-APKs`, ID `18059660432`.
- Archive size: 10,568,712 bytes.
- GitHub artifact SHA-256: `752d5e90167168cc83c43c06122b6a0a5876a7c70a61a14d1da78fee3c72c746`.
- Downloaded ZIP integrity test passed; the locally computed archive SHA-256 matched GitHub's digest.
- All four APK hashes independently matched `SHA256SUMS.txt`:

| App | APK SHA-256 |
| --- | --- |
| Customer | `e6d7d6fb944ac46050c7750d37441796fb5306bc384a5974840bb74b6805453c` |
| Delivery | `7c353e6588dd82216f385a65b6b6cfe9bbfe6c0f19531caad9991af8b23b25f5` |
| Owner | `c7e04846b810bc40036a948e8c1c6ed83d21721a9243bbac9caeb346d35cd712` |
| Seller | `0d620029cc5c2bde99b6e04029bab1c607ff4c12854031682271be8d7dc82165` |

## Release limitations

- The manifest identifies these as Debug/Test APKs, not production-signed release APKs.
- CI and checksum verification do not replace installation and workflow acceptance on physical Android devices.
- PR #14 remains Draft, open, and unmerged.
- No production deployment, paid provider activation, live payment collection, signing-key setup, or Play Store publication was performed.
