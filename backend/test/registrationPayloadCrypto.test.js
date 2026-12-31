import test from "node:test";
import assert from "node:assert/strict";
import { encryptRegistrationPayload, decryptRegistrationPayload } from "../src/services/registrationPayloadCrypto.js";

const keyA = Buffer.from("registration-payload-test-key-32b").subarray(0, 32).toString("base64");
const keyB = Buffer.from("different-registration-test-key!").subarray(0, 32).toString("base64");
const context = { challengeId: "challenge-123", phone: "9876543210", purpose: "CUSTOMER_REGISTRATION" };

test("registration payload encryption round-trips and hides personal data", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const payload = { fullName: "Private Test Name", address: "Private Test Address" };
  const encrypted = encryptRegistrationPayload(payload, context);
  assert.match(encrypted, /^v1\./);
  assert.equal(encrypted.includes("Private Test Name"), false);
  assert.deepEqual(decryptRegistrationPayload(encrypted, context), payload);
});

test("registration payload decryption rejects a changed challenge context", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, phone: "9876543211" }));
});

test("registration payload decryption rejects tampering and a different key", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  const parts = encrypted.split(".");
  parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
  assert.throws(() => decryptRegistrationPayload(parts.join("."), context));
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyB;
  assert.throws(() => decryptRegistrationPayload(encrypted, context));
});

test("registration payload encryption fails closed without a valid 32-byte key", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = "";
  assert.throws(() => encryptRegistrationPayload({}, context), /32-byte key/);
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
  assert.throws(() => encryptRegistrationPayload({}, context), /32-byte key/);
});

test("registration payload decryption rejects non-canonical base64url envelope segments", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  const parts = encrypted.split(".");
  for (const malformed of [
    [parts[0], parts[1] + "=", parts[2], parts[3]].join("."),
    [parts[0], parts[1], parts[2], parts[3] + "!"].join("."),
    [parts[0], "", parts[2], parts[3]].join("."),
    [parts[0], parts[1], parts[2], ""].join("."),
    [parts[0], parts[1], parts[2], parts[3], "extra"].join("."),
  ]) {
    assert.throws(() => decryptRegistrationPayload(malformed, context));
  }
});


test("registration payload encryption uses a fresh nonce for each envelope", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const first = encryptRegistrationPayload({ fullName: "Same Payload" }, context).split(".");
  const second = encryptRegistrationPayload({ fullName: "Same Payload" }, context).split(".");
  assert.notEqual(first[1], second[1]);
  assert.notEqual(first[2] + first[3], second[2] + second[3]);
  assert.deepEqual(decryptRegistrationPayload(first.join("."), context), { fullName: "Same Payload" });
  assert.deepEqual(decryptRegistrationPayload(second.join("."), context), { fullName: "Same Payload" });
});

test("registration payload decryption rejects a changed challenge ID or purpose", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA;
  const encrypted = encryptRegistrationPayload({ fullName: "Private" }, context);
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, challengeId: "another-challenge" }));
  assert.throws(() => decryptRegistrationPayload(encrypted, { ...context, purpose: "SELLER_REGISTRATION" }));
});

test("registration payload encryption rejects non-canonical standard Base64 keys", () => {
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = keyA + "\\n";
  assert.throws(() => encryptRegistrationPayload({}, context), /canonical base64/);
  process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
  assert.throws(() => encryptRegistrationPayload({}, context), /32-byte key/);
});
