// Checks the payment webhook: signature, age, amount, duplicates and payment after cancel.
// Run with: npm test
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as webhook } from "../src/app/api/payments/webhook/route.ts";
import { getConfig } from "../src/lib/config.ts";
import { getPool } from "../src/lib/db.ts";
import { getRedis } from "../src/lib/redis.ts";
import { findOrder } from "../src/modules/orders/store.ts";
import { makeActors, newOrder } from "./helpers.ts";

let actors: Awaited<ReturnType<typeof makeActors>>;

beforeAll(async () => {
  actors = await makeActors();
});

afterAll(async () => {
  await getPool().end();
  await getRedis().quit();
});

function paymentBody(orderId: string, amount: number, eventId: string = randomUUID()): string {
  const data = { order_id: orderId, amount };
  return JSON.stringify({ id: eventId, type: "payment.succeeded", data });
}

// Signs the body the way the payment provider does.
async function send(body: string, secret = getConfig().WEBHOOK_SECRET, ageSeconds = 0) {
  const timestamp = Math.floor(Date.now() / 1000) - ageSeconds;
  const hmac = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  const headers = { "X-Signature": `t=${timestamp},v1=${hmac}` };
  return await webhook(new Request("http://test", { method: "POST", headers, body }));
}

function placed() {
  return newOrder(actors.customer.token, actors.restaurant.id);
}

describe("POST /api/payments/webhook", () => {
  it("marks the order paid and accepted, and ignores a repeat", async () => {
    const order = await placed();
    const body = paymentBody(order.id, order.total);

    const first = await send(body);
    const second = await send(body);

    expect(await first.json()).toEqual({ received: true, duplicate: false });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ received: true, duplicate: true });
    const saved = await findOrder(getPool(), order.id);
    expect(saved).toMatchObject({ status: "ACCEPTED", payment_status: "PAID" });
  });

  it("rejects a wrong secret and an old timestamp with 401", async () => {
    const order = await placed();
    const body = paymentBody(order.id, order.total);

    expect((await send(body, "not-the-real-secret")).status).toBe(401);
    expect((await send(body, getConfig().WEBHOOK_SECRET, 600)).status).toBe(401);
  });

  it("rejects a wrong amount and does not remember that event", async () => {
    const order = await placed();
    const eventId = randomUUID();

    expect((await send(paymentBody(order.id, order.total - 1, eventId))).status).toBe(422);
    const retry = await send(paymentBody(order.id, order.total, eventId));
    expect(await retry.json()).toEqual({ received: true, duplicate: false });
  });

  it("records a payment for a cancelled order as REFUND_DUE", async () => {
    const order = await placed();
    await getPool().query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [order.id]);

    await send(paymentBody(order.id, order.total));

    const saved = await findOrder(getPool(), order.id);
    expect(saved).toMatchObject({ status: "CANCELLED", payment_status: "REFUND_DUE" });
  });
});
