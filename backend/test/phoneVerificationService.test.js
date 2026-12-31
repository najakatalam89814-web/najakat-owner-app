import test from "node:test";
import assert from "node:assert/strict";

import {
  createRegistrationOtp,
  hashRegistrationOtp,
  verifyRegistrationOtp,
  registrationOtpPolicy,
  sendRegistrationOtp,
} from "../src/services/phoneVerificationService.js";

test("registration OTP is a six-digit cryptographically generated decimal string", () => {
  for (let index = 0; index < 100; index += 1) {
    assert.match(createRegistrationOtp(), /^[0-9]{6}$/);
  }
});

test("registration OTP HMAC is bound to challenge and phone and verifies safely", () => {
  process.env.PHONE_OTP_HMAC_SECRET = "test-only-secret-with-at-least-32-characters";
  const challengeId = "test-challenge-id-1234567890123456";
  const phone = "9876543210";
  const code = "004271";
  const digest = hashRegistrationOtp(challengeId, phone, code);

  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(verifyRegistrationOtp(challengeId, phone, code, digest), true);
  assert.equal(verifyRegistrationOtp(challengeId, phone, "004272", digest), false);
  assert.equal(verifyRegistrationOtp("other-challenge-id-123456789012", phone, code, digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, "9876543211", code, digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, phone, "not-six", digest), false);
  assert.equal(verifyRegistrationOtp(challengeId, phone, code, "not-a-hash"), false);
});

test("registration OTP policy enforces short expiry, cooldown and five attempts", () => {
  assert.deepEqual(registrationOtpPolicy(), {
    digits: 6,
    ttlMs: 300000,
    resendCooldownMs: 60000,
    maxAttempts: 5,
  });
});

test("registration OTP delivery fails closed when sending is disabled", async () => {
  delete process.env.REGISTRATION_OTP_SEND_ENABLED;
  const result = await sendRegistrationOtp({
    phone: "9876543210",
    code: "004271",
    purpose: "CUSTOMER_REGISTRATION",
  });
  assert.deepEqual(result, { sent: false, reason: "PROVIDER_DISABLED" });
});

test("registration OTP delivery never sends without a configured provider adapter", async () => {
  process.env.REGISTRATION_OTP_SEND_ENABLED = "true";
  process.env.REGISTRATION_OTP_PROVIDER = "unreviewed-provider";
  process.env.REGISTRATION_OTP_PROVIDER_API_KEY = "placeholder-test-key";
  const result = await sendRegistrationOtp({
    phone: "9876543210",
    code: "004271",
    purpose: "CUSTOMER_REGISTRATION",
  });
  assert.deepEqual(result, { sent: false, reason: "PROVIDER_ADAPTER_UNAVAILABLE" });
  delete process.env.REGISTRATION_OTP_SEND_ENABLED;
  delete process.env.REGISTRATION_OTP_PROVIDER;
  delete process.env.REGISTRATION_OTP_PROVIDER_API_KEY;
});
