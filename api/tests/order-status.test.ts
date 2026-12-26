// Checks the status moves: order of steps, who may do them, and freeing the rider's slot.
// Run with: npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as postStatus } from "../src/app/api/orders/[id]/status/route.ts";
import { getPool } from "../src/lib/db.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { jsonRequest, makeActors, newOrder } from "./helpers.ts";

let actors: Awaited<ReturnType<typeof makeActors>>;

beforeAll(async () => {
  actors = await makeActors();
});

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

async function move(orderId: string, token: string, status: string): Promise<number> {
  const context = { params: Promise.resolve({ id: orderId }) };
  const response = await postStatus(jsonRequest(token, { status }), context);
  return response.status;
}

// Does by hand what accepting an offer will do in Phase 4.
async function assignRider(orderId: string): Promise<void> {
  await getPool().query(
    `INSERT INTO offers (order_id, rider_id, status, expires_at)
     VALUES ($1, $2, 'ACCEPTED', now())`,
    [orderId, actors.rider.id],
  );
  await getPool().query("UPDATE orders SET rider_id = $2 WHERE id = $1", [orderId, actors.rider.id]);
  await getPool().query("UPDATE riders SET load = load + 1 WHERE id = $1", [actors.rider.id]);
}

async function riderLoad(): Promise<number> {
  const result = await getPool().query<{ load: number }>(
    "SELECT load FROM riders WHERE id = $1",
    [actors.rider.id],
  );
  return result.rows[0].load;
}

describe("POST /api/orders/:id/status", () => {
  it("goes from PLACED to DELIVERED and frees the slot exactly once", async () => {
    const { id } = await newOrder(actors.customer.token, actors.restaurant.id);

    expect(await move(id, actors.restaurant.token, "ACCEPTED")).toBe(200);
    expect(await move(id, actors.restaurant.token, "READY")).toBe(200);
    await assignRider(id);
    expect(await move(id, actors.rider.token, "PICKED_UP")).toBe(200);
    expect(await move(id, actors.rider.token, "DELIVERED")).toBe(200);
    expect(await move(id, actors.rider.token, "DELIVERED")).toBe(200);
    expect(await riderLoad()).toBe(0);
  });

  it("answers 409 for a skipped step, 403 for the wrong role or owner", async () => {
    const { id } = await newOrder(actors.customer.token, actors.restaurant.id);

    expect(await move(id, actors.restaurant.token, "READY")).toBe(409);
    expect(await move(id, actors.customer.token, "ACCEPTED")).toBe(403);
    expect(await move(id, actors.otherCustomer.token, "CANCELLED")).toBe(403);
  });

  it("stops the customer cancelling once READY, but lets the restaurant", async () => {
    const { id } = await newOrder(actors.customer.token, actors.restaurant.id);
    await move(id, actors.restaurant.token, "ACCEPTED");
    await move(id, actors.restaurant.token, "READY");

    expect(await move(id, actors.customer.token, "CANCELLED")).toBe(409);
    expect(await move(id, actors.restaurant.token, "CANCELLED")).toBe(200);
  });
});
