# Build 1588 verification

Date: 2026-12-28
Branch: `work/owner-delivery-finance-operations`
Source commit: `78e7a27983a0478784682100e65ba4aef5ad18d8`
GitHub Actions run: [52254484269](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52254484269)

## CI result

- Backend-test job: success.
- Android build job: success.
- Backend JavaScript syntax checks, complete backend test suite, and production-container build passed.
- Owner, Customer, Seller, and Delivery Debug/Test APK builds passed.
- APK manifest/checksum generation and artifact upload passed.

## Downloaded artifact verification

- Artifact: `Najakat-Express-Test-APKs`
- Artifact ID: `18033556529`
- Size: 10,568,715 bytes
- GitHub SHA-256: `e8596bfd74e547139676e099f5a650f04b398e3168c489934751fffe8a7a01dd`
- Downloaded ZIP SHA-256 matched GitHub.
- ZIP integrity test passed.
- All four APK checksum entries matched `SHA256SUMS.txt`.

| APK | SHA-256 |
|---|---|
| Customer | `03464b480c342133151ce82428fa9bb858365c94b7ba1093b8acfe4df86dee8d` |
| Delivery | `7a7d6ad9f70ed7ca3b27b418cc135f028a64d8544bc3fd59c3f0d486a2a13211` |
| Owner | `9fc562535452f55ffccda78f5f7ea5b825b3acc7ccf0fa1e2f99620cadcc18b2` |
| Seller | `ff776e94e2ebb8e7fc7f35708a11c2255de12621979cc3f054c9104db5a92406` |

## Release and safety status

- The manifest identifies all four files as Debug/Test APKs, not production-signed releases.
- CI does not replace physical-device installation and acceptance testing.
- No production deployment, paid provider activation, payment transfer, signing-key change, or Play Store publication was performed.
- PR #14 remains Draft and unmerged.
