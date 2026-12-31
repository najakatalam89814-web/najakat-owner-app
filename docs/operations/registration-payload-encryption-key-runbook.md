# Registration payload encryption key runbook

## Status

This is an operational safety runbook for the current registration-payload encryption implementation. It does not enable OTP delivery, create production secrets, or authorize deployment.

The current implementation uses AES-256-GCM and reads one key from `REGISTRATION_PAYLOAD_ENCRYPTION_KEY`. The key must be canonical standard Base64 encoding of exactly 32 random bytes. Envelopes currently carry version `v1`, but do not carry a key identifier. Decryption always uses the single key currently present in the environment.

## Non-negotiable rules

- Never commit the key, put it in an APK, paste it into an issue/PR/chat, or write it to application logs.
- Never generate a production key on a developer laptop or a shared/test environment.
- Never reuse the OTP HMAC secret, database password, payment secret, or any other credential as this encryption key.
- Never replace the active key in-place while encrypted registration payloads may still need to be decrypted. Doing so makes those payloads unreadable.
- Never fall back to plaintext if the key is absent or invalid. The current code intentionally fails closed.
- Keep test, staging, and production keys separate.

## Before any deployment

1. Decide which managed secret store will hold the production key and restrict read access to the backend runtime identity and a small, audited operator group.
2. Generate 32 cryptographically random bytes inside an approved secure environment. Encode those bytes as standard Base64, with normal padding. Verify locally in that secure environment that decoding yields exactly 32 bytes and re-encoding yields the identical string.
3. Store the key directly in the secret manager. Do not place it in shell history, build arguments, CI logs, source control, APK assets, or deployment notes.
4. Create an encrypted, access-controlled recovery copy using the organization's approved key-management process. Record who can recover it and how recovery access is audited. Do not store the recovery copy beside the database backup it protects.
5. Verify the backend can start with the secret present and fails closed when the secret is absent or malformed. Use synthetic test data only.
6. Document the key owner, creation date, secret-store reference, recovery procedure, and review date. Record a secret reference or version identifier, never the key value itself.

## Backup and restore

- Database backups containing `phone_verification_challenges.payload_json` must be protected as sensitive data even though the payload is encrypted.
- A database restore is not complete until the matching encryption key is also recoverable and a controlled synthetic decrypt test succeeds.
- Test key recovery and database restore together in an isolated environment. Never copy production payloads into ordinary development or support environments.
- If the key is lost, do not guess, regenerate, or substitute a new key. Existing encrypted payloads cannot be decrypted with a replacement key. Expire or invalidate affected pending challenges through a reviewed recovery procedure; do not claim the data can be recovered.

## Rotation limitation and required engineering work

The current `v1` envelope has no key ID and the service accepts only one active key. Therefore safe overlapping rotation is not supported yet.

Before production use, implement and test a versioned key-selection design (for example, an authenticated key ID in a new envelope version), with:
- a write key used only for new payloads;
- a bounded set of read keys for still-live old payloads;
- explicit retirement conditions based on the maximum challenge lifetime and database retention/cleanup policy;
- tests for old-key reads, new-key writes, unknown key IDs, tampering, and missing keys;
- a documented rollback plan that does not overwrite or destroy an old key prematurely.

Do not attempt a manual rotation by changing `REGISTRATION_PAYLOAD_ENCRYPTION_KEY` while any old envelope remains. A key change must be treated as a coordinated code, secret-store, and data-lifecycle change.

## Incident response

If a key may have been exposed:
1. Restrict access to the affected secret and preserve relevant audit evidence.
2. Notify the designated security/operations owner.
3. Determine whether encrypted payload confidentiality or integrity may be affected.
4. Plan a coordinated key-version rollout and invalidation of affected pending challenges. Do not simply replace the environment value.
5. Review logs and deployment history for accidental secret disclosure; redact exposed values from logs where supported, without assuming deletion reverses exposure.
6. Record the incident, affected environments, actions, and follow-up tests.

## Release gate

Until key custody, recovery, retention, and a tested rotation design are approved, keep registration OTP delivery disabled and do not deploy this feature as a production registration path.
