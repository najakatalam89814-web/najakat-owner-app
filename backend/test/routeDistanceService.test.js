import test from "node:test";
import assert from "node:assert/strict";

import {
  getVerifiedRoadRoute,
  validateCoordinates,
  validateVerifiedRoute,
} from "../src/services/routeDistanceService.js";

const origin = { latitude: 25.778, longitude: 87.475 };
const destination = { latitude: 25.81, longitude: 87.52 };
const validRoute = {
  status: "VERIFIED",
  provider: "approved-test-provider",
  routeId: "route-123",
  distanceMetres: 7200,
  durationSeconds: 900,
  origin,
  destination,
  retrievedAt: "2026-12-25T10:00:00.000Z",
  profile: "driving",
};

test("accepts valid coordinates and rejects invalid or swapped latitude values", () => {
  assert.equal(validateCoordinates(origin), true);
  assert.equal(validateCoordinates({ latitude: 120, longitude: 25 }), false);
  assert.equal(validateCoordinates({ latitude: 25, longitude: Number.NaN }), false);
});

test("converts only a verified road route to kilometres", () => {
  const result = validateVerifiedRoute(validRoute);
  assert.equal(result.usable, true);
  assert.equal(result.distanceKm, 7.2);
  assert.equal(result.distanceMetres, 7200);
});

test("rejects missing, zero, fractional and excessive route distances", () => {
  for (const distanceMetres of [undefined, 0, -1, 7.2, 2_000_001]) {
    const result = validateVerifiedRoute({ ...validRoute, distanceMetres });
    assert.equal(result.status, "INVALID_RESULT");
    assert.equal(result.usable, false);
  }
});

test("rejects incomplete route evidence and invalid timestamps", () => {
  assert.equal(validateVerifiedRoute({ ...validRoute, routeId: "" }).status, "INVALID_RESULT");
  assert.equal(validateVerifiedRoute({ ...validRoute, retrievedAt: "not-a-date" }).status, "INVALID_RESULT");
  assert.equal(validateVerifiedRoute({ ...validRoute, origin: { latitude: 91, longitude: 0 } }).status, "INVALID_RESULT");
});

test("never treats an unverified route as a usable distance", () => {
  assert.deepEqual(validateVerifiedRoute({ ...validRoute, status: "NO_ROUTE" }), {
    status: "NO_ROUTE",
    usable: false,
  });
});

test("returns unavailable when no approved route provider is configured", async () => {
  const result = await getVerifiedRoadRoute({ origin, destination });
  assert.deepEqual(result, { status: "PROVIDER_UNAVAILABLE", usable: false });
});

test("validates provider output and safely handles provider failures", async () => {
  const result = await getVerifiedRoadRoute({
    origin,
    destination,
    provider: async () => validRoute,
  });
  assert.equal(result.usable, true);
  assert.equal(result.distanceKm, 7.2);

  const failed = await getVerifiedRoadRoute({
    origin,
    destination,
    provider: async () => { throw new Error("provider timeout"); },
  });
  assert.deepEqual(failed, { status: "PROVIDER_UNAVAILABLE", usable: false });
});
