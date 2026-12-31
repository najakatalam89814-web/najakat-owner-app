import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";

function encryptionKey() {
  const encoded = process.env.REGISTRATION_PAYLOAD_ENCRYPTION_KEY || "";
  let key;
  try { key = Buffer.from(encoded, "base64"); } catch { key = null; }
  if (!key || key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("REGISTRATION_PAYLOAD_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key.");
  }
  return key;
}

function associatedData({ challengeId, phone, purpose }) {
  if (![challengeId, phone, purpose].every(value => typeof value === "string" && value.length > 0)) {
    throw new TypeError("Registration payload encryption context is invalid.");
  }
  return Buffer.from(`NAJAKAT-REGISTRATION-PAYLOAD:${VERSION}:${challengeId}:${phone}:${purpose}`, "utf8");
}

export function encryptRegistrationPayload(payload, context) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), nonce);
  cipher.setAAD(associatedData(context));
  const plaintext = Buffer.from(JSON.stringify(payload ?? {}), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, nonce.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptRegistrationPayload(envelope, context) {
  if (typeof envelope !== "string") throw new TypeError("Encrypted registration payload is invalid.");
  const [version, nonceText, tagText, ciphertextText, extra] = envelope.split(".");
  if (version !== VERSION || !nonceText || !tagText || ciphertextText === undefined || extra !== undefined) {
    throw new Error("Unsupported or malformed registration payload envelope.");
  }
  // Buffer's base64url decoder is permissive. Require canonical, unpadded
  // base64url segments so malformed or alternate encodings are rejected.
  const segments = [nonceText, tagText, ciphertextText];
  if (segments.some(value => !/^[A-Za-z0-9_-]+$/.test(value))) {
    throw new Error("Malformed registration payload envelope.");
  }
  const [nonce, tag, ciphertext] = segments.map(value => Buffer.from(value, "base64url"));
  if (segments.some((value, index) => [nonce, tag, ciphertext][index].toString("base64url") !== value) ||
      nonce.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error("Malformed registration payload envelope.");
  }
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), nonce);
  decipher.setAAD(associatedData(context));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  return JSON.parse(plaintext);
}
