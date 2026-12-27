import { Queue } from "bullmq";
import { getConfig } from "./config.ts";

export const DISPATCH_QUEUE = "dispatch";
export type DispatchJob = { orderId: string };

let queue: Queue<DispatchJob> | null = null;

function getQueue(): Queue<DispatchJob> {
  if (queue !== null) return queue;
  queue = new Queue<DispatchJob>(DISPATCH_QUEUE, {
    connection: { url: getConfig().REDIS_URL, enableOfflineQueue: false },
  });
  queue.on("error", (error) => console.error("Queue error:", error.message));
  return queue;
}

export async function queueDispatch(orderId: string): Promise<void> {
  try {
    await getQueue().add("dispatch", { orderId }, {
      jobId: orderId, removeOnComplete: true, removeOnFail: true,
    });
  } catch (error) {
    console.error("Could not queue the order:", error);
  }
}

export async function closeQueue(): Promise<void> {
  if (queue === null) return;
  await queue.close();
  queue = null;
}
