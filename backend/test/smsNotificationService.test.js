import test from "node:test";
import assert from "node:assert/strict";

import { sendDeliveryOtpSms } from "../src/services/smsNotificationService.js";

const originalEnabled = process.env.SMS_SEND_ENABLED;
const originalProvider = process.env.SMS_PROVIDER;
const originalAuthKey = process.env.MSG91_AUTH_KEY;
const originalTemplateId = process.env.MSG91_TEMPLATE_ID;
const originalFetch = globalThis.fetch;

test.after(() => {
  if (originalEnabled === undefined) delete process.env.SMS_SEND_ENABLED;
  else process.env.SMS_SEND_ENABLED = originalEnabled;
  if (originalProvider === undefined) delete process.env.SMS_PROVIDER;
  else process.env.SMS_PROVIDER = originalProvider;
  if (originalAuthKey === undefined) delete process.env.MSG91_AUTH_KEY;
  else process.env.MSG91_AUTH_KEY = originalAuthKey;
  if (originalTemplateId === undefined) delete process.env.MSG91_TEMPLATE_ID;
  else process.env.MSG91_TEMPLATE_ID = originalTemplateId;
  globalThis.fetch = originalFetch;
});

test("SMS stays disabled by default and makes no network request", async () => {
  delete process.env.SMS_SEND_ENABLED;
  process.env.SMS_PROVIDER = "msg91";
  process.env.MSG91_AUTH_KEY = "configured-but-not-approved";
  process.env.MSG91_TEMPLATE_ID = "configured-template";
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("must not send"); };
  assert.deepEqual(await sendDeliveryOtpSms({ phone: "9876543210", otp: "123456" }), { status: "NOT_CONFIGURED" });
  assert.equal(called, false);
});

test("MSG91 sends only when the explicit server-side opt-in is enabled", async () => {
  process.env.SMS_SEND_ENABLED = "true";
  process.env.SMS_PROVIDER = "msg91";
  process.env.MSG91_AUTH_KEY = "test-auth-key";
  process.env.MSG91_TEMPLATE_ID = "approved-template-id";
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ type: "success", message: "provider-request-id" }) };
  };
  const result = await sendDeliveryOtpSms({ phone: "+91 98765-43210", otp: "123456" });
  assert.equal(result.status, "SUBMITTED");
  assert.equal(result.providerMessageId, "provider-request-id");
  assert.equal(request.url, "https://control.msg91.com/api/v5/flow");
  assert.equal(request.options.headers.authkey, "test-auth-key");
  assert.deepEqual(JSON.parse(request.options.body), {
    template_id: "approved-template-id",
    recipients: [{ mobiles: "919876543210", VAR1: "123456", VAR2: "10 minutes" }],
  });
});

test("MSG91 refuses incomplete configuration and invalid phone numbers", async () => {
  process.env.SMS_SEND_ENABLED = "true";
  process.env.SMS_PROVIDER = "msg91";
  process.env.MSG91_AUTH_KEY = "";
  process.env.MSG91_TEMPLATE_ID = "approved-template-id";
  await assert.rejects(() => sendDeliveryOtpSms({ phone: "9876543210", otp: "123456" }), /missing/);

  process.env.MSG91_AUTH_KEY = "test-auth-key";
  let called = false;
  globalThis.fetch = async () => { called = true; };
  assert.deepEqual(await sendDeliveryOtpSms({ phone: "123", otp: "123456" }), {
    status: "NOT_SENT", reason: "INVALID_RECEIVER_PHONE",
  });
  assert.equal(called, false);
});

test("MSG91 provider errors are reported without exposing credentials or OTP", async () => {
  process.env.SMS_SEND_ENABLED = "true";
  process.env.SMS_PROVIDER = "msg91";
  process.env.MSG91_AUTH_KEY = "test-auth-key";
  process.env.MSG91_TEMPLATE_ID = "approved-template-id";
  globalThis.fetch = async () => ({ ok: false, json: async () => ({ type: "error", message: "bad template" }) });
  assert.deepEqual(await sendDeliveryOtpSms({ phone: "9876543210", otp: "123456" }), {
    status: "FAILED", reason: "PROVIDER_REJECTED",
  });
});
