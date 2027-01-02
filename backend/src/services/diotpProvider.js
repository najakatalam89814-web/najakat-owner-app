const DIOTP_BASE_URL = "https://api-diotp.diorbit.com/v1";
const REQUEST_TIMEOUT_MS = 10_000;
const ALLOWED_PURPOSES = new Set([
  "CUSTOMER_REGISTRATION",
  "SELLER_REGISTRATION",
  "DELIVERY_REGISTRATION",
]);

export class DiOtpProviderError extends Error {
  constructor(code, status = null) {
    super(code);
    this.name = "DiOtpProviderError";
    this.code = code;
    this.status = status;
  }
}

function normalizePhone(phone) {
  if (typeof phone !== "string" || !/^[6-9]\\d{9}$/.test(phone)) {
    throw new DiOtpProviderError("INVALID_PHONE");
  }
  return phone;
}

/**
 * Sends a registration OTP through DiOTP. The provider owns OTP generation and
 * verification; NAJAKAT must persist only the returned request_id, never a code.
 * This adapter is intentionally not wired to public routes until the coordinated
 * registration challenge implementation and spend approval are complete.
 */
export async function sendDiOtpRegistrationCode({
  phone,
  purpose,
  idempotencyKey,
  fetchImpl = globalThis.fetch,
  apiKey = process.env.DIOTP_API_KEY,
} = {}) {
  const normalizedPhone = normalizePhone(phone);
  if (!ALLOWED_PURPOSES.has(purpose)) {
    throw new DiOtpProviderError("INVALID_PURPOSE");
  }
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 120) {
    throw new DiOtpProviderError("INVALID_IDEMPOTENCY_KEY");
  }
  if (typeof apiKey !== "string" || apiKey.trim().length < 1) {
    throw new DiOtpProviderError("PROVIDER_NOT_CONFIGURED");
  }
  if (typeof fetchImpl !== "function") {
    throw new DiOtpProviderError("PROVIDER_TRANSPORT_UNAVAILABLE");
  }

  let response;
  try {
    response = await fetchImpl(`${DIOTP_BASE_URL}/otp/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        to: normalizedPhone,
        country_code: 91,
        channel: "sms",
        purpose: "signup",
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // A timeout is ambiguous: callers must retry only with the same idempotency key.
    throw new DiOtpProviderError("PROVIDER_NETWORK_ERROR");
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new DiOtpProviderError("PROVIDER_INVALID_RESPONSE", response.status);
  }

  if (!response.ok) {
    const statusCode = response.status === 401 ? "PROVIDER_UNAUTHORIZED"
      : response.status === 403 ? "PROVIDER_TRIAL_RESTRICTED"
        : response.status === 402 ? "PROVIDER_BALANCE_OR_TRIAL_LIMIT"
          : response.status === 429 ? "PROVIDER_RATE_LIMITED"
            : response.status >= 500 ? "PROVIDER_TEMPORARILY_UNAVAILABLE"
              : "PROVIDER_REQUEST_REJECTED";
    throw new DiOtpProviderError(statusCode, response.status);
  }

  const requestId = body?.request_id;
  if (typeof requestId !== "string" || requestId.length < 1 || requestId.length > 200) {
    throw new DiOtpProviderError("PROVIDER_INVALID_RESPONSE", response.status);
  }

  return Object.freeze({
    requestId,
    channel: typeof body.channel === "string" ? body.channel : "sms",
    expiresAt: typeof body.expires_at === "string" ? body.expires_at : null,
  });
}

/** Verify the provider-issued OTP against the provider request ID. */
export async function verifyDiOtpRegistrationCode({
  requestId,
  code,
  fetchImpl = globalThis.fetch,
  apiKey = process.env.DIOTP_API_KEY,
} = {}) {
  if (typeof requestId !== "string" || requestId.length < 1 || requestId.length > 200 ||
      typeof code !== "string" || !/^\\d{6}$/.test(code)) {
    throw new DiOtpProviderError("INVALID_VERIFICATION_INPUT");
  }
  if (typeof apiKey !== "string" || apiKey.trim().length < 1) {
    throw new DiOtpProviderError("PROVIDER_NOT_CONFIGURED");
  }
  if (typeof fetchImpl !== "function") {
    throw new DiOtpProviderError("PROVIDER_TRANSPORT_UNAVAILABLE");
  }

  let response;
  try {
    response = await fetchImpl(`${DIOTP_BASE_URL}/otp/verify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ request_id: requestId, code }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new DiOtpProviderError("PROVIDER_NETWORK_ERROR");
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new DiOtpProviderError("PROVIDER_INVALID_RESPONSE", response.status);
  }

  if (!response.ok) {
    const statusCode = response.status === 401 ? "PROVIDER_UNAUTHORIZED"
      : response.status === 410 ? "PROVIDER_CODE_EXPIRED"
        : response.status === 429 ? "PROVIDER_RATE_LIMITED"
          : response.status >= 500 ? "PROVIDER_TEMPORARILY_UNAVAILABLE"
            : "PROVIDER_CODE_REJECTED";
    throw new DiOtpProviderError(statusCode, response.status);
  }

  return Object.freeze({ verified: body?.verified === true });
}
