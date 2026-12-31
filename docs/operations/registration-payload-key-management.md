# Registration payload encryption key-management runbook

## Status and safety boundary

This is an operational procedure for a future approved production deployment. It does not create, store, or activate any production key. No real key material belongs in Git, issue comments, chat, build logs, screenshots, or this document.

The implementation uses AES-256-GCM. New writes use a versioned v2 envelope:
`v2.<keyId>.<nonce>.<tag>.<ciphertext>`.
The active key ID selects the write key. Reads accept any key ID still present in the configured key ring. Legacy v1 envelopes require the legacy key environment variable while migration is in progress.

## Required environment variables

- `REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID`: active key identifier, 1–32 characters matching `[A-Za-z0-9_-]`.
- `REGISTRATION_PAYLOAD_ENCRYPTION_KEYS`: JSON object mapping each retained key ID to a canonical Base64-encoded 32-byte key. Maximum 10 entries.
- `REGISTRATION_PAYLOAD_ENCRYPTION_KEY`: legacy Base64 32-byte key, retained only while any v1 payload must remain readable.

Never put values in source control. Configure them only in the approved production secret manager / hosting secret store with least-privilege access. Do not pass them as command-line arguments or print them in logs.

## Initial production provisioning

1. Obtain explicit Owner approval for production OTP/registration activation and the hosting/security design. Encryption readiness alone does not authorize SMS spend or public OTP routes.
2. Generate an independent cryptographically random 32-byte key for each key ID using an approved secure key-generation process. Do not generate or transmit production keys in ChatGPT, GitHub, a ticket, or an ordinary terminal transcript.
3. Encode each key as canonical Base64 and verify its decoded length is exactly 32 bytes in a controlled secret-management environment.
4. Choose a non-secret key ID such as `reg-2027-01`; record only the ID, creation date, custodian, and status in the access-controlled key inventory.
5. Store the active ID and key ring in the secret manager. Keep backup copies encrypted under a separate access-controlled backup mechanism. A backup must not be stored beside the application database without independent protection.
6. Deploy to a non-production environment first. Verify a new challenge writes a v2 envelope and can be decrypted by the same deployment. Confirm logs contain no key, payload, OTP, password, or ciphertext.
7. Do not enable production registration until database persistence, restore testing, monitoring, and the remaining release gates are signed off.

## Planned key rotation

1. Create a new independent 32-byte key and a new unique key ID in the secure key manager.
2. Back up the new key securely and verify authorized recovery before changing the active key.
3. Add the new key to the configured key ring while retaining every old key ID that may still be referenced by stored v2 records. Keep the old key as active initially.
4. Deploy this expanded ring and verify health and decryptability of existing test records.
5. Change only `REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID` to the new ID. New writes should now use the new key; reads should continue accepting retained old IDs.
6. Verify new v2 records carry the new ID, and verify representative old records still decrypt. Monitor decryption failures and application errors.
7. Keep old keys until a verified inventory and retention policy prove no retained database, backup, replica, or rollback artifact can contain an envelope using them. Do not infer this from the age of the newest record alone.
8. Remove a retired key only after Owner/security approval, verified backup/restore coverage, and expiry of all database and backup retention windows that may need it. Record the retirement event without recording key material.

## Rollback

- If the new key causes failures, restore the previous active key ID while keeping both old and new keys in the ring. This supports reading records written by either key.
- Do not remove the new key during rollback: some records may already have been written with it.
- If the key ring itself is invalid or incomplete, production encryption is designed to fail closed. Restore the last known-good secret-manager version; do not replace missing keys with newly generated values.
- After recovery, verify decryption of records from before and during the attempted rotation, and verify that new writes use the intended active key ID.
- If a key is suspected compromised, do not simply roll back to it. Suspend affected registration operations, follow the incident-response process, rotate to a clean key, assess exposure, and restore only after an approved recovery plan.

## Backup and restore drill

1. Back up the database and the encrypted key-ring configuration through separate protected processes.
2. Confirm the key backup is recoverable by an authorized custodian without exposing it to application logs or ordinary support staff.
3. Restore the database into an isolated non-production environment.
4. Supply the matching retained key ring through the secret manager and verify that representative v2 and any retained v1 records decrypt.
5. Verify a new write uses the configured active v2 key.
6. Record date, environment, key IDs tested, database backup identifier, outcome, and approver. Never record actual key values.

## Incident response and access control

- Restrict secret read/write access to the smallest operational role set; require MFA and auditable access.
- Do not expose secrets to Android apps, customers, sellers, delivery partners, client-side configuration, or public API responses.
- Treat key loss as potential permanent data loss for payloads encrypted under that key. Do not delete old keys before the recovery and retention checks.
- Treat suspected disclosure as a security incident. Restrict access, preserve relevant audit evidence, rotate with overlap where safe, and assess affected encrypted records.
- Keep key IDs and operational events in the inventory; keep all key bytes only in the approved secret-management system and protected backup.

## Release checklist

- [ ] Owner approval for production activation is recorded separately.
- [ ] Approved secret manager and named custodians are in place.
- [ ] Active key ID and full retained key ring are configured securely.
- [ ] Key backup and restore drill passed.
- [ ] v2 write and retained-key read checks passed in staging.
- [ ] Legacy v1 key retained only as long as legacy records require it.
- [ ] Rotation and rollback drill passed.
- [ ] No key material appears in Git, logs, build artifacts, chat, or client apps.
- [ ] OTP provider, tariff, positive monthly spend cap, and provider approval are independently completed.
- [ ] Public OTP routes and Android OTP screens are coordinated and independently tested.

Passing this checklist is necessary but not sufficient for launch. It does not authorize paid SMS, live deployment, or public registration.
