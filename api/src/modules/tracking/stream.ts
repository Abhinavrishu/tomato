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
  if (connection.closed) await stop();
  else connection.unsubscribers.push(stop);
}

async function sendSnapshot(connection: Connection): Promise<void> {
  const snapshot = await buildSnapshot(connection.orderId);
  if (snapshot.rider_id !== null && !connection.watchingRider) {
    connection.watchingRider = true;
    await watch(connection, riderChannel(snapshot.rider_id));
    connection.changed = true;
  }
  write(connection, `data: ${JSON.stringify(snapshot)}\n\n`);
}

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

async function close(connection: Connection): Promise<void> {
  if (connection.closed) return;
  connection.closed = true;
  if (connection.heartbeat !== null) clearInterval(connection.heartbeat);
  for (const stop of connection.unsubscribers) await stop();
  try {
    connection.controller.close();
  } catch {
  }
}

async function open(connection: Connection, signal: AbortSignal): Promise<void> {
  signal.addEventListener("abort", () => void close(connection));
  if (signal.aborted) return await close(connection);
  await watch(connection, orderChannel(connection.orderId));
  await refresh(connection);
  if (connection.closed) return;
  connection.heartbeat = setInterval(() => {
    write(connection, ": heartbeat\n\n");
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
