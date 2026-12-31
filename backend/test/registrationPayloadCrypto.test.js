import test from "node:test";
import assert from "node:assert/strict";
import { encryptRegistrationPayload, decryptRegistrationPayload } from "../src/services/registrationPayloadCrypto.js";

const keyA = Buffer.from("registration-payload-test-key-32b").subarray(0, 32).toString("base64");
const keyB = Buffer.from("different-registration-test-key!").subarray(0, 32).toString("base64");
const context = { challengeId: "challenge-123", phone: "9876543210", purpose: "CUSTOMER_REGISTRATION" };

function setRing(activeId = "key-a", entries = { "key-a": keyA }) {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID = activeId;
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS = JSON.stringify(entries);
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY;
}

test("v2 registration payload encryption round-trips and hides personal data", () => {
  setRing();
  const payload = { fullName: "Private Test Name", address: "Private Test Address" };
  const encrypted = encryptRegistrationPayload(payload, context);
  assert.match(encrypted, /^v2\.key-a\./);
  assert.equal(encrypted.includes("Private Test Name"), false);
  assert.deepEqual(decryptRegistrationPayload(encrypted, context), payload);
});

test("production encryption refuses legacy unversioned key configuration", () => {
  const oldNodeEnv = process.env.NODE_ENV;
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID;
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS;
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(() => encryptRegistrationPayload({}, context), /versioned registration payload encryption key ring is required/);
  } finally {
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNodeEnv;
    setRing();
  }
});

test("v2 decryption rejects a changed challenge context", () => {
  setRing();
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, phone: "9876543211" }));
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, challengeId: "another-challenge" }));
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, purpose: "SELLER_REGISTRATION" }));
});

test("v2 decryption rejects tampering and unknown key IDs", () => {
  setRing();
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  const parts = encrypted.split(".");
  parts[4] = (parts[4][0] === "A" ? "B" : "A") + parts[4].slice(1);
  assert.throws(() => decryptRegistrationPayload(parts.join("."), context));
  setRing("key-b", { "key-b": keyB });
  assert.throws(() => decryptRegistrationPayload(encrypted, context), /Unknown registration payload encryption key ID/);
});

test("v2 key rotation keeps old challenges readable while new writes use the active key", () => {
  setRing("key-a", { "key-a": keyA });
  const oldEnvelope = encryptRegistrationPayload({ label: "old" }, context);
  setRing("key-b", { "key-a": keyA, "key-b": keyB });
  const newEnvelope = encryptRegistrationPayload({ label: "new" }, context);
  assert.match(oldEnvelope, /^v2\.key-a\./);
  assert.match(newEnvelope, /^v2\.key-b\./);
  assert.deepEqual(decryptRegistrationPayload(oldEnvelope, context), { label: "old" });
  assert.deepEqual(decryptRegistrationPayload(newEnvelope, context), { label: "new" });
});

test("v1 legacy envelopes remain readable during key-ring migration", () => {
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID;
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS;
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const legacy = encryptRegistrationPayload({ label: "legacy" }, context);
  assert.match(legacy, /^v1\./);
  setRing("key-b", { "key-b": keyB, "key-a": keyA });
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  assert.deepEqual(decryptRegistrationPayload(legacy, context), { label: "legacy" });
});

test("encryption fails closed for incomplete or invalid key-ring configuration", () => {
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY;
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID = "key-a";
  delete process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS;
  assert.throws(() => encryptRegistrationPayload({}, context), /must both be configured/);

  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID = "missing";
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS = JSON.stringify({ "key-a": keyA });
  assert.throws(() => encryptRegistrationPayload({}, context), /not present in the key ring/);

  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID = "key-a";
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS = JSON.stringify({ "key-a": Buffer.from("short").toString("base64") });
  assert.throws(() => encryptRegistrationPayload({}, context), /32-byte key/);
});

test("v2 decryption rejects non-canonical base64url segments and malformed envelopes", () => {
  setRing();
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  const parts = encrypted.split(".");
  const malformed = [
    [parts[0], parts[1], parts[2] + "=", parts[3], parts[4]].join("."),
    [parts[0], parts[1], parts[2], parts[3] + "!", parts[4]].join("."),
    [parts[0], parts[1], "", parts[3], parts[4]].join("."),
    [parts[0], parts[1], parts[2], parts[3], ""].join("."),
    [parts[0], parts[1], parts[2], parts[3], parts[4], "extra"].join("."),
  ];
  for (const value of malformed) assert.throws(() => decryptRegistrationPayload(value, context));
});

test("v2 encryption uses a fresh nonce for each envelope", () => {
  setRing();
  const first = encryptRegistrationPayload({ fullName: "Same Payload" }, context).split(".");
  const second = encryptRegistrationPayload({ fullName: "Same Payload" }, context).split(".");
  assert.notEqual(first[2], second[2]);
  assert.notEqual(first[3] + first[4], second[3] + second[4]);
  assert.deepEqual(decryptRegistrationPayload(first.join("."), context), { fullName: "Same Payload" });
  assert.deepEqual(decryptRegistrationPayload(second.join("."), context), { fullName: "Same Payload" });
});
