// The background process. It runs on its own, outside Next.js, so it works between requests.
// It gives READY orders to riders, and every 5 seconds repairs anything left behind.
import { setTimeout as sleep } from "node:timers/promises";
import { Worker } from "bullmq";
import { getConfig } from "../src/lib/config.ts";
import { DISPATCH_QUEUE, type DispatchJob } from "../src/lib/queue.ts";
import { getRedis } from "../src/lib/redis.ts";
import { dispatchOrder } from "../src/modules/dispatch/dispatch-order.ts";
import { recoverDispatch } from "../src/modules/dispatch/recovery.ts";
import { removeSilentRiders } from "../src/modules/riders/location.ts";

const CLEANUP_EVERY_MILLISECONDS = 5_000;

function startDispatcher(): void {
  // Redis: the worker waits on the queue and runs this function for each job.
  const worker = new Worker<DispatchJob>(
    DISPATCH_QUEUE,
    async (job) => await dispatchOrder(job.data.orderId),
    // null: keep waiting through a Redis restart. BullMQ requires this for workers.
    { connection: { url: getConfig().REDIS_URL, maxRetriesPerRequest: null }, concurrency: 5 },
  );
  worker.on("failed", (job, error) => console.error("Dispatch failed:", job?.id, error.message));
  worker.on("error", (error) => console.error("Worker error:", error.message));
}

async function cleanUp(): Promise<void> {
  try {
    const removed = await removeSilentRiders();
    if (removed > 0) console.log(`Took ${removed} silent riders offline`);
    await recoverDispatch();
  } catch (error) {
    // One failed round (Redis restarting) must not stop the worker. The next one retries.
    console.error("Cleanup failed:", error);
  }
}

async function main(): Promise<void> {
  // Check all settings first, so a missing one stops the worker right at startup.
  getConfig();
  // PING: Redis answers PONG when it is reachable.
  const reply = await getRedis().ping();
  console.log(`Worker ready. Redis answered ${reply}`);
  startDispatcher();
  // A loop with a pause, not setInterval: a slow round can never overlap the next one.
  while (true) {
    await cleanUp();
    await sleep(CLEANUP_EVERY_MILLISECONDS);
  }
}

await main();
