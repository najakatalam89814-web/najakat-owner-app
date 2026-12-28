# Build #1587 artifact verification — 2026-12-28

- GitHub Actions PR validation run: [52254025782](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52254025782).
- Source branch head: `00bcec00ed1a80b0764adc7e2613f05205dfcb41`; PR validation manifest commit: `3ea111d7ce6f778dada26fec8aacd74b5a34ac3f`.
- Both `backend-test` and Android `build` jobs completed successfully. Backend syntax checks, full backend test suite, and production-container build passed. Android built Owner, Customer, Seller, and Delivery Debug/Test APKs; manifest/checksum generation and artifact upload passed.
- Artifact: `Najakat-Express-Test-APKs`, ID `18032094795`, size 10,568,707 bytes; GitHub SHA-256 `d8210e7bbd51de4b920aee034a53c25f303cc542ab87341cb46a55ec8274a17a`; expiry 2027-03-28.
- Downloaded the ZIP and verified its SHA-256 against GitHub's digest. ZIP integrity test passed. All four APK checksums matched `SHA256SUMS.txt`.
- APK SHA-256:
  - Customer: `227d4f7386a704c455fbad83ac4e61f5f1b5135a3046c17ba7c6711e949991b0`
  - Delivery: `d963faf123caa3a237b0a959995aae94a678991707db194fad4ce4680482e8cb`
  - Owner: `8d2771910fede23e8f668b2866d597bdb169c0deb4eab0659aed55dd0d1fdc54`
  - Seller: `d0762ee975cbe1f86da75171bda662e8686087159310235249aedeec8a80276d`
- Manifest identifies these as Debug/Test APKs, not production-signed releases. CI and checksum verification do not replace physical-device acceptance.
- PR #14 remains Draft, open, and unmerged. No production deployment, paid provider activation, live payment collection, or Play Store publication occurred.
