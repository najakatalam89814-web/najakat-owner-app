# NAJAKAT EXPRESS — Physical Android Device Acceptance Checklist

Status: pending physical-device execution. CI success does not mark any phone test as passed.
Latest CI-verified test artifact: GitHub Actions push run `51915731224` on branch `work/owner-delivery-finance-operations`, source commit `559071a8f56a505cc54abaff7806136ed434b474`.
Artifact: `Najakat-Express-Test-APKs` (artifact ID `17898788420`, 10,469,447 bytes; GitHub artifact digest `sha256:41bd2bf2f090df2b9529032c8d81a4103a57cf87072e5de6c44ab85cbeb9ac13`; expires 2027-03-26). This is a Debug/Test package, not a production-signed release. The current artifact has not yet been downloaded and independently inspected; do not reuse older APK checksums for it.

Build #797 APK sizes and SHA-256:
- Customer: 2,710,870 bytes; `7db9c72d779261ad594145351c7845b3c7fe066a7eddb8d6c759a1be231ea8bb`
- Delivery: 2,710,779 bytes; `c7b0565ae6b2db7f8dc83baa855577ceb1677471251de50bcad925340f796dc6`
- Owner: 2,710,248 bytes; `40925eeaf2ac4d10b703c571ae6853e205d678ca8a90c84bb199f5f284ddc101`
- Seller: 2,710,824 bytes; `da9c494196b4d10adf7172628677ec9c7b541b7ab34ec3b3df8a9df921501773`

These are Debug/Test APKs, not production-signed releases. Physical-device execution remains pending; updating this reference does not mark any test as passed.

## 1. Test setup and evidence

- Record device manufacturer/model, Android version, available storage, date, tester, and APK SHA-256.
- Install each APK from the same Build #797 artifact. Do not mix builds.
- Confirm all four apps can coexist:
  - Owner: `com.najakat.express.owner`
  - Customer: `com.najakat.express.customer`
  - Seller: `com.najakat.express.seller`
  - Delivery: `com.najakat.express.delivery`
- Capture screenshots or a short screen recording for each failed test, with phone numbers, OTPs, addresses, tokens, and other personal data hidden.
- Record PASS / FAIL / BLOCKED and the exact reproduction steps. Do not mark a test passed without observing it on a physical device.

## 2. Installation and launch

- [ ] Each APK installs without an Android package/signature error.
- [ ] All four app icons and app names are distinguishable.
- [ ] All four apps can remain installed together without replacing one another.
- [ ] Each app launches, survives background/foreground switching, and does not show a blank screen or crash.
- [ ] Android Back navigation and screen rotation (if supported) do not lose entered data unexpectedly.
- [ ] App requests only expected permissions; camera/QR flow behaves correctly on the test phone.

## 3. Role separation and account security

- [ ] Owner app exposes Owner functions only; Owner account cannot be created through public registration.
- [ ] Customer can register/login and sees Customer functions only.
- [ ] Seller registration remains pending until Owner approval; pending Seller login is denied.
- [ ] Delivery registration remains pending until Owner approval; pending Delivery login is denied.
- [ ] Approved Seller and Delivery accounts can log in and access only their own role screens.
- [ ] A user cannot access another role's API data by changing app screens or requests.
- [ ] Logout clears the active session; relaunch does not reveal a previous user's private screens.
- [ ] No OTP, password, access token, or private customer address appears in screenshots or ordinary UI logs.

## 4. Parcel journey (test backend and test data only)

- [ ] Customer booking accepts supported non-perishable parcel details and valid service areas.
- [ ] Invalid service area / PIN and invalid weight are rejected with a clear message.
- [ ] Tracking ID uses the `NRK` prefix and is consistent across role apps.
- [ ] Seller can view only their eligible parcel and complete the supported packing workflow.
- [ ] Delivery partner sees only assigned tasks and can follow the supported pickup/delivery flow.
- [ ] Delivery OTP is issued and verified only through the intended Owner/Delivery roles.
- [ ] Tracking status changes appear correctly to the customer without exposing private phone numbers or full addresses publicly.
- [ ] Cash and UPI selections display correctly; do not treat a displayed QR or a customer assertion as verified UPI payment.
- [ ] Support case creation and role-based visibility work as expected.

## 5. QR, network and recovery

- [ ] QR scanner opens on a supported device and handles camera permission denial gracefully.
- [ ] Invalid or unrelated QR codes are rejected without crashing.
- [ ] After a successful Customer parcel booking, the secure tracking token and its QR are both visible; the QR is not shown on unrelated screens.
- [ ] The in-app secure Tracking QR scanner reads the booking token QR and opens the matching parcel status; malformed or revoked tokens are rejected safely.
- [ ] Rotating a token displays the new token QR and the previous token no longer resolves; the NRK operational identifier remains unchanged.
- [ ] Owner Hub scanning still accepts the existing NRK parcel QR and does not treat a secure customer token as an authenticated hub receipt.
- [ ] Slow network, no network, server 4xx/5xx, and retry paths show understandable messages.
- [ ] Repeated taps do not create duplicate bookings or duplicate payment actions.
- [ ] App recovers after force-stop and restart without losing a valid session unexpectedly.
- [ ] Check the test backend health endpoint and confirm the app points to the intended test environment, not a production endpoint.

## 6. Release decision

- [ ] All critical Owner, Customer, Seller, and Delivery journeys pass on at least one representative physical Android device.
- [ ] No unresolved crash, cross-role access, payment integrity, privacy, or parcel-state defect remains.
- [ ] A second device / supported Android version has been tested where available.
- [ ] Defects are filed with build number, device details, steps, expected result, actual result, and redacted evidence.
- [ ] Owner/operator explicitly accepts the test report before production signing or public distribution.

## 7. Current limitations

- The recommended Build #797 APKs are Debug/Test artifacts, not production-signed releases.
- CI cannot validate camera hardware, Android installation behavior, push/OTP delivery, live UPI settlement, or real-world parcel operations.
- This checklist does not claim that physical-device tests have been performed.
- Do not use real customer data, collect real payments, or launch public bookings with this test build.

## Verified Builds #652 and #653 — 2026-12-22

- Build #652 push run `50862939592` completed successfully on PR branch head `93139248c21214c7b84b7468439d5cc8e1cc4467`. Backend tests, production-container build, four Android Debug APK builds, manifest/checksum generation, and artifact upload passed.
- Build #652 artifact `Najakat-Express-Test-APKs` (ID `17465191728`, ZIP size 9,057,515 bytes; GitHub digest `sha256:75ac62a01980b90f9e30e8dafab55eceaa0e28ff3eb4cda3d3943ca8df2182ce`). Downloaded ZIP integrity passed and its SHA-256 matched GitHub. All four APK checksums verified:
  - Customer: `3b509347fa40e39a3ab2d46796236feeac98ac38835b7f8acaea4ef5cc6f5128`
  - Delivery: `71a9c5b72c7bce81e0cbaee025204df3cc84c1d0b191faecca869dace55d30fc`
  - Owner: `d66a91f1d9829415e4c96f442c42fd2697b5eb0dbc3aaa14374c26104917c363`
  - Seller: `8b5f3dd91a87e2cf0ed5076271d4b461cf41bf696667d07bcd047793c684d1e5`
- Build #653 pull-request run `50862951952` completed successfully. Both backend-test and Android build jobs passed. Its artifact manifest records PR validation commit `8ae626f9e70d553b125f0b52e19c4415af9ed63f`; this is a CI validation merge ref, not a merge of PR #14 into `main`.
- Build #653 artifact `Najakat-Express-Test-APKs` (ID `17464572058`, ZIP size 9,057,493 bytes; GitHub digest `sha256:bb17c5e9bd6f147f1f9673305c8de8173bead9946f84ad5c1989fb5a6aee0972`). Downloaded ZIP integrity passed and its SHA-256 matched GitHub. All four APK checksums verified:
  - Customer: `053179d5aa9ac04032431c3baed8221ec606b8df2511f82df71f519bcfe41e45`
  - Delivery: `da338fdc973787e70f88630143cb9bfe4ee1eeb00b002bb5d5ded61b488b29be`
  - Owner: `80b2a230fe50b4c6143a2d9f43c229aa91d25294144a072044648e5a09074ba7`
  - Seller: `13cda373dc95b9742eb18a25a73d248d284a65dfe42de23a11f9d03355b60fb1`
- Both artifacts explicitly identify the APKs as Debug/Test builds, not production-signed releases. Physical-device acceptance remains outstanding; PR #14 remains Draft and unmerged.


## Verified Build #656 — 2026-12-22

- GitHub Actions run #656 (ID `50942984923`) completed successfully on the current PR branch head `0c0cb809928b81b16fd301f5d8a8d9d549a43959`.
- Both jobs passed: backend JavaScript syntax checks, complete backend tests, production-container build, and Android build of all four Debug/Test APKs.
- Artifact `Najakat-Express-Test-APKs` (ID `17498379984`, ZIP size 9,057,474 bytes; GitHub SHA-256 `620c4ccae8c186326f99911442a322e681152e24fe6e37ca9566c0f13574cbcf`) was downloaded. ZIP integrity passed and the local SHA-256 matched GitHub.
- All four APK checksum entries from `SHA256SUMS.txt` verified:
  - Customer: 2,419,225 bytes; SHA-256 `784c6e5068c77d0f536b8f27d79e9f51bd515926ecd66e2f647cde6082b0d7f4`
  - Delivery: 2,419,228 bytes; SHA-256 `7a1704610716272b27fa9475d1026f55358a57aeeb3e739d112b36bea79c7320`
  - Owner: 2,418,855 bytes; SHA-256 `402eac005ee2c0621807b8e93ba4031f27bd07b3664ac374c6c50d706932ad5f`
  - Seller: 2,419,302 bytes; SHA-256 `aec63167ef919eaea62150cf39d30b77b6bb8b73049d3f49fa4572f4ffaf02ff`
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance remains pending; this CI result does not mark device tests as passed.

## Verified Build #661 — 2026-12-22

- GitHub Actions run #661 (ID `50944049474`) completed successfully on PR branch head `c65bf4f121332e44b472c7b54df5b500fec7e2bb`. Backend syntax checks, complete backend tests, production-container build, and all four Android Debug/Test APK builds passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17499585968`, ZIP size 9,057,491 bytes; GitHub SHA-256 `796057506d06dc254f7beed66b4155b25deec3efaa1eb8d7f826551da9f42e4c`) was downloaded and inspected. ZIP integrity passed and local SHA-256 matched GitHub.
- All four APK checksums from `SHA256SUMS.txt` verified:
  - Customer: 2,419,226 bytes; SHA-256 `0a770f4a66940ffb80aafd74ed3986bc8a3342628f2deef244dde0ec290838fd`
  - Delivery: 2,419,230 bytes; SHA-256 `4ecb780980ab1feb8e30c12b02b33ab14e6a6f9513b828c9d47af5f0be3cfa17`
  - Owner: 2,418,857 bytes; SHA-256 `47939946c1f8b4af3c03839f7fbe6bb04a6e11bc65038c6c13a85cb2af556438`
  - Seller: 2,419,304 bytes; SHA-256 `45577f03a9e96e497363eaa40e2262e05bf7b9bf000f24c2b4d0d6545ea8c718`
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance remains pending; CI does not mark device tests as passed.


## Verified Build #683 — 2026-12-22

- Build #682 push run (`50950961137`) and Build #683 pull-request run (`50950965408`) completed successfully on branch head `395df40673f149135383be4a50598269d6e12cae`.
- Both runs passed backend syntax checks, the complete backend test suite, production-container build, Android SDK setup, all four Debug/Test APK builds, manifest/checksum generation, and artifact upload.
- Build #683 artifact `Najakat-Express-Test-APKs` (ID `17502885712`, ZIP size 9,070,168 bytes; GitHub SHA-256 `84068b7dacb2ff5d9b2ba37e79b565c5b35467447b9ea8e5c3df4eedc9ccb249`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub.
- All four APK checksums in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,422,270 bytes; SHA-256 `3549a491679208cfe71438492661070afcc3ddbe6ee1a5b40df19e67119571ba`
  - Delivery: 2,422,303 bytes; SHA-256 `16977f80ddcce22198494e2d4d1a6e9a9d9b1761d54c783d4e7e6098a61758da`
  - Owner: 2,422,078 bytes; SHA-256 `51738c98ebdd24848eb615f29a8ea6843dd1c2ca5a2215d03f0bc3f46e003840`
  - Seller: 2,422,270 bytes; SHA-256 `5233c11b009fd45a15ea7500fa4f4bf243234bb2b50ca54034ee4d8812e28ce5`
- Artifact manifest records PR validation merge commit `803c1b0774cd8f96c073b563c901002aa737fd26`; this is not a merge of PR #14 into `main`.
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance remains pending; no test is marked passed without observing it on a physical phone. PR #14 remains Draft and unmerged.


## Verified Build #687 — 2026-12-22

- GitHub Actions PR validation run #687 (run ID `50951509534`) completed successfully on branch head `1e27f8aa3e6888f249feb10adfdef59a8c09f93d`. Both backend-test and Android build jobs passed.
- Backend syntax checks, the complete backend test suite, production-container build, all four Debug/Test APK builds, manifest/checksum generation, and artifact upload passed.
- Artifact `Najakat-Express-Test-APKs` (ID `17503160250`, ZIP size 9,070,174 bytes; GitHub SHA-256 `03cd0a34f56ad80937ce47e09ce9b46682f8c1f5553402d851dfffc35ce08864`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub.
- All four APK checksums in `SHA256SUMS.txt` verified successfully; the four files were identified as Android APK packages:
  - Customer: 2,422,273 bytes; SHA-256 `9c831437a843edf0a2fa16fae46c0f10e8bf19b140913673d0d35964553421a5`
  - Delivery: 2,422,307 bytes; SHA-256 `d55df17c56d0443be6644e14c28ae0ff02fb772f3eff80ee5ae8efd1089bb7f9`
  - Owner: 2,422,078 bytes; SHA-256 `24bf76ce6c1314cdf43fc3ea6d0a4190f0933d0565bd9e3de8efd54bad05ea83`
  - Seller: 2,422,271 bytes; SHA-256 `1a89dba85c34d72c960adad6d995b0d3ef75e6ccde88f150dea48a12f6f9aefc`
- Artifact manifest records validation commit `f4fea75887161d8b0e7adaf754cbcb71768555da`; this is a PR validation ref, not a merge of PR #14 into `main`.
- These remain Debug/Test APKs, not production-signed releases. Physical-device acceptance remains pending; PR #14 remains Draft and unmerged.


## Verified Builds #747 and #748 — 2026-12-22

- Build #747 push run `50969023722` and PR validation #748 run `50969029225` completed successfully on the change that adds regression assertions preventing public tracking from exposing private pickup and delivery addresses.
- Both runs passed backend syntax checks, the complete backend test suite, production-container build, all four Android Debug/Test APK builds, manifest/checksum generation, and artifact upload.
- Build #747 artifact `Najakat-Express-Test-APKs` (ID `17508943513`, ZIP size 9,071,685 bytes; GitHub SHA-256 `fd3a45d2212d66e02c58490f2da65358653197f1d5e9c5c8db9bdf87c4c9c399`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub. All four APK checksums verified.
- Build #747 APK sizes and SHA-256:
  - Customer: 2,422,692 bytes; `782eceea9dc917af46c4deff2e104dbc3644c93ab55cb686c9c28455226aab17`
  - Delivery: 2,422,692 bytes; `aa24df7e70c88ae45cdeab32c05fa0b9a5398d3782472d31f097f9a501c49b85`
  - Owner: 2,422,505 bytes; `bdac21fc1f9d67bae8ccc8aa8e2503bee6df42353636aaa40b414d621934f61a`
  - Seller: 2,422,726 bytes; `eebf717e637df60571abbd8a0c071aadeef58c6b33ffdd0a18ec822f4a654692`
- PR validation #748 artifact (ID `17509841524`, ZIP size 9,071,687 bytes; GitHub SHA-256 `cd59bdaad593348f4e77e83570789e98eec7276e7e02a6d085b461ea89828ebb`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub. All four APK checksum entries verified. Its manifest records PR validation commit `cfc6f6663284410b9134dd14722536aebd1719d0`, a validation merge ref rather than a merge into `main`.
- Both artifacts explicitly identify all four APKs as Debug/Test builds, not production-signed releases. Physical-device acceptance remains pending; PR #14 remains Draft and unmerged.


## Verified Build #797 — 2026-12-22

- GitHub Actions push run #797 (`50979690170`) completed successfully on commit `7585e97c49e5a4718160f96bc4fd731069e4d89a`. Both backend-test and Android build jobs passed, including backend syntax checks, backend tests, production-container build, and all four Android Debug/Test APK builds.
- Artifact `Najakat-Express-Test-APKs` (ID `17513503043`, ZIP size 10,209,624 bytes; GitHub SHA-256 `33b73ac574a0f8c6c3bd7183c637767f08e9b8a9e2e5c6451eb36d76e1a6ff9c`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub. All four APK checksum entries in `SHA256SUMS.txt` verified successfully.
- This build includes secure Tracking QR generation on booking/token issue and in-app secure-token QR scanning. CI confirms compilation only; camera scanning, QR display, and end-to-end tracking still require physical-device tests.
- These APKs are Debug/Test builds, not production-signed releases. Physical-device acceptance remains pending; PR #14 remains Draft and unmerged.


## Verified Build #809 — 2026-12-22

- GitHub Actions push run #809 (run ID `51011740436`) completed successfully on source commit `dfcaee5dad98a8cf30fe7bcacd02af246289292d`. Backend-test and Android build jobs both passed. The backend job completed JavaScript syntax checks, the complete backend test suite, and the production-container build.
- Matching PR validation Build #810 (run ID `51011749125`) also completed successfully; both backend-test and Android build jobs passed.
- Build #809 artifact `Najakat-Express-Test-APKs` (ID `17527651992`, ZIP size 10,209,630 bytes; GitHub SHA-256 `8262e5bfd2f3d427e58525aa38ecfd57f8ed4cfc87abf4f28aac4df7576578e8`) was downloaded. ZIP integrity passed and the local SHA-256 matched GitHub.
- All four APK checksums in `SHA256SUMS.txt` verified successfully:
  - Customer: 2,710,870 bytes; SHA-256 `fadb4b08cf27cccee409f947d42e6af09e19d127007417e2d9748c06d4047ffa`
  - Delivery: 2,710,780 bytes; SHA-256 `31f7b20ffc4bbe04afded65bae23c187f2ff6f9a1b7bf34403a2bd5dce45e394`
  - Owner: 2,710,246 bytes; SHA-256 `d9342d47e1ee17f7b2400f77f3121e3b77a57a14639ca76ae99e7f131de045a6`
  - Seller: 2,710,823 bytes; SHA-256 `f3fdbb334a239946db388999899ef59bb6369f773a12942bb42ad78a08a3a688`
- The artifact manifest identifies these as Debug/Test APKs, not production-signed releases. CI compilation and tests do not replace physical-device acceptance; installation and real-device workflow checks remain pending. PR #14 remains Draft and unmerged.


## Verified Build #813 — 2026-12-22

- GitHub Actions push run #813 (run ID `51012504317`) and PR validation #814 (run ID `51012513489`) completed successfully on source commit `e60be8800ff376248b215c4a10a5fd60ec082f4c`.
- Both runs passed backend syntax checks, the complete backend test suite, production-container build, and all four Android Debug/Test APK builds. Manifest/checksum generation and artifact upload also passed.
- Build #813 artifact `Najakat-Express-Test-APKs` (ID `17528151319`, ZIP size 10,209,638 bytes; GitHub SHA-256 `7a22ab9e78a4c4804e033e16aa688bfd403a5dbcf5126319afaae63a08f34965`) was downloaded. ZIP integrity passed and the local SHA-256 matched GitHub.
- All four APK checksums in `SHA256SUMS.txt` verified:
  - Customer: 2,710,872 bytes; SHA-256 `1e649432a6b5affb69ff2d7eabc07e5c38c5c16093f5f727575d4af99421ed5c`
  - Delivery: 2,710,782 bytes; SHA-256 `10b54ae99d963f8ee80c1631e226857c2db47e31fe1dd1cc68d94918052d6e6b`
  - Owner: 2,710,247 bytes; SHA-256 `a6d49299956aeb18f67309b71050a5109454f9bcd117ec41cb6ae36a31b06fb3`
  - Seller: 2,710,825 bytes; SHA-256 `7d5b6e57cd60f617761dd30faa3f6bb42ff832abc1043360d46a2a9609834afd`
- These are Debug/Test APKs, not production-signed releases. Physical-device acceptance remains pending; PR #14 remains Draft and unmerged.


## PR #14 payout settlement review — 2026-12-22

- Backend currently supports Owner-created payout allocation and Owner approval of individual Seller/Delivery earning ledger entries.
- Approval endpoint changes an entry from `PENDING` to `APPROVED`; its response explicitly states that no money has been transferred. The Owner Android screen also displays this warning.
- The payout ledger schema permits `PAID` and has a `settled_at` field, and the Owner screen exposes a PAID filter, but the reviewed Owner route currently has no settlement/mark-paid endpoint. The reviewed Android screen has no settlement action. Therefore, the current code cannot record that an approved payout was actually transferred or capture a transfer reference.
- This is a release gap, not an automatic payment failure: no bank/UPI payout integration is present in the reviewed flow. Do not mark entries PAID until an Owner-confirmed external transfer workflow with a reference, audit record, and duplicate/concurrency protection is implemented and tested.
- No code change was made for this finding during review; no real transfer or payout was initiated.


## Seller re-approval and session-storage review — 2026-12-22

- Seller pickup-address or service-area changes reset the Seller profile to `PENDING`, clear prior approval metadata, deactivate the user account, and write an audit event in one SQLite transaction.
- The Owner approval route updates the profile status and reactivates the account only when the Owner selects `APPROVED`; pending, rejected, and suspended accounts remain inactive. This confirms the re-approval path is present in the reviewed backend.
- Android access tokens are stored encrypted with AES-GCM using an Android Keystore key; app backup is disabled in the manifest. Corrupt or unrestorable ciphertext is cleared and requires a fresh login.
- These source reviews do not replace testing on physical Android devices. No Seller/Delivery account was activated and no production credential was created.


## Build #819 artifact verification — 2026-12-22

- Workflow run: `51084661448` (push); source commit: `e378ab9e60ef99234da439f1f207d38d0844d304`.
- Backend test job and Android build job both completed successfully, including JavaScript syntax checks, all backend tests, production container build, four Debug/Test APK builds, manifest/checksum creation, and artifact upload.
- Artifact: `Najakat-Express-Test-APKs`; artifact ID: `17556329310`; size: 10,209,627 bytes.
- Downloaded ZIP SHA-256: `34af91131d48c42a7991b4c7c0133a4754f6164fc88dc219f7f22028aa1bc3a4`; ZIP integrity test passed.
- All four APK checksums matched `SHA256SUMS.txt`:
  - Customer: 2,710,871 bytes; SHA-256 `f4f2a19ddcf2218281d78b879f0de52cb9b5dcfeb20c177c9655320dd7306714`.
  - Delivery: 2,710,778 bytes; SHA-256 `8cb639968d71b56c8fb6544a381ec5664e4f26d33d5dca0ec7e04d916a9659dd`.
  - Owner: 2,710,247 bytes; SHA-256 `4b0339900c8c33af86dae66984fcd2c51ea4d015c732d917e7f2187d685479c0`.
  - Seller: 2,710,823 bytes; SHA-256 `7ea516d5058745e54d5c9b62b32d70ae0597d7ba66e17dc1261ae904f3adcc84`.
- Manifest confirms these are Debug/Test APKs, not production-signed releases. Physical-device installation and role-by-role acceptance remain pending.

## Verified Build #837 and payout settlement implementation — 2026-12-22

- GitHub Actions PR validation run #837 (`51097540303`) completed successfully for branch source commit `1b69b759a3d55d58c34e1532c69242bf3fcbec13`. Both backend-test and Android build jobs passed.
- The PR validation manifest records merge-validation commit `f34d06f3ea08d0f6eb3c764f5ea157f7edc24f65`, whose commit message identifies it as a merge of the branch source commit into the PR base for CI validation. This is not a merge of PR #14 into `main`.
- Artifact `Najakat-Express-Test-APKs` (ID `17562972584`, ZIP size 10,217,311 bytes; GitHub SHA-256 `f6cfb2c4a527d220519706e924e4811eb92d0f1c591dbc70de95ad79edda60ae`) was downloaded. ZIP integrity passed and local ZIP SHA-256 matched GitHub.
- All four APK checksums in `SHA256SUMS.txt` verified:
  - Customer: 2,712,536 bytes; SHA-256 `3096a8376bf52bf3c69729d18c5623d48ac969d318a5bff5fe5e0e5751d491b3`
  - Delivery: 2,712,512 bytes; SHA-256 `ad42424b5a098c096dad09ab9061eed9bf1afa78c3190b2040aa2841dcdc205d`
  - Owner: 2,711,795 bytes; SHA-256 `796405e2edc1cbcae14f3a8b485b4ef873a7c9925ef9e715d89d1324accc394b`
  - Seller: 2,712,446 bytes; SHA-256 `da73b2ad0c051c4c262bebf3b55ff1ae8e59bec9ed5a9aed6a11c2b07da71363`
- The artifact manifest identifies these as Debug/Test APKs, not production-signed releases. Physical-device installation and role-by-role acceptance remain pending.

### Payout settlement workflow added and CI-verified

- Added additive SQLite columns `settlement_reference` and `settled_by` to the payout ledger, plus a partial unique index preventing reuse of a non-null transfer reference. Existing rows are preserved.
- Added Owner-only `PATCH /api/v1/owner/payout-ledger/:id/settlement`. It accepts only approved Seller/Delivery earning entries, validates a transfer reference, conditionally changes the row from `APPROVED` to `PAID`, records `settled_at` and `settled_by`, and writes an audit event in the same SQLite transaction.
- Duplicate reference, invalid state, repeat settlement, and concurrent settlement attempts are rejected. If the audit write fails, the transaction rolls back the payout state change.
- Added five backend integration tests for Owner-only access, successful settlement/audit, disallowed pending/company-commission entries, duplicate references, concurrent requests, and audit-failure rollback. Backend test job passed in Build #837.
- Added an Owner Android action on the APPROVED payout filter. It tells the Owner to first complete the external UPI/bank transfer, then enter its UTR/reference; the app does not send money. PAID rows show the recorded reference and settlement timestamp.
- CI confirms backend tests and Android compilation, not that a real transfer happened or that the UI has been exercised on a physical device. No real payout was initiated. Owner must verify the external bank/UPI transaction before recording it.


## Latest CI verification — 2026-12-26 (Build #1316 / PR validation #1317)

- Source branch head at the time of this check: `321ecb8d848850887549bdf6ee84d719721050e9` (PR #14 head).
- Push run `51915731224` (Build #1316) and pull-request validation run `51915736418` (Build #1317) both completed successfully.
- In both runs, the Android `build` job and `backend-test` job completed with conclusion `success`. This includes all four Debug/Test APK builds, backend syntax checks, backend tests, and production-container build.
- Latest push artifact: `Najakat-Express-Test-APKs`, artifact ID `17898788420`, 10,469,447 bytes, GitHub digest `sha256:41bd2bf2f090df2b9529032c8d81a4103a57cf87072e5de6c44ab85cbeb9ac13`, expiry 2027-03-26.
- The latest artifact has not been downloaded and independently inspected in this review. The older Build #797 per-APK hashes above are historical and must not be used to verify this newer artifact.
- These results verify CI only. They do not pass physical-device installation, camera/QR, SMS delivery, live payment, or end-to-end operational tests. PR #14 remains Draft and unmerged.


## Latest CI build reference — 2026-12-29 (Build #1764)

- Exact PR branch source head: `7b16769a3f00c21a1fc253d087c3107b5a4bd390`.
- GitHub Actions PR validation run [52482997476](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52482997476) completed successfully. Backend syntax checks, complete backend tests, production-container build, and all four Android Debug/Test APK builds passed; the manifest/checksum generation and artifact upload steps also passed.
- This is a newer CI build reference only. Do not use an APK from a different build for a single acceptance session. Download all four APKs from one exact run, record their manifest checksums, and test the four apps together.
- **Physical-device status remains PENDING.** No checkbox in this document is marked passed by CI. Installation, four-app coexistence, role isolation, QR camera behavior, parcel lifecycle, OTP, network recovery, and privacy checks still require observed phone testing.
- The Build #1764 APKs are Debug/Test builds, not production-signed releases. Do not use them for public bookings or real customer/payment data.
- PR #14 remains Draft and unmerged. No production deployment or paid provider activation is implied.


## Latest exact-head CI reference — 2026-12-29 (Build #1768)

- Exact PR branch source head: `4d3a0249d97a19216fd231a06c25cc0b4858f999`.
- GitHub Actions run [52483847919](https://github.com/najakatalam89814-web/actions/runs/52483847919) completed successfully. Backend syntax checks, complete backend tests, production-container build, all four Android Debug/Test APK builds, manifest/checksum generation, and artifact upload passed.
- For a single acceptance session, download all four APKs from this same run and record the included manifest checksums; do not mix builds.
- **Physical-device status remains PENDING.** CI does not mark any phone-testing checkbox passed. Installation, four-app coexistence, role isolation, QR camera behavior, parcel lifecycle, OTP, network recovery, and privacy checks still require observed phone testing.
- These are Debug/Test builds, not production-signed releases. Do not use them for public bookings or real customer/payment data.
- PR #14 remains Draft and unmerged. No production deployment or paid provider activation is implied.


## Latest phone-test reference — Build #1771 (2026-12-29)

- Build #1771 run [52555723496](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52555723496) passed backend-test and Android build jobs for exact source head `cd7b318d252b43d268e8bd00478e6a930a17db47`.
- Four Debug/Test APKs were built and uploaded together as artifact ID `18158283128`. The artifact has not been downloaded and independently inspected in this review; use its own manifest when conducting acceptance and do not reuse hashes from an older build.
- **Physical-device acceptance remains PENDING.** No test checkbox is passed by this CI result. Install all four APKs from this one artifact on the target phone and record observed results for login/role isolation, parcel booking and status journey, hub scan/QR, delivery OTP, network recovery, and data privacy.
- Debug/Test APKs are not production-signed and must not be used for public bookings or real customer/payment data. PR #14 remains Draft and unmerged.


## Latest exact-head phone-test reference — Build #1775 (2026-12-29)

- Exact PR #14 head: `dfb7614697fab2916547a7b31019312c43af8a25`.
- GitHub Actions PR run [52556231996](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52556231996) passed both backend-test and Android build jobs; four Debug/Test APKs and their manifest/checksum files were uploaded together.
- Use only the four APKs from this same artifact for one acceptance session; verify the included manifest before installation.
- **Physical-device acceptance remains PENDING.** CI does not mark installation, four-app coexistence, role isolation, booking/tracking, hub QR scanning, delivery OTP, network recovery, or privacy checks as passed. Record only observed phone results.
- These are Debug/Test APKs, not production-signed releases. Do not use them for public bookings or real customer/payment data. PR #14 remains Draft and unmerged.


## Latest exact-head phone-test reference — Build #1777 (2026-12-29)

- Exact PR #14 head: `17234db181125c1b11a42001dab374ef5c99e06d`.
- GitHub Actions run [52556850343](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52556850343) passed backend-test and Android build jobs; four Debug/Test APKs and their manifest/checksum files were uploaded together.
- Use only the four APKs from this same artifact for one acceptance session and verify the included manifest before installation.
- **Physical-device acceptance remains PENDING.** CI does not mark installation, four-app coexistence, role isolation, booking/tracking, hub QR scanning, delivery OTP, network recovery, or privacy checks as passed. Record only observed phone results.
- These are Debug/Test APKs, not production-signed releases. Do not use them for public bookings or real customer/payment data. PR #14 remains Draft and unmerged.
