// Keeps each rider's live position in Redis. It changes every few seconds, so not in Postgres.
// Used by eval actors, the location route and the worker; dispatch reads it in Phase 4.
import { publish, riderChannel } from "../../lib/events.ts";
import { getRedis } from "../../lib/redis.ts";
import type { LocationPing } from "./schemas.ts";

export type Point = { lat: number; lng: number };

export const RIDER_POSITIONS_KEY = "riders:positions";
export const RIDER_LAST_SEEN_KEY = "riders:last_seen";
export const SILENT_AFTER_MILLISECONDS = 60_000;

// A Lua script runs inside Redis with nothing in between, so "compare, then write" is safe.
// KEYS: positions, last-seen. ARGV: rider id, longitude, latitude, time of the ping.
const SAVE_IF_NEWER = `
local previous = redis.call('ZSCORE', KEYS[2], ARGV[1])
if previous and tonumber(previous) >= tonumber(ARGV[4]) then
  return 0
end
redis.call('GEOADD', KEYS[1], ARGV[2], ARGV[3], ARGV[1])
redis.call('ZADD', KEYS[2], ARGV[4], ARGV[1])
return 1
`;

// One script, so a rider who pings while we are cleaning up cannot be removed by mistake.
// KEYS: positions, last-seen. ARGV: the newest time that still counts as silent.
const REMOVE_SILENT = `
local silent = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
for _, riderId in ipairs(silent) do
  redis.call('ZREM', KEYS[1], riderId)
  redis.call('ZREM', KEYS[2], riderId)
end
return #silent
`;

// Returns false when a newer ping is already stored.
export async function saveRiderLocation(
  riderId: string,
  point: Point,
  seenAtMilliseconds: number,
): Promise<boolean> {
  // EVAL runs the script; 2 says that the next two arguments are key names.
  const saved = await getRedis().eval(
    SAVE_IF_NEWER, 2, RIDER_POSITIONS_KEY, RIDER_LAST_SEEN_KEY,
    riderId, point.lng, point.lat, seenAtMilliseconds,
  );
  return saved === 1;
}

export async function recordPing(riderId: string, ping: LocationPing): Promise<boolean> {
  const now = Date.now();
  // A phone clock running fast must not make later, correct pings look old.
  const seenAt = Math.min(ping.recorded_at ?? now, now);
  // A ping that is already silent-old must not bring an offline rider back.
  if (now - seenAt >= SILENT_AFTER_MILLISECONDS) return false;
  const saved = await saveRiderLocation(riderId, ping, seenAt);
  // Only a newer position is news to whoever is tracking this rider.
  if (saved) await publish(riderChannel(riderId));
  return saved;
}

// Riders with no ping for 60 seconds are offline. Returns how many were removed.
export async function removeSilentRiders(): Promise<number> {
  const cutoff = Date.now() - SILENT_AFTER_MILLISECONDS;
  // EVAL again: find and remove in one step.
  const removed = await getRedis().eval(
    REMOVE_SILENT, 2, RIDER_POSITIONS_KEY, RIDER_LAST_SEEN_KEY, cutoff,
  );
  return Number(removed);
}
