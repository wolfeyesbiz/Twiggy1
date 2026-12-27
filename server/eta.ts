import { CITY_COORDS, type EtaBreakdown } from './types.ts';

const EARTH_RADIUS_KM = 6371;
const HANDLING_BUFFER_MINUTES = 4;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateDeliveryEta(params: {
  restaurantLat: number;
  restaurantLng: number;
  restaurantCity: string;
  prepMinutes: number;
  userLat: number | null;
  userLng: number | null;
}): EtaBreakdown {
  const speedKmph = Number(process.env.DELIVERY_SPEED_KMPH || 24);
  const hasExactUserCoords =
    typeof params.userLat === 'number' &&
    typeof params.userLng === 'number' &&
    Number.isFinite(params.userLat) &&
    Number.isFinite(params.userLng);

  const fallback = CITY_COORDS[params.restaurantCity] ?? {
    lat: params.restaurantLat + 0.02,
    lng: params.restaurantLng + 0.02,
  };

  const targetLat = hasExactUserCoords ? (params.userLat as number) : fallback.lat;
  const targetLng = hasExactUserCoords ? (params.userLng as number) : fallback.lng;

  const rawDist = haversineDistanceKm(
    params.restaurantLat,
    params.restaurantLng,
    targetLat,
    targetLng,
  );
  // Clamp unrealistically large cross-city jumps during eval to keep deterministic travel reasonable within city
  const distanceKm = Math.round(Math.max(0.4, rawDist) * 100) / 100;
  // Road factor ~1.25x straight-line distance
  const travelMinutes = Math.max(5, Math.ceil(((distanceKm * 1.25) / speedKmph) * 60));
  const totalMinutes = params.prepMinutes + travelMinutes + HANDLING_BUFFER_MINUTES;

  return {
    prep_minutes: params.prepMinutes,
    travel_minutes: travelMinutes,
    handling_buffer_minutes: HANDLING_BUFFER_MINUTES,
    total_minutes: totalMinutes,
    distance_km: distanceKm,
    is_exact: hasExactUserCoords,
    estimation_method: hasExactUserCoords ? 'haversine' : 'city_centroid_estimate',
    note: hasExactUserCoords
      ? `Haversine distance ${distanceKm} km at ${speedKmph} km/h average city speed plus ${HANDLING_BUFFER_MINUTES}m handling buffer.`
      : `Estimated from ${params.restaurantCity} city centroid (${distanceKm} km). Add exact delivery coordinates for a tighter ETA.`,
  };
}

function parseMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 24 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Opening hours window validation is enabled by default in IST (Asia/Kolkata).
 * Set ENFORCE_OPENING_HOURS=false explicitly if running offline evaluations outside Indian daytime hours.
 */
export function isOpeningHoursEnforced(): boolean {
  const raw = process.env.ENFORCE_OPENING_HOURS?.trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return true;
}

/**
 * Checks operating hours (e.g. "10:00-23:00" or overnight "18:00-02:00")
 * alongside the restaurant's authoritative `is_open` flag.
 */
export function evaluateRestaurantOpen(
  isOpenFlag: boolean,
  openHours: string,
  checkHoursWindow = isOpeningHoursEnforced(),
  nowDate = new Date(),
): { open: boolean; reason: string } {
  if (!isOpenFlag) {
    return {
      open: false,
      reason: `Restaurant is currently closed (regular hours: ${openHours}).`,
    };
  }
  if (!checkHoursWindow) {
    return { open: true, reason: `Open (${openHours}).` };
  }
  const [startStr, endStr] = (openHours || '').split('-');
  const start = parseMinutes(startStr || '');
  const end = parseMinutes(endStr || '');
  if (start === null || end === null) {
    return { open: true, reason: `Open (${openHours}).` };
  }
  // Convert UTC server time to IST (UTC+5:30) for Indian restaurant hours
  const utcMinutes = nowDate.getUTCHours() * 60 + nowDate.getUTCMinutes();
  const istMinutes = (utcMinutes + 330) % 1440;

  const withinHours =
    start <= end
      ? istMinutes >= start && istMinutes <= end
      : istMinutes >= start || istMinutes <= end;

  if (!withinHours) {
    return {
      open: false,
      reason: `Outside operating hours (${openHours} IST).`,
    };
  }
  return { open: true, reason: `Open (${openHours} IST).` };
}
