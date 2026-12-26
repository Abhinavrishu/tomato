// Checks live tracking: the token, the first snapshot, pushed changes, cleanup and ETA.
// Run with: npm test
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, it } from "vitest";
import { GET as readOrder } from "../src/app/api/orders/[id]/route.ts";
import { GET as track } from "../src/app/api/orders/[id]/track/route.ts";
import { getPool } from "../src/lib/db.ts";
import { closeEvents, listenerCount, orderChannel, riderChannel } from "../src/lib/events.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { dispatchOrder } from "../src/modules/dispatch/dispatch-order.ts";
import { recordPing } from "../src/modules/riders/location.ts";
import { distanceKm, etaSeconds } from "../src/modules/tracking/eta.ts";
import { snapshotSchema, trackedOrderSchema, type Snapshot } from "../src/modules/tracking/schemas.ts";
import { acceptAs, makeArea, move, offersOf, readyOrder } from "./dispatch-helpers.ts";
import { newOrder } from "./helpers.ts";

afterAll(async () => {
  await closeEvents();
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

async function trackTokenFor(orderId: string, token: string): Promise<string> {
  const request = new Request("http://test", { headers: { Authorization: `Bearer ${token}` } });
  const response = await readOrder(request, { params: Promise.resolve({ id: orderId }) });
  return trackedOrderSchema.parse(await response.json()).track_token;
}

async function openTracking(orderId: string, query: string, signal?: AbortSignal) {
  const request = new Request(`http://test/track${query}`, { signal });
  return await track(request, { params: Promise.resolve({ id: orderId }) });
}

// Reads events until one passes the test. The test timeout catches one that never comes.
async function nextSnapshot(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  isWanted: (snapshot: Snapshot) => boolean,
): Promise<Snapshot> {
  while (true) {
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    if (!text.startsWith("data: ")) continue;
    const snapshot = snapshotSchema.parse(JSON.parse(text.slice(6)));
    if (isWanted(snapshot)) return snapshot;
  }
}

describe("GET /api/orders/:id/track", () => {
  it("accepts only the tracking token of this order", async () => {
    const area = await makeArea(1);
    const first = await newOrder(area.customer.token, area.restaurant.id);
    const second = await newOrder(area.customer.token, area.restaurant.id);
    const token = await trackTokenFor(first.id, area.customer.token);

    expect((await openTracking(first.id, "")).status).toBe(401);
    expect((await openTracking(second.id, `?token=${token}`)).status).toBe(401);
    expect((await openTracking(first.id, `?token=${area.customer.token}`)).status).toBe(401);
    // And the tracking token is not a login.
    await expect(trackTokenFor(first.id, token)).rejects.toThrow();
  });

  it("sends a snapshot, then pushes status changes and rider movement", async () => {
    const area = await makeArea(1);
    const rider = area.riders[0];
    const orderId = await readyOrder(area);
    const token = await trackTokenFor(orderId, area.customer.token);
    const response = await openTracking(orderId, `?token=${token}`);
    const reader = response.body!.getReader();

    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const first = await nextSnapshot(reader, () => true);
    expect(first).toMatchObject({ status: "READY", rider_id: null, rider_location: null });

    await dispatchOrder(orderId);
    const [offer] = await offersOf(rider);
    await acceptAs(rider, offer.offer_id);
    await nextSnapshot(reader, (snapshot) => snapshot.rider_id === rider.id);

    await recordPing(rider.id, { lat: area.near.lat + 0.01, lng: area.near.lng });
    const moved = await nextSnapshot(
      reader,
      (snapshot) => Math.abs((snapshot.rider_location?.lat ?? 0) - area.near.lat - 0.01) < 0.0001,
    );
    expect(moved.eta_seconds).toBeGreaterThan(0);

    await move(orderId, rider, "PICKED_UP");
    await move(orderId, rider, "DELIVERED");
    const done = await nextSnapshot(reader, (snapshot) => snapshot.status === "DELIVERED");
    expect(done).toMatchObject({ rider_location: null, eta_seconds: null });
    await reader.cancel();
    expect(listenerCount(riderChannel(rider.id))).toBe(0);
  });

  it("stops listening when the browser disconnects", async () => {
    const area = await makeArea(1);
    const { id } = await newOrder(area.customer.token, area.restaurant.id);
    const token = await trackTokenFor(id, area.customer.token);
    const browser = new AbortController();
    const response = await openTracking(id, `?token=${token}`, browser.signal);
    await nextSnapshot(response.body!.getReader(), () => true);
    expect(listenerCount(orderChannel(id))).toBe(1);

    browser.abort();
    await sleep(50);

    expect(listenerCount(orderChannel(id))).toBe(0);
  });
});

describe("ETA", () => {
  const restaurant = { lat: 0, lng: 0 };
  // 0.09 degrees of latitude is about 10 km.
  const drop = { lat: 0.09, lng: 0 };
  const base = { restaurant, drop, rider: null, acceptedAt: null };

  it("is distance x 1.4 at 20 km/h, plus preparation left", () => {
    const travel = (distanceKm(restaurant, drop) * 1.4 * 3600) / 20;

    expect(distanceKm(restaurant, drop)).toBeCloseTo(10, 0);
    expect(etaSeconds({ ...base, status: "READY" })).toBe(Math.round(travel));
    expect(etaSeconds({ ...base, status: "PLACED" })).toBe(Math.round(travel + 900));
    const fiveMinutesAgo = new Date(Date.now() - 300_000);
    const cooking = etaSeconds({ ...base, status: "ACCEPTED", acceptedAt: fiveMinutesAgo });
    expect(cooking).toBeCloseTo(travel + 600, -1);
  });
});
