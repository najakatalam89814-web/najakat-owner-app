/**
 * Provider-neutral road-route validation.
 *
 * This module deliberately does not calculate straight-line distance and does
 * not call a paid provider. A configured provider can be injected by the API
 * layer after its credentials and spend have been approved.
 */

const MAX_ROUTE_DISTANCE_METRES = 2_000_000;
const MAX_COORDINATE_ABS = 180;

function validCoordinate(value, latitude) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= (latitude ? 90 : MAX_COORDINATE_ABS);
}

export function validateCoordinates(point) {
  return Boolean(
    point &&
    validCoordinate(point.latitude, true) &&
    validCoordinate(point.longitude, false)
  );
}

export function validateVerifiedRoute(route) {
  if (!route || route.status !== "VERIFIED") {
    return { status: route?.status || "PROVIDER_UNAVAILABLE", usable: false };
  }

  if (
    typeof route.provider !== "string" ||
    !route.provider.trim() ||
    typeof route.routeId !== "string" ||
    !route.routeId.trim() ||
    !Number.isSafeInteger(route.distanceMetres) ||
    route.distanceMetres <= 0 ||
    route.distanceMetres > MAX_ROUTE_DISTANCE_METRES ||
    !validateCoordinates(route.origin) ||
    !validateCoordinates(route.destination) ||
    typeof route.retrievedAt !== "string" ||
    Number.isNaN(Date.parse(route.retrievedAt))
  ) {
    return { status: "INVALID_RESULT", usable: false };
  }

  if (
    route.durationSeconds !== undefined &&
    (!Number.isSafeInteger(route.durationSeconds) || route.durationSeconds < 0)
  ) {
    return { status: "INVALID_RESULT", usable: false };
  }

  return {
    status: "VERIFIED",
    usable: true,
    provider: route.provider.trim(),
    routeId: route.routeId.trim(),
    distanceMetres: route.distanceMetres,
    distanceKm: route.distanceMetres / 1000,
    durationSeconds: route.durationSeconds ?? null,
    origin: route.origin,
    destination: route.destination,
    retrievedAt: route.retrievedAt,
    profile: typeof route.profile === "string" ? route.profile : "driving",
  };
}

/**
 * Resolve a road route only through an explicitly configured adapter.
 * No provider means a safe unavailable result, never a guessed distance.
 */
export async function getVerifiedRoadRoute({ origin, destination, provider }) {
  if (!validateCoordinates(origin) || !validateCoordinates(destination)) {
    return { status: "INVALID_RESULT", usable: false };
  }

  if (typeof provider !== "function") {
    return { status: "PROVIDER_UNAVAILABLE", usable: false };
  }

  try {
    const route = await provider({ origin, destination });
    return validateVerifiedRoute(route);
  } catch {
    return { status: "PROVIDER_UNAVAILABLE", usable: false };
  }
}
