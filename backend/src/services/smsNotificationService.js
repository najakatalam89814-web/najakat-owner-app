const MSG91_ENDPOINT = "https://control.msg91.com/api/v5/flow";

function getMsg91Config() {
  const provider = (process.env.SMS_PROVIDER || "none").trim().toLowerCase();
  if (provider === "none") return { enabled: false };
  if (provider !== "msg91") throw new Error("Unsupported SMS_PROVIDER. Use none or msg91.");
  const authKey = process.env.MSG91_AUTH_KEY || "";
  const templateId = process.env.MSG91_TEMPLATE_ID || "";
  if (!authKey || !templateId) {
    throw new Error("MSG91 is selected but MSG91_AUTH_KEY or MSG91_TEMPLATE_ID is missing.");
  }
  return {
    enabled: true,
    authKey,
    templateId,
  };
}

function normalizeIndianMobile(phone) {
  const digits = String(phone || "").replace(/\\D/g, "");
  // Accept the common stored/input formats: 10-digit Indian mobile,
  // 91 + 10 digits, or +91 + 10 digits. Reject other country prefixes.
  const nationalNumber = digits.length === 12 && digits.startsWith("91")
    ? digits.slice(2)
    : digits;
  return /^\\d{10}$/.test(nationalNumber) ? nationalNumber : null;
}

export async function sendDeliveryOtpSms({ phone, otp }) {
  const config = getMsg91Config();
  if (!config.enabled) return { status: "NOT_CONFIGURED" };

  const normalizedPhone = normalizeIndianMobile(phone);
  if (!normalizedPhone) {
    return { status: "NOT_SENT", reason: "INVALID_RECEIVER_PHONE" };
  }
  if (!/^\\d{6}$/.test(String(otp || ""))) {
    return { status: "NOT_SENT", reason: "INVALID_OTP" };
  }

  const recipient = {
    mobiles: `91${normalizedPhone}`,
    VAR1: String(otp),
    VAR2: "10 minutes",
  };

  let response;
  try {
    response = await fetch(MSG91_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        authkey: config.authKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        template_id: config.templateId,
        recipients: [recipient],
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { status: "FAILED", reason: "PROVIDER_UNREACHABLE" };
  }

  let body;
  try {
    body = await response.json();
  } catch {
    return { status: "FAILED", reason: "INVALID_PROVIDER_RESPONSE" };
  }
  if (!response.ok || body?.type !== "success" || typeof body?.message !== "string") {
    return { status: "FAILED", reason: "PROVIDER_REJECTED" };
  }
  return { status: "SUBMITTED", providerMessageId: body.message };
}
