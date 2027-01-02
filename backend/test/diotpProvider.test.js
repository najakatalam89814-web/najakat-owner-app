import test from "node:test";
import assert from "node:assert/strict";

import {
  DiOtpProviderError,
  sendDiOtpRegistrationCode,
  verifyDiOtpRegistrationCode,
} from "../src/services/diotpProvider.js";

process.env.DIOTP_ENABLED = "true";
process.env.DIOTP_COST_PER_SMS_PAISE = "25";
process.env.DIOTP_MAX_SPEND_PAISE = "500";
const reserveSpend = async ({ costPerSmsPaise, maxSpendPaise }) =>
  costPerSmsPaise === 25 && maxSpendPaise === 500;

test("send refuses to call provider without a secret", async () => {
  let called = false;
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-001",
      apiKey: "",
      fetchImpl: async () => { called = true; },
    }),
    (error) => error instanceof DiOtpProviderError && error.code === "PROVIDER_NOT_CONFIGURED",
  );
  assert.equal(called, false);
});

test("send uses provider request ID and idempotency key without returning an OTP", async () => {
  let request;
  const result = await sendDiOtpRegistrationCode({
    phone: "8095915180",
    purpose: "CUSTOMER_REGISTRATION",
    idempotencyKey: "registration-test-key-002",
    apiKey: "test-only-secret",
    reserveSpend,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ request_id: "req_test_123", channel: "sms", expires_at: "2030-01-01T00:05:00Z" }),
      };
    },
  });

  assert.equal(request.url, "https://api-diotp.diorbit.com/v1/otp/send");
  assert.equal(request.options.headers.Authorization, "Bearer test-only-secret");
  assert.equal(request.options.headers["Idempotency-Key"], "registration-test-key-002");
  assert.deepEqual(request.body, {
    to: "8095915180",
    country_code: 91,
    channel: "sms",
    purpose: "signup",
  });
  assert.deepEqual(result, {
    requestId: "req_test_123",
    channel: "sms",
    expiresAt: "2030-01-01T00:05:00Z",
  });
  assert.equal("code" in result, false);
});

test("send maps provider trial restriction to a stable error", async () => {
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-003",
      apiKey: "test-only-secret",
      reserveSpend,
      fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: "trial_restricted" }) }),
    }),
    (error) => error.code === "PROVIDER_TRIAL_RESTRICTED" && error.status === 403,
  );
});

test("verify sends provider request ID and six digit code", async () => {
  let body;
  const result = await verifyDiOtpRegistrationCode({
    requestId: "req_test_123",
    code: "123456",
    apiKey: "test-only-secret",
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ verified: true }) };
    },
  });
  assert.deepEqual(body, { request_id: "req_test_123", code: "123456" });
  assert.deepEqual(result, { verified: true });
});

test("verify rejects malformed codes before network access", async () => {
  let called = false;
  await assert.rejects(
    verifyDiOtpRegistrationCode({
      requestId: "req_test_123",
      code: "12x456",
      apiKey: "test-only-secret",
      fetchImpl: async () => { called = true; },
    }),
    (error) => error.code === "INVALID_VERIFICATION_INPUT",
  );
  assert.equal(called, false);
});

test("send rejects invalid Indian phone numbers before network access", async () => {
  let called = false;
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "1234567890",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-004",
      apiKey: "test-only-secret",
      fetchImpl: async () => { called = true; },
    }),
    (error) => error.code === "INVALID_PHONE",
  );
  assert.equal(called, false);
});

test("send rejects unsupported registration purposes before network access", async () => {
  let called = false;
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "PASSWORD_RESET",
      idempotencyKey: "registration-test-key-005",
      apiKey: "test-only-secret",
      fetchImpl: async () => { called = true; },
    }),
    (error) => error.code === "INVALID_PURPOSE",
  );
  assert.equal(called, false);
});

test("send maps an ambiguous network failure without exposing request details", async () => {
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-006",
      apiKey: "test-only-secret",
      reserveSpend,
      fetchImpl: async () => { throw new Error("sensitive transport detail"); },
    }),
    (error) => error.code === "PROVIDER_NETWORK_ERROR" && !error.message.includes("sensitive"),
  );
});

test("verify maps expired provider codes", async () => {
  await assert.rejects(
    verifyDiOtpRegistrationCode({
      requestId: "req_test_123",
      code: "123456",
      apiKey: "test-only-secret",
      fetchImpl: async () => ({ ok: false, status: 410, json: async () => ({ error: "expired" }) }),
    }),
    (error) => error.code === "PROVIDER_CODE_EXPIRED" && error.status === 410,
  );
});




test("verify maps authentication, rate-limit, and provider outage responses", async (t) => {
  const cases = [
    [401, "PROVIDER_UNAUTHORIZED"],
    [429, "PROVIDER_RATE_LIMITED"],
    [503, "PROVIDER_TEMPORARILY_UNAVAILABLE"],
  ];
  for (const [status, code] of cases) {
    await t.test(String(status), async () => {
      await assert.rejects(
        verifyDiOtpRegistrationCode({
          requestId: "req_test_123",
          code: "123456",
          apiKey: "test-only-secret",
          fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: "provider detail" }) }),
        }),
        (error) => error instanceof DiOtpProviderError && error.code === code && error.status === status,
      );
    });
  }
});

test("verify treats a non-true provider result as unverified", async () => {
  const result = await verifyDiOtpRegistrationCode({
    requestId: "req_test_123",
    code: "123456",
    apiKey: "test-only-secret",
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ verified: "true" }) }),
  });
  assert.deepEqual(result, { verified: false });
});

test("send refuses to call provider without an explicit spend reservation", async () => {
  let called = false;
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-007",
      apiKey: "test-only-secret",
      fetchImpl: async () => { called = true; },
    }),
    (error) => error.code === "SPEND_RESERVATION_REQUIRED",
  );
  assert.equal(called, false);
});

test("send refuses provider calls when the provider is disabled", async () => {
  const previous = process.env.DIOTP_ENABLED;
  process.env.DIOTP_ENABLED = "false";
  let called = false;
  try {
    await assert.rejects(
      sendDiOtpRegistrationCode({
        phone: "8095915180",
        purpose: "CUSTOMER_REGISTRATION",
        idempotencyKey: "registration-test-key-008",
        apiKey: "test-only-secret",
        reserveSpend,
        fetchImpl: async () => { called = true; },
      }),
      (error) => error.code === "PROVIDER_DISABLED",
    );
  } finally {
    if (previous === undefined) delete process.env.DIOTP_ENABLED;
    else process.env.DIOTP_ENABLED = previous;
  }
  assert.equal(called, false);
});

test("send refuses provider calls when spend reservation is denied", async () => {
  let called = false;
  await assert.rejects(
    sendDiOtpRegistrationCode({
      phone: "8095915180",
      purpose: "CUSTOMER_REGISTRATION",
      idempotencyKey: "registration-test-key-009",
      apiKey: "test-only-secret",
      reserveSpend: async () => false,
      fetchImpl: async () => { called = true; },
    }),
    (error) => error.code === "SPEND_RESERVATION_FAILED",
  );
  assert.equal(called, false);
});

test("verify refuses provider calls when the provider is disabled", async () => {
  const previous = process.env.DIOTP_ENABLED;
  process.env.DIOTP_ENABLED = "false";
  let called = false;
  try {
    await assert.rejects(
      verifyDiOtpRegistrationCode({
        requestId: "req_test_123",
        code: "123456",
        apiKey: "test-only-secret",
        fetchImpl: async () => { called = true; },
      }),
      (error) => error instanceof DiOtpProviderError && error.code === "PROVIDER_DISABLED",
    );
  } finally {
    process.env.DIOTP_ENABLED = previous;
  }
  assert.equal(called, false);
});
