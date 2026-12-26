// One simulated rider: reports a moving position, accepts offers, picks up and delivers.
// Used by simulate.ts.
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { call, countProblem, type Actor, type Point } from "./client.ts";
import type { SimOrder } from "./orders.ts";

const TICK_MILLISECONDS = 2000;
// About 250 metres each tick: far faster than real, so a run takes minutes.
const STEP_DEGREES = 0.00225;

const offersSchema = z.object({
  offers: z.array(z.object({ offer_id: z.string(), order_id: z.string() })),
});

export type Job = { orderId: string; pickedUp: boolean };
export type Rider = Actor & { position: Point; jobs: Job[]; mostJobs: number };

export type World = {
  // Restaurants are within 1 km of this point; the API does not tell us exactly where.
  pickup: Point;
  orders: Map<string, SimOrder>;
  delivered: Set<string>;
  finished: boolean;
};

// Moves one step towards the target. Returns true on arrival.
function moveTowards(rider: Rider, target: Point): boolean {
  const lat = target.lat - rider.position.lat;
  const lng = target.lng - rider.position.lng;
  const distance = Math.hypot(lat, lng);
  const share = distance <= STEP_DEGREES ? 1 : STEP_DEGREES / distance;
  rider.position = {
    lat: rider.position.lat + lat * share,
    lng: rider.position.lng + lng * share,
  };
  return share === 1;
}

async function acceptOffers(rider: Rider): Promise<void> {
  const reply = await call(`/api/riders/${rider.id}/offers`, { token: rider.token });
  if (reply.status !== 200) return countProblem(`offers ${reply.status}`);
  for (const offer of offersSchema.parse(reply.data).offers) {
    const path = `/api/riders/${rider.id}/offers/${offer.offer_id}/accept`;
    const accepted = await call(path, { token: rider.token, body: {} });
    if (accepted.status !== 200) {
      countProblem(`accept ${accepted.status}`);
      continue;
    }
    rider.jobs.push({ orderId: offer.order_id, pickedUp: false });
    rider.mostJobs = Math.max(rider.mostJobs, rider.jobs.length);
  }
}

async function setStatus(rider: Rider, orderId: string, status: string): Promise<boolean> {
  const path = `/api/orders/${orderId}/status`;
  const reply = await call(path, { token: rider.token, body: { status } });
  if (reply.status !== 200) countProblem(`${status} ${reply.status}`);
  return reply.status === 200;
}

async function workOnJob(rider: Rider, world: World): Promise<void> {
  const job = rider.jobs[0];
  if (job === undefined) return;
  const order = world.orders.get(job.orderId);
  // An order not from this run: we do not know where it goes.
  if (order === undefined) return;
  if (!moveTowards(rider, job.pickedUp ? order.drop : world.pickup)) return;

  if (!job.pickedUp) {
    job.pickedUp = await setStatus(rider, job.orderId, "PICKED_UP");
  } else if (await setStatus(rider, job.orderId, "DELIVERED")) {
    world.delivered.add(job.orderId);
    rider.jobs.shift();
  }
}

export async function runRider(rider: Rider, world: World): Promise<void> {
  // Riders do not all report at the same instant.
  await sleep(Math.random() * TICK_MILLISECONDS);
  while (!world.finished) {
    try {
      await workOnJob(rider, world);
      const path = `/api/riders/${rider.id}/location`;
      const ping = await call(path, { token: rider.token, body: rider.position });
      if (ping.status !== 200) countProblem(`ping ${ping.status}`);
      await acceptOffers(rider);
    } catch (error) {
      countProblem(`network: ${error instanceof Error ? error.message : "unknown"}`);
    }
    await sleep(TICK_MILLISECONDS);
  }
}
