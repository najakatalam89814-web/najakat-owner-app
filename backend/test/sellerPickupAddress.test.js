import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-seller-address-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "seller-address.sqlite");
process.env.JWT_SECRET = "test-seller-address-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function post(path, body) {
  return fetch(`${baseUrl}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function patch(path, token, body) {
  return fetch(`${baseUrl}${path}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function login(phone, password) { return post("/api/v1/auth/login", { phone, password }); }

test("Seller pickup address changes require Owner re-approval and are audited", async () => {
  const registration = await post("/api/v1/auth/register-seller", {
    fullName: "Address Seller", phone: "9110000201", password: "SellerAddress123",
    businessName: "Home Seller Shop", pickupAddress: "Ward 2, Kasba, Purnia, Bihar", serviceArea: "Kasba, Purnia",
  });
  assert.equal(registration.status, 201);
  const registered = await registration.json();
  const ownerHash = "unused";
  const owner = db.prepare("INSERT INTO users (full_name, phone, password_hash, role) VALUES (?, ?, ?, ?)").run("Address Owner", "9110000202", ownerHash, "OWNER");
  const jwt = await import("jsonwebtoken");
  const ownerToken = jwt.default.sign({ role: "OWNER" }, process.env.JWT_SECRET, { subject: String(owner.lastInsertRowid), issuer: "najakat-express", audience: "najakat-express-apps", expiresIn: "1h", algorithm: "HS256" });
  const ownerApproval = await patch(`/api/v1/owner/sellers/${registered.userId}/approval`, ownerToken, { status: "APPROVED" });
  assert.equal(ownerApproval.status, 200);
  const sellerLogin = await login("9110000201", "SellerAddress123");
  assert.equal(sellerLogin.status, 200);
  const seller = await sellerLogin.json();
  const headers = { Authorization: `Bearer ${seller.accessToken}` };

  const profile = await fetch(`${baseUrl}/api/v1/seller/profile`, { headers });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).profile.pickup_address, "Ward 2, Kasba, Purnia, Bihar");

  const unchanged = await patch("/api/v1/seller/profile/pickup-address", seller.accessToken, {
    pickupAddress: "Ward 2, Kasba, Purnia, Bihar", serviceArea: "Kasba, Purnia",
  });
  assert.equal(unchanged.status, 200);
  assert.equal((await unchanged.json()).changed, false);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(registered.userId).is_active, 1);

  const invalidArea = await patch("/api/v1/seller/profile/pickup-address", seller.accessToken, { pickupAddress: "New Ward 5, Kasba, Purnia, Bihar", serviceArea: "Araria, Bihar" });
  assert.equal(invalidArea.status, 400);

  const changed = await patch("/api/v1/seller/profile/pickup-address", seller.accessToken, { pickupAddress: "House 19, Main Road, Amour, Purnia, Bihar", serviceArea: "Amour, Purnia" });
  assert.equal(changed.status, 200);
  const changedBody = await changed.json();
  assert.equal(changedBody.approvalStatus, "PENDING");
  assert.equal(changedBody.loginEnabled, false);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(registered.userId).is_active, 0);
  const stored = db.prepare("SELECT pickup_address, service_area, approval_status FROM seller_profiles WHERE user_id = ?").get(registered.userId);
  assert.deepEqual(stored, { pickup_address: "House 19, Main Road, Amour, Purnia, Bihar", service_area: "Amour, Purnia", approval_status: "PENDING" });
  assert.equal(db.prepare("SELECT action FROM audit_logs WHERE entity_id = ? AND action = ?").get(String(registered.userId), "SELLER_PICKUP_ADDRESS_CHANGED").action, "SELLER_PICKUP_ADDRESS_CHANGED");

  const pendingApprovals = await fetch(`${baseUrl}/api/v1/owner/approvals?status=PENDING&limit=100&offset=0`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(pendingApprovals.status, 200);
  const pendingBody = await pendingApprovals.json();
  const pendingSeller = pendingBody.sellers.find((item) => item.user_id === registered.userId);
  assert.ok(pendingSeller, "changed Seller must appear in Owner pending approvals");
  assert.equal(pendingSeller.pickup_address, "House 19, Main Road, Amour, Purnia, Bihar");
  assert.equal(pendingSeller.service_area, "Amour, Purnia");

  assert.equal((await login("9110000201", "SellerAddress123")).status, 401);

  const reapproved = await patch(`/api/v1/owner/sellers/${registered.userId}/approval`, ownerToken, { status: "APPROVED" });
  assert.equal(reapproved.status, 200);
  const reactivatedLogin = await login("9110000201", "SellerAddress123");
  assert.equal(reactivatedLogin.status, 200);
  const reactivatedSeller = await reactivatedLogin.json();
  const purniaArea = await patch("/api/v1/seller/profile/pickup-address", reactivatedSeller.accessToken, {
    pickupAddress: "Shop 4, Purnia East Market, Bihar", serviceArea: "Purnia East, Purnia",
  });
  assert.equal(purniaArea.status, 200);
  assert.equal((await purniaArea.json()).approvalStatus, "PENDING");
  assert.equal((await login("9110000201", "SellerAddress123")).status, 401);

  // The Purnia East change above deliberately disables the old Seller token.
  // Re-approve and obtain a fresh token before iterating through the 14 blocks.
  const purniaEastReapproval = await patch(`/api/v1/owner/sellers/${registered.userId}/approval`, ownerToken, { status: "APPROVED" });
  assert.equal(purniaEastReapproval.status, 200);
  const purniaEastLogin = await login("9110000201", "SellerAddress123");
  assert.equal(purniaEastLogin.status, 200);
  const purniaEastSession = await purniaEastLogin.json();

  const launchBlocks = [
    // Purnia East was already changed and re-approved immediately above.
    "Kasba, Purnia", "Amour, Purnia", "Baisa, Purnia",
    "Baisi, Purnia", "Banmankhi, Purnia", "Barhara Kothi, Purnia",
    "Bhawanipur, Purnia", "Dagarua, Purnia", "Dhamdaha, Purnia",
    "Jalalgarh, Purnia", "Krityanand Nagar, Purnia", "Rupauli, Purnia", "Srinagar, Purnia",
  ];
  let activeSellerToken = purniaEastSession.accessToken;
  for (const serviceArea of launchBlocks) {
    const response = await patch("/api/v1/seller/profile/pickup-address", activeSellerToken, {
      pickupAddress: "Shop 4, Purnia East Market, Bihar", serviceArea,
    });
    assert.equal(response.status, 200, `expected supported launch block: ${serviceArea}`);
    assert.equal((await response.json()).approvalStatus, "PENDING");
    const approval = await patch(`/api/v1/owner/sellers/${registered.userId}/approval`, ownerToken, { status: "APPROVED" });
    assert.equal(approval.status, 200, `Owner re-approval should restore Seller access for ${serviceArea}`);
    // Avoid consuming the production password-login rate limit in this
    // authorization regression loop; issue a test session exactly as login does.
    activeSellerToken = jwt.default.sign(
      { role: "SELLER" },
      process.env.JWT_SECRET,
      {
        subject: String(registered.userId),
        issuer: "najakat-express",
        audience: "najakat-express-apps",
        expiresIn: "1h",
        algorithm: "HS256",
      },
    );
    assert.equal(
      db.prepare("SELECT is_active FROM users WHERE id = ?").get(registered.userId).is_active,
      1,
      `Owner approval should reactivate Seller login for ${serviceArea}`,
    );
  }
  assert.equal(
    db.prepare("SELECT service_area FROM seller_profiles WHERE user_id = ?").get(registered.userId).service_area,
    "Srinagar, Purnia",
  );
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});