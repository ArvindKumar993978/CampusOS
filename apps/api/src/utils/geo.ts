const EARTH_RADIUS_M = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Compute great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Check whether student coordinates fall inside the classroom geo-fence.
 * If session coordinates are unset, geo-fencing is skipped for that session.
 */
export function isWithinGeoFence(params: {
  sessionLat: number | null;
  sessionLng: number | null;
  radiusMeters: number;
  studentLat?: number;
  studentLng?: number;
}): { allowed: boolean; distanceMeters: number | null; reason?: string } {
  const { sessionLat, sessionLng, radiusMeters, studentLat, studentLng } = params;
  if (sessionLat === null || sessionLng === null) {
    return { allowed: true, distanceMeters: null };
  }
  if (studentLat === undefined || studentLng === undefined) {
    return { allowed: false, distanceMeters: null, reason: "Location is required for geo-fenced check-in" };
  }
  const distanceMeters = Math.round(haversineDistanceMeters(sessionLat, sessionLng, studentLat, studentLng));
  if (distanceMeters > radiusMeters) {
    return {
      allowed: false,
      distanceMeters,
      reason: `Outside classroom geo-fence (${distanceMeters}m away, max ${radiusMeters}m)`,
    };
  }
  return { allowed: true, distanceMeters };
}
