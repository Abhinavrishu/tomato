// The connection to Redis (Docker only, address from REDIS_URL).
// Used for rider locations now, and for the job queue and live events later.
import { Redis } from "ioredis";
import { getConfig } from "./config.ts";

let redis: Redis | null = null;

// One connection for the whole process. ioredis reconnects by itself if Redis restarts.
export function getRedis(): Redis {
  if (redis !== null) return redis;
  redis = new Redis(getConfig().REDIS_URL);
  // Without a listener ioredis prints "Unhandled error event" with no useful context.
  redis.on("error", (error) => console.error("Redis error:", error.message));
  return redis;
}
