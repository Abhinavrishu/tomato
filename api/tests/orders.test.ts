// Checks placing and reading orders, and the Idempotency-Key rules.
// Run with: npm test
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as readOrder } from "../src/app/api/orders/[id]/route.ts";
import { POST as placeOrder } from "../src/app/api/orders/route.ts";
import { getPool } from "../src/lib/db.ts";
import { getRedis } from "../src/lib/redis.ts";
import { jsonRequest, makeActors, newOrder, orderBody } from "./helpers.ts";

let actors: Awaited<ReturnType<typeof makeActors>>;

beforeAll(async () => {
  actors = await makeActors();
});

afterAll(async () => {
  await getPool().end();
  // QUIT tells Redis we are done, so the test process can exit.
  await getRedis().quit();
});

async function read(orderId: string, token: string): Promise<Response> {
  const request = new Request("http://test", { headers: { Authorization: `Bearer ${token}` } });
  return await readOrder(request, { params: Promise.resolve({ id: orderId }) });
}

async function countOrders(): Promise<number> {
  const result = await getPool().query<{ count: string }>(
    "SELECT count(*) FROM orders WHERE customer_id = $1",
    [actors.customer.id],
  );
  return Number(result.rows[0].count);
}

describe("POST /api/orders", () => {
  it("creates an order with the total added up by the server", async () => {
    const body = orderBody(actors.restaurant.id);

    const response = await placeOrder(jsonRequest(actors.customer.token, body, randomUUID()));

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ status: "PLACED", total: 25000 });
  });

  it("makes one order when the same key arrives 10 times at once", async () => {
    const before = await countOrders();
    const key = randomUUID();
    const body = orderBody(actors.restaurant.id);

    const requests = Array.from({ length: 10 }, () =>
      placeOrder(jsonRequest(actors.customer.token, body, key)),
    );
    const responses = await Promise.all(requests);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 200, 201]);
    expect(await countOrders()).toBe(before + 1);
  });

  it("answers 422 when a key is reused with a different body", async () => {
    const key = randomUUID();
    const body = orderBody(actors.restaurant.id);
    await placeOrder(jsonRequest(actors.customer.token, body, key));

    const changed = { ...body, drop: { lat: 13, lng: 77.6 } };
    const response = await placeOrder(jsonRequest(actors.customer.token, changed, key));

    expect(response.status).toBe(422);
  });

  it("needs an Idempotency-Key, and only a customer may order", async () => {
    const body = orderBody(actors.restaurant.id);

    const noKey = await placeOrder(jsonRequest(actors.customer.token, body));
    const rider = await placeOrder(jsonRequest(actors.rider.token, body, randomUUID()));

    expect(noKey.status).toBe(400);
    expect(rider.status).toBe(403);
  });
});

describe("GET /api/orders/:id", () => {
  it("shows the order to its owner and to nobody else", async () => {
    const order = await newOrder(actors.customer.token, actors.restaurant.id);

    expect((await read(order.id, actors.customer.token)).status).toBe(200);
    expect((await read(order.id, actors.otherCustomer.token)).status).toBe(403);
    expect((await read("not-an-id", actors.customer.token)).status).toBe(404);
  });
});
