// Checks that a restaurant sees its own orders and nobody else's.
// Run with: npm test
import { afterAll, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/restaurants/[id]/orders/route.ts";
import { getPool } from "../src/lib/db.ts";
import { closeQueue } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { makeActors, newOrder } from "./helpers.ts";

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
  await closeQueue();
});

async function list(restaurantId: string, token: string): Promise<Response> {
  const request = new Request("http://test", { headers: { Authorization: `Bearer ${token}` } });
  return await GET(request, { params: Promise.resolve({ id: restaurantId }) });
}

describe("GET /api/restaurants/:id/orders", () => {
  it("lists this restaurant's orders and refuses everyone else", async () => {
    const mine = await makeActors();
    const other = await makeActors();
    const order = await newOrder(mine.customer.token, mine.restaurant.id);

    const response = await list(mine.restaurant.id, mine.restaurant.token);

    expect(await response.json()).toMatchObject({ orders: [{ id: order.id }] });
    expect((await list(mine.restaurant.id, other.restaurant.token)).status).toBe(403);
    expect((await list(mine.restaurant.id, mine.customer.token)).status).toBe(403);
  });
});
