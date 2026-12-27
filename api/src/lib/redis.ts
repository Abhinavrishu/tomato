import { Redis } from "ioredis";
import { getConfig } from "./config.ts";

let redis: Redis | null = null;

export function getRedis(): Redis {
  if (redis !== null) return redis;
  redis = new Redis(getConfig().REDIS_URL);
  redis.on("error", (error) => console.error("Redis error:", error.message));
  return redis;
}
