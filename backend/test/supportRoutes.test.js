import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const testDirectory = mkdtempSync(join(tmpdir(), "najakat-support-cases-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = join(testDirectory, "support.sqlite");
process.env.JWT_SECRET = "test-support-secret-at-least-32-characters-long";

const { db, initializeDatabase, closeDatabase } = await import("../src/config/database.js");
const { default: app } = await import("../src/server.js");
initializeDatabase();

const ownerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Support Owner', '9200000001', 'OWNER')",
).run().lastInsertRowid);
const customerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Support Customer', '9200000002', 'CUSTOMER')",
).run().lastInsertRowid);
const otherCustomerId = Number(db.prepare(
  "INSERT INTO users (full_name, phone, role) VALUES ('Other Customer', '9200000003', 'CUSTOMER')",
).run().lastInsertRowid);

const parcelId = Number(db.prepare(`
  INSERT INTO parcels (
    tracking_id, customer_id, sender_name, sender_phone, pickup_address,
    receiver_name, receiver_phone, delivery_address, item_category,
    item_description, weight_kg, quoted_amount_paise, payment_method
  ) VALUES (
    'NRK-2026-000001', ?, 'Sender', '9200000011', 'Kasba',
    'Receiver', '9200000012', 'Amour', 'STATIONERY',
    'Documents', 1, 10000, 'CASH'
  )
`).run(customerId).lastInsertRowid);

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function auth(userId, role) {
  const token = jwt.sign({ role }, process.env.JWT_SECRET, {
    subject: String(userId),
    issuer: "najakat-express",
    audience: "najakat-express-apps",
    expiresIn: "5m",
    algorithm: "HS256",
  });
  return { Authorization: `Bearer ${token}` };
}

let supportTestPhoneSequence = 0;
function createSupportUser(fullName, _phone, role = "CUSTOMER") {
  let phone;
  do {
    supportTestPhoneSequence += 1;
    phone = String(9800000000 + supportTestPhoneSequence);
  } while (db.prepare("SELECT 1 FROM users WHERE phone = ?").get(phone));

  return Number(db.prepare(
    "INSERT INTO users (full_name, phone, role) VALUES (?, ?, ?)",
  ).run(fullName, phone, role).lastInsertRowid);
}

test("support case creation validates fields and parcel ownership", async () => {
  const invalid = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ category: "OTHER", title: "Bad", description: "Too short" }),
  });
  assert.equal(invalid.status, 400);

  const foreignParcel = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(otherCustomerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "DELIVERY",
      title: "Parcel not mine",
      description: "I should not access another customer's parcel.",
      trackingId: "NRK-2026-000001",
    }),
  });
  assert.equal(foreignParcel.status, 404);
});

test("customer can create and list own support cases without Owner notes", async () => {
  const created = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "PARCEL_DELAY",
      title: "Parcel delivery is delayed",
      description: "The parcel has not moved from the hub and needs a status check.",
      trackingId: "NRK-2026-000001",
    }),
  });
  const createdBody = await created.json();
  assert.equal(created.status, 201);
  assert.equal(createdBody.supportCase.status, "OPEN");
  assert.equal(createdBody.supportCase.trackingId, "NRK-2026-000001");
  assert.equal(Object.hasOwn(createdBody.supportCase, "ownerNote"), false);

  const listed = await fetch(`${baseUrl}/api/v1/support`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  const listBody = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(listBody.supportCases.length, 1);
  assert.equal(listBody.supportCases[0].caseNumber, createdBody.supportCase.caseNumber);

  const otherList = await fetch(`${baseUrl}/api/v1/support`, {
    headers: auth(otherCustomerId, "CUSTOMER"),
  });
  assert.equal((await otherList.json()).supportCases.length, 0);
});

test("only Owner can review cases and user sees status without private Owner note", async () => {
  const create = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "APP_TECHNICAL",
      title: "App login issue",
      description: "The application closes when I open the booking screen.",
    }),
  });
  const created = await create.json();
  const caseId = created.supportCase.id;

  const forbidden = await fetch(`${baseUrl}/api/v1/support/${caseId}`, {
    method: "PATCH",
    headers: { ...auth(customerId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "IN_REVIEW", ownerNote: "Internal note" }),
  });
  assert.equal(forbidden.status, 403);

  const updated = await fetch(`${baseUrl}/api/v1/support/${caseId}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "IN_REVIEW", ownerNote: "Checking the reported issue.", customerMessage: "हम आपकी शिकायत की जाँच कर रहे हैं।" }),
  });
  const updatedBody = await updated.json();
  assert.equal(updated.status, 200);
  assert.equal(updatedBody.supportCase.status, "IN_REVIEW");
  assert.equal(updatedBody.supportCase.ownerNote, "Checking the reported issue.");
  assert.equal(updatedBody.supportCase.customerMessage, "हम आपकी शिकायत की जाँच कर रहे हैं।");

  // Changing only the status must not erase the previous private Owner note.
  const statusOnlyUpdate = await fetch(`${baseUrl}/api/v1/support/${caseId}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "RESOLVED" }),
  });
  const statusOnlyBody = await statusOnlyUpdate.json();
  assert.equal(statusOnlyUpdate.status, 200);
  assert.equal(statusOnlyBody.supportCase.status, "RESOLVED");
  assert.equal(statusOnlyBody.supportCase.ownerNote, "Checking the reported issue.");

  const customerList = await fetch(`${baseUrl}/api/v1/support`, {
    headers: auth(customerId, "CUSTOMER"),
  });
  const cases = (await customerList.json()).supportCases;
  const visible = cases.find((item) => item.id === caseId);
  assert.equal(visible.status, "RESOLVED");
  assert.equal(visible.customerMessage, "हम आपकी शिकायत की जाँच कर रहे हैं।");
  assert.equal(Object.hasOwn(visible, "ownerNote"), false);

  const audit = db.prepare(
    "SELECT COUNT(*) AS count FROM audit_logs WHERE entity_type = 'SUPPORT_CASE'",
  ).get();
  assert.equal(audit.count, 4);
});


test("support case listing paginates records and returns accurate totals", async () => {
  const caseUserId = createSupportUser("Isolated 1 Support User", "9200000104");
  const before = await fetch(`${baseUrl}/api/v1/support?limit=100&offset=0`, {
    headers: auth(ownerId, "OWNER"),
  });
  const beforeBody = await before.json();
  assert.equal(before.status, 200);
  const baselineTotal = beforeBody.pagination.total;

  for (const suffix of ["one", "two", "three"]) {
    const response = await fetch(`${baseUrl}/api/v1/support`, {
      method: "POST",
      headers: { ...auth(caseUserId, "CUSTOMER"), "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "OTHER",
        title: `Support case ${suffix}`,
        description: `Pagination test case ${suffix} has enough detail.`,
      }),
    });
    assert.equal(response.status, 201);
  }

  const expectedTotal = baselineTotal + 3;
  const firstResponse = await fetch(`${baseUrl}/api/v1/support?limit=2&offset=0`, {
    headers: auth(ownerId, "OWNER"),
  });
  const first = await firstResponse.json();
  assert.equal(firstResponse.status, 200);
  assert.equal(first.supportCases.length, 2);
  assert.equal(first.pagination.total, expectedTotal);
  assert.equal(first.pagination.offset, 0);
  assert.equal(first.pagination.hasMore, true);

  const secondResponse = await fetch(`${baseUrl}/api/v1/support?limit=2&offset=2`, {
    headers: auth(ownerId, "OWNER"),
  });
  const second = await secondResponse.json();
  assert.equal(secondResponse.status, 200);
  assert.equal(second.supportCases.length, 2);
  assert.equal(second.pagination.total, expectedTotal);
  assert.equal(second.pagination.offset, 2);
  assert.equal(second.pagination.hasMore, true);

  const thirdResponse = await fetch(`${baseUrl}/api/v1/support?limit=2&offset=4`, {
    headers: auth(ownerId, "OWNER"),
  });
  const third = await thirdResponse.json();
  assert.equal(thirdResponse.status, 200);
  assert.equal(third.supportCases.length, expectedTotal - 4);
  assert.equal(third.pagination.total, expectedTotal);
  assert.equal(third.pagination.offset, 4);
  assert.equal(third.pagination.hasMore, false);

  const visibleIds = [...first.supportCases, ...second.supportCases, ...third.supportCases]
    .map((item) => item.id);
  assert.equal(new Set(visibleIds).size, expectedTotal);

  const invalidOffset = await fetch(`${baseUrl}/api/v1/support?offset=1000001`, {
    headers: auth(ownerId, "OWNER"),
  });
  assert.equal(invalidOffset.status, 400);
});


test("closed support cases cannot be reopened or moved to another status", async () => {
  const caseUserId = createSupportUser("Isolated 2 Support User", "9200000105");
  const create = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(caseUserId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "OTHER",
      title: "Close terminal case",
      description: "This request is used to verify closed status protection.",
    }),
  });
  const created = await create.json();
  assert.equal(create.status, 201);

  const prematureClose = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "CLOSED" }),
  });
  assert.equal(prematureClose.status, 409);

  const review = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "IN_REVIEW" }),
  });
  assert.equal(review.status, 200);
  const resolve = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "RESOLVED" }),
  });
  assert.equal(resolve.status, 200);

  const close = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "CLOSED" }),
  });
  assert.equal(close.status, 200);

  const reopen = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "OPEN" }),
  });
  assert.equal(reopen.status, 409);

  const stillClosed = db.prepare("SELECT status, customer_message FROM support_cases WHERE id = ?").get(created.supportCase.id);
  assert.equal(stillClosed.status, "CLOSED");
  assert.equal(stillClosed.customer_message, null);

  const repeatClose = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "CLOSED", customerMessage: "यह सहायता अनुरोध बंद कर दिया गया है।" }),
  });
  assert.equal(repeatClose.status, 409);
  const unchanged = db.prepare("SELECT customer_message FROM support_cases WHERE id = ?").get(created.supportCase.id);
  assert.equal(unchanged.customer_message, null);
});

test("support case creation rolls back when its audit record cannot be written", async () => {
  const caseUserId = createSupportUser("Isolated 3 Support User", "9200000106");
  const before = db.prepare("SELECT COUNT(*) AS count FROM support_cases").get().count;
  db.exec(`
    CREATE TRIGGER fail_support_case_created_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'SUPPORT_CASE_CREATED'
    BEGIN
      SELECT RAISE(ABORT, 'forced support audit failure');
    END;
  `);
  try {
    const response = await fetch(`${baseUrl}/api/v1/support`, {
      method: "POST",
      headers: { ...auth(caseUserId, "CUSTOMER"), "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "OTHER",
        title: "Atomic create check",
        description: "The case must not remain when its audit insert fails.",
      }),
    });
    assert.equal(response.status, 500);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM support_cases").get().count, before);
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_support_case_created_audit");
  }
});

test("support case update rolls back when its audit record cannot be written", async () => {
  const caseUserId = createSupportUser("Isolated 4 Support User", "9200000107");
  const create = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(caseUserId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "OTHER",
      title: "Atomic update check",
      description: "The case status must remain unchanged if audit fails.",
    }),
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  db.exec(`
    CREATE TRIGGER fail_support_case_updated_audit
    BEFORE INSERT ON audit_logs
    WHEN NEW.action = 'SUPPORT_CASE_UPDATED'
    BEGIN
      SELECT RAISE(ABORT, 'forced support update audit failure');
    END;
  `);
  try {
    const response = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
      method: "PATCH",
      headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "RESOLVED" }),
    });
    assert.equal(response.status, 500);
    const row = db.prepare("SELECT status FROM support_cases WHERE id = ?").get(created.supportCase.id);
    assert.equal(row.status, "OPEN");
  } finally {
    db.exec("DROP TRIGGER IF EXISTS fail_support_case_updated_audit");
  }
});

test("Owner can publish a customer-visible resolution message without exposing private notes", async () => {
  const caseUserId = createSupportUser("Isolated 5 Support User", "9200000108");
  const create = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(caseUserId, "CUSTOMER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "DELIVERY",
      title: "Need delivery update",
      description: "Please confirm the expected delivery status for my parcel.",
    }),
  });
  const created = await create.json();
  assert.equal(create.status, 201);

  const resolved = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      status: "RESOLVED",
      ownerNote: "Internal check completed; do not expose this note.",
      customerMessage: "आपकी रिक्वेस्ट की जाँच पूरी हुई। डिलीवरी टीम से स्थिति की पुष्टि कर दी गई है।",
    }),
  });
  assert.equal(resolved.status, 200);

  const customerList = await fetch(`${baseUrl}/api/v1/support`, {
    headers: auth(caseUserId, "CUSTOMER"),
  });
  const customerCases = (await customerList.json()).supportCases;
  const customerView = customerCases.find((item) => item.id === created.supportCase.id);
  assert.equal(customerView.status, "RESOLVED");
  assert.match(customerView.customerMessage, /डिलीवरी टीम/);
  assert.equal(Object.hasOwn(customerView, "ownerNote"), false);

  const ownerList = await fetch(`${baseUrl}/api/v1/support`, {
    headers: auth(ownerId, "OWNER"),
  });
  const ownerCases = (await ownerList.json()).supportCases;
  const ownerView = ownerCases.find((item) => item.id === created.supportCase.id);
  assert.equal(ownerView.customerMessage, customerView.customerMessage);
  assert.equal(ownerView.ownerNote, "Internal check completed; do not expose this note.");

  const invalid = await fetch(`${baseUrl}/api/v1/support/${created.supportCase.id}`, {
    method: "PATCH",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "RESOLVED", customerMessage: "bad" }),
  });
  assert.equal(invalid.status, 400);
});

test("Owner cannot open a customer support case", async () => {
  const response = await fetch(`${baseUrl}/api/v1/support`, {
    method: "POST",
    headers: { ...auth(ownerId, "OWNER"), "Content-Type": "application/json" },
    body: JSON.stringify({
      category: "OTHER",
      title: "Owner support request",
      description: "Owner accounts should manage the support queue, not open customer cases.",
    }),
  });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.success, false);
});

test("support case creation is limited to five requests per Customer, Seller, and Delivery account", async () => {
  const accounts = [
    { role: "CUSTOMER", phone: "9800000901" },
    { role: "SELLER", phone: "9800000902" },
    { role: "DELIVERY", phone: "9800000903" },
  ];

  for (const account of accounts) {
    const limitedUserId = createSupportUser(
      `Limited ${account.role} Support User`,
      account.phone,
      account.role,
    );
    const statuses = [];

    for (let index = 0; index < 6; index += 1) {
      const response = await fetch(`${baseUrl}/api/v1/support`, {
        method: "POST",
        headers: { ...auth(limitedUserId, account.role), "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "OTHER",
          title: `Support request ${index + 1}`,
          description: "Please review this support request for this account.",
        }),
      });
      statuses.push(response.status);
    }

    assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
    const count = db.prepare(
      "SELECT COUNT(*) AS count FROM support_cases WHERE user_id = ?",
    ).get(limitedUserId);
    assert.equal(count.count, 5);
  }
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  closeDatabase();
  rmSync(testDirectory, { recursive: true, force: true });
});
