import { publish, riderChannel } from "../../lib/events.ts";
import { getRedis } from "../../lib/redis.ts";
import type { LocationPing } from "./schemas.ts";

export type Point = { lat: number; lng: number };

export const RIDER_POSITIONS_KEY = "riders:positions";
export const RIDER_LAST_SEEN_KEY = "riders:last_seen";
export const SILENT_AFTER_MILLISECONDS = 60_000;

const SAVE_IF_NEWER = `
local previous = redis.call('ZSCORE', KEYS[2], ARGV[1])
if previous and tonumber(previous) >= tonumber(ARGV[4]) then
  return 0
end
redis.call('GEOADD', KEYS[1], ARGV[2], ARGV[3], ARGV[1])
redis.call('ZADD', KEYS[2], ARGV[4], ARGV[1])
return 1
`;

const REMOVE_SILENT = `
local silent = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
for _, riderId in ipairs(silent) do
  redis.call('ZREM', KEYS[1], riderId)
  redis.call('ZREM', KEYS[2], riderId)
end
return #silent
`;

export async function saveRiderLocation(
  riderId: string,
  point: Point,
  seenAtMilliseconds: number,
): Promise<boolean> {
  const saved = await getRedis().eval(
    SAVE_IF_NEWER, 2, RIDER_POSITIONS_KEY, RIDER_LAST_SEEN_KEY,
    riderId, point.lng, point.lat, seenAtMilliseconds,
  );
  return saved === 1;
}

export async function recordPing(riderId: string, ping: LocationPing): Promise<boolean> {
  const now = Date.now();
  const seenAt = Math.min(ping.recorded_at ?? now, now);
  if (now - seenAt >= SILENT_AFTER_MILLISECONDS) return false;
  const saved = await saveRiderLocation(riderId, ping, seenAt);
  if (saved) await publish(riderChannel(riderId));
  return saved;
}

export async function removeSilentRiders(): Promise<number> {
  const cutoff = Date.now() - SILENT_AFTER_MILLISECONDS;
  const removed = await getRedis().eval(
    REMOVE_SILENT, 2, RIDER_POSITIONS_KEY, RIDER_LAST_SEEN_KEY, cutoff,
  );
  return Number(removed);
}
