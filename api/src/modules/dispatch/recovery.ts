// The safety net: expires overdue offers and re-queues orders that still need a rider.
// Run by the worker every 5 seconds, so nothing stays stuck after a crash or a lost job.
import { getPool, withTransaction } from "../../lib/db.ts";
import { queueDispatch } from "../../lib/queue.ts";
import { lockOrder } from "../orders/store.ts";
import { freeSlot } from "./offers.ts";

async function expireOffer(orderId: string): Promise<void> {
  // TRANSACTION: the offer expires and the slot comes back together.
  await withTransaction(async (client) => {
    // LOCK order first: an accept running right now finishes before we look.
    await lockOrder(client, orderId);
    // LOCK offer: if it was just accepted it is no longer PENDING, and we change nothing.
    const expired = await client.query<{ rider_id: string }>(
      `UPDATE offers SET status = 'EXPIRED'
       WHERE order_id = $1 AND status = 'PENDING' AND expires_at <= now()
       RETURNING rider_id`,
      [orderId],
    );
    if (expired.rows.length === 0) return;
    await freeSlot(client, expired.rows[0].rider_id);
  });
}

export async function expireOverdueOffers(): Promise<void> {
  const overdue = await getPool().query<{ order_id: string }>(
    "SELECT order_id FROM offers WHERE status = 'PENDING' AND expires_at <= now()",
  );
  // One short transaction per offer, so we never hold many locks at once.
  for (const offer of overdue.rows) {
    await expireOffer(offer.order_id);
  }
}

// READY, no rider, no live offer, and not inside its 15 second wait.
export async function findWaitingOrders(): Promise<string[]> {
  const result = await getPool().query<{ id: string }>(
    `SELECT id FROM orders
     WHERE status = 'READY' AND rider_id IS NULL
       AND (dispatch_after IS NULL OR dispatch_after <= now())
       AND NOT EXISTS (
         SELECT 1 FROM offers
         WHERE offers.order_id = orders.id AND offers.status IN ('PENDING', 'ACCEPTED'))`,
  );
  return result.rows.map((row) => row.id);
}

export async function recoverDispatch(): Promise<void> {
  await expireOverdueOffers();
  for (const orderId of await findWaitingOrders()) {
    await queueDispatch(orderId);
  }
}
