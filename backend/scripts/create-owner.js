import "dotenv/config";

import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { db, initializeDatabase, closeDatabase } from "../src/config/database.js";
import { hashPassword } from "../src/services/passwordService.js";

const INDIAN_MOBILE_PATTERN = /^[6-9]\\d{9}$/;

export async function provisionFirstOwner({
  database,
  env = process.env,
  hashPasswordFn = hashPassword,
}) {
  const fullName = typeof env.OWNER_NAME === "string" ? env.OWNER_NAME.trim() : "";
  const phone = typeof env.OWNER_PHONE === "string" ? env.OWNER_PHONE.trim() : "";
  const password = env.OWNER_PASSWORD;
  const jwtSecret = env.JWT_SECRET;

  if (fullName.length < 2 || fullName.length > 100) {
    throw new Error("OWNER_NAME must contain 2 to 100 characters.");
  }
  if (!INDIAN_MOBILE_PATTERN.test(phone)) {
    throw new Error("OWNER_PHONE must be a valid 10-digit Indian mobile number.");
  }
  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("OWNER_PASSWORD must be at least 8 characters and no more than 72 UTF-8 bytes.");
  }
  if (typeof jwtSecret !== "string" || Buffer.byteLength(jwtSecret, "utf8") < 32) {
    throw new Error("JWT_SECRET must contain at least 32 UTF-8 bytes.");
  }

  const passwordHash = await hashPasswordFn(password);
  if (typeof passwordHash !== "string" || !passwordHash.startsWith("$2")) {
    throw new Error("Password hashing did not return a valid bcrypt hash.");
  }

  const createOwner = database.transaction(() => {
    const existingOwner = database.prepare(
      "SELECT id FROM users WHERE role = 'OWNER' LIMIT 1",
    ).get();

    if (existingOwner) {
      throw new Error("An Owner account already exists. First-owner setup is permanently closed.");
    }

    const result = database.prepare(`
      INSERT INTO users (full_name, phone, password_hash, role, is_active)
      VALUES (?, ?, ?, 'OWNER', 1)
    `).run(fullName, phone, passwordHash);

    database.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json)
      VALUES (?, 'OWNER_ACCOUNT_BOOTSTRAPPED', 'USER', ?, ?)
    `).run(
      result.lastInsertRowid,
      String(result.lastInsertRowid),
      JSON.stringify({ role: "OWNER", phone }),
    );

    return Number(result.lastInsertRowid);
  });

  const ownerId = createOwner.immediate();
  return { ownerId, phone };
}

async function main() {
  try {
    initializeDatabase();
    const owner = await provisionFirstOwner({ database: db });
    process.stdout.write(`First Owner account created successfully. Owner ID: ${owner.ownerId}; mobile: ${owner.phone}.\\n`);
  } catch (error) {
    process.stderr.write(`Owner setup failed: ${error.message}\\n`);
    process.exitCode = 1;
  } finally {
    closeDatabase();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
