# NAJAKAT EXPRESS — Build 2038 verification (2027-01-01)

## Source and workflow

- Repository: `najakatalam89814-web/najakat-owner-app`
- Branch: `work/owner-delivery-finance-operations`
- Source commit: `f8b4ef630e63e83408adcdb2b626ac98a5d05084`
- Workflow run: [Build #2038](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/53100279997)
- Workflow run ID: `53100279997`

## Automated results

Both workflow jobs completed successfully:

- `backend-test`: Node.js 20 setup, dependency install, JavaScript syntax checks, backend test suite, and production container build.
- `build`: Java 17 / Gradle 8.9 / Android SDK 35 setup, four Debug APK builds, test manifest and SHA-256 generation, and artifact upload.

## Artifact verification

- Artifact: `Najakat-Express-Test-APKs`
- Artifact ID: `18386380466`
- GitHub artifact digest: `sha256:d0b52fde1eba7cd14805652beafa0a6c8442f8fa78620ee0b8520e66842df155`
- ZIP size: 10,656,876 bytes
- Created: 2027-01-01 06:27 UTC
- Expires: 2027-04-01 06:24 UTC

The downloaded ZIP was opened and its contents inspected. It contains all four expected APKs, `TEST-INFO.txt`, and `SHA256SUMS.txt`. The APK hashes were independently recomputed and matched the included checksum manifest:

- Customer: `a4f1ed40aad0ac9d83991581a33fe72158ec87a18ce161d68398473717236695`
- Delivery: `9dcff11684f477000c6da1ea25be36b0f7c57570de35627be8d4689bb01ef0c6`
- Owner: `1012bf73d2fd5b59b75f23b478a3724c8c79806fe8047223369f76266a1e79ef`
- Seller: `cb5634ff39d010af0d182ec66e7226da3d081a44a3b17591dfefb9f29b8abe0b`

## Limitations and remaining release gates

- These are Debug/Test APKs, not production-signed release APKs or Play Store bundles.
- CI success and checksum verification do not prove installation or end-to-end behavior on physical Android devices.
- Mobile registration OTP is not yet integrated end-to-end. The existing Customer registration route can still create an active account and issue a token without phone verification; Seller and Delivery registration remain pending Owner approval but do not verify phone ownership. Track coordinated backend and Android work in [Issue #15](https://github.com/najakatalam89814-web/najakat-owner-app/issues/15).
- PR #14 remains Draft and unmerged. GitHub reported the PR as not mergeable / dirty at the time of this review; resolve the branch conflict and complete review before considering merge.
- No production deployment, paid SMS, UPI provider activation, signing-key configuration, or public launch was performed or authorized by this verification.

## Next safe engineering priorities

1. Implement registration OTP challenge, verification, throttling, and fail-closed spend controls as one coordinated backend/client change.
2. Keep paid SMS disabled until provider pricing, required compliance setup, and the approved budget controls are verified and activation is explicitly authorized.
3. Complete physical-device acceptance for all four app flavors, including booking, GPS consent, assignment, hub scans, payment status, and delivery confirmation.
4. Resolve PR #14 merge conflicts and review the full change set before merge.
