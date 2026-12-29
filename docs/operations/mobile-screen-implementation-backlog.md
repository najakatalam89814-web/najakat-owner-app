# Mobile screen implementation backlog

Audit date: 2026-12-22
Branch: work/owner-delivery-finance-operations
Latest source audit: `MainActivity.kt` blob `6068ad587443fb73b975a11a824d6f182b212567`; latest CI artifact Build #704, commit `d799bae60399f5db66cfdcad17f378460073cc61`.

## Current verified screen routing

The four app flavors share MainActivity.kt and select role-specific menus using BuildConfig.APP_ROLE.

- Customer: parcel booking, parcel tracking, authenticated booking/payment/status list.
- Seller: parcel booking, parcel tracking, own parcel list, seller payment view, six-lesson Hindi/Urdu Seller Tutor with offline text and phone Text-to-Speech playback, authenticated Pickup Address profile screen, server-persisted Packing & Weight record submission.
- Delivery: assigned delivery tasks, pickup/hub/delivery actions from the task list, delivery history, earnings.
- Owner: dashboard, parcel management, seller/delivery approval, approved delivery partner directory, delivery OTP issue, pricing, payout review, Owner Hub scan actions, and Packing Weight Review.

## Verified Seller packing workflow

- Seller selects one of their own existing parcels and submits actual packed weight, dimensions, and checklist confirmations to the authenticated Seller packing endpoint.
- Backend validates ownership and permitted parcel state, persists the record, and resets any previous Owner review to PENDING when Seller updates it.
- A booked-versus-actual weight difference is flagged for Owner review. Seller submission does not silently change the booked parcel weight or customer price.
- Owner has a dedicated Packing Weight Review screen. It lists pending packing discrepancies and allows an Owner to mark a record REVIEWED or RECHECK_REQUIRED with a required note.
- Owner review is audit logged. The review action does not itself change parcel weight, price, or parcel status.
- Backend tests cover Owner-only access, review decision, audit event, and safeguards against price/weight changes.

## Remaining functional gaps

- Owner Hub Management has a dedicated screen (`showOwnerHubManagementScreen`) with a separate actionable hub parcel list and scan history. Both lists now use 25-record pagination; scan history also searches Tracking ID or Hub name. Owner-only Google Play Services Code Scanner is implemented; physical-device and first-use Google Play Services acceptance remain pending. Hub receipt/dispatch actions use server-validated status transitions and package-condition checks.
- Owner AI Manager remains informational only. No voice assistant, AI action execution, or owner audit conversation workflow is integrated.
- Customer Help & Support, Seller Help & Support, and Delivery Help & Support use the authenticated support-case API: users can submit a categorized case, optionally link an owned parcel by NRK Tracking ID, and view their own case statuses. Owner Support Cases lists all cases and can move them to IN_REVIEW or RESOLVED with an audit-logged Owner note. There is no live helpline, provider-backed chat, or automatic customer notification.
- Seller Tutor provides six Hindi/Urdu lessons with phone Text-to-Speech playback and a stop control. Voice availability depends on installed device language data; this is not an AI tutor.
- Seller Pickup Address is connected to authenticated GET/PATCH backend endpoints. Changing an address or service area moves the Seller profile to PENDING, disables Seller login, and requires Owner re-approval.
- A damaged or repack-required parcel received at the hub remains held; no approved repair/reinspection workflow is implemented. It must not be dispatched by simply changing the condition.

## Next implementation order

1. Physical-device acceptance of the existing Owner Hub Management and QR scanner: verify first-use scanner availability, NRK scan, parcel-state gate, and hub receipt/dispatch validation; retain damaged/repack hold and audit trail.
2. Help & Support follow-up: verify support-case creation, role isolation, Owner review, status refresh, and error handling on physical devices. Consider pagination/search and a customer-visible resolution message before claiming a complete support operation. Do not invent a phone number or claim live support.
3. Owner AI Manager: keep Owner-only and informational until a real, audited AI action service with explicit confirmation is integrated.
4. Review end-to-end Seller packing and Owner discrepancy handling on a test backend, including stale/repeated submissions and parcel state transitions.

## Latest CI verification

GitHub Actions run [50753541829](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50753541829), for commit 249691853ef3600e64a3b2d76b296db719e5dbf3, completed successfully:
- Backend tests: success.
- Android build: success for Owner, Seller, Customer, and Delivery Debug variants.
- The workflow produced artifact `Najakat-Express-Test-APKs` (artifact ID `17417736875`). The downloaded ZIP passed archive integrity verification and contains the manifest, SHA-256 file, and four Debug APKs. These are test builds, not production-signed releases.

## Release safety

- Keep PR #14 Draft until the latest CI is green and the changed screens are reviewed.
- Do not add production credentials, payment secrets, or signing keys to source control.
- Do not label informational or local-only screens as server-backed operational features.
- Do not claim live voice tutoring, WhatsApp, payment gateway, or customer support without an integrated and tested provider.
- Debug APKs are test artifacts, not production releases.


## Follow-up audit corrected on 2026-12-22

- Current `MainActivity.kt` source blob `6068ad587443fb73b975a11a824d6f182b212567` confirms Owner Hub Management routes to its dedicated screen.
- Owner AI Manager remains a menu item that falls through to the generic informational detail screen. It is not a voice assistant, does not execute AI actions, and has no AI conversation/action audit workflow. Keep it Owner-only and do not present it as operational AI.
- Customer, Seller, and Delivery Help & Support screens are connected to the authenticated support-case API. Users can create and view their own cases; Owner can view all cases and change status with an audit-logged note. There is no live helpline, provider-backed chat, or automatic customer notification.
- Seller Tutor has six Hindi/Urdu lessons with device Text-to-Speech playback; it is not an AI tutor. Physical-device language-data and playback checks remain pending.
- Owner QR scanning is implemented using Google Play Services Code Scanner. It is Owner-only, QR-format restricted, validates `NRK-YYYY-XXXXXX`, fetches the parcel, and checks its status before opening the existing hub scan action. The Android manifest does not declare the CAMERA permission; Google Play Services manages the scan flow. Physical-device behavior and first-use scanner availability remain unverified.
- Hub action list and scan history have separate screens; both currently use 25-record pagination, and scan history supports Tracking ID or Hub name search.
- The earlier statements that support screens were informational only and that QR-camera scanning was not implemented are stale and superseded by this audit. Do not confuse implementation presence with device acceptance or live provider integration.
- Build #704 (push run `50955432205`) and Build #705 (PR run `50955437452`) completed successfully. Build #704 artifact `17503627271` (ZIP SHA-256 `9f1fa4cdd468de39f3ed5ee4d25e36d92d54c69627814e2f77d9cbeef642efba`) passed ZIP integrity and all four APK checksum checks. These are Debug/Test APKs, not production-signed; physical-device acceptance remains pending.


## Hub Scan History API pagination and search — 2026-12-21

- Added Owner-only `GET /api/v1/parcels/hub-scans` query support for `limit` (1–200, default 50), `offset` (0–1,000,000), and optional `q` (maximum 80 characters).
- Search matches parcel tracking ID or hub name. The response now includes `pagination.limit`, `offset`, `total`, and `hasMore`.
- Added backend tests for first/second page separation, tracking-ID search, hub-name search, and rejecting an over-limit request.
- Important: this commit updates the backend API and its tests. The Android Hub Scan History screen still requests its previous fixed first page and has not yet been wired to the new search/pagination controls. Do not claim the Android screen has removed its 100-record limitation yet.
- GitHub Actions run [50755279348](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50755279348) was queued for commit `b85e9a46a281b99ccc3b509b1eabc7ed31489813`; its result must be checked before treating the changes as verified.


## Owner Hub History Android pagination and search UI — 2026-12-21

- Wired the Owner Hub Management screen to the paginated `hub-scans` API.
- Added a search field for parcel Tracking ID or Hub name, a Search button, and Previous/Next page controls. The screen requests 25 records per page and reads the API total to enable/disable navigation.
- Updated the old note that incorrectly said Hub Scan History was permanently limited to the latest 100 records.
- The actionable Hub parcel list still reads the first 100 parcels from the existing parcels endpoint; its own pagination is not part of this change.
- Backend CI for API pagination/search commit `b85e9a46a281b99ccc3b509b1eabc7ed31489813` completed successfully. The Android job for that earlier commit was still building when last checked; it does not include the later Android screen change. A CI run that includes the Android UI change is still required before calling this UI verified.

## Hub History Android build correction — 2026-12-21

- The first CI run including the Hub History Android search/pagination UI failed at Kotlin compilation because the new Android `EditText` used the unresolved property `singleLine`.
- Corrected the property to Android's `isSingleLine` in `MainActivity.kt` (commit `85ba526ecfef6062d268469bb1f715f04598732c`).
- Backend syntax checks and tests passed in the failed run; the Android build failure was isolated to that property reference.
- GitHub Actions push run [50755686355](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50755686355) and pull-request run [50755693887](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50755693887) were both running after the correction. Do not mark the Android UI build verified until at least one complete run succeeds and uploads all four Debug APKs.
- The History screen requests 25 rows per page and supports Tracking ID/Hub name search. The separate actionable Hub parcel list remains limited to its first 100 API results.

## Owner Hub actionable queue pagination — 2026-12-21

- Added Owner-only `GET /api/v1/parcels?hubQueue=true` to return only `PICKED_UP`, `HUB_RECEIVED`, and `OUT_FOR_DELIVERY` parcels, with the existing bounded page/limit controls plus `pagination.total` and `pagination.hasMore`.
- The dedicated Owner Hub Management screen now requests 25 actionable parcels per page and provides Previous/Next controls. Hub Scan History search and pagination remain separate.
- The hub queue filter rejects invalid values and denies non-Owner roles. A backend regression test covers the three statuses, page separation, invalid filter, and non-Owner denial.
- GitHub Actions runs [50756081703](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50756081703), [50756111531](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50756111531), and [50756137951](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50756137951) were queued or running when this note was added. Do not call the new queue UI or tests verified until the latest run for the branch head completes successfully.

## Verified Owner Hub pagination follow-up — 2026-12-21

- The prior note saying the actionable Hub parcel list was still limited to the first 100 records is superseded by the Owner Hub actionable queue pagination change.
- Owner Hub actionable queue now requests 25 records per page from the Owner-only `hubQueue=true` API, which filters to `PICKED_UP`, `HUB_RECEIVED`, and `OUT_FOR_DELIVERY` and returns total/hasMore pagination metadata.
- Hub Scan History independently supports Tracking ID/Hub name search and 25-record pages.
- GitHub Actions run [50756182705](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50756182705), for head commit `8038b8bce3240f0145cc63c8ca9352567c4a5680`, completed successfully. Both `backend-test` and Android `build` jobs succeeded. The Android job built all four Debug variants and uploaded the test APK artifact (ID `17418587695`, SHA-256 `7e5b91446a19959efaf24e348046ac073501c5b436bde20ae032332fa71267c2`).
- This verifies CI compilation and the backend automated tests; it is not a substitute for installing and manually testing the APKs on Android devices, production signing, or production service integration.
- Remaining Hub gap: physical QR-camera scanning is not verified. Do not describe it as implemented.


## Latest Hub pagination verification — 2026-12-21

- The prior Owner Hub actionable queue pagination work is verified by GitHub Actions run [50756182705](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50756182705), head `8038b8bce3240f0145cc63c8ca9352567c4a5680`.
- Both backend-test and Android build jobs completed successfully. The Android workflow built Owner, Customer, Seller, and Delivery Debug APKs and uploaded artifact ID `17418587695`.
- This CI run verifies the code at that head. The follow-up documentation-only commit is `6a546b290ba9076d086c5d787c81d92e6bc7a0f3`; its own CI status must be checked separately.
- Physical QR camera scanning is still not implemented or verified.


## Authoritative Owner Hub QR scanner status — 2026-12-21

This section supersedes earlier statements in this document that physical QR scanning was not implemented.

- Owner Hub Management now includes a Google Play services Code Scanner QR entry point (commits `2adc09b`, `1f51d2f`, and `d7ac0a9`). It accepts only QR values matching `NRK-YYYY-XXXXXX`, fetches the parcel using the authenticated Owner API, and opens the existing hub confirmation dialog only for `PICKED_UP` or `HUB_RECEIVED`.
- A QR scan alone does not record hub receipt or dispatch. The existing server action still validates parcel status and requires measured weight and package condition. Cancelling the scanner makes no parcel change.
- Commit `d43a29b` fixed a Kotlin local-function callback scope compilation issue by removing the invalid forward reference.
- Commit `a71f3f2` added a safe nullable callback holder so the Hub actionable list and scan history refresh after a successful saved scan.
- Google Play services Code Scanner availability and first-use module download still require physical-device testing.
- GitHub Actions runs #492 and #493 (run IDs `50757351159` and `50757360971`) completed successfully for commit `d43a29b`: backend-test and four-app Android build jobs both succeeded. Run #493 uploaded artifact `Najakat-Express-Test-APKs` (ID `17419321974`); its ZIP was downloaded, and all four APK SHA-256 checks passed. This verifies the scanner code before the later automatic-refresh callback correction.
- Runs #494 and #495 (run IDs `50757502638` and `50757513344`) cover commit `a71f3f2`, which adds automatic refresh after a saved hub scan. Their backend jobs succeeded, but Android build jobs were still running at the last check; no artifact was available yet. The automatic-refresh correction is not yet build-verified.
- These are Debug/test builds, not production-signed release APKs. PR #14 remains Draft and unmerged.

## Current next implementation priorities

1. Finish CI verification for the Owner Hub QR scanner and its automatic refresh callback.
2. After CI passes, install and test the scanner on supported Android devices, including first-use module download, valid/invalid QR, cancellation, parcel state checks, and successful hub confirmation.
3. Implement authenticated Help & Support case creation, role-scoped case visibility, Owner review/status workflow, and audit events before exposing operational support UI. Do not invent a helpline number or imply live support.
4. Keep Owner AI Manager informational and Owner-only until a real confirmation-gated, audited service is integrated.
5. Review production blockers separately: persistent database and backups, verifiable UPI reconciliation, OTP/notification provider, removal or completion of placeholder screens, security/privacy and operational review, and signed-release validation.


## Authenticated Help & Support implementation — 2026-12-21

- Added persistent `support_cases` storage with status and user/parcel ownership indexes.
- Added authenticated `/api/v1/support` endpoints:
  - `POST /`: create a support request with category, title, description, and optional NRK tracking ID. A linked parcel must belong to the authenticated customer, seller, or delivery partner.
  - `GET /`: users see only their own cases; Owner sees the company-wide queue. Owner-only internal notes are never returned to non-Owner accounts.
  - `PATCH /:caseId`: Owner-only status and internal-note updates.
- Creation and Owner updates write audit-log entries. Categories include parcel delay, pickup, delivery, payment, app technical issue, and other.
- Added Customer/Seller/Delivery Help & Support screen with request submission and own-case history, and Owner Support Cases screen with review/resolve actions.
- No live helpline, WhatsApp automation, email/SMS notification, or staffed support service is claimed or configured. Case screens require the backend to be deployed with persistent SQLite storage.
- Commits: `da830b4` (schema), `420e7f9` (route mount), `7e3f90d` (API), `3e457a5` (tests), `5702de9` and `b38ac95` (Android screens and refresh fix).
- CI for the support API and Android screen changes is running; do not mark these new screens build-verified until the latest Android and backend jobs pass.


## Authoritative support-screen and current app audit — 2026-12-21

This section supersedes the older Help & Support statements above that said support cases were not implemented or that the latest Support UI build was pending.

- Latest source head audited: `ee977d6673e3870e6b5348966e3abf68d3e0319b`.
- GitHub Actions Build #513 (run `50758371558`) completed successfully. Both backend-test and Android build jobs passed; the Android job built all four Debug variants.
- Artifact `Najakat-Express-Test-APKs` (ID `17419047495`) was downloaded and its ZIP inspected. It contains Owner, Customer, Seller, and Delivery Debug APKs plus `SHA256SUMS.txt`; all four APK checksum entries verified successfully.
- The authenticated support API and role-specific support screens are therefore CI-build-verified. This does not verify physical-device behavior or a live support operation. No helpline, staffed support desk, WhatsApp, SMS, or email notification provider is configured.
- Re-audit of `MainActivity.kt` confirms Owner AI Manager still falls through to the generic informational detail page. It is not a working AI agent, voice assistant, action executor, or conversation audit interface.
- Other menu entries that are not routed to a dedicated screen remain informational placeholders. The home screen itself warns that some menu functions are not active in this test build. Do not represent the app as feature-complete or production-ready.
- Seller Tutor has six Hindi/Urdu lessons with phone Text-to-Speech playback; this is not AI tutoring. Device language-data and playback acceptance remain pending.
- Hub QR scanner is present in source and has passed the CI build; Google Play services module availability and scan/confirmation behavior still need real-device testing.
- Four Android application IDs remain separate installable flavors in one Android module, not four independent Android source repositories.
- PR #14 remains Draft and unmerged. The four APKs are Debug/Test artifacts, not signed production releases.

## Next implementation priorities after Support CI

1. Conduct a focused source audit of each role's menu routes and classify every item as live backend-backed, local-only, or informational. Disable misleading launch-critical placeholder actions rather than imply they work.
2. Run physical-device smoke tests for login/session, booking, tracking, Seller pickup address/packing, Delivery task/OTP, Owner approvals/Hub QR/support review.
3. Keep Owner AI Manager disabled/informational until a confirmation-gated service and audit trail exist.
4. Close production infrastructure, UPI reconciliation, OTP/notification, privacy/legal, and signed-release gates before public launch.


## Role menu route audit — 2026-12-21

- Reviewed all 31 distinct menu titles declared in the current `MainActivity.kt` and compared them with `showDetail()` routing.
- 29 menu titles have explicit routing or are grouped into a shared live screen; two titles fall through to the generic informational page: `Owner AI Manager` and `Seller Registration`.
- Important distinction: Seller registration is nevertheless available from the unauthenticated Seller login screen through the existing `auth/register-seller` flow. The post-login `Seller Registration` menu entry is redundant/informational and should not be mistaken for a second registration workflow.
- Owner AI Manager is informational only and must not be presented as an operational assistant.
- Several routed screens consolidate multiple menu actions into a common screen (for example Delivery task actions and Customer booking/payment/status history). A route existing does not prove every underlying operation is end-to-end complete; each must be physically tested against the deployed backend.
- This is a source-level route audit, not a full functional acceptance test. Production readiness remains blocked by the items in `production-release-runbook.md`.


## Latest four-app CI artifact verification — 2026-12-21

- Branch head at verification: `02ca2f973968917a96c18e085233f8cdb0707a2a`.
- Push Build #516 (run `50758956302`) completed successfully: backend-test and Android build both passed. Artifact `Najakat-Express-Test-APKs` (ID `17420025565`) was downloaded. Its manifest identifies the exact branch head `02ca2f973968917a96c18e085233f8cdb0707a2a`; it contains all four Debug APKs (Owner, Customer, Seller, Delivery), and all four SHA-256 checks passed.
- Pull Request Build #517 (run `50758962700`) also completed successfully: backend-test and Android build both passed. Artifact `Najakat-Express-Test-APKs` (ID `17419434229`) was downloaded and inspected; all four APK SHA-256 checks passed. Its manifest identifies GitHub's PR merge/test commit `a744c0b0a478dc884c6fa4c9f8fef36affee9315`, not the branch head. Do not label this PR artifact as built from the branch-head SHA.
- Both artifacts are Debug/Test APKs, not production-signed. CI success and checksum verification do not constitute physical-device acceptance or production release approval.
- PR #14 remains open, Draft, and unmerged.


## Owner delivery partner directory pagination — 2026-12-21

- Updated `GET /api/v1/owner-operations/delivery-partners` to accept validated `limit` (1–100, default 50) and `offset` (0–100000, default 0), retaining the optional service-area filter.
- Response now includes `pagination.limit`, `pagination.offset`, `pagination.total`, and `pagination.hasMore`. The default response remains compatible with existing clients that read `deliveryPartners`.
- Added backend test coverage for a bounded first page, total/hasMore metadata, and rejection of a limit above 100.
- Commits: `87049cb` (route) and `e22c96b` (test).
- CI for this latest change has not yet been observed; treat this as implemented in source but not build/test verified until GitHub Actions reports success.

## Follow-up QR scanner source audit — 2026-12-21

- Rechecked `app/build.gradle.kts`, `app/src/main/AndroidManifest.xml`, and `MainActivity.kt` at the current PR branch head.
- The Owner Hub Management screen already exposes a camera QR scan button and calls Google ML Kit's Google Play services barcode scanner through `GmsBarcodeScanning`, restricted to QR codes.
- The manifest declares the ML Kit barcode dependency metadata. The app does not directly request the Android CAMERA permission because the Google Play services scanner provides its scanning UI.
- Scanned content is checked for a valid NAJAKAT EXPRESS tracking ID; the app then fetches parcel status and opens the Owner hub scan dialog only for supported parcel states.
- Correction to the older follow-up note: camera QR scanning is implemented in source and included in the current four-flavor Debug build. Physical camera permission/Play services behavior, invalid QR handling, and end-to-end hub scan remain unverified until tested on a real Android device. Do not mark physical-device acceptance complete based on CI alone.
- Build #595 (PR run `50849672044`) completed successfully on commit `9bab036b97c8b1b0d8e4746cc117498eb3f37df2`; both Android four-variant build and backend test/Docker jobs passed. Artifact ID `17458098334` was downloaded; ZIP SHA-256 `3e000ce8e6d6c0c60d8005bba316cab1880f4ec7f460bbcc78f477fbe6001e0e` matched GitHub's artifact digest, and all four APK entries matched `SHA256SUMS.txt`.
- Build #595 is a Debug/Test artifact, not a production-signed release.

## Support case workflow source audit — 2026-12-21

- Rechecked `MainActivity.kt`, `backend/src/routes/supportRoutes.js`, `backend/src/server.js`, and `backend/test/supportRoutes.test.js`.
- Support cases are already connected end-to-end at the basic API/UI level: authenticated Customer/Seller/Delivery users can create cases and list only their own; Owner can list cases and change status to IN_REVIEW or RESOLVED.
- Optional parcel linkage is checked against the signed-in user's parcel relationship. Owner-only notes are excluded from ordinary user responses. Create/update actions are audit logged. Backend tests cover invalid fields, foreign-parcel denial, per-user visibility, Owner-only review, and Owner-note privacy.
- Android support screen is shared by the non-Owner roles and Owner; it provides category/title/description/optional NRK Tracking ID, case list, refresh, and Owner status buttons.
- Remaining support limitations: no live helpline/chat provider, no push/SMS/WhatsApp status notification, no user-visible resolution note, and no explicit pagination/search in the support list. Physical-device workflow verification is still pending.
- Do not describe Help & Support as informational-only or claim a live helpline; the earlier backlog wording was stale and is corrected above.

## Support case pagination follow-up — 2026-12-21

- Backend `GET /api/v1/support` now accepts a bounded `limit` (1–100, default 25) and `offset` (0–1,000,000, default 0), and returns `pagination.limit`, `offset`, `total`, and `hasMore`. The optional status filter remains available.
- Added backend regression coverage for first/second page separation, accurate totals, hasMore transitions, and rejection of an out-of-range offset.
- Updated the shared Support screen in all four app flavors to show 25 cases per page, total/range information, and Previous/Next controls. Refresh returns to the first page.
- Updated `backend/README.md` with the API contract and reiterated that this is not a live helpline or notification provider.
- Commits: `be6de26` (API), `ce91ff7` (pagination tests), `2a8a6a6` (Android UI), `9cd3b10` (API documentation).
- GitHub Actions Build #629 (PR run `50859452716`) is the validation run for the Android UI commit; backend and Android jobs were still running at the time of this note. Do not treat this follow-up as CI-verified until the final branch-head run passes both jobs and uploads the four Debug APKs.

## Latest source and CI audit — 2026-12-22

- Current PR #14 branch head at audit time: `93139248c21214c7b84b7468439d5cc8e1cc4467`; PR remains open, Draft, mergeable, and unmerged.
- Build #652 push run `50862939592` and Build #653 pull-request run `50862951952` both completed successfully. Backend tests and all four Android Debug variants passed; both artifacts were downloaded, ZIP integrity checked, and all four APK checksums verified. Detailed checksums are recorded in `android-physical-device-acceptance-checklist.md`.
- Rechecked `MainActivity.kt` routing. The Owner menu's operational screens for dashboard, parcel management, approvals, delivery partner directory, OTP issuance, pricing, payout review, hub management, packing review, activity log, and support cases route to dedicated screens. The Owner AI Manager item still falls through to the generic information screen; it is not an operational AI assistant and must not be described as one.
- The Customer, Seller, and Delivery menu flows include authenticated server-backed booking/tracking/task/support/ledger screens as implemented in source. Seller Tutor has six Hindi/Urdu lessons and device Text-to-Speech playback, but no conversational AI. No live WhatsApp/SMS/helpline provider is connected.
- This source review and successful CI do not constitute physical-device acceptance, live-backend integration testing, production signing, or launch approval. Keep PR #14 Draft and do not merge or publish without explicit Owner authorization.


## Seller Tutor Hindi/Urdu voice playback — 2026-12-22

- Commit `d6390def90116911aebc71fb68b9f347bc4c5a46` upgrades the Seller Tutor from written-only lessons to six bilingual Hindi/Urdu lessons, with per-language phone Text-to-Speech controls and a stop button.
- The lesson text remains available to read offline. Speech uses the Android device's installed TTS engine and language data; Urdu/Hindi voice availability varies by device and must be checked on physical phones. This is not an AI tutor and does not provide generated conversational coaching.
- GitHub Actions Build #665 (run `50944632238`) and Build #666 (run `50944641117`) both completed successfully for branch head `d6390def90116911aebc71fb68b9f347bc4c5a46`; backend-test and Android build jobs passed in both runs.
- Build #666 artifact manifest records PR validation merge commit `9ae608a8b13b1ad715fb7c8fcc578c3ba7ce1a39`, whose message confirms it merges the above PR head into the base branch. This is CI validation only; PR #14 remains Draft and unmerged.
- Build #666 artifact `Najakat-Express-Test-APKs` (ID `17498783829`, ZIP size 9,069,084 bytes) was downloaded. ZIP integrity passed and all four APK SHA-256 entries matched `SHA256SUMS.txt`:
  - Customer: 2,421,983 bytes; SHA-256 `fa5d1197417b4d929d340292add40f600492b7d8eedfbea639c48429f68d078a`
  - Delivery: 2,422,047 bytes; SHA-256 `1e09da05516ef76f9e353a2f24b0e501586c44f32389896016397d3f464e0982`
  - Owner: 2,421,883 bytes; SHA-256 `1a9a4ba8a0e01caf40b6105593108a91f554b9afa03368a680cdde0d2a149e36`
  - Seller: 2,422,022 bytes; SHA-256 `1bcd68ef76a36e08c8eaa9f08e1ca2b5eb1c95add0d7666809bfebdb467fdfec`
- ZIP SHA-256: `ecb3d43fb15725b7244ef3c80509baf395aa1ed829771dda55e61a52ea273d42`. These are Debug/Test APKs, not production-signed releases. Physical-device testing of language voice data and playback lifecycle is still required.


## Focused Owner menu and pricing copy audit — 2026-12-22

- Rechecked the current `MainActivity.kt` menu and `showDetail()` routes.
- Owner AI Manager still routes to the generic information page. This is intentional for now: no AI action service or voice confirmation workflow is connected, and the menu copy must not imply that a working AI manager exists.
- The post-login Seller Registration menu entry also falls through to the generic information page. Actual Seller registration remains on the unauthenticated Seller login/registration flow; the post-login item is informational/redundant, not a second registration route.
- The Owner Pricing & Commission Settings screen is implemented as a backend-backed screen: it loads `GET owner/pricing-tariff`, saves with `PUT owner/pricing-tariff`, and the quote-review flow calls the Owner pricing suggestion and quote endpoints. It still requires a configured HTTPS backend and a logged-in Owner.
- Corrected the menu description that incorrectly implied the app's live backend connection was a future step. The revised wording states that the screen reads/saves rates through the HTTPS backend and is unavailable until that backend is configured.
- This is a source-level copy/routing audit only. No production server has been configured and no physical-device acceptance is claimed. CI validation for the copy correction is pending.


## Seller and Delivery registration form validation — 2026-12-22

- Updated the Android Seller/Delivery registration form so Delivery applicants choose one of the three supported vehicle types from a fixed dropdown rather than typing an enum value.
- Added client-side checks for a valid full name and, for Seller registration, a business/shop-or-home name and a minimum-length pickup address before the request is sent. Backend validation remains authoritative.
- Existing Owner approval gate is unchanged: Seller and Delivery applications remain inactive and cannot log in until approved.
- This is a form usability and early-validation improvement; the backend API schema and approval rules were not weakened. CI and physical-device verification are pending.


## Seller menu cleanup — 2026-12-22

- Removed the redundant “Seller Registration” informational item from the authenticated Seller home menu. New Seller applications remain available from the Seller app's logged-out registration flow and continue to require Owner approval.
- This prevents an already signed-in Seller from opening a menu item that only displayed a generic information page and did not perform registration.
- CI and physical-device verification are pending.

## Owner AI Manager route audit — 2026-12-22

- Rechecked `MainActivity.kt` at source commit `f3c27f8bcd03ed9e30a35a9f4178254b8fee2d13` (the source file blob is `6068ad587443fb73b975a11a824d6f182b212567`). The Owner AI Manager menu item is not handled by a dedicated route and falls through to the generic informational detail screen.
- No Owner voice assistant, AI action execution, confirmation-gated AI action service, or AI conversation/action audit workflow is connected. Keep this item clearly marked as informational and Owner-only; do not claim it is functional.
- Owner Activity Log, dashboard, parcel management, approvals, delivery partners, delivery OTP, payout review, pricing, hub management, and packing review each route to dedicated/shared screen functions. This source-level routing audit does not prove end-to-end backend or physical-device acceptance.
- Customer/Seller/Delivery support and Seller Tutor limitations remain as documented above. Continue to keep production release blocked until real-device and provider acceptance checks are completed.
- Build #700 push run `50954587811` and matching PR validation Build #701 `50954595586` both completed successfully, including backend-test and four-variant Android build jobs. Build #700 artifact ID `17504052526` was downloaded and ZIP/APK checksum-verified. These are Debug/Test builds only.



## Navigation routing audit — 2026-12-26

Reviewed `MainActivity.kt` at source blob `a95621370fa8b704f8bed18a5a319a3b8b71b1fe`.

### Dedicated screen routing confirmed in source

- Customer: parcel booking, secure tracking, authenticated booking/payment/status history, UPI QR scan, and Product Catalog & Cart.
- Seller: pickup address, parcel booking, packing/weight, own parcel list, payments, tracking, and six-lesson Seller Tutor.
- Delivery: assigned task list (including pickup, hub, delivery verification, and history actions) and earnings.
- Owner: dashboard/control center, parcel management, hub management, Seller/Delivery approvals, approved Delivery Partner directory, delivery OTP, pricing, payout review, payment register, refund review, packing-weight review, serviceable-locality register, activity log, and support cases.
- Owner AI Manager opens an explicitly unavailable/preparation-only screen. No AI provider request, microphone service, voice action execution, or AI action-audit workflow is active.

### Navigation honesty and remaining work

- Unrouted menu entries fall back to a detail page that explicitly says the feature is informational only and is not active as a working feature in this test build. Keep this disclosure until the corresponding server-backed feature is implemented and tested.
- The home page also discloses that some menus are informational. Do not advertise these placeholders as working features.
- Next priorities remain physical-device acceptance of all four apps, QR scanner first-use behavior, full parcel lifecycle, and replacing or removing remaining placeholder menu entries before release.
- This is a source-routing audit only. It does not claim physical-device testing, live support staffing, AI integration, production deployment, or production release.
- Verified Build #1380 (run `51973360948`) passes backend tests/container build and all four Android Debug/Test builds. The source documentation update itself is not yet CI-verified.


## Delivery task pagination and scanner-preservation fix — 2026-12-29

- Fixed Delivery app task refresh so it clears only the parcel-card container; the QR/Barcode scanner and pagination controls remain available after refresh and after task actions.
- Added server-backed pagination to the Delivery Partner task list using `parcels?limit=100&page=N`. The screen displays the total assigned parcel count, current page/total pages, and Previous/Next controls.
- The backend list route scopes Delivery Partner records by the authenticated `delivery_partner_id`; the UI does not fetch other partners' assignments.
- Commit: `2d70d7974902073a152decf714f5e8c53bcd4bf8`.
- GitHub Actions Build #1753 (run `52446112635`) completed successfully: backend syntax/tests/container build and all four Android Debug APK builds passed; the workflow uploaded its test artifact.
- This verifies CI only. Delivery task pagination, scanner availability, pickup/hub/delivery flows, and network recovery still require physical-device acceptance. The APKs are Debug/Test builds, not production-signed releases.
- PR #14 remains Draft and unmerged. No production deployment, paid service, or Play Store publication occurred.
