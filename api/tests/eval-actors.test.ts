// Calls POST /api/eval/actors against the real Postgres and Redis from docker compose.
// Run with: npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "../src/app/api/eval/actors/route.ts";
import { getPool } from "../src/lib/db.ts";
import { getRedis } from "../src/lib/redis.ts";
import { evalActorsResponseSchema } from "../src/modules/auth/schemas.ts";
import type { EvalActorsResponse } from "../src/modules/auth/schemas.ts";
import { verifyToken } from "../src/modules/auth/tokens.ts";
import { RIDER_LAST_SEEN_KEY, RIDER_POSITIONS_KEY } from "../src/modules/riders/location.ts";

const near = { lat: 12.9716, lng: 77.5946 };
const body = { riders: 2, restaurants: 1, customers: 1, near, rider_capacity: 2 };
let status = 0;
let actors: EvalActorsResponse;

async function callEval(payload: unknown): Promise<Response> {
  const init = { method: "POST", body: JSON.stringify(payload) };
  return await POST(new Request("http://test/api/eval/actors", init));
}

beforeAll(async () => {
  process.env.ENABLE_EVAL = "true";
  const response = await callEval(body);
  status = response.status;
  actors = evalActorsResponseSchema.parse(await response.json());
});

afterAll(async () => {
  await getPool().end();
  // QUIT tells Redis we are done, so the test process can exit.
  await getRedis().quit();
});

describe("POST /api/eval/actors", () => {
  it("creates the numbers asked for, with tokens that work", async () => {
    expect(status).toBe(201);
    expect(actors.riders).toHaveLength(2);
    expect(actors.restaurants).toHaveLength(1);
    expect(actors.customers).toHaveLength(1);
    expect(actors.riders[0].capacity).toBe(2);
    const rider = actors.riders[0];
    expect(await verifyToken(rider.token)).toEqual({ id: rider.id, role: "rider" });
  });

  it("puts the riders online in Redis, within 1 km of the point", async () => {
    // GEOSEARCH lists members within a radius. A little over 1 km allows for rounding.
    const nearby = await getRedis().geosearch(
      RIDER_POSITIONS_KEY, "FROMLONLAT", near.lng, near.lat, "BYRADIUS", 1.05, "km",
    );
    for (const rider of actors.riders) {
      expect(nearby).toContain(rider.id);
      // ZSCORE returns the last-seen time we stored for this rider.
      const lastSeen = Number(await getRedis().zscore(RIDER_LAST_SEEN_KEY, rider.id));
      expect(Date.now() - lastSeen).toBeLessThan(10_000);
    }
  });

  it("saves the riders in Postgres with nothing loaded", async () => {
    const riderIds = actors.riders.map((rider) => rider.id);
    const result = await getPool().query(
      "SELECT capacity, load FROM riders WHERE id = ANY($1)",
      [riderIds],
    );
    expect(result.rows).toEqual([{ capacity: 2, load: 0 }, { capacity: 2, load: 0 }]);
  });

  it("answers 400 with our error shape for a bad body", async () => {
    const response = await callEval({ ...body, riders: -1 });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("answers 404 when ENABLE_EVAL is not true", async () => {
    process.env.ENABLE_EVAL = "false";

    const response = await callEval(body);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    process.env.ENABLE_EVAL = "true";
  });
});
