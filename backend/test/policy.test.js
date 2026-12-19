import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_MANAGER_POLICY,
  LAUNCH_SCOPE,
  PARCEL,
  PARCEL_STATUSES,
  USER_ROLES,
} from "../src/config/constants.js";

test("launch is limited to non-perishable parcel delivery", () => {
  assert.equal(LAUNCH_SCOPE.SERVICE_AREA, "FULL_PURNEA_DISTRICT");
  assert.deepEqual([...LAUNCH_SCOPE.SERVICE_AREAS], [
    "AMOUR",
    "BAISA",
    "BAISI",
    "BANMANKHI",
    "BARHARA",
    "BHAWANIPUR",
    "DAGARUA",
    "DHAMDAHA",
    "JALALGARH",
    "KASBA",
    "KRITYANAND_NAGAR",
    "PURNIA_EAST",
    "RUPAULI",
    "SRINAGAR",
  ]);
  assert.equal(LAUNCH_SCOPE.SERVICE_AREAS.length, 14);
  assert.equal(new Set(LAUNCH_SCOPE.SERVICE_AREAS).size, 14);
  assert.equal(LAUNCH_SCOPE.SERVICE_TYPE, "PARCEL_DELIVERY");
  assert.equal(LAUNCH_SCOPE.NON_PERISHABLE_ONLY, true);
  assert.equal(PARCEL.INSURANCE_ENABLED, false);
  assert.equal(LAUNCH_SCOPE.LOYALTY_POINTS_ENABLED, false);
});

test("tracking IDs use the required NRK format", () => {
  assert.match("NRK-2026-000001", PARCEL.TRACKING_ID_PATTERN);
  assert.doesNotMatch("NR-2026-000001", PARCEL.TRACKING_ID_PATTERN);
  assert.doesNotMatch("NE-2026-000001", PARCEL.TRACKING_ID_PATTERN);
});

test("all four app roles are explicitly defined", () => {
  assert.deepEqual(Object.values(USER_ROLES), [
    "OWNER",
    "CUSTOMER",
    "SELLER",
    "DELIVERY",
  ]);
});

test("Owner AI Manager blocks sensitive actions from autonomous execution", () => {
  assert.equal(AI_MANAGER_POLICY.OWNER_ONLY, true);
  assert.ok(AI_MANAGER_POLICY.NEVER_AUTONOMOUSLY.includes("MARK_UPI_PAID_WITHOUT_VERIFIED_GATEWAY_CALLBACK"));
  assert.ok(AI_MANAGER_POLICY.NEVER_AUTONOMOUSLY.includes("BYPASS_HUB_SCAN_OR_DELIVERY_OTP"));
  assert.ok(AI_MANAGER_POLICY.NEVER_AUTONOMOUSLY.includes("CHANGE_BANK_OR_PAYOUT_DESTINATION"));
  assert.equal(AI_MANAGER_POLICY.FAIL_SAFE.NEVER_ASSUME_PAYMENT_SUCCESS, true);
});

test("parcel workflow includes hub checks and customer delivery confirmation", () => {
  assert.equal(PARCEL_STATUSES.HUB_RECEIVED, "HUB_RECEIVED");
  assert.equal(PARCEL_STATUSES.OUT_FOR_DELIVERY, "OUT_FOR_DELIVERY");
  assert.equal(PARCEL_STATUSES.DELIVERED, "DELIVERED");
});
