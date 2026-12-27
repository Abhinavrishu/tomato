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

function getSubscriber(): Redis {
  if (subscriber !== null) return subscriber;
  subscriber = getRedis().duplicate();
  subscriber.on("error", (error) => console.error("Redis subscriber error:", error.message));
  subscriber.on("message", (channel: string) => {
    for (const listener of listeners.get(channel) ?? []) listener();
  });
  return subscriber;
}

export async function subscribe(channel: string, listener: Listener): Promise<() => Promise<void>> {
  const set = listeners.get(channel) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(channel, set);
  await getSubscriber().subscribe(channel);

  return async () => {
    set.delete(listener);
    if (set.size > 0 || listeners.get(channel) !== set) return;
    listeners.delete(channel);
    await getSubscriber().unsubscribe(channel);
  };
}

export async function publish(channel: string): Promise<void> {
  try {
    await getRedis().publish(channel, "changed");
  } catch (error) {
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
