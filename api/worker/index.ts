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
  const worker = new Worker<DispatchJob>(
    DISPATCH_QUEUE,
    async (job) => await dispatchOrder(job.data.orderId),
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
    console.error("Cleanup failed:", error);
  }
}

async function main(): Promise<void> {
  getConfig();
  const reply = await getRedis().ping();
  console.log(`Worker ready. Redis answered ${reply}`);
  startDispatcher();
  while (true) {
    await cleanUp();
    await sleep(CLEANUP_EVERY_MILLISECONDS);
  }
}

await main();
