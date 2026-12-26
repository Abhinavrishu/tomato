// A busy evening: 200 orders and 100 moving riders, all through the public API.
// Run by you: node --env-file=.env api/scripts/simulate.ts https://your-domain
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { baseUrl, call, countProblem, problems, type Point } from "./sim/client.ts";
import { placeOrder } from "./sim/orders.ts";
import { runRider, type Rider, type World } from "./sim/riders.ts";

const RIDERS = 100;
const RESTAURANTS = 20;
const ORDERS = 200;
const ORDERS_AT_ONCE = 10;
const CAPACITY = 2;
const GIVE_UP_AFTER_MILLISECONDS = 10 * 60_000;

const actorSchema = z.object({ id: z.string(), token: z.string() });
const actorsSchema = z.object({
  riders: z.array(actorSchema),
  restaurants: z.array(actorSchema),
  customers: z.array(actorSchema),
});
type Actors = z.infer<typeof actorsSchema>;

// A point up to about 1.5 km from the centre.
function nearby(center: Point): Point {
  const spread = () => (Math.random() - 0.5) * 0.027;
  return { lat: center.lat + spread(), lng: center.lng + spread() };
}

async function createActors(center: Point): Promise<Actors> {
  const body = {
    riders: RIDERS, restaurants: RESTAURANTS, customers: ORDERS,
    near: center, rider_capacity: CAPACITY,
  };
  const reply = await call("/api/eval/actors", { body });
  if (reply.status !== 201) throw new Error(`Actors failed (${reply.status}). Is ENABLE_EVAL=true?`);
  return actorsSchema.parse(reply.data);
}

async function placeAll(actors: Actors, world: World, secret: string): Promise<void> {
  for (let start = 0; start < ORDERS; start += ORDERS_AT_ONCE) {
    const batch = actors.customers.slice(start, start + ORDERS_AT_ONCE);
    const placed = batch.map(async (customer, index) => {
      const number = start + index;
      const restaurant = actors.restaurants[number % RESTAURANTS];
      try {
        // Every tenth order is sent twice, to prove the Idempotency-Key works.
        const order = await placeOrder(
          customer, restaurant, nearby(world.pickup), secret, number % 10 === 0,
        );
        world.orders.set(order.id, order);
      } catch {
        countProblem("order failed");
      }
    });
    await Promise.all(placed);
  }
  console.log(`Placed and paid ${world.orders.size} orders`);
}

async function waitForDeliveries(world: World, riders: Rider[], started: number): Promise<void> {
  while (world.delivered.size < world.orders.size) {
    if (Date.now() - started > GIVE_UP_AFTER_MILLISECONDS) return;
    await sleep(5000);
    const busy = riders.filter((rider) => rider.jobs.length > 0).length;
    console.log(`delivered ${world.delivered.size}/${world.orders.size}, busy riders ${busy}`);
  }
}

function report(world: World, riders: Rider[], started: number): void {
  const mostJobs = Math.max(...riders.map((rider) => rider.mostJobs));
  console.log("\n--- result ---");
  console.log(`delivered: ${world.delivered.size} of ${ORDERS}`);
  console.log(`most orders held by one rider: ${mostJobs} (capacity ${CAPACITY})`);
  console.log(`seconds: ${Math.round((Date.now() - started) / 1000)}`);
  console.log("problems:", problems.size === 0 ? "none" : Object.fromEntries(problems));
  const passed = world.delivered.size === ORDERS && mostJobs <= CAPACITY;
  console.log(passed ? "PASSED" : "FAILED");
  process.exitCode = passed ? 0 : 1;
}

async function main(): Promise<void> {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) throw new Error("Set WEBHOOK_SECRET to the value the server uses");
  const started = Date.now();
  // A random area, so riders left over from earlier runs are not nearby.
  const center = { lat: 10 + Math.random() * 15, lng: 73 + Math.random() * 12 };
  console.log(`Simulating against ${baseUrl}`);
  const actors = await createActors(center);
  const riders: Rider[] = actors.riders.map((rider) => ({
    ...rider, position: nearby(center), jobs: [], mostJobs: 0,
  }));
  const world: World = { pickup: center, orders: new Map(), delivered: new Set(), finished: false };

  const riding = riders.map((rider) => runRider(rider, world));
  await placeAll(actors, world, secret);
  await waitForDeliveries(world, riders, started);
  world.finished = true;
  await Promise.all(riding);
  report(world, riders, started);
}

await main();
