## Latest CI verification — 2026-12-29 (Builds #1755 and #1756)

- Push run [#1755](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52446432256) and PR validation run [#1756](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52446437887) both completed successfully for commit `16f6abf5b815146a14f6acb8573f69d06b76c133`.
- In both runs, backend syntax checks, the complete backend test suite, and production-container build passed. Android built all four Owner, Customer, Seller and Delivery Debug/Test APKs; test manifest/checksum generation and artifact upload passed.
- The commit records the Delivery task-list pagination and scanner-preservation fix. The task list now uses server pagination and reports total assigned tasks; refresh clears only task cards.
- These CI runs do not prove physical-device acceptance, live service readiness, or production release. Debug/Test APKs are not production-signed.
- PR #14 remains Draft, open, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.

## Latest verified four-app test build and SQLite backup integrity tests — 2026-12-28 (Build #1629)

- GitHub Actions PR validation run [52314905855](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52314905855) completed successfully for PR #14 head `5ab830b6cd0c4a2377e0e7e951f6d4f4bb2e8b69`.
- Both jobs passed: backend syntax checks, complete backend tests, production-container build, and Android builds for Owner, Customer, Seller, and Delivery Debug/Test APKs.
- The backend test suite includes the manual SQLite online-backup utility: exclusive destination reservation (no overwrite), private file permissions, WAL-mode snapshot coverage, rejection of invalid/corrupt backup output, and cleanup after a failed backup.
- Artifact `Najakat-Express-Test-APKs` (ID `18058297453`, 10,568,712 bytes; GitHub SHA-256 `2360d379180d0efc8eac8c024d17016523d0fe5eab07142445f45b749bbb6d43`) was created successfully. Artifact expires `2027-03-28T14:25:54Z`.
- These are Debug/Test APKs, not production-signed releases. Artifact upload and manifest generation passed; a downloaded ZIP and each extracted APK checksum have not been independently inspected in this turn.
- PR #14 remains Draft, open, and unmerged. This CI result does not prove physical-device acceptance, production persistence, automated encrypted off-site backups, or a successful restore drill. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.

## Verified four-app test build #1574 and payout allocation hardening — 2026-12-28

- GitHub Actions run [52165817657](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52165817657) completed successfully on branch commit `d63710d45fbfebb50a92cff658369a281a726f87`. Both backend-test and Android build jobs passed, including backend syntax/tests, production-container build, all four Android Debug/Test APK builds, manifest/checksum generation, and artifact upload.
- Artifact `Najakat-Express-Test-APKs` (ID `17998566520`, 10,568,718 bytes; GitHub SHA-256 `aba3628cc099b720750c3012104da6099f215e8b2dfb1a7ddd270cc0135f3c75`) was downloaded and ZIP integrity checked. All four APK hashes independently matched `SHA256SUMS.txt`.
- APK SHA-256: Customer `2bcb40acb97988c4b0f4e25f6bddc5733159967f35ad51c4f97a956838097f0f`; Delivery `dcee0c778ba8082daea5f4047afca6a453c812c205deda5ab459b5b94fab99af`; Owner `e41797de1d5d8d75c8c1d57f35ab645ec8acb7cd93b2564dd3c716897dd97c7c`; Seller `4df4fc11187eb9b16d5f9cc6f66ac569cbdb0b832a6c7c505165156db5f53c7f`.
- Manifest identifies all four as Debug/Test APKs, not production-signed releases. No live deployment, paid provider activation, payment collection, or Play Store publication occurred.
- Follow-up security hardening committed as `6c300f47f2e132ac3b92f57a7e6408719a931544`: payout allocation now takes an immediate SQLite write transaction and rechecks paid/delivered parcel state, final amount, Seller/Delivery assignment and account roles, plus existing allocation rows before writing ledger entries. This prevents stale preflight state from authorizing a payout to a changed assignment and serializes duplicate allocation attempts. The existing payout-allocation regression suite includes concurrent duplicate-request coverage. CI for this follow-up commit is pending; do not treat it as build-verified yet.
- PR #14 remains Draft, open, and unmerged. Production release gates and physical-device acceptance remain outstanding.

- Additional assignment hardening committed as `bb94852b63f02025a3cf7740c8f204116d716263`: parcel pickup assignment now uses an immediate write transaction and rechecks that the parcel is still BOOKED, PAID, priced, unassigned, and in the same pickup block, while the selected Delivery Partner remains active, Owner-approved, and eligible for that block. The parcel status change, event, and audit record remain in one transaction. CI for this follow-up commit is pending; physical-device and end-to-end workflow checks remain required.

## Latest verified four-app test build — 2026-12-28 (Build #1573)

- GitHub Actions PR validation run [52165471146](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52165471146) completed successfully for PR #14 head `95b578ea109c5f4324b438d0a1797cc6ba9e1629`. Both `backend-test` and Android `build` jobs completed with success.
- Backend JavaScript syntax checks, the complete backend test suite, and production-container build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest/checksum generation and artifact upload passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17998341593`, 10,568,721 bytes; GitHub SHA-256 `706a6008512dd6be5533e31bfcf01eb2172203a02ad682468afa6c66248d26e1`) was downloaded. The ZIP opened successfully and all four APK SHA-256 entries independently matched `SHA256SUMS.txt`.
- APK SHA-256: Customer `a908249e442fc2d7ce8de4077027a4db4f6d8c89edf28848d6cbc654a8a9e481`; Delivery `ab27e04d95d20bdd35a398fbac19c4ead7292dd0259c4a1854a29c284299f63f`; Owner `c305ea2d71d5e0128320c00aa05c3830873229ce20ff074f0a89de4659a811e8`; Seller `c68f7f851ae252c4d3b3def5aa7205cc8320b3fdd2587ea79f8789ff291f0cb5`.
- The manifest records PR validation merge commit `0b441df8b2d9733e876bb1498156f0d6947ac376`; the GitHub workflow run is associated with PR head `95b578ea109c5f4324b438d0a1797cc6ba9e1629`. The manifest SHA is the CI merge-validation ref, not a merge of PR #14 into `main`.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft, open, and unmerged; no production deployment, paid provider activation, payment collection, or public release occurred.

## Latest verified test build — 2026-12-27 (run #1561)

- GitHub Actions run `52164292280` completed successfully on commit `477414059f1aa0fcff6032c325c98e8c188e39d6` (PR #14 working branch).
- Both `backend-test` and Android `build` jobs passed. The backend job completed its test suite and production-container build; Android built Owner, Customer, Seller and Delivery Debug/Test APKs.
- Artifact `Najakat-Express-Test-APKs` (ID `17997253319`, 10,568,722 bytes) was created and remains available until `2027-03-27T20:06:14Z`. GitHub reports artifact digest `sha256:f3b8b34e28f3c56590367bc80e4c4240a218fb48f83a0762e95a433af1b330f5`.
- The latest navigation change hides Customer Product Catalog & Cart and Seller Online Order Management from launch navigation while preserving their source code for possible future scope. The initial launch remains parcel-delivery focused.
- This is a Debug/Test artifact, not a production-signed release. PR #14 remains open, Draft and unmerged. No production deployment, paid provider activation, payment collection, or public release was performed.
- Remaining launch gates include physical-device acceptance for all four roles, production database persistence and tested encrypted backup/restore, final production HTTPS and proxy/rate-limit configuration, verified UPI reconciliation, lawful OTP/SMS setup and spending approval, privacy/store review, and explicit Owner release approval.

## Latest verified test build — 2026-12-27

- GitHub Actions run `52130356496` completed successfully on commit `28700da7444a80aa4837971495bec84d28903864`. Both the complete backend test job (168 tests) and four-app Android test build job passed.
- The run produced the `Najakat-Express-Test-APKs` artifact (ID `17984162922`; 10,485,222 bytes), containing the four Owner, Customer, Seller and Delivery test APKs. It expires `2027-03-27T15:29:21Z`.
- These are Debug/Test APKs, not production-signed release packages. The workflow did not deploy production, enable payment collection, configure paid OTP/SMS, or publish to Google Play.
- PR #14 remains open, Draft and unmerged. Checkout remains design-only and disabled. Physical-device acceptance, persistent production database and backup/restore testing, verified UPI reconciliation, lawful OTP/notification setup, privacy/store review, and explicit Owner release approval remain outstanding.

## Release retention hardening and verified CI — 2026-12-26

- Added a protected manual production release workflow. It runs backend syntax checks and the complete backend test suite, then (only on `main`, with a protected production environment and configured production URL/signing secrets) builds four signed Release APKs and four Play Store AABs, verifies signatures, and creates SHA-256 checksums.
- Added a 90-day Actions artifact plus a GitHub Draft Release containing the signed APK/AAB files, release information, and checksums. The draft is not automatically published; it remains subject to repository access controls and can be published only after Owner review. No production release has been run or approved.
- Workflow changes were committed on the working branch at `2379b20e297dd2671a21a17dfe5b05906bca5551`; runbook updated at `a067d3ff80e514ebcc5b5a3419d3f26f7d2eb1f8`.
- CI for workflow commit `2379b20e297dd2671a21a17dfe5b05906bca5551`: push run #1312 (ID `51913548931`) and PR run #1313 (ID `51913553889`) both completed successfully. Backend syntax checks, complete backend tests, production-container build, and four Android Debug/Test APK builds passed.
- PR-validation test artifact `Najakat-Express-Test-APKs` (ID `17898272341`, 10,469,438 bytes) expires `2027-03-26T07:09:31Z`. It is a temporary Debug/Test download, not a production release. The separate signed-release Draft Release path is configured but has not yet been exercised because it requires an Owner-approved production URL and signing credentials on `main`.
- Remaining no-go gates: merge/review of PR #14; production database with persistent storage and tested encrypted backups/restore; final HTTPS API and monitoring; real phone installation and end-to-end tests for all four roles; completion/removal of placeholder actions; verified UPI reconciliation; lawful OTP/SMS provider configuration and spending approval; privacy/legal/store declarations; signed release key securely backed up; explicit Owner approval. No paid service, live payment, public release, or production deployment was activated.

## Security hardening and verified Build #1097 (2026-12-24)

- Tightened the legacy public sequential tracking-ID lookup to 5 requests per IP per 15 minutes while retaining temporary compatibility for existing customer links. The separate random-token public lookup remains at 20 requests per IP per 15 minutes. Authenticated operational routes are not affected.
- Updated the legacy tracking rate-limit regression test to assert five successful compatibility requests followed by HTTP 429 and a safe message directing customers to the secure Tracking QR/link.
- GitHub Actions push run #1097 (ID `51622394601`) completed successfully on commit `88a363339ee14fac276197f377143f0584a17576`. Backend syntax checks, complete backend tests, production-container build, and all four Android Owner, Customer, Seller, and Delivery Debug/Test APK builds passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17783017144`, ZIP size 10,403,522 bytes; GitHub SHA-256 `9a5befa3f9ca5299a48e1775c45414ae42820cbab2aaa4d956b537cbef2707ec`) was downloaded. ZIP integrity passed and the downloaded SHA-256 exactly matched GitHub's digest.
- Artifact manifest identifies commit `88a363339ee14fac276197f377143f0584a17576` and all four APKs as Debug/Test, not production-signed. APK sizes: Customer 2,759,629 bytes; Delivery 2,758,569 bytes; Owner 2,762,753 bytes; Seller 2,758,696 bytes. All four APK checksum entries matched `SHA256SUMS.txt`.
- This is a transitional mitigation, not the final migration: the legacy public tracking-ID route still returns limited parcel status for up to five requests per IP per 15 minutes. Complete customer-app secure-token migration and eventual retirement of public sequential-ID lookup remain required before public production launch. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft, open, and unmerged.

## Latest evidence — Build #1090 (2026-12-24)

- GitHub Actions run #1090 (run ID `51621251715`) completed successfully. Both `backend-test` and Android `build` jobs passed; backend syntax checks, the complete backend test suite, production-container build, and all four Owner, Customer, Seller, and Delivery Debug/Test APK builds succeeded.
- Artifact `Najakat-Express-Test-APKs` (ID `17783225191`, ZIP size 10,403,511 bytes; GitHub SHA-256 `30a4ec18ed70ad4cc54a47ee802c6f09bce9b15858919ee26539723a4d328b61`) was downloaded. ZIP integrity passed and the downloaded SHA-256 exactly matched GitHub's digest.
- All four APKs were identified as Android package files. Every checksum in `SHA256SUMS.txt` matched:
  - Customer (2,759,626 bytes): `054926f5b682adfabec64a8d2df8fa9bc25849069d4f74356359ff983ef4971a`
  - Delivery (2,758,570 bytes): `d96241a480c60c485636a52bc0f672258e04874b41e38123dc846e504a2b92f9`
  - Owner (2,762,751 bytes): `5340406968f9db5111e04a30cee108a156fde88a53fea4d44e3e8356c920cc8c`
  - Seller (2,758,692 bytes): `8b33627a0e168cd4aa78bf4e5ca9b65073f88ed7ee3492342cc8439e5048b3a6`
- Artifact manifest records validation commit `d6702b80e6d8af754cd6c0e31146b3d0aba3fa32`; workflow run is associated with branch commit `e3f7ea9846d20625c54193692d16dc7b96922bee`. These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production release gates remain outstanding. PR #14 remains Draft, open, and unmerged.

# Latest evidence — Build #899: company helpline dialer (2026-12-23)

- Build #899 (push run ID `51368003995`) completed successfully on source commit `42e78842bc69631d2cf4f70fdd2fbaaa255a9529`. Both `backend-test` and Android `build` jobs completed with success. Backend dependency install, JavaScript syntax checks, complete backend tests, and production-container build passed; Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Artifact `Najakat-Express-Test-APKs` (ID `17677782062`, ZIP size 10,219,764 bytes; SHA-256 `66af445880ee4b0ecbaca02368bba38fa83a16945269b6f66d8f59e691548fd9`) was downloaded. ZIP integrity passed, and all four APK checksum entries in `SHA256SUMS.txt` matched the extracted APK files.
- APK SHA-256: Customer `e7db7658ae1591a32da3774568507eaf6c880930042cbe40ad2958a173fb1032`; Delivery `b63e6a72d1a5698bc1b63f8e4ab2287643ba2acb3cdea6ec5d208d6d15097bd8`; Owner `2e652a955de7ddef47dbfb66358aaa5a88a4ec2222a6dc0ac6898f5b3cf5c134`; Seller `aabf0f38ddd120bcb0e4388772240bd0f944897e0aeaa42d60e8a17c4b3d3688`.
- The shared Android Support screen now displays company helpline `9315011389` and opens the system dialer with `ACTION_DIAL`. It does not request `CALL_PHONE`, initiate a call automatically, or require a runtime phone permission. The user must confirm the call in the dialer. Physical-device behavior still needs acceptance testing.
- These are Debug/Test APKs, not production-signed releases. PR #14 remains Draft, open, and unmerged. No production deployment or Play Store publication occurred.

# Latest evidence — Builds #895 and #896 (2026-12-23)

- Build #895 (push run ID `51361118068`) and PR validation Build #896 (run ID `51361130493`) both completed successfully. For both runs, `backend-test` and Android `build` jobs completed with success.
- Both runs built the four Owner, Customer, Seller, and Delivery Debug/Test APKs. Build #895 artifact ID `17674338892` (10,218,708 bytes) and PR validation #896 artifact ID `17673864905` (10,218,704 bytes) were downloaded.
- Both ZIP archives passed integrity testing. All four APK checksums in each archive's `SHA256SUMS.txt` matched the extracted APK files.
- Build #895 manifest identifies source commit `65c6fd17505058f3c673636447c340b8608f0c0e`. APK SHA-256: Customer `034678b284a60b4bd65ffadee76bddfcd7d75d6216a59ee3f51f84b48082a5f7`; Delivery `aeb45c9fb8ad444e94ec6e188bf71752ca29095772a98c6f0c3419f817945b77`; Owner `2497afe8196e0ba7a52de256624bf137440d398aaa9fbbc5cb06955686ff2074`; Seller `c059aa8732dec595daf2f999312673b039325f541b39a8fc034928631c86967c`.
- PR validation #896 manifest identifies validation commit `455b5a56a439a315dca9244bbe6e175ea998b3e1`. APK SHA-256: Customer `84d8986b8847743d3ede5e53d3a1ca44a3e6dc988fa8c9cb874222a9f9384e59`; Delivery `6d48874045e689c70af0113f79ae25f7ab779cdb67b763f0aeed678eda2fa043`; Owner `c13b34386903b3f0d92d3e48ef30222f64eba82b531c6a7364d9cf14744b68ee`; Seller `dedb6e7d8367ede8cedba4e41ba6d6c1c46f150a4eda6cbff234c586499748f3`.
- These are Debug/Test APKs, not production-signed releases. CI does not replace physical-device acceptance. PR #14 remains Draft, open, and unmerged; no production deployment or Play Store publication occurred.

# Latest evidence — Builds #883 and #884 (2026-12-23)

- PR validation Build #883 (run ID `51343714221`) completed successfully: `backend-test` and Android `build` jobs both passed. The test artifact (ID `17667342886`, ZIP size 10,218,690 bytes, SHA-256 `386693765279f7c47862dbb3467fb183496bdaad9fe18294f4ed8e997eb7e590`) was downloaded; ZIP integrity passed and the downloaded digest matched GitHub's artifact digest. All four APK checksum entries passed.
- PR validation Build #884 (run ID `51343725988`) completed successfully: `backend-test` and Android `build` jobs both passed. The test artifact (ID `17667261388`, ZIP size 10,218,712 bytes, SHA-256 `a62d1156eca63b4ad5f42d33be4117e7fbd9e00ad7fa07dc45cf6a3767485ccc`) was downloaded; ZIP integrity passed and the downloaded digest matched GitHub's artifact digest. All four APK checksum entries passed.
- Build #883 manifest records branch commit `9099624c6e0fb46d88c11bff523ca9f2bb54c049`; Build #884 PR merge-validation manifest records merge commit `bcb57b752547050f3ea751fcac8895f2edd72800`. Both artifacts contain Owner, Customer, Seller, and Delivery Debug/Test APKs, not production-signed releases.
- APK sizes for #884: Owner 2,712,968 bytes; Customer 2,712,626 bytes; Seller 2,712,600 bytes; Delivery 2,712,606 bytes. The manifest checksum verification passed for all four.
- The production release workflow now restricts the signed-release job to `refs/heads/main` and the GitHub `production` environment. The environment itself still needs to be created/configured in GitHub Settings with required reviewers and protected secrets/variables before any production release can run. No signing secrets were created and no production release was initiated.
- PR #14 remains Draft, open, and unmerged. These CI results do not establish physical-device acceptance or production readiness.

# Latest evidence — Builds #875 and #876 (2026-12-23)

- Build #875 (push run `51288868509`) and PR validation #876 (run `51288877315`) both completed successfully on branch commit `97f659dbde84f53d1063c48e433489eded2c44fa`. Both `backend-test` and Android `build` jobs completed with success.
- Both runs validated the source and generated four Owner, Customer, Seller, and Delivery Debug/Test APKs. Build #876 artifact ID `17644620442`, ZIP size 10,218,687 bytes, GitHub SHA-256 `8c2097d4d15a263184abcdde5e231ce41d9b08a0072a69a011d9b22063a60321`.
- Build #876 ZIP was downloaded and passed `unzip -t`. The downloaded SHA-256 matched GitHub's digest exactly. All four APK checksums in `SHA256SUMS.txt` passed: Customer, Delivery, Owner, Seller.
- Manifest identifies the APKs as Debug/Test, not production-signed. These CI results do not prove physical-device acceptance or production readiness.
- PR #14 remains Draft, open, and unmerged. No production deployment, paid service activation, payment-provider activation, or public release was performed.

# Latest evidence — Build #872 and UPI payment release gate (2026-12-23)

- Build #872 (run ID `51288109615`) completed successfully on branch commit `9f0370f98eec6068aa401153131ea643413e7ffc`. Both `backend-test` and Android `build` jobs completed with success. Backend syntax checks, complete backend tests, and production-container build passed; all four Owner, Customer, Seller, and Delivery Debug/Test APKs were built.
- Artifact `Najakat-Express-Test-APKs` (ID `17644445085`, ZIP size 10,218,710 bytes; GitHub SHA-256 `2641e82ec4ba78cd4f363bd01cbd76ce1fbef7bb2fd1915cd4f0ee23eab56c37`) was downloaded by the GitHub connector. The ZIP passed `unzip -t`; its downloaded SHA-256 matched the GitHub digest, and all four APK checksums in `SHA256SUMS.txt` matched.
- The Owner API currently has a cash-only confirmation endpoint. It explicitly rejects UPI parcels and says UPI must be verified by a payment gateway. The database can store UPI payment rows and a unique transaction reference, but the reviewed route set does not contain a gateway callback/webhook or a verified UPI reconciliation workflow.
- Therefore, UPI must remain a **production launch blocker**. Never mark an UPI parcel paid from a customer screenshot, QR display, or unverified UTR text. Before enabling UPI, implement a provider-backed signed webhook/status verification or a documented Owner reconciliation process with authoritative bank/UPI statement evidence, duplicate-reference protection, amount/order matching, audit logging, and tests. Do not add a fake “payment successful” action.
- PR #14 remains Draft, open, and unmerged. These are Debug/Test APKs, not production-signed releases. No production deployment, payment-provider activation, or public release was performed.

# Latest evidence — Build #866 and PR validation #867 (2026-12-23)

- Build #866 (push run `51117865838`) and PR validation #867 (run `51117878491`) completed successfully on branch commit `08ecf7f0b5ac1481f2f722f7b0e0f54a5bae266f`.
- Build #866 backend-test and Android build jobs both completed with `success`. The backend test suite passed, and all four Owner, Customer, Seller, and Delivery Debug/Test APKs were produced.
- Build #866 artifact `Najakat-Express-Test-APKs` (ID `17573165741`, ZIP size 10,218,699 bytes; SHA-256 `a9c44ac7e5626018d022835fcbdced7453cc5720d0a315f8012b8d6c8e8b8e7e`) was downloaded. ZIP integrity passed and all four APK checksums in `SHA256SUMS.txt` matched.
- APK sizes and SHA-256:
  - Customer: 2,712,624 bytes; `cb471bebf3fee44893023b51333ea10302427d22e96972487dd3c7caa3b8bcf6`
  - Delivery: 2,712,605 bytes; `c03a400d1676d15df2c1988e5c4f1e672fad528c29c03fcacd91330f1da0f1cb`
  - Owner: 2,712,965 bytes; `1c57888b192e9dcf6f273d7c186df002bf380c555654fc2e6d48fcc6355fd25b`
  - Seller: 2,712,597 bytes; `ce6f5eef7cfafe0c9a04d3eb77359af3d302f67c7afa0c4b8e20e4758eec5ea9`
- The Seller booking security regression is included: bookings from a Seller are accepted only when the account is active and the submitted pickup address and launch area exactly match the Owner-approved Seller profile. The prior role-access test fixture was updated to represent an approved Seller rather than weakening the production rule.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance, production signing, persistent-volume/backup verification, production HTTPS configuration, and other release gates remain outstanding. PR #14 remains Draft and unmerged.

## PIN-to-area coverage gate

- The booking API currently validates PINs as six numeric digits and restricts area selectors to Kasba, Amour, Jalalgarh, and Purnia. It does **not** yet prove that a PIN belongs to the selected operating area.
- The official India Post reference worksheet in `docs/operations/purnia-launch-pin-verification.md` is intentionally partial. A PIN can be shared by multiple post offices/settlements (including Baisi and Amour under 854315), so a PIN-only allowlist would create incorrect acceptance/rejection.
- Do not claim complete district coverage or enable strict PIN-to-area validation until the village/ward-to-post-office mapping is completed, verified against India Post, and approved against actual delivery capacity by the Owner.

## Current evidence — Build #843 and PR validation #844 (2026-12-22)

- Build #843 (push run `51113582929`) validated branch source commit `82749858d7334b7bedfaf70a6247983f7819e7a5`. Backend syntax checks, the complete backend test suite, production-container build, four Android Debug/Test APK builds, manifest/checksum generation, and artifact upload all passed.
- Matching PR validation Build #844 (run `51113597890`) also passed both backend-test and Android build jobs. This is PR validation only; PR #14 remains Draft and unmerged.
- Build #843 artifact ID `17569959717`, ZIP size 10,217,319 bytes, SHA-256 `30f90604453fb8ab8d2e35b289f970c6528fc83f8d213c63802d800ea78d2b94`. The downloaded ZIP passed integrity testing, and all four APK checksum entries matched `SHA256SUMS.txt`.
- Build #843 APK sizes and SHA-256:
  - Customer: 2,712,538 bytes; `66ecdc91fd85379fbf0d1c029d21b173f772e717a8bd5c37541e2939c9546016`
  - Delivery: 2,712,513 bytes; `4b6abc25cae112d038e04fd6f45ad46caa10c73731b676382fc92b523f32a961`
  - Owner: 2,711,799 bytes; `f2219a51f9b885bb5070016220fe3f7716f85476ec444a28e5567ee4a9594254`
  - Seller: 2,712,449 bytes; `979a6c2087fed6ada7219f7b38f8745b617731cc83de1dbae9f3e3d6547e3265`
- Added concurrent duplicate-registration regression tests for Seller and Delivery, complementing the existing Customer race test. Each role must produce one successful registration and one HTTP 409 conflict for simultaneous submissions using the same phone number, with only one user/profile row created.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance, live service verification, and the production no-go gates remain outstanding. No production release or deployment was started.

## Verified Builds #736 and #737 — 2026-12-22

- Build #736 (push run ID `50967449959`) and PR validation #737 (run ID `50967459372`) completed successfully on branch commit `139bb719923ed41d1ac7ed6a0d9ecaa2e7d310e2`.
- Both runs passed backend-test and Android build jobs. Backend syntax checks, complete backend tests, and production-container build passed; Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Build #736 artifact `Najakat-Express-Test-APKs` (ID `17509527236`, ZIP size 9,071,697 bytes; SHA-256 `5f43c7841d5731f7fb22049b241a474fd3b4270cc898abb3aba89040a152553b`) was downloaded. ZIP integrity passed; all four APK checksum entries in `SHA256SUMS.txt` matched.
- APK sizes and SHA-256:
  - Customer: 2,422,695 bytes; `cc140d216ac60120a93d42c25bb63d32fef1a5bfececb75cd955c6f306aea80f`
  - Delivery: 2,422,694 bytes; `40d61b2e40ab88bdd487d73cbaf3342d6094b8365db79ba7d3afa7504310d5e2`
  - Owner: 2,422,505 bytes; `948019e37b10c7f0318a149247e97eeeece01f12eb0d72329880ff77363ff5a3`
  - Seller: 2,422,728 bytes; `7f92c9620947e108af4b0991a2969261ac382da2b5ad54f7763e88bf0eae169d`
- Public parcel tracking now has a dedicated per-IP limit of 20 requests per 15 minutes, and the regression test verifies that the 21st request is rate-limited. Both CI runs passed this test.
- The limiter currently uses the process-local default store. A shared store is still required for multi-instance production; trusted proxy IP handling must be configured for the actual host. Sequential tracking IDs and the absence of an unguessable public lookup token remain privacy risks to address before public launch.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Current evidence — Build #715 and PR validation #716 (2026-12-22)

- Build #715 (push run `50961797721`) validated branch source commit `897caa15f8061b8436d73524fd4cd90d845ea21f`. Backend syntax checks, full backend tests, production-container build, four Android Debug/Test APK builds, manifest/checksum generation, and artifact upload all passed.
- Build #716 (PR validation run `50961805125`) validated the same source branch head; both backend-test and Android build jobs completed successfully. This is PR validation only, not a merge into `main`.
- Build #715 artifact ID `17506806740`, ZIP size 9,070,206 bytes, SHA-256 `6c2237648b8214f38b6777f4ae22ec058f1d8c1d0a2d31f9d0c386d4da4f294f`. Downloaded ZIP passed integrity testing; all four APK checksums matched `SHA256SUMS.txt`.
- Build #715 APK SHA-256: Customer `f528fb3d339010f02448753b066b13c0ee61c2add1aec3046874ff731b52a2b5`; Delivery `005516f1b1850cf21507d21330d1d9aa2cdfb976617d62aa9b48056f604ba30b`; Owner `85bfdf86d28b39f01b0f6cfddc3041fca475f7e949e5ead2d35d5dca5046ec17`; Seller `c325432e9d3f29df8d92a5dec6bba20668b227cdaaf40e272124c58ebcae6aa2`.
- Build #716 PR-validation artifact ID `17506098598`, ZIP size 9,070,190 bytes, SHA-256 `6a6a5272ad59957dd97011fb1f0c9155b42a8b9d00a39592966741e4a665962c`. Downloaded ZIP passed integrity testing; all four APK checksums matched.
- Both artifacts are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft, open, and unmerged.

## Current evidence — Build #713 and PR validation #714 (2026-12-22)

- Build #713 (push run `50956681855`) validated branch source commit `8abea81b7efc6370718f08dd4655e724aede7bcf`. Backend Tests, Android build, manifest/checksum generation, and artifact upload all completed successfully.
- Matching PR validation Build #714 (run `50956690732`) also passed both jobs. Its artifact manifest records PR validation commit `532b4f3d53612bf24e44fed79fed007250c5eba3`; this is PR CI validation only, not a merge into `main`.
- Build #713 artifact ID `17504148172`, ZIP size 9,070,180 bytes, SHA-256 `21a7554eb11fa80236656e7579f31b9dbc925d8d8801a9db1d363a1d2b4a4fdd`. Downloaded ZIP passed integrity testing; all four APK checksums matched `SHA256SUMS.txt`.
- Build #713 APK SHA-256: Customer `f7996c4b59a37ce8b58bca10ffea161bc0674aaffa24f25d66a854e2d5807336`; Delivery `53cedf25a64428ae2f6b9f560447a89cbda09103e45d2a7194c96399db1b9067`; Owner `2e35d6221fcf7f88933b40f38ce18f6e4109fbaa0e48ccc1c1dd4681c7e25b4d`; Seller `2bd79a85f5ab8f7dd33112fd4e210d8d6a5cb92f44f12c8424a22c5985839b53`.
- Build #714 PR-validation artifact ID `17505255528`, ZIP size 9,070,165 bytes, SHA-256 `18369ec89be92ded514bdc0ce669e148eddafcac7ee9ac798d68067ba04b4fc9`. Downloaded ZIP passed integrity testing and all four APK checksum entries matched.
- Both artifacts are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

# NAJAKAT EXPRESS Release Readiness Checklist

## Current evidence — Build #710 and PR validation #711 (2026-12-22)

- Build #710 (push run `50956132482`) validated branch source commit `7e645da7361b656de4fd99c51cca3a2cb0da5c8b`. Backend Tests, Android build, manifest/checksum generation, and artifact upload all completed successfully.
- Matching PR validation Build #711 (run `50956139317`) also passed both jobs. Its artifact manifest records PR validation merge commit `e3b3d0ca70e586be6db81b36186cb3d2b0320c64`; this is CI validation only and does not mean PR #14 was merged into `main`.
- Build #710 artifact ID `17504860880`, ZIP size 9,070,167 bytes, SHA-256 `b94d137e276717995f72178decccbd8c3498d8da34e9556a86b8cce0f7ac70ce`. Downloaded ZIP passed integrity testing; all four APK checksums matched `SHA256SUMS.txt`.
- Build #710 APK sizes and SHA-256:
  - Customer: 2,422,269 bytes; `27dba67c1526cc0c074f1da59746e40ced6ee833c547314f0f064932d73f44a4`
  - Delivery: 2,422,303 bytes; `50493494db9f729d796bd19975c4e0d020309e5868d2e0b11f8ffce1c99ec3f0`
  - Owner: 2,422,077 bytes; `a0f3acc6b80a7e586eb871ee42275933e0bbc9722adcb86399e4918d021e92e6`
  - Seller: 2,422,271 bytes; `870ec1d83b22001a148fb79473617e062093a139449fe2e80e1e9f13cd80c559`
- Build #711 PR-validation artifact ID `17505080973`, ZIP size 9,070,155 bytes, SHA-256 `bcde025c1c74010d3315ffa4600aea6baeee125898aaf564a662aa0383dee2c8`. Downloaded ZIP passed integrity testing and all four APK checksum entries matched.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Previous evidence — Build #706 (2026-12-22)

- Build #706 (push run `50955778575`) validated source commit `baccc5616cdfcce4c0fc4ba5fe690fd39cdc9375`. Backend-test and Android build jobs completed successfully. Matching PR validation Build #707 (run `50955785839`) also completed successfully.
- Backend syntax checks, complete backend tests, and production-container build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest/checksum generation and artifact upload succeeded.
- Artifact ID `17502984892`, ZIP size 9,070,184 bytes, SHA-256 `eb70faca587b6cbf00a5d8272dcbd40afbbbf9b31a21a9d6a2c2026e0f688af9`. Downloaded ZIP passed integrity testing; all four APK checksums matched `SHA256SUMS.txt`.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

Audit date: 2026-12-22
Scope: parcel-only launch; Owner, Customer, Seller, and Delivery Android apps.
Current branch: `work/owner-delivery-finance-operations`
Evidence source commit: `7196ca624a41a8915aee87d3822f1a12c46db0af`

## Previous evidence — Build #702 (2026-12-22)

- Build #702 (push run `50955036565`) validated source commit `0179fcb515778f6e10401159b6c88e18a785167e`. Backend-test and Android build jobs both completed successfully.
- Backend tests, syntax checks, and production-container build passed; Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Artifact ID `17504281995`, ZIP size 9,070,175 bytes, SHA-256 `aaed76bdc99e1a24d14cdf6661d010528f0eea0a33939e66a084910d340a1c46`. Downloaded ZIP passed integrity testing; all four APK checksums matched `SHA256SUMS.txt`, and each APK archive contains `AndroidManifest.xml`.
- APK sizes: Customer 2,422,274 bytes; Delivery 2,422,306 bytes; Owner 2,422,078 bytes; Seller 2,422,276 bytes.
- APK SHA-256: Customer `0416f913d66287e7c5fe0b00149441d89299cdbcf9ab0af41bd43fe06ef27af7`; Delivery `9511199b681bb88849cc80e68e43bbc742226fde2611424237c9f3ea1ac53e72`; Owner `f7fa9c44390122699520866820177f29a6dc4b052486e0baf01548507c621dc5`; Seller `606aee1dff3ec468129482d65db96241b23cfb87efbd5af4ab4372f5129aaa2c`.
- The manifest identifies Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Current evidence — Build #700 (2026-12-22)

- Build #700 (push run `50954587811`) validated source commit `f3c27f8bcd03ed9e30a35a9f4178254b8fee2d13`. Backend-test and Android build jobs both completed successfully. The matching pull-request validation Build #701 also completed successfully.
- Backend tests, syntax checks, and production-container build passed; Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Artifact ID `17504052526`, ZIP size 9,070,185 bytes, SHA-256 `82336f9990e567ff158e226ab94b225f7e05655bfa34c650827f6627108e93bd`. Downloaded archive passed ZIP integrity; all four APK checksums matched `SHA256SUMS.txt`; each APK contains AndroidManifest.xml.
- APK sizes: Customer 2,422,273 bytes; Delivery 2,422,305 bytes; Owner 2,422,076 bytes; Seller 2,422,274 bytes.
- APK SHA-256: Customer `426f8e5a38c2b9ce0a846f5def0541b227b9d360335fb31645d3b1cd084a852a`; Delivery `38a7e4ec7207ade74743018ba3d1a527775d783ae095aab2f3ffc6fe3ea324fc`; Owner `33910ceaa7abede482e0b29918f7abc7470ed7539cc63117acbaf6702d16dea3`; Seller `874272c9707c07e39a34d57269ea5924e4e233dcdddfed8a11eb5dd70714d3ac`.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Current evidence — Build #698 (2026-12-22)

- Build #698 (push run `50954233997`) validated source commit `34b08c215972c9972c790564c99c96b6227636e0`. Backend-test and Android build jobs both completed successfully.
- Backend syntax checks, complete backend test suite, and production-container image build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Artifact ID `17504185298`, ZIP size 9,070,177 bytes, GitHub SHA-256 `b698bc7a079520bedbeacfbc20ddd47ddfe880128fa3c635b36123317f0b7200`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. APK sizes: Customer 2,422,273 bytes; Delivery 2,422,306 bytes; Owner 2,422,080 bytes; Seller 2,422,273 bytes.
- APK SHA-256: Customer `f9a12ccaabda2550f545b67c84e3a127ce87dc0b49988dd2eb80596ae0bddaf9`; Delivery `5362648279af1322b16c201f27ffff69412a92594c3f599a8487d79ecd6c954a`; Owner `06b326477676206c307383a687ec83e0ccee412485b140af6f3a6ccfc1cc4cad`; Seller `653de14d4ec5dc11e9970eec36328dcc75358794b81f60f0b894108157abbbdb`.
- Artifact manifest identifies Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Current evidence — Build #696 (2026-12-22)

- Build #696 (push run `50953848750`) validated source commit `7196ca624a41a8915aee87d3822f1a12c46db0af`. Both backend-test and Android build jobs completed successfully.
- Backend validation passed Node.js 20 dependency installation, JavaScript syntax checks, the complete backend test suite, and production-container image build. Android validation built all four Owner, Customer, Seller, and Delivery Debug/Test APKs and uploaded the test artifact.
- Artifact ID `17502419496`, ZIP size 9,070,183 bytes, SHA-256 `8e741e462d5d86c83a52825118f3e90e136d90b4c985fb9fce8a6d6672bc9e99`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. APK sizes: Customer 2,422,275 bytes; Delivery 2,422,306 bytes; Owner 2,422,081 bytes; Seller 2,422,274 bytes.
- Artifact manifest identifies Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Previous current evidence — Builds #694 and #695 (superseded)





- PR branch head `3b5fd8efedee0b2c27e1ad2200b8b76b2acbd75a` was validated by Build #692 (push run `50952983687`) and Build #693 (pull-request run `50952989565`). Both backend-test jobs and both Android build jobs completed successfully.
- Backend validation included Node.js 20 dependency installation, JavaScript syntax checks, the complete backend test suite, and production-container image build. Android validation built all four Owner, Customer, Seller, and Delivery Debug/Test APKs and uploaded test artifacts.
- Build #692 artifact ID `17503151766`, ZIP size 9,070,171 bytes, SHA-256 `a3b5679af3fdcef615b5f7376ae88e407091dbca25c21bdea3fdb7a2452c9663`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. APK sizes: Customer 2,422,274 bytes; Delivery 2,422,306 bytes; Owner 2,422,079 bytes; Seller 2,422,273 bytes.
- Build #693 artifact ID `17502742051`, ZIP size 9,070,179 bytes, SHA-256 `b0ec58dd5f67248162c9a6b1ffcdde454647568573228f90029f20fa0a333182`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. APK sizes: Customer 2,422,274 bytes; Delivery 2,422,308 bytes; Owner 2,422,080 bytes; Seller 2,422,275 bytes.
- Both artifacts contain Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Previous current evidence — Builds #690 and #691 (superseded)

- PR branch head `35ea8974fc94c7deb57d1e96f1ca1890e2d75b0a` was validated by Build #690 (push run `50952514312`) and Build #691 (pull-request run `50952523916`). Both backend-test jobs and both Android build jobs completed successfully.
- Backend validation included Node.js 20 dependency installation, JavaScript syntax checks, the complete backend test suite, and production-container image build. Android validation built all four Owner, Customer, Seller, and Delivery Debug/Test APKs and uploaded test artifacts.
- Build #690 artifact ID `17502003113`, ZIP size 9,070,169 bytes, SHA-256 `424431f6a318780e0598fada85a7f7fd9f176d8bd95f3dc8e68cf3c41decd618`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. Manifest records source commit `35ea8974fc94c7deb57d1e96f1ca1890e2d75b0a`.
- Build #691 artifact ID `17502128819`, ZIP size 9,070,187 bytes, SHA-256 `ff105cef4ed2b78756b51c46a0f0ef70555c9c87e046b150b4c95c56999674ac`. Downloaded archive passed ZIP integrity; all four APK checksum entries matched `SHA256SUMS.txt`; all four files were identified as Android APK packages. Manifest records validation commit `c04a6e776a622adefcee846b41bc96ab84540ef7`, the PR validation merge ref containing the branch head; this is CI validation only, not a merge of PR #14 into `main`.
- Both artifacts contain Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Historical CI evidence (superseded)

- GitHub Actions Build #570 (push run `50841394644`) and Build #571 (PR run `50841402113`) both passed the backend-test and Android build jobs on PR head `111a2684b9a8b1bf0a93ced6ca054e403c12670e`. Backend checks included JavaScript syntax, all backend tests (including the Owner bootstrap audit-log phone privacy assertions), and the production-container build.
- Build #571 artifact `Najakat-Express-Test-APKs` (ID `17454568475`, ZIP size 9,036,034 bytes, SHA-256 `29fd7809c835247b90aec3f06acd540030162691324ed2aa53f78b6607fe9fd7`) was downloaded and inspected. All four APK checksum entries in `SHA256SUMS.txt` verified successfully. APK sizes: Customer 2,413,550 bytes; Delivery 2,413,614 bytes; Owner 2,414,169 bytes; Seller 2,413,612 bytes.
- Build #571 manifest records PR validation merge commit `9ad457d1c10e94d40346ef428f01114db4f5ca60`, whose commit message confirms it merges PR head `111a2684b9a8b1bf0a93ced6ca054e403c12670e` into base `22f6e5f789c816df80b0bc66f1d7836db234b495`. This was CI validation only; PR #14 was not merged into `main`.
- Build #570 also uploaded a test APK artifact (ID `17455715942`); its CI jobs passed, but that second archive was not separately downloaded/inspected because Build #571's archive was fully verified.

- GitHub Actions Build #563 (run `50772828971`) passed both jobs: backend dependency install, JavaScript syntax, full backend tests, production-container build, Android SDK setup, and all four Android Debug APK builds.
- Artifact `Najakat-Express-Test-APKs` (ID `17424393757`, SHA-256 `7c9baec1d197f424b5cf8c03d3f3c37a35a94be16332b26d5ca818d19589ecb3`) contains four Debug/Test APKs, `TEST-INFO.txt`, and `SHA256SUMS.txt`. The downloaded ZIP was inspected and all four APK checksum entries verified successfully.
- Build #563 was triggered by the PR validation merge ref; its manifest records merge commit `de0f595aa0e8f22cd12cf18b01b9754b8195c3f9`, which includes the branch head above. This was not a merge of PR #14 into `main`.
- Verified APK sizes: Customer 2,413,551 bytes; Delivery 2,413,619 bytes; Owner 2,414,170 bytes; Seller 2,413,615 bytes. These are Debug/Test builds, not production-signed releases.
- Four installable Android application IDs are configured:
  - Owner: `com.najakat.express.owner`
  - Customer: `com.najakat.express.customer`
  - Seller: `com.najakat.express.seller`
  - Delivery: `com.najakat.express.delivery`
- The apps share one Android module and role-specific product flavors. They are separately installable, not four independently maintained source repositories.
- GitHub Actions Build #565 (run `50840653264`) passed both jobs: backend dependency install, JavaScript syntax, backend tests, production-container build, Android SDK setup, four Android Debug APK builds, manifest/checksum creation, and artifact upload.
- Artifact `Najakat-Express-Test-APKs` (ID `17454318454`, ZIP size 9,036,029 bytes, SHA-256 `22904fa8a2505e26fc637d68cb58c83e3c423b67943f2f3816d539f18433697a`) was downloaded and inspected. All four entries in `SHA256SUMS.txt` verified successfully. The archive contains Customer (2,413,548 bytes), Delivery (2,413,617 bytes), Owner (2,414,167 bytes), and Seller (2,413,612 bytes) Debug/Test APKs.
- Build #565 manifest records validation commit `cab7c068ddb2200756357083ed8676647f58258d`; the PR head remains `39976441934f20e8b5efc8ea073934b64a291408`. This is a PR validation build, not a merge into `main`.
- PR #14 is open, Draft, mergeable, and unmerged.

## No-go gates before signed release

- [ ] **Production backend:** deploy the backend to an approved HTTPS domain and verify health, TLS, monitoring, alerting, log retention, and rollback.
- [ ] **Durable database:** configure persistent storage for SQLite at `DATABASE_PATH`; verify data survives restart and redeploy. Configure scheduled encrypted backups and complete a restore drill. Do not use an ephemeral container filesystem.
- [ ] **Production secrets:** generate and safeguard a long-lived Android upload keystore offline; retain encrypted backups. Configure GitHub Actions secrets `NAJAKAT_UPLOAD_KEYSTORE_BASE64`, `NAJAKAT_UPLOAD_STORE_PASSWORD`, `NAJAKAT_UPLOAD_KEY_ALIAS`, and `NAJAKAT_UPLOAD_KEY_PASSWORD`. Never commit or paste the private key/passwords into source or chat.
- [ ] **Production API setting:** configure repository variable `NAJAKAT_PRODUCTION_API_BASE_URL` to the final HTTPS API origin only (no path or trailing slash). Confirm the Android app's compiled API URL points to this service.
- [ ] **Versioning:** confirm the next `versionCode` is greater than every previously uploaded Play Store version code and choose the release `versionName`.
- [ ] **Payment operations:** document cash collection/reconciliation and implement a reliable UPI verification procedure. A QR display or customer assertion is not proof of payment. Never assign or dispatch a parcel as paid without the server's verified payment record.
- [ ] **OTP/notifications:** connect a lawful SMS/WhatsApp provider, validate delivery reports, consent, rate limits, retry/failure handling, and Owner escalation. Until then, do not claim OTP or notifications were sent.
- [ ] **App completeness:** classify every screen/action as operational or disabled. Complete or hide launch-critical placeholders; Owner AI Manager must not be represented as a working AI assistant. Seller Tutor is currently written/offline, not voice/AI.
- [ ] **Physical-device acceptance:** install and test all four signed APKs on supported Android devices. Verify login, role access, booking, tracking, payment states, Seller packing/pickup address, Delivery tasks/OTP, Owner approvals/Hub scan, support cases, app update/install behavior, and failure/recovery cases.
- [ ] **Privacy/legal/store:** publish accurate privacy policy and terms, support contact, Play Console data-safety and app-content declarations, icons/screenshots, and complete applicable business/regulatory review for the actual parcel-only service.
- [ ] **Final release review:** inspect APK/AAB signatures, application IDs, permissions, network security, checksums, version codes, and the production rollback plan.

## Controlled signed candidate workflow

Workflow: `.github/workflows/android-release.yml`

After the required production API variable and upload-key secrets are securely configured, run the workflow from the reviewed default branch. It runs backend tests, builds four signed Release APKs and four Play Store AABs, checks artifact counts, and creates SHA-256 checksums. It uploads a release-candidate artifact only; it does not deploy the backend or publish to Google Play.

Do not run this workflow with a placeholder/test backend or throwaway signing key. A successful signed build is not approval for public launch.

## Explicitly not completed

- No production backend or durable production database is deployed by this repository workflow.
- No real UPI payment gateway/reconciliation provider or SMS/WhatsApp OTP provider is configured here.
- No production signing keystore has been created or supplied.
- No physical-device acceptance test has been recorded.
- No Play Store publication, production deployment, or paid service activation has been performed.
- Debug APKs are not production releases.

## Release decision

**Status: NOT READY FOR PUBLIC RELEASE.** The codebase has a passing Debug CI build and a prepared signed-release workflow. The no-go gates above must be closed and evidenced before a signed candidate is approved for internal testing, and public rollout requires a separate explicit Owner approval.


## Company commission ledger and verified Build #576 — 2026-12-21

- Added an explicit `COMPANY_COMMISSION` ledger entry during Owner payout allocation. The company-retained amount is calculated as the collected parcel amount minus Seller and Delivery Partner earnings; existing validation prevents the combined partner payouts from exceeding the collected amount.
- The company commission entry is recorded as `APPROVED` to represent retained company revenue. Seller and Delivery Partner earnings remain `PENDING`; this ledger record does not claim that an external bank transfer occurred.
- Expanded `backend/test/ownerPayoutAllocation.test.js` to verify Seller-originated and Customer-originated allocation amounts, statuses, owner attribution, and duplicate-allocation protection.
- Source commits: `6c4d171315b4a59c45f0d1c9295465283e15dbde` (route) and `8095e193c853144cd6da37d70d4ed5d252d28065` (tests).
- GitHub Actions Build #576 (run `50842484326`) completed successfully on the PR validation merge commit `a1638c4aaef21c599fcd44cef982721a3a414c4c`. Both backend-test and Android build jobs passed. The manifest confirms that this validation commit includes PR head `8095e193c853144cd6da37d70d4ed5d252d28065`.
- Downloaded artifact `Najakat-Express-Test-APKs` (ID `17454883181`; ZIP SHA-256 `6c11253fba579c79eff576c050a6eb46081c41bc52b606c5c112dd3e538c6caf`). It contains Owner, Customer, Seller, and Delivery Debug/Test APKs. All four APK checksums verified successfully:
  - Customer: `8f61520a72c2e83dbea0d2ba8248e1321aab495258a22ca6af74bc6bc7f281d2` (2,413,548 bytes)
  - Delivery: `6e88b1cad02b2a6d538df5b2dec5fa7fab59fcb163b115f699f1edf492551c34` (2,413,614 bytes)
  - Owner: `fcfcea5a33789fadbae0123d4906b07a650f3236a4415dea4256409abe4cc3ef` (2,414,166 bytes)
  - Seller: `3d1b6d9c8fd30a3245f85d2cc6d4d95d4fed15a40fe44495d61664fbbb9631e5` (2,413,611 bytes)
- These are Debug/Test APKs, not production-signed releases. Build #575 remains a stale push run and is not used as the verification evidence; Build #576 is the successful PR validation run.
- PR #14 remains Draft and unmerged. Production hosting, durable database/restore, UPI reconciliation, OTP provider, physical-device acceptance, signing, and legal/store gates remain outstanding.


## Verified Build #577 — 2026-12-21

- GitHub Actions run: `50842904528` (Build #577), PR validation event; backend-test and Android build jobs completed successfully.
- Backend JavaScript syntax, backend tests, and production Docker container build all passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17455647243`), ZIP SHA-256 `c934a69a180b64c0aafaa7ed9d65e072046eb014786a999443de49049403559f`.
- Artifact manifest commit: `551c85b5f5fea0e65de204ca97e725cf9b807656`.
- Downloaded and checked all four Debug/Test APK checksums successfully:
  - Customer: 2,413,548 bytes
  - Delivery: 2,413,614 bytes
  - Owner: 2,414,166 bytes
  - Seller: 2,413,610 bytes
- APKs are not production-signed. Build #577 does not constitute a public release.


## Verified Build #589 — 2026-12-21

- GitHub Actions PR validation run: `50847767501` (Build #589), head `b12c9b4e4afdf391e11beb59042c7a73d6bbb0bf`; both backend-test and Android build jobs completed successfully.
- Backend JavaScript syntax, complete backend test suite, and production Docker container build passed.
- Android build produced Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest and SHA-256 checksum generation passed.
- Artifact: `Najakat-Express-Test-APKs` (ID `17458715636`), ZIP SHA-256 `293507ffe8f63d1abd0bd1c9105a1a27f97da3c1ba5855b4ded464eb531949e2`.
- Manifest records validation merge commit `7ce55553d82ad88c33ac7d995c2f0c1a753a1bef`. This is a PR validation merge ref, not a merge of PR #14 into `main`.
- Downloaded and verified all four APK checksum entries in `SHA256SUMS.txt`:
  - Customer: 2,416,867 bytes
  - Delivery: 2,416,787 bytes
  - Owner: 2,416,536 bytes
  - Seller: 2,416,926 bytes
- These APKs are Debug/Test builds, not production-signed releases. PR #14 remains Draft and unmerged. Production deployment, signing, physical-device acceptance, UPI reconciliation, OTP provider, and legal/store gates remain outstanding.


## Verified Build #591 and #590 — 2026-12-21

- GitHub Actions Build #591 (PR run `50848231596`) and Build #590 (push run `50848224527`) both completed successfully on PR branch head `08e9bdbf3cec0c55a44ba93d3dc156da301a736c`.
- Both runs passed backend JavaScript syntax, the complete backend test suite, and production Docker container build. Both Android builds completed all four Debug APKs and generated manifests/checksums; artifact upload succeeded.
- Build #591 artifact `Najakat-Express-Test-APKs` (ID `17458392791`, ZIP size 9,048,800 bytes, ZIP SHA-256 `21e2fc5fbe999f7591e8648e092e51cbdd24b239c33ddcb6e4100b119fa5f722`) was downloaded and inspected. All four APK entries in `SHA256SUMS.txt` verified successfully:
  - Customer: `44b96d462f5f313d47cd5f1e9b6a12bfb6f7b98d09b3482f8e4d6f21d897307e` (2,416,869 bytes)
  - Delivery: `25ed4f479f8eec7771d80ce1608bf718393afeb7306cae0891f1a3585b48d46c` (2,416,787 bytes)
  - Owner: `8680349ce1e59fa05258a5d66acaaba81ef333b69839ca9a2d309829b89ccad8` (2,416,536 bytes)
  - Seller: `5f988676cc53428bade67d7a25d90cea3830748a7a7c77dba197af951792491a` (2,416,925 bytes)
- Build #591 manifest records PR validation merge commit `6a0dd27b0033b774ea810e9cc41262e344d95657`, which merges PR head `08e9bdbf3cec0c55a44ba93d3dc156da301a736c` into base `22f6e5f789c816df80b0bc66f1d7836db234b495`. This is CI validation only; PR #14 remains unmerged.
- Build #590 artifact ID `17456659169` also uploaded successfully (ZIP SHA-256 `7cd950006e713078ac082399368b65e4bc5b2a2a7f5eb309b3ebc3b3c94c8ce3`); it was not separately downloaded because Build #591's artifact was inspected.
- These are Debug/Test APKs, not production-signed releases. Production hosting, durable database/restore, UPI reconciliation, OTP provider, physical-device acceptance, signing, and legal/store gates remain outstanding.

## Verified Build #592 and #593 — 2026-12-21

- Both GitHub Actions runs completed successfully on branch head `49ac5879fa39e80041f786fdcb7e74d745b80726`: Build #592 push run `50848907271` and Build #593 pull-request run `50848915606`.
- Both runs passed the backend-test job (Node.js 20 dependency install, JavaScript syntax, backend tests, and production Docker container build) and Android build job (Java 17, Gradle, Android SDK, four Debug APK builds, manifest/checksum creation, and artifact upload).
- Build #593 artifact `Najakat-Express-Test-APKs` (ID `17457333883`, 9,048,798 bytes) was downloaded and inspected. ZIP SHA-256: `c0c3f2f0a1379a0b50325eb8b0549f406c2255559a16cfd0c00d028af76f4552`; it matches the GitHub artifact digest.
- All four APK checksum entries in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,416,868 bytes
  - Delivery: 2,416,790 bytes
  - Owner: 2,416,537 bytes
  - Seller: 2,416,928 bytes
- Build #592 artifact ID `17458137386` also uploaded successfully (9,048,793 bytes; ZIP digest `90e141a042c3c48ed8a6ad80e692dd568f3caf0fecc5f4813bfcb48934a780fa`); it was not separately downloaded/inspected because Build #593's archive was inspected.
- These are Debug/Test APKs, not production-signed releases. PR #14 remains Draft and unmerged. Production backend hosting, durable database/restore, UPI reconciliation, OTP provider, physical-device acceptance, production signing, and legal/store gates remain outstanding.


## Verified Build #602 — 2026-12-21

- GitHub Actions PR run #602 (run ID `50851758631`) completed successfully on branch head `4a6ebb086f9d66f7c341a69045f1e7b385fefb6d`.
- Both jobs passed: backend JavaScript syntax, complete backend tests, production-container build, and Android build of all four Debug/Test APKs.
- Artifact `Najakat-Express-Test-APKs` (ID `17460840342`, ZIP size 9,048,809 bytes, GitHub SHA-256 `6909ddfe28f327bfcbf81fc20ff4d0517adbfdb5bc22a722fa2f41a7a8445360`) was downloaded and inspected. ZIP integrity passed and all four APK checksums in `SHA256SUMS.txt` matched:
  - Customer: 2,416,870 bytes
  - Delivery: 2,416,790 bytes
  - Owner: 2,416,538 bytes
  - Seller: 2,416,928 bytes
- This build includes the Support status-only update regression test: updating a case status without submitting a new Owner note preserves the existing private note. Backend tests passed.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates above remain outstanding. PR #14 remains Draft and unmerged.


## Verified Build #635 — 2026-12-21

- GitHub Actions PR run #635 (run ID `50859655904`) completed successfully on branch head `678c04e0edfdf833dd6cbc014bde295f8954a2c3`.
- Backend job passed dependency installation, JavaScript syntax checks, the complete backend test suite (including the corrected Support pagination regression test), and the production-container build.
- Android job passed Java 17/Gradle/Android SDK setup, all four Debug APK builds, test manifest/checksum creation, and artifact upload.
- Artifact: `Najakat-Express-Test-APKs` (ID `17461953676`, ZIP size 9,057,489 bytes; GitHub artifact digest `sha256:7d767f216368eeec4a6dcf791dca92dba800c9ba0faad3ace9e1895a5b400724`).
- Downloaded ZIP integrity passed. All four APK checksums in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,419,223 bytes; SHA-256 `d9153b7729d92f6b6d640a853e5c23a9dfe9fd01d1ea42f2a711a3dcf4945034`
  - Delivery: 2,419,227 bytes; SHA-256 `b56d0cff5a94cfbba589093305790e7b0420af50e8866ea931026458563e78fb`
  - Owner: 2,418,852 bytes; SHA-256 `b29cab7bf52bbaeb2faba28b31adb1e995f05163c93c4c7c42036a873e3def72`
  - Seller: 2,419,303 bytes; SHA-256 `188a091b91f4a23a6a2ebd01d8943128f05e3dbf8a5d5f6fbd9d96467b98406c`
- These are Debug/Test APKs, not production-signed releases. CI success does not replace physical-device acceptance. PR #14 remains Draft and unmerged; all production no-go gates above remain in force.




## Verified Build #637 — 2026-12-21

- GitHub Actions PR run #637 (run ID `50860275313`) completed successfully. PR branch head was `dbf6e96f5cbc4f5ef2f3fd293142d392af042c39`; the artifact manifest records validation merge commit `4ec80e431da9079efd7d4c351302ee1955d21a06`. This is a PR validation merge ref, not a merge of PR #14 into `main`.
- Both jobs passed: backend dependency installation, JavaScript syntax checks, complete backend tests, production Docker container build, Java 17/Gradle/Android SDK setup, four Debug APK builds, manifest/checksum generation, and artifact upload.
- Artifact: `Najakat-Express-Test-APKs` (ID `17463307575`, ZIP size 9,057,479 bytes; GitHub digest `sha256:ea81052b02c84be822e1051bd586a833156fde3eb6904a2e5fc543969e4ed957`).
- The downloaded ZIP passed `unzip -t`; its four APK checksums in `SHA256SUMS.txt` all verified successfully:
  - Customer: 2,419,226 bytes; SHA-256 `851753e224d23b80b30069574728e9c7f0d574051fc80a45e0f65d8bb6d322b5`
  - Delivery: 2,419,228 bytes; SHA-256 `d5b3d1b92c4e36c3710c2ffaf523db257ff0cb7499f652c71678f17baea2ab50`
  - Owner: 2,418,855 bytes; SHA-256 `80b041a94e4d65903a5d64e813bc9820fc1171d05712f7fba0b77648ae96c350`
  - Seller: 2,419,302 bytes; SHA-256 `e639ac028c7a7002a4349dbe8193d3139addc9444d45690ba2c1ef4618ee2c6a`
- Build #636 (run ID `50860257643`) also completed successfully on the same branch head.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## Final preparation gaps and Owner-provided decisions — 2026-12-21

The following are not safe to invent in source code or legal documents. They must be confirmed before a public release. This is a preparation register, not a request to share passwords or private signing keys in chat.

### Business identity and customer-facing legal information
- [ ] Confirm the legal business/operator name to display in policies and invoices (brand remains **NAJAKAT EXPRESS**).
- [ ] Confirm the public support phone/email and postal business address for customer complaints and privacy requests.
- [ ] Confirm who is the data controller/operator and the process for account/data deletion, correction, retention, and grievance handling.
- [ ] Have an India-qualified legal reviewer check the privacy notice, Terms of Service, parcel prohibited-items policy, cancellation/return/refund policy, Seller/Delivery Partner terms, and complaint escalation process.
- [ ] Publish the reviewed policy URLs and make them accessible in each app and the Play Store listing. A source-code checklist is not a published privacy policy.

### Pricing and field operations
- [ ] Approve the parcel tariff table: base charge, distance bands, weight bands, extra-weight surcharge, remote-area surcharge (if any), cancellation/return charges, and who bears each charge.
- [ ] Confirm the exact non-perishable item acceptance/rejection list, packaging standard, declared-value handling, damage/loss complaint process, and prohibited/unsafe goods.
- [ ] Confirm operating hours, pickup cut-off, delivery attempts, cash collection/settlement schedule, and Seller/Delivery Partner payout cycle.
- [ ] Complete village/ward/post-office/PIN mapping and Owner-approved service coverage. A PIN-only allowlist is unsafe because one PIN can serve more than one locality.
- [ ] Confirm pilot staffing and a manual fallback for missed pickup, failed delivery, payment dispute, damaged parcel, and service outage.

### External service and cost decisions
- [ ] Select hosting provider, region, persistent storage size, backup destination/retention, monitoring, and domain. Obtain a current written quote before activating a paid plan.
- [ ] Select UPI provider and complete merchant KYC, webhook/signature verification, settlement reconciliation, refund workflow, and test transactions. Do not accept a QR screenshot as payment proof.
- [ ] Select SMS/WhatsApp provider and complete business verification/template approval, consent wording, sender identity, OTP delivery and failure tests. Do not promise automated OTP until tested.
- [ ] Decide whether customer support is Owner-operated or staffed, and publish support hours and escalation response targets.
- [ ] Obtain current Play Console account/registration requirements and confirm the account owner before any payment or app submission.

### Security and release operations
- [ ] Configure trusted reverse-proxy IP handling for the actual hosting provider; do not enable unrestricted `trust proxy`.
- [ ] Move rate-limit counters to a shared store if more than one backend instance is used; test rate-limit behavior across restarts/instances.
- [ ] Configure alerting, log access/retention, secret rotation, database backup automation, and a successful staging restore drill.
- [ ] Create and securely back up the Android upload keystore offline. Add only the four required protected GitHub secrets through GitHub Settings; never send secrets to the assistant/chat.
- [ ] Set the production HTTPS API origin and verify it with a staging release build. Confirm versionCode against any previously uploaded Play Store version.
- [ ] Perform physical-device acceptance for all four APKs and retain redacted test evidence. CI success does not replace device tests.
- [ ] Complete a security/privacy review and Play Console declarations against the actual app behavior and SDK data collection.

### Guardrails
- No production Owner account has been bootstrapped; wait until production hosting, secrets, database, and security controls are ready, then obtain explicit Owner approval.
- No paid hosting, domain, UPI, SMS/WhatsApp, or Play Console service has been activated by this repository work.
- No production deployment, public release, or PR merge is authorized by this checklist.
- **Release status remains NOT READY FOR PUBLIC RELEASE** until every applicable gate is evidenced and explicitly approved.


## Verified Build #642 and #643 — 2026-12-21

- Both GitHub Actions runs completed successfully on branch head `89a2c3015755a013452267aeda15c1259775b9fe`: Build #642 push run `50861088691` and Build #643 pull-request run `50861098765`.
- Both runs passed both jobs: backend-test (JavaScript syntax, complete backend test suite, and production Docker container build) and Android build (four Debug/Test APKs, manifest/checksum generation, and artifact upload).
- Build #643 artifact `Najakat-Express-Test-APKs` (ID `17463478165`, 9,057,481 bytes) was downloaded and inspected. ZIP SHA-256: `00826ec04b0e754b901f51d7a577f0c5b044ada7d9f86509b2be83879b62ffac`, matching the GitHub artifact digest. ZIP integrity check passed.
- All four APK checksums in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,419,224 bytes; SHA-256 `a8183ec922375da96a31cfe0f3cdc450bb1701398fa9f271c6c3ebccb55f9ee5`
  - Delivery: 2,419,229 bytes; SHA-256 `323e9529e9d05c3c4a824646802c54a130e1178c2694be5f7f7bf735bc21e80b`
  - Owner: 2,418,856 bytes; SHA-256 `c3b1b70fb9687ba50426525b82b43d7bc385218f7d7e30421c5bd4f7f1278023`
  - Seller: 2,419,304 bytes; SHA-256 `b9cd98f8635852f96f57c8c878d97fae158ecc6dee2f1f665c79f2905162aa04`
- Build #643 manifest records validation merge commit `f3bc6f82a77f0585e6005fbf0f7913ed99fdfbfc`; this is a PR validation ref, not a merge of PR #14 into `main`.
- Build #642 artifact ID `17463813082` also uploaded successfully (9,057,480 bytes; GitHub digest `sha256:2c40dfa3553c994ec22f3a67572adbb99aebb52e011e34f71cbc753ff63cf932`); it was not separately downloaded/inspected because Build #643's archive was inspected.
- These remain Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates above remain outstanding. PR #14 remains Draft and unmerged.


## Verified Build #656 — 2026-12-22

- GitHub Actions Build #656 (run ID `50942984923`) completed successfully on branch head `0c0cb809928b81b16fd301f5d8a8d9d549a43959`. Backend syntax checks, complete backend tests, production-container build, and all four Android Debug/Test APK builds passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17498379984`, ZIP size 9,057,474 bytes; SHA-256 `620c4ccae8c186326f99911442a322e681152e24fe6e37ca9566c0f13574cbcf`) was downloaded and inspected. ZIP integrity passed and its SHA-256 matched GitHub's artifact digest.
- All four APK checksums verified against `SHA256SUMS.txt`:
  - Customer: 2,419,225 bytes; SHA-256 `784c6e5068c77d0f536b8f27d79e9f51bd515926ecd66e2f647cde6082b0d7f4`
  - Delivery: 2,419,228 bytes; SHA-256 `7a1704610716272b27fa9475d1026f55358a57aeeb3e739d112b36bea79c7320`
  - Owner: 2,418,855 bytes; SHA-256 `402eac005ee2c0621807b8e93ba4031f27bd07b3664ac374c6c50d706932ad5f`
  - Seller: 2,419,302 bytes; SHA-256 `aec63167ef919eaea62150cf39d30b77b6bb8b73049d3f49fa4572f4ffaf02ff`
- This artifact contains Debug/Test APKs only, not production-signed releases. Physical-device acceptance, production deployment/persistence/backup, UPI verification, OTP provider, signing, and legal/store gates remain outstanding. PR #14 remains Draft and unmerged.

## Verified Build #661 — 2026-12-22

- GitHub Actions run #661 (ID `50944049474`) completed successfully on branch head `c65bf4f121332e44b472c7b54df5b500fec7e2bb`; backend syntax/tests, production-container build, and all four Android Debug/Test APK builds passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17499585968`, 9,057,491 bytes; SHA-256 `796057506d06dc254f7beed66b4155b25deec3efaa1eb8d7f826551da9f42e4c`) was downloaded; ZIP integrity and GitHub digest comparison passed.
- Customer, Delivery, Owner, and Seller APK checksum entries all matched the artifact manifest. Physical-device acceptance, production deployment/persistence/backup, UPI reconciliation, OTP provider, signing, and legal/store gates remain outstanding.
- PR #14 remains Draft and unmerged. This is a Debug/Test build, not a production release.


## Verified Build #666 — Seller Tutor Hindi/Urdu voice lessons — 2026-12-22

- GitHub Actions Build #666 (run ID `50944641117`) completed successfully for PR head `d6390def90116911aebc71fb68b9f347bc4c5a46`; backend-test and Android build jobs passed. Build #665 (run ID `50944632238`) also passed on the same head.
- The Seller Tutor change adds six Hindi/Urdu bilingual lessons and Android Text-to-Speech playback controls. The feature depends on the phone's installed TTS engine and language data; physical-device validation remains outstanding. It is not an AI tutor.
- Artifact `Najakat-Express-Test-APKs` (ID `17498783829`, ZIP size 9,069,084 bytes; ZIP SHA-256 `ecb3d43fb15725b7244ef3c80509baf395aa1ed829771dda55e61a52ea273d42`) passed ZIP integrity verification.
- All four APK checksums verified:
  - Customer: 2,421,983 bytes; SHA-256 `fa5d1197417b4d929d340292add40f600492b7d8eedfbea639c48429f68d078a`
  - Delivery: 2,422,047 bytes; SHA-256 `1e09da05516ef76f9e353a2f24b0e501586c44f32389896016397d3f464e0982`
  - Owner: 2,421,883 bytes; SHA-256 `1a9a4ba8a0e01caf40b6105593108a91f554b9afa03368a680cdde0d2a149e36`
  - Seller: 2,422,022 bytes; SHA-256 `1bcd68ef76a36e08c8eaa9f08e1ca2b5eb1c95add0d7666809bfebdb467fdfec`
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## Verified Build #669 — 2026-12-22

- GitHub Actions PR validation run #669 (run ID `50945450444`) completed successfully on PR head `f76cd6b3516b28b9c88bb9e92961c8047f378544`. Both backend-test and Android build jobs passed.
- Backend syntax checks, complete backend tests, and production-container build passed; Android produced all four Debug/Test APKs and uploaded the manifest/checksum archive.
- Artifact `Najakat-Express-Test-APKs` (ID `17500222129`, ZIP size 9,069,085 bytes; ZIP SHA-256 `24146d75c5c8a608d3f18b8f2456aec99c8724564afca27c0b370bceabb39fd6`) passed ZIP integrity verification.
- Manifest records PR validation merge commit `9de64df97e81f775dc05fd8395faf781402dd360`, which merges PR head `f76cd6b3516b28b9c88bb9e92961c8047f378544` into base `22f6e5f789c816df80b0bc66f1d7836db234b495`. This is a CI validation merge ref only; PR #14 remains unmerged.
- All four APK checksums verified successfully:
  - Customer: 2,421,985 bytes; SHA-256 `de4493a16d68f3c46e5b392bbfaa0982dda402732e03682dd7d6fb2b3643c28f`
  - Delivery: 2,422,047 bytes; SHA-256 `b68e8b244ce2119612a9518b7572ac0f7304d15efee12f4e775ff7e5a36e4a6b`
  - Owner: 2,421,883 bytes; SHA-256 `f4735d6378a341ff3c10dfdd7543c3c6327c563d5d755c85404dcba2e17872ff`
  - Seller: 2,422,022 bytes; SHA-256 `e4261627e74655fcb754b278e20bafa66508cdb0545273ad221f93d88f5666a1`
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding.


## Verified Build #670 — 2026-12-22

- GitHub Actions push run #670 (run ID `50947983080`) completed successfully on commit `8923ee856fed70ed77a1025abc401ca12a2cc1cf`, which records the Build #669 verification.
- Both backend-test and Android build jobs passed. Backend syntax checks, complete backend tests, and production-container build passed; Android built all four Debug/Test APKs and uploaded the test artifact.
- Artifact `Najakat-Express-Test-APKs` (ID `17500359919`, ZIP size 9,069,085 bytes) was downloaded. ZIP integrity passed and all four APK checksums in `SHA256SUMS.txt` verified successfully.
- APK sizes and SHA-256:
  - Customer: 2,421,984 bytes; `d1979b4088fa9be920c709f9c103cae6e1fda435e4bed813e3b5b24e2b663b13`
  - Delivery: 2,422,046 bytes; `b4bae5d26554a36c8a11d04a8c1e79cd605f879e23b4559e23f37d07ddf484ad`
  - Owner: 2,421,883 bytes; `0e35a1893941e09c3c5e5505aaacf02b7e01635d291a95496e835285cb434c9e`
  - Seller: 2,422,022 bytes; `6714171b4e4ece89e5f713f1ba27e5749dc6fb2dc74c5b7002442838c8c10470`
- Archive SHA-256: `35950930b878305950961075e603903c1ba648db185c2e98e108a197430da124`.
- The manifest confirms these are Debug/Test APKs, not production-signed releases. This push run is not evidence that PR #14 was merged. Physical-device acceptance and all production no-go gates remain outstanding.



## SQLite backup/restore preparation — 2026-12-22

- Added `docs/operations/sqlite-backup-restore-runbook.md` with persistent-volume requirements, SQLite online-backup procedure, integrity/checksum verification, staging restore drill, and recovery safeguards.
- This is an operator procedure template only. No hosting provider, persistent production volume, backup schedule, encryption key, or restore drill has been configured or executed.
- The production gate remains **BLOCKED** until the selected host is configured and an actual staging persistence test plus encrypted backup/restore drill is evidenced.


## Verified Builds #688 and #689 — 2026-12-22

- Build #688 (push run `50952049897`) and Build #689 (pull-request run `50952058582`) both completed successfully on branch head `ae0b126b9ed6dc0d21581acb956120ea3e96d77f`.
- Both runs passed the backend-test job (Node.js 20 dependency install, JavaScript syntax checks, complete backend tests, and production Docker image build) and the Android build job (Java 17/Gradle/Android SDK setup, all four Debug APK builds, manifest/checksum creation, and artifact upload).
- Build #688 artifact `Najakat-Express-Test-APKs` (ID `17502553909`, ZIP size 9,070,178 bytes; SHA-256 `848eed39660944bd5c8fdcae4fd14cce8e7581de6fa7214834f59659707f460e`) was downloaded. ZIP integrity passed; all four APK checksum entries matched; all four files were identified as Android APK packages.
- Build #689 artifact `Najakat-Express-Test-APKs` (ID `17502364294`, ZIP size 9,070,187 bytes; SHA-256 `26817abf770f00c6320a67a5f9a7c85982f3ec502190a96eac9f68a531c3bdd6`) was downloaded. ZIP integrity passed; all four APK checksum entries matched; all four files were identified as Android APK packages.
- Build #689 manifest records validation commit `3f08a986473d71c09a2c267be7153ff2fe6bab35`; the workflow run's actual PR head is `ae0b126b9ed6dc0d21581acb956120ea3e96d77f`. The manifest commit is a PR validation merge ref, not a merge of PR #14 into `main`.
- Both archives contain Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## Verified Builds #724 and #725 — 2026-12-22

- Build #724 (push run ID `50962692069`) and PR validation #725 (run ID `50962698645`) completed successfully on branch head `7c60c64f3edbdac8b132e0ea2dd3a70a75a4e236`.
- Both runs passed backend tests and Android build jobs. Backend syntax checks, complete tests, and production-container build passed; Android built all four Debug/Test APKs and uploaded the artifact.
- Build #724 artifact `Najakat-Express-Test-APKs` (ID `17506749449`, ZIP size 9,070,172 bytes; SHA-256 `6c7433b8a684ec499d74bbbdfed9ac148f60abd6ff4a29b403cd0d6000a1362a`) was downloaded. ZIP integrity passed and all four APK checksums in `SHA256SUMS.txt` matched.
- APK sizes and SHA-256:
  - Customer: 2,422,273 bytes; `1b754874971ece7a9ad693d5bcbc56b792e2e6d7a57cfc2f12e17a79ee85f1cc`
  - Delivery: 2,422,305 bytes; `92f71489c6c45b2569015aed28d675c7cc581dda180ba9c7992018167ec775c4`
  - Owner: 2,422,078 bytes; `d3bd084dfb962467d34006abff0757cec009f6288efb016c29c3937f78210a02`
  - Seller: 2,422,271 bytes; `e75c5c95e940281761ebdadec11e4eecf5e90ceb937a346b16cec1e51fbad675`
- The OTP failure path now increments attempts atomically, binds the update to the exact challenge hash/salt, and rejects stale/expired/consumed challenges. The OTP test suite now includes eight concurrent incorrect requests and asserts that the attempt count stops at five and the challenge is locked. Both CI runs passed with this test.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## Verified Builds #728 and #729 — 2026-12-22

- Build #728 (push run ID `50966674274`) and PR validation #729 (run ID `50966680873`) completed successfully on branch commit `f35c1b33df23c5d49a669f16d669cb7572c604c4`.
- Both runs passed the backend-test and Android build jobs. Backend syntax checks, complete backend tests, and production-container build passed; Android built all four Debug/Test APKs and uploaded the artifact.
- Build #728 artifact `Najakat-Express-Test-APKs` (ID `17509655322`, ZIP size 9,071,706 bytes; SHA-256 `af2dc003dff49e86b9559f535dcda9f335e2248434ed92c2b23040776fc16be7`) was downloaded. ZIP integrity passed and all four APK checksums in `SHA256SUMS.txt` matched.
- APK sizes and SHA-256:
  - Customer: 2,422,695 bytes; `90358cf4b2f8dc7587dd6186bb5e6e6ae3be77392dd371cb7de01cc89474e6b1`
  - Delivery: 2,422,696 bytes; `dd5b20f5026324055cd15945c7e3b7ad274b716b1764d4cf335af38cd2ae0c3f`
  - Owner: 2,422,506 bytes; `0785d5f18216b7124158946c534f0b761908c7407079aa91b09eebe12bde466b`
  - Seller: 2,422,731 bytes; `6025692fd50b215bc1a3cdfc7fa4cb4419acb1cf69d04cbad35f60805d533007`
- The Android launch flow now revalidates a saved access token against the backend `auth/me` endpoint and checks that the returned role matches the installed app role. Invalid, expired, inactive, or role-mismatched sessions are cleared and returned to login. CI compilation and backend tests passed; physical-device acceptance is still pending.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.

## Public tracking security review — 2026-12-22

- The public `GET /api/v1/parcels/track/:trackingId` endpoint returns parcel status, category, timestamps, and parcel-event descriptions/locations. It does not return phone numbers or full street addresses.
- Tracking IDs use a sequential `NRK-YYYY-XXXXXX` pattern. The endpoint currently relies on the global per-IP rate limit (default 100 requests per 15 minutes); there is no dedicated tracking-route limiter or unguessable public lookup token. This leaves a parcel-enumeration/privacy risk that must be mitigated and tested before public production launch.
- The global limiter relies on Express request IP. The app has no explicit proxy-trust configuration; the correct setting depends on the eventual hosting proxy topology and must be configured and verified during deployment. Do not guess a proxy hop count.
- Public tracking remains a required customer feature. Do not remove it; implement a privacy-preserving lookup control and regression tests before production release.


## Verified Builds #738 and #739 — 2026-12-22

- Build #738 (push run ID `50967834155`) and PR validation #739 (run ID `50967840535`) completed successfully on commit `1065d01ffede57293c66abcf9c4d377ec74d25fc`.
- Both runs passed backend-test and Android build jobs. Backend syntax checks, complete backend tests, and production-container build passed; Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs.
- Build #738 artifact `Najakat-Express-Test-APKs` (ID `17509661022`, ZIP size 9,071,685 bytes; SHA-256 `cd0c272719b23cc2798885076e5e150f55ad87e495e0998e394d754db027418c`) was downloaded. ZIP integrity passed and all four APK checksum entries in `SHA256SUMS.txt` matched.
- APK sizes and SHA-256:
  - Customer: 2,422,693 bytes; `70ea16504cd4f8cd3625c31c7b770c4ea5cff960d891685403825d54aaafe8b9`
  - Delivery: 2,422,694 bytes; `f45fcabb0ac46bf7d11593b9aee6793f8ab68d0628808933402e11cebc594491`
  - Owner: 2,422,502 bytes; `1175037d696723ffaf172b8ba01783884fb9e363a3906edded19d87db3f24e56`
  - Seller: 2,422,725 bytes; `fdc6ad3c9ead65899d9960e631d37da38f1833c665b2e08314e5d1410a553b1d`
- The dedicated public tracking limiter and its regression test are included in this commit lineage; both CI runs passed the complete backend test suite.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance and all production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## Verified Build #740 — 2026-12-22

- GitHub Actions Build #740 (push run ID `50968213655`) completed successfully on commit `3b70f0842921802e94d317f17caf0c0dc2fe48d7`.
- Both backend-test and Android build jobs passed. Backend JavaScript syntax checks, complete backend tests, and production-container build succeeded. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs and uploaded the artifact.
- Artifact `Najakat-Express-Test-APKs` (ID `17509177064`, ZIP size 9,071,708 bytes; SHA-256 `ecaf8d9428cdb081d6d41c38ea0624a8f548bfc9771c12bdf77f312cda799d6d`) was downloaded. ZIP integrity passed and the downloaded ZIP SHA-256 matched GitHub's artifact digest.
- All four APK checksum entries in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,422,695 bytes.
  - Delivery: 2,422,696 bytes.
  - Owner: 2,422,506 bytes.
  - Seller: 2,422,730 bytes.
- Manifest identifies all four as Debug/Test APKs, not production-signed releases. Physical-device acceptance and production no-go gates remain outstanding. PR #14 remains Draft and unmerged.


## CI verification — Builds #889 and #890 — 2026-12-23

- Build #889 (push run ID `51345053309`) and PR validation #890 (run ID `51345061806`) completed successfully on branch commit `d9e0d900df2f9d48ce558693706780ad181ba968`.
- Both runs passed the backend-test and Android build jobs. Backend dependency installation, JavaScript syntax checks, complete backend tests, and production-container build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs and uploaded the test artifact.
- Build #889 artifact ID `17668056293`, ZIP size 10,218,705 bytes. PR validation #890 artifact ID `17668755385`, ZIP size 10,218,692 bytes. Artifacts are available in GitHub Actions; ZIP/APK checksums have not yet been independently downloaded and verified in this entry.
- These are Debug/Test APKs, not production-signed releases. CI success does not establish physical-device acceptance or production readiness. PR #14 remains Draft and unmerged.
- Account phone-number verification remains a documented implementation specification only. No SMS provider, DLT registration, OTP sending, or paid subscription has been activated.


## Secure Customer Tracking token rollout — 2026-12-24

- Customer booking now displays a secure tracking QR when the API returns a valid 43-character public token. The Customer can share the Tracking ID and token through the Android share chooser; the screen warns that the token grants access to limited parcel progress and must be shared only with the intended recipient.
- Customer Booking History can issue/rotate a token only through the authenticated parcel-token endpoint. The backend scopes Customer access to their own parcel; a different Customer receives the same not-found response as an unknown parcel. Token rotation invalidates the previous token. Only the SHA-256 token hash is stored; plaintext is returned once.
- Customer Tracking UI now requests the secure token rather than accepting a sequential NRK ID. Other operational roles retain legacy compatibility during migration. The legacy public NRK lookup is still present and rate-limited; it must not be retired until all clients and support processes have migrated.
- Regression coverage includes booking token issuance/hash-only persistence, authenticated owner rotation, cross-customer denial, old-token invalidation, public response privacy, malformed/unknown token response equivalence, and legacy rate limiting.
- Build #1111 (push run ID `51625112217`) and PR validation Build #1112 (run ID `51625122142`) both completed successfully on commit `1a3d17165e6b7d2dc856effb6036b6fa6a533c4c`. Backend-test and Android build jobs passed; all four Android Debug/Test APKs were built and the `Najakat-Express-Test-APKs` artifact (ID `17783966867`) was uploaded. The artifact has not been independently downloaded or checksum-verified in this entry.
- These are Debug/Test APKs, not production-signed releases. QR/share behavior still needs physical-device acceptance. The production gate remains blocked pending migration completion, physical-device tests, production infrastructure/backup restore evidence, payment and notification decisions, and signed-release validation. PR #14 remains Draft and unmerged.


## Verified Build #1380 — 2026-12-26

- Source commit: `17ffaa4970b25817e8115782cc794075c2ffeca4`.
- GitHub Actions run [51973360948](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/51973360948) completed successfully.
- Backend-test job passed JavaScript syntax checks, the complete backend test suite, and the production-container build.
- Android build job produced all four Owner, Customer, Seller, and Delivery Debug/Test APKs; checksum manifest generation and artifact upload succeeded.
- Artifact: `Najakat-Express-Test-APKs`, ID `17921783193`, archive size 10,474,951 bytes, GitHub SHA-256 `95e7ca0132f43822ec1dc8d815f9e96b4f2df4dca057ca105cd1064c6f7625b9`; expires 2027-03-26.
- The test suite now accepts the API's documented safe rejection status (400 or 409) for a superseded delivery OTP. The regression test verifies that the old OTP cannot complete delivery after Owner reissues a new OTP.
- Artifact downloaded from this run. CI reports both jobs successful; this does not establish physical-device acceptance or production signing.
- These are Debug/Test APKs, not production-signed releases. PR #14 remains Draft, open, and unmerged. No production deployment, paid provider, payment gateway, signing secret, or Play Store publication was activated.


## Verified Build — 2026-12-27 (latest contextual-help refresh fix)

- Source commit: `35c5879b7fd17ac8420543e60523aaa1ac1bae39` on `work/owner-delivery-finance-operations`.
- GitHub Actions run [52135706402](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52135706402) completed successfully.
- Backend-test job passed JavaScript syntax checks, the complete backend test suite, and the production-container build.
- Android build job passed for all four Owner, Customer, Seller, and Delivery Debug/Test APKs. APK manifest/checksum generation and artifact upload also succeeded.
- Artifact: `Najakat-Express-Test-APKs`, ID `17986561351`, archive size 10,519,011 bytes, GitHub SHA-256 `e48be5ad823946fbab1e663b4f069c8393b65f4c25db8fb571ad17917dacd0f2`; expires 2027-03-27.
- This build includes the corrected dynamic row refresh boundaries after contextual help buttons were added.
- This is a Debug/Test artifact, not a production-signed release. The artifact listing confirms upload but does not itself prove physical-device installation or independently verify each APK checksum.
- PR #14 remains Draft, open, and unmerged. Checkout remains design-only; production deployment, paid providers, live payment collection, and Play Store publication remain disabled pending their release gates and explicit Owner approval.


## Latest exact-head CI verification — 2026-12-29 (Build #1764)

- PR #14 working-branch head: `7b16769a3f00c21a1fc253d087c3107b5a4bd390`.
- GitHub Actions PR run [52482997476](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52482997476) completed successfully for this exact head. Both `backend-test` and Android `build` jobs passed.
- Backend syntax checks, complete backend tests, and production-container build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest/checksum generation and artifact upload passed.
- The artifact is a Debug/Test package, not a production-signed release. CI does not replace physical-device acceptance or prove live production integrations.
- PR #14 remains open, Draft, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.


## Latest exact-head CI verification — 2026-12-29 (Build #1768)

- PR #14 working-branch head: `4d3a0249d97a19216fd231a06c25cc0b4858f999`.
- GitHub Actions push run [52483847919](https://github.com/najakatalam89814-web/actions/runs/52483847919) completed successfully for this exact head. Both `backend-test` and Android `build` jobs passed.
- Backend JavaScript syntax checks, complete backend tests, and production-container build passed. Android built all four Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest/checksum generation and artifact upload passed.
- A separate earlier run for the preceding documentation commit was cancelled; Build #1768 is the successful validation for the current exact PR head.
- This confirms CI only. It is not a production-signed release and does not replace physical-device acceptance or live integration verification.
- PR #14 remains open, Draft, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.


## Latest branch-head validation — 2026-12-29 (Build #1771)

- Exact PR head: `cd7b318d252b43d268e8bd00478e6a930a17db47`.
- GitHub Actions push run [52555723496](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52555723496) completed successfully. Both `backend-test` and Android `build` jobs passed.
- Backend syntax checks, complete backend tests, production-container build, four Owner/Customer/Seller/Delivery Debug/Test APK builds, checksum-manifest generation, and artifact upload all passed.
- Artifact `Najakat-Express-Test-APKs`, ID `18158283128`, uploaded successfully (10,593,790 bytes; GitHub digest `sha256:919146771db22d9dc7f6cc2b384a925a7f013016f0064257bb5f92cb1624ae3d`; expiry 2027-03-29). This listing confirms upload; it does not independently verify downloaded ZIP contents or per-APK checksums.
- Build #1771 validates the then-current branch head. Subsequent documentation commits require their own exact-head CI result.
- Production gates remain open: physical-device acceptance; verified locality/post-office mapping; production persistence/backup and restore; shared rate-limit storage and trusted-proxy staging tests; UPI/cash reconciliation; OTP/notification provider; release signing; privacy and operational review. PR #14 remains Draft and unmerged.


## Latest exact-head CI verification — 2026-12-29 (Build #1775)

- Exact PR #14 head: `dfb7614697fab2916547a7b31019312c43af8a25`.
- GitHub Actions PR validation run [52556231996](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52556231996) completed successfully for this exact head.
- `backend-test` and Android `build` jobs both completed with conclusion `success`. Backend syntax checks, full backend tests, and production-container build passed. All four Owner, Customer, Seller, and Delivery Debug/Test APKs built; manifest/checksum generation and artifact upload passed.
- This verifies CI compilation and automated tests only. It does not establish physical-device acceptance, production signing, live integrations, or production readiness.
- PR #14 remains open, Draft, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.


## Latest exact-head CI verification — 2026-12-29 (Build #1777)

- Exact PR #14 head: `17234db181125c1b11a42001dab374ef5c99e06d`.
- GitHub Actions push run [52556850343](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52556850343) completed successfully for this exact head.
- Both `backend-test` and Android `build` jobs completed with conclusion `success`. Backend syntax checks, full backend tests, and production-container build passed. All four Owner, Customer, Seller, and Delivery Debug/Test APKs built; manifest/checksum generation and artifact upload passed.
- CI verifies automated checks only; it does not establish physical-device acceptance, production signing, live integrations, or production readiness.
- PR #14 remains open, Draft, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.
