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
  - Customer: `14e734e293982ffff52562f3d0d950b3b1fe4b5468287599af1a222ecafe4300`
  - Delivery: `6de7af74d2ae0b4c1933de515eae0c1a84310a1333fc2858fd63e02d01f16928`
  - Owner: `306c21ed44a53d4fdd97d6edda2608338488a75e09d1feab695b7ded02bf70b6`
  - Seller: `d9e571416ebd3ead47c44db5bf3e9a7e1f1ea5bb50cb6ed88cd3f18c47434f3a`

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
- The four PR merge-commit APK checksums were independently verified against the PR artifact's own `SHA256SUMS.txt`. They are different from Build #1706's APK checksums; the artifacts were built from different tested commits.

## Scope and limitations

- Both artifacts are Debug/Test APKs, not production-signed releases.
- CI verifies automated backend tests, backend container build, Android compilation, and downloaded artifact checksums. It does not replace physical-device acceptance testing.
- No PR merge, production deployment, paid service activation, signing-key setup, or Play Store publication was performed.
- PR #14 remains Draft and unmerged pending manual device testing and all production launch gates.
