import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-duplicate-registration-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "duplicate-registration.sqlite");
process.env.JWT_SECRET = "test-duplicate-registration-secret-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("concurrent customer registrations for one phone return one success and one conflict", async () => {
  const registration = {
    fullName: "Concurrent Customer",
    phone: "9110000188",
    password: "CustomerPass123",
  };
  const submit = () => fetch(`${baseUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(registration),
  });

  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [201, 409],
  );
  const conflict = await responses.find((response) => response.status === 409).json();
  assert.equal(conflict.success, false);
  assert.match(conflict.message, /already exists/);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE phone = ?").get(registration.phone).count,
    1,
  );
});


test("concurrent seller registrations for one phone return one success and one conflict", async () => {
  const registration = {
    fullName: "Concurrent Seller",
    phone: "9110000189",
    password: "SellerPass123",
    businessName: "Test Home Shop",
    pickupAddress: "12 Test Market Road, Kasba",
    serviceArea: "Kasba, Purnia",
  };
  const submit = () => fetch(`${baseUrl}/api/v1/auth/register-seller`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(registration),
  });

  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE phone = ? AND role = 'SELLER'").get(registration.phone).count,
    1,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM seller_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.phone = ?").get(registration.phone).count,
    1,
  );
});

test("concurrent delivery registrations for one phone return one success and one conflict", async () => {
  const registration = {
    fullName: "Concurrent Delivery Partner",
    phone: "9110000190",
    password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER",
    vehicleNumber: "BR11AB1234",
    serviceArea: "Kasba, Purnia",
  };
  const submit = () => fetch(`${baseUrl}/api/v1/auth/register-delivery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(registration),
  });

  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM users WHERE phone = ? AND role = 'DELIVERY'").get(registration.phone).count,
    1,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM delivery_profiles dp JOIN users u ON u.id = dp.user_id WHERE u.phone = ?").get(registration.phone).count,
    1,
  );
});

test("customer, seller, and delivery registration reject malformed Indian mobile numbers", async () => {
  const invalidPhones = ["911000019", "91100001999", "abc1000199", "5110000199", "91 10000199"];
  const registrations = [
    { path: "/api/v1/auth/register", body: { fullName: "Invalid Customer", password: "CustomerPass123" } },
    { path: "/api/v1/auth/register-seller", body: {
      fullName: "Invalid Seller", password: "SellerPass123", businessName: "Test Shop",
      pickupAddress: "12 Test Market Road, Kasba", serviceArea: "Kasba, Purnia",
    } },
    { path: "/api/v1/auth/register-delivery", body: {
      fullName: "Invalid Delivery", password: "DeliveryPass123", vehicleType: "TWO_WHEELER",
      serviceArea: "Kasba, Purnia",
    } },
  ];

  for (const registration of registrations) {
    for (const phone of invalidPhones) {
      const response = await fetch(`${baseUrl}${registration.path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...registration.body, phone }),
      });
      assert.equal(response.status, 400, `${registration.path} should reject ${phone}`);
    }
  }

  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE full_name LIKE 'Invalid %'").get().count, 0);
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
