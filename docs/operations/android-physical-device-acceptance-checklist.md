# NAJAKAT EXPRESS — Physical Android Device Acceptance Checklist

Status: pending physical-device execution. CI build success is not device acceptance.
Build under test: GitHub Actions run `50861857813` (Build #648), source branch head `33cafc10101acd92b88686528cdf3f9d046a17e8`.
Artifact: `Najakat-Express-Test-APKs` (artifact ID `17465076103`) — Debug/Test builds only; ZIP SHA-256 `bddf5539be9a02db6b8f1caff12acadd70b917ab9b2895d031a0d3a11163bb47`.

Build #648 APK SHA-256 values (verified against the downloaded ZIP's `SHA256SUMS.txt`):
- Customer: `665e43874ea909945f245f73f9d9afc9b4f130977bf445dbafa4f2c40d60e0df`
- Delivery: `291e9e82b541ab64460e357581c4fc838f375f3afa8919876b507b5bd9b98813`
- Owner: `24a877b6fb95ea4ec46d207c1162f3ce71ec6557ba698b72a396bf51b1f5bc3d`
- Seller: `79f8bc0259b4ff031492954c5e2e72502159a77876b1222f8e34d5abba13a1bf`

Physical-device execution remains pending; updating this reference does not mark any test as passed.

## 1. Test setup and evidence

- Record device manufacturer/model, Android version, available storage, date, tester, and APK SHA-256.
- Install each APK from the same Build #648 artifact. Do not mix builds.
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

- Build #648 is a Debug/Test artifact, not a production-signed release.
- CI cannot validate camera hardware, Android installation behavior, push/OTP delivery, live UPI settlement, or real-world parcel operations.
- This checklist does not claim that physical-device tests have been performed.
- Do not use real customer data, collect real payments, or launch public bookings with this test build.
