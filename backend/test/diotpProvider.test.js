import test from "node:test";
import assert from "node:assert/strict";

import {
  DiOtpProviderError,
  sendDiOtpRegistrationCode,
  verifyDiOtpRegistrationCode,
} from "../src/services/diotpProvider.js";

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
