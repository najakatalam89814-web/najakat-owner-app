/**
 * NAJAKAT EXPRESS shared backend constants.
 * Launch scope: non-perishable parcel delivery only.
 * Keep secrets and deployment-specific values in environment variables.
 */

export const APP_NAME = "NAJAKAT EXPRESS";
export const BRAND_NAME = "Royal NI";

export const API_VERSION = "v1";
export const API_PREFIX = `/api/${API_VERSION}`;

export const USER_ROLES = Object.freeze({
  OWNER: "OWNER",
  CUSTOMER: "CUSTOMER",
  SELLER: "SELLER",
  DELIVERY: "DELIVERY",
});

export const PARCEL = Object.freeze({
  TRACKING_PREFIX: "NRK",
  TRACKING_ID_PATTERN: /^NRK-\\d{4}-\\d{6}$/,
  ALLOWED_SERVICE: "PARCEL_DELIVERY",
  INSURANCE_ENABLED: false,
});

export const PARCEL_STATUSES = Object.freeze({
  BOOKED: "BOOKED",
  PICKUP_ASSIGNED: "PICKUP_ASSIGNED",
  PICKED_UP: "PICKED_UP",
  HUB_RECEIVED: "HUB_RECEIVED",
  HUB_CHECKED: "HUB_CHECKED",
  SORTED: "SORTED",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  DELIVERY_ATTEMPTED: "DELIVERY_ATTEMPTED",
  RETURN_INITIATED: "RETURN_INITIATED",
  RETURNED: "RETURNED",
  CANCELLED: "CANCELLED",
  ON_HOLD: "ON_HOLD",
});

export const PAYMENT_METHODS = Object.freeze({
  CASH: "CASH",
  UPI: "UPI",
});

export const PAYMENT_STATUSES = Object.freeze({
  PENDING: "PENDING",
  PAID: "PAID",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
});

export const LAUNCH_SCOPE = Object.freeze({
  SERVICE_AREA: "PURNIA_DISTRICT",
  STATE: "BIHAR",
  SERVICE_TYPE: "PARCEL_DELIVERY",
  NON_PERISHABLE_ONLY: true,
  LOYALTY_POINTS_ENABLED: false,
  REFERRAL_REWARDS_ENABLED: true,
  OWNER_AI_MANAGER_ONLY: true,
});

export const RESTRICTED_PARCEL_CATEGORIES = Object.freeze([
  "MILK",
  "CURD",
  "PANEER",
  "FRESH_FRUITS",
  "FRESH_VEGETABLES",
  "MEAT",
  "FISH",
  "EGGS",
  "ICE_CREAM",
  "COOKED_FOOD",
  "FRESH_FOOD",
]);

export const HUB_RULES = Object.freeze({
  HUB_SCAN_REQUIRED_ON_RECEIPT: true,
  HUB_SCAN_REQUIRED_ON_DISPATCH: true,
  WEIGHT_CHECK_REQUIRED: true,
  PACKAGE_CHECK_REQUIRED: true,
  DISPATCH_WITHOUT_HUB_SCAN_ALLOWED: false,
});

export const DEFAULT_PAGINATION = Object.freeze({
  PAGE: 1,
  LIMIT: 20,
  MAX_LIMIT: 100,
});

export const HTTP_STATUS = Object.freeze({
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
});
