// Finds riders near a point who have pinged in the last 60 seconds, nearest first.
// Used by dispatch-order.ts.
import { getRedis } from "../../lib/redis.ts";
import {
  RIDER_LAST_SEEN_KEY, RIDER_POSITIONS_KEY, SILENT_AFTER_MILLISECONDS, type Point,
} from "../riders/location.ts";

export async function findRidersNear(center: Point, radiusKm: number): Promise<string[]> {
  // GEOSEARCH: members within the radius of this longitude and latitude, ASC = nearest first.
  const nearby = await getRedis().geosearch(
    RIDER_POSITIONS_KEY,
    "FROMLONLAT", center.lng, center.lat,
    "BYRADIUS", radiusKm, "km",
    "ASC",
  );
  const riderIds = nearby.map(String);
  // ZMSCORE needs at least one member.
  if (riderIds.length === 0) return [];

  // ZMSCORE: the last-seen time of many riders in one round trip.
  const lastSeen = await getRedis().zmscore(RIDER_LAST_SEEN_KEY, ...riderIds);
  const cutoff = Date.now() - SILENT_AFTER_MILLISECONDS;
  // The worker removes silent riders only every 5 seconds, so we check here too.
  return riderIds.filter((riderId, index) => Number(lastSeen[index]) > cutoff);
}
