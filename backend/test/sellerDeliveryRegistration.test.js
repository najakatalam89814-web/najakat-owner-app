import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-onboarding-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "onboarding.sqlite");
process.env.JWT_SECRET = "test-onboarding-secret-that-is-at-least-32-bytes";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { hashPassword } = await import("../src/services/passwordService.js");
const { default: app } = await import("../src/server.js");
// Trust forwarded client IPs only in this isolated test server so rate-limit tests
// can model separate clients without weakening production proxy settings.
app.set("trust proxy", "loopback");
initializeDatabase();

const ownerPassword = await hashPassword("OwnerTestPassword123");
const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, password_hash, role) VALUES ('Onboarding Owner', '9110000199', ?, 'OWNER')",
).run(ownerPassword).lastInsertRowid);
for (const [block, pin, locality] of [
  ["KASBA", "854330", "Kasba"],
  ["AMOUR", "854315", "Amour"],
]) {
  db.prepare(`INSERT INTO serviceable_localities
    (locality_name, block_name, post_office_name, pincode, verification_source, verified_at,
     status, approved_by, approved_at, created_by)
    VALUES (?, ?, ?, ?, 'Official test fixture', datetime('now'), 'ACTIVE', ?, datetime('now'), ?)`)
    .run(locality, block, locality + " S.O", pin, ownerId, ownerId);
}


const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const ownerToken = jwt.sign({ role: "OWNER" }, process.env.JWT_SECRET, {
  subject: String(ownerId), issuer: "najakat-express",
  audience: "najakat-express-apps", expiresIn: "5m", algorithm: "HS256",
});
const ownerHeaders = { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" };

async function post(path, body, clientIp) {
  const headers = { "Content-Type": "application/json" };
  if (clientIp) headers["X-Forwarded-For"] = clientIp;
  return fetch(`${baseUrl}${path}`, {
    method: "POST", headers, body: JSON.stringify(body),
  });
}
async function login(phone, password, clientIp) {
  return post("/api/v1/auth/login", { phone, password }, clientIp);
}

test("Seller and Delivery registration reject service areas outside launch coverage", async () => {
  const sellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Out of Area Seller", phone: "9110000191", password: "SellerPass123",
    businessName: "Outside Store", pickupAddress: "Market Road, Outside District",
    serviceArea: "Outside District",
  });
  assert.equal(sellerResponse.status, 400);

  const unauthenticatedQueue = await fetch(`${baseUrl}/api/v1/owner/approvals?status=PENDING`);
  assert.equal(unauthenticatedQueue.status, 401);

  const deliveryResponse = await post("/api/v1/auth/register-delivery", {
    fullName: "Out of Area Delivery", phone: "9110000192", password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER", serviceArea: "Outside District",
  });
  assert.equal(deliveryResponse.status, 400);
});

test("Seller and Delivery registrations stay inactive until Owner approval", async () => {
  const sellerResponse = await post("/api/v1/auth/register-seller", {
    fullName: "Home Seller", phone: "9110000101", password: "SellerPass123",
    businessName: "Home Parcel Store", pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
    serviceArea: "Kasba, Purnia",
  });
  assert.equal(sellerResponse.status, 201);
  const seller = await sellerResponse.json();
  assert.equal(seller.approvalStatus, "PENDING");
  assert.equal(seller.loginEnabled, false);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 0);
  assert.equal((await login("9110000101", "SellerPass123")).status, 401);

  const deliveryResponse = await post("/api/v1/auth/register-delivery", {
    fullName: "Delivery Partner", phone: "9110000102", password: "DeliveryPass123",
    vehicleType: "TWO_WHEELER", vehicleNumber: "BR11AB1234", serviceArea: "Kasba, Purnia",
  });
  assert.equal(deliveryResponse.status, 201);
  const delivery = await deliveryResponse.json();
  assert.equal(delivery.approvalStatus, "PENDING");
  assert.equal(db.prepare("SELECT service_area FROM delivery_profiles WHERE user_id = ?").get(delivery.userId).service_area, "Kasba, Purnia");
  assert.equal((await login("9110000102", "DeliveryPass123")).status, 401);

  const ownerQueueResponse = await fetch(`${baseUrl}/api/v1/owner/approvals?status=PENDING&limit=100&offset=0`, {
    headers: ownerHeaders,
  });
  const ownerQueue = await ownerQueueResponse.json();
  assert.equal(ownerQueueResponse.status, 200);
  assert.ok(ownerQueue.sellers.some((applicant) => applicant.user_id === seller.userId));
  assert.ok(ownerQueue.deliveryPartners.some((applicant) => applicant.user_id === delivery.userId));

  const sellerApproval = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(sellerApproval.status, 200);
  const sellerLogin = await login("9110000101", "SellerPass123");
  assert.equal(sellerLogin.status, 200);
  const sellerSession = await sellerLogin.json();
  assert.equal(sellerSession.user.role, "SELLER");

  const invalidAreaBooking = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sellerSession.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      senderName: "Home Seller", senderPhone: "9110000101",
      pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
      pickupLocality: "Kasba",
      pickupPostOffice: "Kasba S.O",
      pickupArea: "OUTSIDE", pickupPincode: "854304",
      receiverName: "Parcel Receiver", receiverPhone: "9110000103",
      deliveryAddress: "Main Road, Amour, Purnia, Bihar",
      deliveryLocality: "Amour",
      deliveryPostOffice: "Amour S.O",
      deliveryArea: "AMOUR", deliveryPincode: "854315",
      itemCategory: "STATIONERY", itemDescription: "Packed notebooks and pens",
      weightKg: 2.5, paymentMethod: "CASH",
    }),
  });
  assert.equal(invalidAreaBooking.status, 400);

  const invalidPinBooking = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sellerSession.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      senderName: "Home Seller", senderPhone: "9110000101",
      pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
      pickupLocality: "Kasba",
      pickupPostOffice: "Kasba S.O",
      pickupArea: "KASBA", pickupPincode: "85430",
      receiverName: "Parcel Receiver", receiverPhone: "9110000103",
      deliveryAddress: "Main Road, Amour, Purnia, Bihar",
      deliveryLocality: "Amour",
      deliveryPostOffice: "Amour S.O",
      deliveryArea: "AMOUR", deliveryPincode: "854315",
      itemCategory: "STATIONERY", itemDescription: "Packed notebooks and pens",
      weightKg: 2.5, paymentMethod: "CASH",
    }),
  });
  assert.equal(invalidPinBooking.status, 400);

  const sellerBooking = await fetch(`${baseUrl}/api/v1/bookings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sellerSession.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      senderName: "Home Seller", senderPhone: "9110000101",
      pickupAddress: "Ward 4, Kasba, Purnia, Bihar",
      pickupLocality: "Kasba",
      pickupPostOffice: "Kasba S.O",
      pickupArea: "KASBA", pickupPincode: "854330",
      receiverName: "Parcel Receiver", receiverPhone: "9110000103",
      deliveryAddress: "Main Road, Amour, Purnia, Bihar",
      deliveryLocality: "Amour",
      deliveryPostOffice: "Amour S.O",
      deliveryArea: "AMOUR", deliveryPincode: "854315",
      itemCategory: "STATIONERY", itemDescription: "Packed notebooks and pens",
      weightKg: 2.5, paymentMethod: "CASH",
    }),
  });
  assert.equal(sellerBooking.status, 201);
  const sellerBookingBody = await sellerBooking.json();
  const storedSellerParcel = db.prepare(
    "SELECT customer_id, seller_id FROM parcels WHERE tracking_id = ?",
  ).get(sellerBookingBody.trackingId);
  assert.equal(storedSellerParcel.customer_id, seller.userId);
  assert.equal(storedSellerParcel.seller_id, seller.userId);
  const storedAreaDetails = db.prepare(
    "SELECT pickup_area, pickup_pincode, delivery_area, delivery_pincode FROM parcels WHERE tracking_id = ?",
  ).get(sellerBookingBody.trackingId);
  assert.deepEqual(storedAreaDetails, {
    pickup_area: "KASBA", pickup_pincode: "854330",
    delivery_area: "AMOUR", delivery_pincode: "854315",
  });

  const sellerParcels = await fetch(`${baseUrl}/api/v1/parcels`, {
    headers: { Authorization: `Bearer ${sellerSession.accessToken}` },
  });
  assert.equal(sellerParcels.status, 200);
  assert.equal((await sellerParcels.json()).parcels[0].tracking_id, sellerBookingBody.trackingId);

  const deliveryApproval = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${delivery.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "APPROVED" }),
  });
  assert.equal(deliveryApproval.status, 200);
  const deliveryLogin = await login("9110000102", "DeliveryPass123");
  assert.equal(deliveryLogin.status, 200);
  const deliverySession = await deliveryLogin.json();

  db.prepare(
    "UPDATE parcels SET status = 'BOOKED', final_amount_paise = 12500 WHERE tracking_id = ?",
  ).run(sellerBookingBody.trackingId);

  const assignmentBeforePayment = await fetch(`${baseUrl}/api/v1/owner/parcels/${sellerBookingBody.trackingId}/assign-delivery`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: JSON.stringify({ deliveryPartnerId: delivery.userId }),
  });
  assert.equal(assignmentBeforePayment.status, 409);
  assert.equal((await assignmentBeforePayment.json()).permissionGranted, false);

  const cashConfirmationRequests = await Promise.all([
    fetch(`${baseUrl}/api/v1/owner/parcels/${sellerBookingBody.trackingId}/cash-payment-confirmation`, {
      method: "PATCH",
      headers: ownerHeaders,
    }),
    fetch(`${baseUrl}/api/v1/owner/parcels/${sellerBookingBody.trackingId}/cash-payment-confirmation`, {
      method: "PATCH",
      headers: ownerHeaders,
    }),
  ]);
  assert.deepEqual(
    cashConfirmationRequests.map((response) => response.status).sort(),
    [200, 409],
  );
  const successfulCashConfirmation = cashConfirmationRequests.find((response) => response.status === 200);
  assert.equal((await successfulCashConfirmation.json()).paymentStatus, "PAID");
  const cashPaymentRows = db.prepare(
    "SELECT COUNT(*) AS count FROM payments WHERE parcel_id = (SELECT id FROM parcels WHERE tracking_id = ?)",
  ).get(sellerBookingBody.trackingId);
  assert.equal(cashPaymentRows.count, 1);

  const assignment = await fetch(`${baseUrl}/api/v1/owner/parcels/${sellerBookingBody.trackingId}/assign-delivery`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: JSON.stringify({ deliveryPartnerId: delivery.userId }),
  });
  assert.equal(assignment.status, 200);
  const assignmentBody = await assignment.json();
  assert.equal(assignmentBody.status, "PICKUP_ASSIGNED");
  assert.equal(assignmentBody.deliveryPartner.id, delivery.userId);

  const duplicateAssignment = await fetch(`${baseUrl}/api/v1/owner/parcels/${sellerBookingBody.trackingId}/assign-delivery`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: JSON.stringify({ deliveryPartnerId: delivery.userId }),
  });
  assert.equal(duplicateAssignment.status, 409);
  const assignmentEventCount = db.prepare(
    "SELECT COUNT(*) AS count FROM parcel_events WHERE parcel_id = (SELECT id FROM parcels WHERE tracking_id = ?) AND event_type = 'PICKUP_ASSIGNED'",
  ).get(sellerBookingBody.trackingId);
  assert.equal(assignmentEventCount.count, 1);
  const assignmentAuditCount = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'PARCEL_PICKUP_ASSIGNED' AND entity_id = (SELECT CAST(id AS TEXT) FROM parcels WHERE tracking_id = ?)",
  ).get(sellerBookingBody.trackingId);
  assert.equal(assignmentAuditCount.count, 1);

  const deliveryTasks = await fetch(baseUrl + "/api/v1/parcels", {
    headers: { Authorization: `Bearer ${deliverySession.accessToken}` },
  });
  assert.equal(deliveryTasks.status, 200);
  const deliveryTaskBody = await deliveryTasks.json();
  assert.equal(deliveryTaskBody.parcels.length, 1);
  assert.equal(deliveryTaskBody.parcels[0].tracking_id, sellerBookingBody.trackingId);
  assert.equal(deliveryTaskBody.parcels[0].receiver_phone, "9110000103");
  assert.equal(deliveryTaskBody.parcels[0].delivery_address, "Main Road, Amour, Purnia, Bihar");

  const suspend = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "SUSPENDED" }),
  });
  assert.equal(suspend.status, 200);
  assert.equal((await login("9110000101", "SellerPass123")).status, 401);

  const suspendDelivery = await fetch(`${baseUrl}/api/v1/owner/delivery-partners/${delivery.userId}/approval`, {
    method: "PATCH", headers: ownerHeaders, body: JSON.stringify({ status: "SUSPENDED" }),
  });
  assert.equal(suspendDelivery.status, 200);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(delivery.userId).is_active, 0);
});


test("all 14 Purnia service areas are accepted for Seller and Delivery registration", async () => {
  const areas = [
    "Purnia East, Purnia", "Kasba, Purnia", "Amour, Purnia", "Baisa, Purnia",
    "Baisi, Purnia", "Banmankhi, Purnia", "Barhara Kothi, Purnia",
    "Bhawanipur, Purnia", "Dagarua, Purnia", "Dhamdaha, Purnia",
    "Jalalgarh, Purnia", "Krityanand Nagar, Purnia", "Rupauli, Purnia",
    "Srinagar, Purnia",
  ];

  for (const [index, serviceArea] of areas.entries()) {
    const sellerPhone = String(9110000300 + index);
    const sellerResponse = await post("/api/v1/auth/register-seller", {
      fullName: `Area Seller ${index}`, phone: sellerPhone, password: "SellerPass123",
      businessName: `Area Store ${index}`, pickupAddress: `Main Road, ${serviceArea}`,
      serviceArea,
    }, `198.51.100.${index + 1}`);
    assert.equal(sellerResponse.status, 201, `Seller registration failed for ${serviceArea}`);
    const seller = await sellerResponse.json();
    assert.equal(
      db.prepare("SELECT service_area FROM seller_profiles WHERE user_id = ?").get(seller.userId).service_area,
      serviceArea,
    );

    const deliveryPhone = String(9110000400 + index);
    const deliveryResponse = await post("/api/v1/auth/register-delivery", {
      fullName: `Area Delivery ${index}`, phone: deliveryPhone, password: "DeliveryPass123",
      vehicleType: "TWO_WHEELER", serviceArea,
    }, `198.51.100.${index + 1}`);
    assert.equal(deliveryResponse.status, 201, `Delivery registration failed for ${serviceArea}`);
    const delivery = await deliveryResponse.json();
    assert.equal(
      db.prepare("SELECT service_area FROM delivery_profiles WHERE user_id = ?").get(delivery.userId).service_area,
      serviceArea,
    );
  }
});


test("Seller pickup address changes disable access until Owner re-approval for all 14 blocks", async () => {
  const areas = [
    "Purnia East, Purnia", "Kasba, Purnia", "Amour, Purnia", "Baisa, Purnia",
    "Baisi, Purnia", "Banmankhi, Purnia", "Barhara Kothi, Purnia",
    "Bhawanipur, Purnia", "Dagarua, Purnia", "Dhamdaha, Purnia",
    "Jalalgarh, Purnia", "Krityanand Nagar, Purnia", "Rupauli, Purnia",
    "Srinagar, Purnia",
  ];
  const registration = await post("/api/v1/auth/register-seller", {
    fullName: "Pickup Address Test Seller", phone: "9110000599",
    password: "SellerPass123", businessName: "Address Change Store",
    pickupAddress: "Old Market Road, Kasba, Purnia, Bihar",
    serviceArea: "Kasba, Purnia",
  }, "198.51.100.90");
  assert.equal(registration.status, 201);
  const seller = await registration.json();

  const approveSeller = async () => {
    const response = await fetch(`${baseUrl}/api/v1/owner/sellers/${seller.userId}/approval`, {
      method: "PATCH", headers: ownerHeaders,
      body: JSON.stringify({ status: "APPROVED" }),
    });
    assert.equal(response.status, 200);
  };
  const sellerLogin = async () => {
    const response = await login("9110000599", "SellerPass123", uniqueLoginIp());
    assert.equal(response.status, 200);
    const session = await response.json();
    return { Authorization: `Bearer ${session.accessToken}`, "Content-Type": "application/json" };
  };

  let loginAttempt = 0;
  const uniqueLoginIp = () => `198.51.100.${120 + loginAttempt++}`;
  await approveSeller();
  let headers = await sellerLogin();

  const unsupported = await fetch(`${baseUrl}/api/v1/seller/profile/pickup-address`, {
    method: "PATCH", headers,
    body: JSON.stringify({
      pickupAddress: "New Market Road, Outside District",
      serviceArea: "Outside District",
    }),
  });
  assert.equal(unsupported.status, 400);
  assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 1);
  assert.equal(db.prepare("SELECT approval_status FROM seller_profiles WHERE user_id = ?").get(seller.userId).approval_status, "APPROVED");

  for (const [index, serviceArea] of areas.entries()) {
    const response = await fetch(`${baseUrl}/api/v1/seller/profile/pickup-address`, {
      method: "PATCH", headers,
      body: JSON.stringify({
        pickupAddress: `Updated Shop Address ${index + 1}, ${serviceArea}, Bihar`,
        serviceArea,
      }),
    });
    assert.equal(response.status, 200, `Address update failed for ${serviceArea}`);
    const body = await response.json();
    assert.equal(body.changed, true);
    assert.equal(body.approvalStatus, "PENDING");
    assert.equal(body.loginEnabled, false);
    assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 0);
    const profile = db.prepare("SELECT pickup_address, service_area, approval_status, approved_at FROM seller_profiles WHERE user_id = ?").get(seller.userId);
    assert.equal(profile.service_area, serviceArea);
    assert.equal(profile.approval_status, "PENDING");
    assert.equal(profile.approved_at, null);
    assert.equal((await login("9110000599", "SellerPass123", uniqueLoginIp())).status, 401);

    const audit = db.prepare(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE actor_user_id = ? AND action = 'SELLER_PICKUP_ADDRESS_CHANGED'",
    ).get(seller.userId);
    assert.equal(audit.count, index + 1);

    await approveSeller();
    assert.equal(db.prepare("SELECT is_active FROM users WHERE id = ?").get(seller.userId).is_active, 1);
    headers = await sellerLogin();
    const savedProfile = await fetch(`${baseUrl}/api/v1/seller/profile`, { headers });
    assert.equal(savedProfile.status, 200);
    const savedBody = await savedProfile.json();
    assert.equal(savedBody.profile.service_area, serviceArea);
    assert.equal(savedBody.profile.approval_status, "APPROVED");
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
