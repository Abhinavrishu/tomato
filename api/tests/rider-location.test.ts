// Checks location pings: who may send them, old pings, and riders going offline.
// Run with: npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as sendLocation } from "../src/app/api/riders/[id]/location/route.ts";
import { getPool } from "../src/lib/db.ts";
import { getRedis } from "../src/lib/redis.ts";
import {
  removeSilentRiders, RIDER_LAST_SEEN_KEY, RIDER_POSITIONS_KEY, saveRiderLocation,
} from "../src/modules/riders/location.ts";
import { jsonRequest, makeActors } from "./helpers.ts";

let actors: Awaited<ReturnType<typeof makeActors>>;

beforeAll(async () => {
  actors = await makeActors();
});

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
});

async function ping(token: string, body: unknown, riderId = actors.rider.id): Promise<Response> {
  const context = { params: Promise.resolve({ id: riderId }) };
  return await sendLocation(jsonRequest(token, body), context);
}

// GEOPOS returns [longitude, latitude] for a member, as text or numbers.
async function storedLatitude(): Promise<number> {
  const [position] = await getRedis().geopos(RIDER_POSITIONS_KEY, actors.rider.id);
  return Number(position?.[1]);
}

describe("POST /api/riders/:id/location", () => {
  it("stores a new position", async () => {
    const response = await ping(actors.rider.token, { lat: 13.01, lng: 77.6 });

    expect(await response.json()).toEqual({ accepted: true });
    expect(await storedLatitude()).toBeCloseTo(13.01, 3);
  });

  it("ignores a ping older than the stored one", async () => {
    await ping(actors.rider.token, { lat: 13.02, lng: 77.6 });
    const older = { lat: 14, lng: 77.6, recorded_at: Date.now() - 10_000 };

    const response = await ping(actors.rider.token, older);

    expect(await response.json()).toEqual({ accepted: false });
    expect(await storedLatitude()).toBeCloseTo(13.02, 3);
  });

  it("does not let a future timestamp block later pings", async () => {
    await ping(actors.rider.token, { lat: 13.03, lng: 77.6, recorded_at: Date.now() + 3_600_000 });
    // Waits so the next ping has a later millisecond.
    await new Promise((resolve) => setTimeout(resolve, 5));

    const response = await ping(actors.rider.token, { lat: 13.04, lng: 77.6 });

    expect(await response.json()).toEqual({ accepted: true });
  });

  it("refuses another rider's id, a customer, and a bad position", async () => {
    const body = { lat: 13, lng: 77.6 };

    expect((await ping(actors.rider.token, body, actors.customer.id)).status).toBe(403);
    expect((await ping(actors.customer.token, body)).status).toBe(403);
    expect((await ping(actors.rider.token, { lat: 99, lng: 77.6 })).status).toBe(400);
  });
});

describe("going offline", () => {
  it("removes a rider silent for over 60 seconds and keeps a fresh one", async () => {
    const silentId = "22222222-2222-4222-8222-222222222222";
    await saveRiderLocation(silentId, { lat: 13, lng: 77.6 }, Date.now() - 61_000);
    await ping(actors.rider.token, { lat: 13.05, lng: 77.6 });

    await removeSilentRiders();

    expect(await getRedis().zscore(RIDER_LAST_SEEN_KEY, silentId)).toBeNull();
    expect((await getRedis().geopos(RIDER_POSITIONS_KEY, silentId))[0]).toBeNull();
    expect(await getRedis().zscore(RIDER_LAST_SEEN_KEY, actors.rider.id)).not.toBeNull();
  });
});
