// Fires many requests at the same moment at real Postgres and Redis.
// Run with: npm test
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, it } from "vitest";
import { getPool } from "../src/lib/db.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { dispatchOrder } from "../src/modules/dispatch/dispatch-order.ts";
import { expireOverdueOffers } from "../src/modules/dispatch/recovery.ts";
import { acceptAs, loadOf, makeArea, offersOf, readyOrder } from "./dispatch-helpers.ts";

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

type OrderState = { rider_id: string | null; offer_status: string };

// Reads the order and its only offer together.
async function stateOf(orderId: string): Promise<OrderState> {
  const result = await getPool().query<OrderState>(
    `SELECT orders.rider_id, offers.status AS offer_status
     FROM orders JOIN offers ON offers.order_id = orders.id
     WHERE orders.id = $1`,
    [orderId],
  );
  expect(result.rows).toHaveLength(1);
  return result.rows[0];
}

async function countLiveOffers(riderId: string): Promise<number> {
  const result = await getPool().query<{ live: number }>(
    `SELECT count(*)::int AS live FROM offers
     WHERE rider_id = $1 AND status IN ('PENDING', 'ACCEPTED')`,
    [riderId],
  );
  return result.rows[0].live;
}

describe("races", () => {
  it("50 accepts of one offer: one wins and the slot is counted once", async () => {
    const area = await makeArea(1);
    const rider = area.riders[0];
    const orderId = await readyOrder(area);
    await dispatchOrder(orderId);
    const [offer] = await offersOf(rider);

    const attempts = Array.from({ length: 50 }, () => acceptAs(rider, offer.offer_id));
    const statuses = await Promise.all(attempts);

    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(49);
    expect(await stateOf(orderId)).toEqual({ rider_id: rider.id, offer_status: "ACCEPTED" });
    expect(await loadOf(rider)).toBe(1);
  });

  it("20 READY orders and one rider of capacity 2: never more than 2", async () => {
    const area = await makeArea(1, 2);
    const rider = area.riders[0];
    const orderIds: string[] = [];
    for (let number = 0; number < 20; number++) {
      orderIds.push(await readyOrder(area));
    }

    await Promise.all(orderIds.map((orderId) => dispatchOrder(orderId)));

    expect(await loadOf(rider)).toBe(2);
    expect(await countLiveOffers(rider.id)).toBe(2);
    expect(await offersOf(rider)).toHaveLength(2);
  }, 20_000);

  it("accept at the moment of expiry: accepted or expired, never both", async () => {
    const outcomes: number[] = [];
    // The offer lives 100ms. Each round sends the accept 10ms later than the last one.
    for (let round = 0; round < 20; round++) {
      const area = await makeArea(1);
      const rider = area.riders[0];
      const orderId = await readyOrder(area);
      await dispatchOrder(orderId);
      const [offer] = await offersOf(rider);
      await getPool().query(
        "UPDATE offers SET expires_at = now() + interval '100 milliseconds' WHERE order_id = $1",
        [orderId],
      );

      await sleep(round * 10);
      const [status] = await Promise.all([acceptAs(rider, offer.offer_id), expireOverdueOffers()]);
      // The first run may have been too early to see it, so run once more after the deadline.
      await sleep(120);
      await expireOverdueOffers();

      const accepted = status === 200;
      expect([200, 409]).toContain(status);
      expect(await stateOf(orderId)).toEqual({
        rider_id: accepted ? rider.id : null,
        offer_status: accepted ? "ACCEPTED" : "EXPIRED",
      });
      expect(await loadOf(rider)).toBe(accepted ? 1 : 0);
      // From round 11 the accept is sent after the deadline, so it must be refused.
      if (round >= 11) expect(status).toBe(409);
      outcomes.push(status);
    }
    // Without both results the rounds never straddled the deadline, and prove nothing.
    expect(outcomes).toContain(200);
    expect(outcomes).toContain(409);
  }, 30_000);
});
