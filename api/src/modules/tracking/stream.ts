// One open Server-Sent Events connection: subscribe, send a snapshot, then send changes.
// Used by GET /api/orders/:id/track.
import { orderChannel, riderChannel, subscribe } from "../../lib/events.ts";
import { buildSnapshot } from "./snapshot.ts";

const HEARTBEAT_EVERY_MILLISECONDS = 15_000;
const encoder = new TextEncoder();

type Connection = {
  orderId: string;
  controller: ReadableStreamDefaultController<Uint8Array>;
  unsubscribers: (() => Promise<void>)[];
  heartbeat: NodeJS.Timeout | null;
  watchingRider: boolean;
  sending: boolean;
  changed: boolean;
  closed: boolean;
};

function write(connection: Connection, text: string): void {
  if (!connection.closed) connection.controller.enqueue(encoder.encode(text));
}

async function watch(connection: Connection, channel: string): Promise<void> {
  const stop = await subscribe(channel, () => void refresh(connection));
  // The browser may have left while we were subscribing.
  if (connection.closed) await stop();
  else connection.unsubscribers.push(stop);
}

async function sendSnapshot(connection: Connection): Promise<void> {
  const snapshot = await buildSnapshot(connection.orderId);
  if (snapshot.rider_id !== null && !connection.watchingRider) {
    connection.watchingRider = true;
    await watch(connection, riderChannel(snapshot.rider_id));
    // Read once more: the rider may have moved before we were listening.
    connection.changed = true;
  }
  // The SSE format: "data: <text>" followed by an empty line.
  write(connection, `data: ${JSON.stringify(snapshot)}\n\n`);
}

// Only one snapshot is built at a time, so an older one can never arrive after a newer one.
async function refresh(connection: Connection): Promise<void> {
  connection.changed = true;
  if (connection.sending) return;
  connection.sending = true;
  try {
    while (connection.changed && !connection.closed) {
      connection.changed = false;
      await sendSnapshot(connection);
    }
  } catch (error) {
    console.error("Tracking update failed:", error);
  } finally {
    connection.sending = false;
  }
}

// Frees the timer and subscriptions. Without this every closed tab would leak them.
async function close(connection: Connection): Promise<void> {
  if (connection.closed) return;
  connection.closed = true;
  if (connection.heartbeat !== null) clearInterval(connection.heartbeat);
  for (const stop of connection.unsubscribers) await stop();
  try {
    connection.controller.close();
  } catch {
    // The stream was already cancelled by the reader.
  }
}

async function open(connection: Connection, signal: AbortSignal): Promise<void> {
  // "abort" fires when the browser disconnects.
  signal.addEventListener("abort", () => void close(connection));
  if (signal.aborted) return await close(connection);
  // Subscribe first, then read: a change in between is announced, so it is not lost.
  await watch(connection, orderChannel(connection.orderId));
  await refresh(connection);
  if (connection.closed) return;
  connection.heartbeat = setInterval(() => {
    // A line starting with ":" is a comment. It keeps proxies from closing a quiet connection.
    write(connection, ": heartbeat\n\n");
    // Also repairs a lost message, and keeps the ETA counting down.
    void refresh(connection);
  }, HEARTBEAT_EVERY_MILLISECONDS);
}

export function createTrackingStream(
  orderId: string, signal: AbortSignal,
): ReadableStream<Uint8Array> {
  let connection: Connection;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      connection = {
        orderId, controller, unsubscribers: [], heartbeat: null,
        watchingRider: false, sending: false, changed: false, closed: false,
      };
      await open(connection, signal);
    },
    async cancel() {
      await close(connection);
    },
  });
}
