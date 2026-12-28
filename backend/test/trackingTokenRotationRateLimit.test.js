import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-token-rotation-limit-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "tracking.sqlite");
process.env.JWT_SECRET = "test-token-rotation-limit-secret-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const owner = db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES (?, ?, 'CUSTOMER')",
).run("Token Rotation Limit Customer", "9000000191");
const parcel = db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, payment_method
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`).run(
  "NRK-2026-000191", owner.lastInsertRowid, "Sender", "9000000192",
  "Kasba", "Receiver", "9000000193", "Amour",
  "STATIONERY", "Documents", 1, 10000, "CASH",
);

const accessToken = jwt.sign(
  { role: "CUSTOMER" },
  process.env.JWT_SECRET,
  {
    subject: String(owner.lastInsertRowid),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  },
);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("secure tracking token rotation is capped per authenticated account", async () => {
  const issue = () => fetch(`${baseUrl}/api/v1/parcels/NRK-2026-000191/tracking-token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  let lastToken;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await issue();
    assert.equal(response.status, 201, `rotation ${attempt} should be allowed`);
    const body = await response.json();
    assert.match(body.publicTrackingToken, /^[A-Za-z0-9_-]{43}$/);
    lastToken = body.publicTrackingToken;
  }

  const limited = await issue();
  assert.equal(limited.status, 429);
  const limitedBody = await limited.json();
  assert.equal(limitedBody.success, false);
  assert.match(limitedBody.message, /15 मिनट बाद/);

  const stored = db.prepare(
    "SELECT public_tracking_token_hash FROM parcels WHERE id = ?",
  ).get(parcel.lastInsertRowid);
  assert.equal(
    stored.public_tracking_token_hash,
    createHash("sha256").update(lastToken).digest("hex"),
    "the blocked request must not invalidate the last valid token",
  );
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
