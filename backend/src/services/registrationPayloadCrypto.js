import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const LEGACY_VERSION = "v1";
const VERSION = "v2";

function decodeKey(encoded, label) {
  let key;
  try { key = Buffer.from(encoded, "base64"); } catch { key = null; }
  if (!key || key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error(`${label} must be a canonical base64-encoded 32-byte key.`);
  }
  return key;
}

function legacyEncryptionKey() {
  const encoded = process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY || "";
  return decodeKey(encoded, "REGISTRATION_PAYLOAD_ENCRYPTION_KEY");
}

function keyRing() {
  const activeId = process.env.REGISTRATION_PAYLOAD_ENCRYPTION_ACTIVE_KEY_ID || "";
  const encodedRing = process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEYS || "";
  if (!activeId && !encodedRing) return null;
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(activeId) || !encodedRing) {
    throw new Error("Registration payload active key ID and key ring must both be configured.");
  }
  let parsed;
  try { parsed = JSON.parse(encodedRing); } catch {
    throw new Error("REGISTRATION_PAYLOAD_ENCRYPTION_KEYS must be a JSON object of base64 keys.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      Object.keys(parsed).length < 1 || Object.keys(parsed).length > 10) {
    throw new Error("Registration payload key ring must contain between 1 and 10 keys.");
  }
  const keys = new Map();
  for (const [id, encoded] of Object.entries(parsed)) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || typeof encoded !== "string") {
      throw new Error("Registration payload key ring contains an invalid entry.");
    }
    keys.set(id, decodeKey(encoded, `Registration payload key ${id}`));
  }
  if (!keys.has(activeId)) throw new Error("Active registration payload key ID is not present in the key ring.");
  return { activeId, keys };
}

function associatedData(version, context, keyId = "") {
  const { challengeId, phone, purpose } = context || {};
  if (![challengeId, phone, purpose].every(value => typeof value === "string" && value.length > 0)) {
    throw new TypeError("Registration payload encryption context is invalid.");
  }
  const keyPart = version === VERSION ? `:${keyId}` : "";
  return Buffer.from(`NAJAKAT-REGISTRATION-PAYLOAD:${version}${keyPart}:${challengeId}:${phone}:${purpose}`, "utf8");
}

function decodeEnvelopeSegments(segments, expectedCount) {
  if (segments.length !== expectedCount || segments.some(value => typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value))) {
    throw new Error("Malformed registration payload envelope.");
  }
  const decoded = segments.map(value => Buffer.from(value, "base64url"));
  if (decoded.some((value, index) => value.toString("base64url") !== segments[index])) {
    throw new Error("Malformed registration payload envelope.");
  }
  return decoded;
}

export function encryptRegistrationPayload(payload, context) {
  const ring = keyRing();
  if (!ring) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("A versioned registration payload encryption key ring is required in production.");
    }
    const nonce = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, legacyEncryptionKey(), nonce);
    cipher.setAAD(associatedData(LEGACY_VERSION, context));
    const plaintext = Buffer.from(JSON.stringify(payload ?? {}), "utf8");
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return [LEGACY_VERSION, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
  }

  const nonce = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, ring.keys.get(ring.activeId), nonce);
  cipher.setAAD(associatedData(VERSION, context, ring.activeId));
  const plaintext = Buffer.from(JSON.stringify(payload ?? {}), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return [VERSION, ring.activeId, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptRegistrationPayload(envelope, context) {
  if (typeof envelope !== "string") throw new TypeError("Encrypted registration payload is invalid.");
  const parts = envelope.split(".");
  const version = parts[0];
  let key;
  let keyId = "";
  let nonceText;
  let tagText;
  let ciphertextText;

  if (version === LEGACY_VERSION && parts.length === 4) {
    [, nonceText, tagText, ciphertextText] = parts;
    key = legacyEncryptionKey();
  } else if (version === VERSION && parts.length === 5) {
    [, keyId, nonceText, tagText, ciphertextText] = parts;
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(keyId)) throw new Error("Malformed registration payload key ID.");
    const ring = keyRing();
    if (!ring || !ring.keys.has(keyId)) throw new Error("Unknown registration payload encryption key ID.");
    key = ring.keys.get(keyId);
  } else {
    throw new Error("Unsupported or malformed registration payload envelope.");
  }

  const [nonce, tag, ciphertext] = decodeEnvelopeSegments([nonceText, tagText, ciphertextText], 3);
  if (nonce.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error("Malformed registration payload envelope.");
  }
  const decipher = createDecipheriv(ALGORITHM, key, nonce);
  decipher.setAAD(associatedData(version, context, keyId));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  return JSON.parse(plaintext);
}
