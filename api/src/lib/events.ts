// Live "something changed" messages over Redis publish/subscribe.
// Modules publish after saving; the tracking stream subscribes. Nothing is stored.
import type { Redis } from "ioredis";
import { getRedis } from "./redis.ts";

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();
let subscriber: Redis | null = null;

export function orderChannel(orderId: string): string {
  return `events:order:${orderId}`;
}

export function riderChannel(riderId: string): string {
  return `events:rider:${riderId}`;
}

// A connection that listens is kept apart from the one that runs normal commands.
// One is enough for the whole process, however many customers are watching.
function getSubscriber(): Redis {
  if (subscriber !== null) return subscriber;
  subscriber = getRedis().duplicate();
  subscriber.on("error", (error) => console.error("Redis subscriber error:", error.message));
  subscriber.on("message", (channel: string) => {
    for (const listener of listeners.get(channel) ?? []) listener();
  });
  return subscriber;
}

// Returns the function that stops listening.
export async function subscribe(channel: string, listener: Listener): Promise<() => Promise<void>> {
  const set = listeners.get(channel) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(channel, set);
  // SUBSCRIBE: once this resolves, Redis sends us every later message on the channel.
  await getSubscriber().subscribe(channel);

  return async () => {
    set.delete(listener);
    if (set.size > 0 || listeners.get(channel) !== set) return;
    listeners.delete(channel);
    // UNSUBSCRIBE: nobody here is watching this channel any more.
    await getSubscriber().unsubscribe(channel);
  };
}

export async function publish(channel: string): Promise<void> {
  try {
    // PUBLISH: sent to whoever listens right now. No message body: listeners re-read.
    await getRedis().publish(channel, "changed");
  } catch (error) {
    // The change is already saved; a lost message is repaired by the next heartbeat.
    console.error("Could not publish:", error);
  }
}

export function listenerCount(channel: string): number {
  return listeners.get(channel)?.size ?? 0;
}

export async function closeEvents(): Promise<void> {
  if (subscriber === null) return;
  await subscriber.quit();
  subscriber = null;
}
