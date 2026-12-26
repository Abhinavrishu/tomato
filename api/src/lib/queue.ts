// The BullMQ queue of orders that need a rider. BullMQ stores the queue in Redis.
// The API and the worker add jobs; only worker/index.ts takes them out.
import { Queue } from "bullmq";
import { getConfig } from "./config.ts";

export const DISPATCH_QUEUE = "dispatch";
export type DispatchJob = { orderId: string };

let queue: Queue<DispatchJob> | null = null;

function getQueue(): Queue<DispatchJob> {
  if (queue !== null) return queue;
  // No offline queue: if Redis is down, fail at once instead of making the request hang.
  queue = new Queue<DispatchJob>(DISPATCH_QUEUE, {
    connection: { url: getConfig().REDIS_URL, enableOfflineQueue: false },
  });
  queue.on("error", (error) => console.error("Queue error:", error.message));
  return queue;
}

// Call this only after the database change has been committed.
export async function queueDispatch(orderId: string): Promise<void> {
  try {
    // Redis: adds a job. jobId = order id, so an order waiting in the queue is not added twice.
    // Finished jobs are removed, so the same id can be used again later.
    await getQueue().add("dispatch", { orderId }, {
      jobId: orderId, removeOnComplete: true, removeOnFail: true,
    });
  } catch (error) {
    // The order is already saved. The worker's 5 second recovery will queue it again.
    console.error("Could not queue the order:", error);
  }
}

export async function closeQueue(): Promise<void> {
  if (queue === null) return;
  await queue.close();
  queue = null;
}
