// Runs one whole delivery against a running API, to check a deployment.
// Run by you: node --env-file=.env api/scripts/smoke.ts https://your-domain
import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

const baseUrl = process.argv[2] ?? "https://localhost";

type Options = { token?: string; body?: unknown; headers?: Record<string, string> };

const actorSchema = z.object({ id: z.string(), token: z.string() });
const actorsSchema = z.object({
  riders: z.array(actorSchema),
  restaurants: z.array(actorSchema),
  customers: z.array(actorSchema),
});
const offersSchema = z.object({ offers: z.array(z.object({ offer_id: z.string() })) });
const orderSchema = z.object({ id: z.string(), total: z.number() });
const trackedSchema = z.object({ status: z.string(), track_token: z.string() });

async function call(path: string, options: Options = {}): Promise<unknown> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await fetch(baseUrl + path, {
    method: options.body === undefined ? "GET" : "POST",
    headers,
    // A string is sent as it is: the webhook signature covers those exact characters.
    body: typeof options.body === "string" ? options.body : JSON.stringify(options.body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${text}`);
  console.log(`ok ${response.status} ${path}`);
  return JSON.parse(text);
}

async function pay(orderId: string, amount: number): Promise<void> {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) throw new Error("Set WEBHOOK_SECRET to the value the server uses");
  const body = JSON.stringify({
    id: randomUUID(), type: "payment.succeeded", data: { order_id: orderId, amount },
  });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
  const headers = { "X-Signature": `t=${time},v1=${signature}` };
  await call("/api/payments/webhook", { body, headers });
}

// The stream never ends, so read only its first event.
async function checkTracking(orderId: string, trackToken: string): Promise<void> {
  const stop = new AbortController();
  const url = `${baseUrl}/api/orders/${orderId}/track?token=${trackToken}`;
  const response = await fetch(url, { signal: stop.signal });
  const chunk = await response.body?.getReader().read();
  const text = new TextDecoder().decode(chunk?.value);
  if (!text.startsWith("data: ")) throw new Error(`Tracking sent no event: ${response.status}`);
  console.log("ok tracking sends events");
  stop.abort();
}

async function waitForOffer(riderId: string, token: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const reply = offersSchema.parse(await call(`/api/riders/${riderId}/offers`, { token }));
    if (reply.offers.length > 0) return reply.offers[0].offer_id;
    await sleep(500);
  }
  throw new Error("No offer after 20 seconds. Is the worker running?");
}

async function main(): Promise<void> {
  // A random place, so riders left from earlier runs are not nearby.
  const near = { lat: 10 + Math.random() * 15, lng: 73 + Math.random() * 12 };
  const counts = { riders: 1, restaurants: 1, customers: 1, rider_capacity: 2 };
  const actors = actorsSchema.parse(await call("/api/eval/actors", { body: { ...counts, near } }));
  const [rider] = actors.riders;
  const [restaurant] = actors.restaurants;
  const [customer] = actors.customers;

  const order = orderSchema.parse(await call("/api/orders", {
    token: customer.token,
    headers: { "Idempotency-Key": randomUUID() },
    body: {
      restaurant_id: restaurant.id,
      items: [{ name: "Dosa", quantity: 1, price: 10000 }],
      drop: near,
    },
  }));
  await pay(order.id, order.total);
  const status = `/api/orders/${order.id}/status`;
  await call(status, { token: restaurant.token, body: { status: "READY" } });

  const offerId = await waitForOffer(rider.id, rider.token);
  await call(`/api/riders/${rider.id}/offers/${offerId}/accept`, { token: rider.token, body: {} });
  const read = `/api/orders/${order.id}`;
  const tracked = trackedSchema.parse(await call(read, { token: customer.token }));
  await checkTracking(order.id, tracked.track_token);
  await call(status, { token: rider.token, body: { status: "PICKED_UP" } });
  await call(status, { token: rider.token, body: { status: "DELIVERED" } });
  console.log("The whole delivery works.");
}

await main();
