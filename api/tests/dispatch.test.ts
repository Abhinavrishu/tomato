// Checks offers: who gets one, accepting, expiry, cancelling and slot counting.
// Run with: npm test
import { afterAll, describe, expect, it } from "vitest";
import { getPool } from "../src/lib/db.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { dispatchOrder } from "../src/modules/dispatch/dispatch-order.ts";
import { expireOverdueOffers, findWaitingOrders } from "../src/modules/dispatch/recovery.ts";
import {
  acceptAs, loadOf, makeArea, makeOverdue, move, moveRider, offersOf, readyOrder,
} from "./dispatch-helpers.ts";

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

describe("offers", () => {
  it("offers once, lets only that rider accept once, and frees the slot on delivery", async () => {
    const area = await makeArea(2);
    const orderId = await readyOrder(area);
    await dispatchOrder(orderId);
    await dispatchOrder(orderId);

    const [first, second] = area.riders;
    const offered = (await offersOf(first)).length === 1 ? first : second;
    const other = offered === first ? second : first;
    const offers = await offersOf(offered);
    expect(offers).toEqual([{ offer_id: expect.any(String), order_id: orderId }]);
    expect(await loadOf(offered)).toBe(1);
    expect(await loadOf(other)).toBe(0);

    expect(await acceptAs(other, offers[0].offer_id)).toBe(409);
    expect(await acceptAs(offered, offers[0].offer_id)).toBe(200);
    expect(await acceptAs(offered, offers[0].offer_id)).toBe(409);
    expect(await loadOf(offered)).toBe(1);

    expect(await move(orderId, offered, "PICKED_UP")).toBe(200);
    expect(await move(orderId, offered, "DELIVERED")).toBe(200);
    expect(await loadOf(offered)).toBe(0);
  });

  it("refuses an overdue offer, frees the slot once and asks a different rider", async () => {
    const area = await makeArea(2);
    const orderId = await readyOrder(area);
    await dispatchOrder(orderId);
    const [first, second] = area.riders;
    const offered = (await offersOf(first)).length === 1 ? first : second;
    const other = offered === first ? second : first;
    const [offer] = await offersOf(offered);
    await makeOverdue(orderId);

    expect(await acceptAs(offered, offer.offer_id)).toBe(409);
    await expireOverdueOffers();
    await expireOverdueOffers();
    expect(await loadOf(offered)).toBe(0);
    expect(await findWaitingOrders()).toContain(orderId);

    await dispatchOrder(orderId);
    expect(await offersOf(offered)).toEqual([]);
    expect(await offersOf(other)).toHaveLength(1);
  });

  it("releases the offer and the slot when the order is cancelled", async () => {
    const area = await makeArea(1);
    const orderId = await readyOrder(area);
    await dispatchOrder(orderId);
    const [offer] = await offersOf(area.riders[0]);

    expect(await move(orderId, area.restaurant, "CANCELLED")).toBe(200);

    expect(await loadOf(area.riders[0])).toBe(0);
    expect(await acceptAs(area.riders[0], offer.offer_id)).toBe(409);
  });

  it("skips a rider with no free slot", async () => {
    const area = await makeArea(1, 1);
    await dispatchOrder(await readyOrder(area));
    const waiting = await readyOrder(area);

    await dispatchOrder(waiting);

    expect(await offersOf(area.riders[0])).toHaveLength(1);
    expect(await loadOf(area.riders[0])).toBe(1);
  });

  it("widens the search to 8 km, then waits 15 seconds when nobody is there", async () => {
    const area = await makeArea(1);
    await moveRider(area.riders[0], area, 20);
    const orderId = await readyOrder(area);

    await dispatchOrder(orderId);
    expect(await offersOf(area.riders[0])).toEqual([]);
    expect(await findWaitingOrders()).not.toContain(orderId);

    const nearer = await makeArea(1);
    await moveRider(nearer.riders[0], area, 6);
    await dispatchOrder(orderId);
    expect(await offersOf(nearer.riders[0])).toHaveLength(1);
  });

  it("has an index that refuses a second live offer for one order", async () => {
    const area = await makeArea(2);
    const orderId = await readyOrder(area);
    await dispatchOrder(orderId);

    const second = getPool().query(
      "INSERT INTO offers (order_id, rider_id, expires_at) VALUES ($1, $2, now())",
      [orderId, area.riders[1].id],
    );

    await expect(second).rejects.toThrow("one_live_offer_per_order");
  });
});
