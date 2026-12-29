# Verified Build #1761 — 2026-12-29

- GitHub Actions PR validation run: [52481665894](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/52481665894).
- PR source head: `44103e893af64666abf50232bead69387baa2cfc`; the test manifest records validation merge ref `08a6993a3a90501ceffdef97eae9c65c4ec207a9`.
- Both CI jobs completed successfully:
  - `backend-test`: JavaScript syntax checks, complete backend test suite, and production container build.
  - `build`: all four Android Debug/Test APKs, test manifest and SHA-256 file generation, and artifact upload.
- Artifact: `Najakat-Express-Test-APKs`, ID `18127757245`, ZIP size 10,593,794 bytes, SHA-256 `4c5b692e432b93bfd0af6a5a0bd3eacd6ba6b3c7239b8ffc1946acdc6092d6ac`.
- The downloaded ZIP passed archive listing/integrity checks. All four APK hashes matched `SHA256SUMS.txt`:
  - Customer: `f69792d1601d768fd5d18618befafd77206a2c788827a3ae480a42886aa872ce`
  - Delivery: `431e3be2a746e3948d0927d499446c8203aaa65a9367c90991591c9b4d7a1c57`
  - Owner: `bfb28b073ea1ab7ec9ca4faef10741e8883115b8e8df0402eed546a6187ae673`
  - Seller: `f17743eec6ef763a6228763a23ed278a8604a2a0ff8b21977b63ffdc0dfd79cf`
- The service-area filter regression test covers case-insensitive matching and leading/trailing whitespace.
- These are Debug/Test APKs, not production-signed releases. CI does not establish physical-device acceptance.
- PR #14 remains Draft, open, and unmerged. Production hosting, paid providers, live payment collection, signing secrets, and Play Store publication remain disabled. No production deployment or billing change was performed.
