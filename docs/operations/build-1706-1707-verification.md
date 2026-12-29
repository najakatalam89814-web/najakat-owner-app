# Four-app test artifact verification — 2026-12-29

## Build #1706 — branch push

- Workflow run: [52434143348](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52434143348)
- Branch: `work/owner-delivery-finance-operations`
- Source commit: `136f41d2ff241e0a1e544cf21529fbae8c9e2f63`
- Backend test job: passed, including JavaScript syntax checks, full backend test command, and production container build.
- Android build job: passed, building Owner, Customer, Seller, and Delivery Debug APKs.
- Artifact ID: `18108670713`, name `Najakat-Express-Test-APKs`.
- GitHub artifact digest: `sha256:49c2d89d66bc2acce1602caa69d9d16c2de2ca04b0a478794fe1a2fa9cfea1eb`.
- Downloaded ZIP integrity and all four APK entries in `SHA256SUMS.txt` were verified.
- APK SHA-256:
  - Customer: `61d8906b6ed3f9f74c73e0130b010c69b816d16ae92ce772a4632c2ced6e7231`
  - Delivery: `7c7c2f2923cc046d240cfa43439520969216fef4018d657f76c50489cef3ff5a`
  - Owner: `c551027c0f58c9fef1a6e2946994776419d7b7bb50cbac7654a361782add1802`
  - Seller: `2b69fd6c77d2adb42bada7b8a4efdf53bf58a39cd0c272cb8165708eef6d3912`

## Build #1707 — pull request validation

- Workflow run: [52434148908](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52434148908)
- PR: [#14](https://github.com/najakatalam89814-web/najakat-owner-app/pull/14)
- PR branch head: `136f41d2ff241e0a1e544cf21529fbae8c9e2f63`.
- The PR workflow manifest records GitHub's tested merge commit `f828e1ce1747f8e5508eb57b2a760bff790153ab`; do not mislabel this artifact as built from the branch-head SHA.
- Backend test job: passed, including JavaScript syntax checks, full backend test command, and production container build.
- Android build job: passed, building Owner, Customer, Seller, and Delivery Debug APKs.
- Artifact ID: `18107799110`, name `Najakat-Express-Test-APKs`.
- GitHub artifact digest: `sha256:2b4576d8865cc6a02c16e96ee8f9472e66e70b07b8251dae91ba82e96d28a618`.
- Downloaded ZIP integrity and all four APK entries in `SHA256SUMS.txt` were verified.
- The PR merge-commit APK checksums matched the corresponding Build #1706 APK checksums for all four app variants.

## Scope and limitations

- Both artifacts are Debug/Test APKs, not production-signed releases.
- CI verifies automated backend tests, backend container build, Android compilation, and downloaded artifact checksums. It does not replace physical-device acceptance testing.
- No PR merge, production deployment, paid service activation, signing-key setup, or Play Store publication was performed.
- PR #14 remains Draft and unmerged pending manual device testing and all production launch gates.
