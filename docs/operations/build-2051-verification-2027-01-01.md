# Build 2051 verification — 2027-01-01

## Result

GitHub Actions run: https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/53107436619

- Workflow run ID: 53107436619
- Branch: work/owner-delivery-finance-operations
- Checkout commit: 239539a6614a178935da14a88241353824b9c1aa
- Backend test job: success
- Android build job: success
- Android build step produced four Debug/Test APKs and uploaded the artifact.

## Artifact

- Name: Najakat-Express-Test-APKs
- Artifact ID: 18389300389
- Size: 10,673,210 bytes
- Created: 2027-01-01T07:34:34Z
- Expires: 2027-04-01T07:32:48Z
- ZIP SHA-256: 2d3da4b66075d91cecbafb8a8d532ce0eb9839230ed058ff9e4e2f7c658f07b5

## APK contents and SHA-256

| App | APK path | SHA-256 |
|---|---|---|
| Customer | customer/debug/app-customer-debug.apk | 61dde310a179ebab10691f76c76f08f0df2d40d0eafbfadd312021dc235770b4 |
| Delivery | delivery/debug/app-delivery-debug.apk | 383a3cd56a95171d8a4f4ccd0ec079d8ab855b00a65489edd7bb11bdb7cb6cf6 |
| Owner | owner/debug/app-owner-debug.apk | 90db84dac19065b99fe59ddce76a597088c7adc5c494168e4788b0da7341c181 |
| Seller | seller/debug/app-seller-debug.apk | 5bb0b907ebb27da34cd7a96f486f85ab8dd346eb64a2a8ee32dce81b1d187a1c |

All four extracted APK files passed sha256sum verification against the artifact's SHA256SUMS.txt.

## Limits

These are Debug/Test APKs, not production-signed release APKs. A successful CI build and backend test suite do not prove physical-device end-to-end behaviour, live payment processing, SMS/OTP delivery, or production readiness. Keep paid integrations and production launch gated on explicit owner approval and their respective verification steps.
