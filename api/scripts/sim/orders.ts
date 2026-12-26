// The customers and restaurants: place an order, pay it, mark the food ready.
// Used by simulate.ts.
import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import { call, countProblem, type Actor, type Point } from "./client.ts";

const orderSchema = z.object({ id: z.string(), total: z.number() });

export type SimOrder = { id: string; drop: Point };

async function pay(orderId: string, amount: number, secret: string): Promise<void> {
  const body = JSON.stringify({
    id: randomUUID(), type: "payment.succeeded", data: { order_id: orderId, amount },
  });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
  const headers = { "X-Signature": `t=${time},v1=${signature}` };
  const reply = await call("/api/payments/webhook", { body, headers });
  if (reply.status !== 200) countProblem(`webhook ${reply.status}`);
}

export async function placeOrder(
  customer: Actor, restaurant: Actor, drop: Point, secret: string, sendTwice: boolean,
): Promise<SimOrder> {
  const request = {
    token: customer.token,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      restaurant_id: restaurant.id,
      items: [{ name: "Dosa", quantity: 1, price: 10000 }],
      drop,
    },
  };
  const order = orderSchema.parse((await call("/api/orders", request)).data);
  if (sendTwice) {
    // The same key and body again must give back the same order, not a second one.
    const again = orderSchema.parse((await call("/api/orders", request)).data);
    if (again.id !== order.id) countProblem("duplicate order");
  }
  await pay(order.id, order.total, secret);
  const ready = await call(`/api/orders/${order.id}/status`, {
    token: restaurant.token, body: { status: "READY" },
  });
  if (ready.status !== 200) countProblem(`ready ${ready.status}`);
  return { id: order.id, drop };
}
