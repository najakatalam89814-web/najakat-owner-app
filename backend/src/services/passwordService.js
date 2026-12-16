import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;

export function validatePassword(password) {
  if (typeof password !== "string") return false;
  if (password.length < MIN_PASSWORD_LENGTH) return false;
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_LENGTH) return false;
  return true;
}

export async function hashPassword(password) {
  if (!validatePassword(password)) {
    throw new Error("Password must be at least 8 characters and no more than 72 UTF-8 bytes.");
  }

  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password, passwordHash) {
  if (
    typeof password !== "string" ||
    typeof passwordHash !== "string" ||
    !passwordHash.startsWith("$2")
  ) {
    return false;
  }

  return bcrypt.compare(password, passwordHash);
}
