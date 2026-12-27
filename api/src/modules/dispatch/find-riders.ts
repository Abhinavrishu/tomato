import { getRedis } from "../../lib/redis.ts";
import {
  RIDER_LAST_SEEN_KEY, RIDER_POSITIONS_KEY, SILENT_AFTER_MILLISECONDS, type Point,
} from "../riders/location.ts";

export async function findRidersNear(center: Point, radiusKm: number): Promise<string[]> {
  const nearby = await getRedis().geosearch(
    RIDER_POSITIONS_KEY,
    "FROMLONLAT", center.lng, center.lat,
    "BYRADIUS", radiusKm, "km",
    "ASC",
  );
  const riderIds = nearby.map(String);
  if (riderIds.length === 0) return [];

  const lastSeen = await getRedis().zmscore(RIDER_LAST_SEEN_KEY, ...riderIds);
  const cutoff = Date.now() - SILENT_AFTER_MILLISECONDS;
  return riderIds.filter((riderId, index) => Number(lastSeen[index]) > cutoff);
}
