// Records one successful payment, exactly once per event id.
// Used by POST /api/payments/webhook.
import { z } from "zod";
import { withTransaction } from "../../lib/db.ts";
import { AppError } from "../../lib/errors.ts";
import { orderChannel, publish } from "../../lib/events.ts";
import { lockOrder, markAccepted } from "../orders/store.ts";

export const paymentEventSchema = z.object({
  id: z.string().min(1).max(200),
  type: z.literal("payment.succeeded"),
  data: z.object({ order_id: z.uuid(), amount: z.int() }),
});

export type PaymentEvent = z.infer<typeof paymentEventSchema>;

// Returns false for an event we have already handled.
export async function recordPayment(event: PaymentEvent): Promise<boolean> {
  // TRANSACTION: the event is remembered only if the order was updated too.
  const isNew = await withTransaction(async (client) => {
    // LOCK: a cancel arriving at the same moment waits, so we see the true status.
    const order = await lockOrder(client, event.data.order_id);
    // The primary key makes a repeated event insert nothing.
    const inserted = await client.query(
      `INSERT INTO payment_events (id, order_id, amount)
       VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
      [event.id, order.id, event.data.amount],
    );
    if (inserted.rowCount === 0) return false;
    // Throwing rolls back the insert above, so a corrected event can use the same id.
    if (event.data.amount !== order.total) {
      throw new AppError(422, "AMOUNT_MISMATCH", "The amount does not equal the order total");
    }
    const paymentStatus = order.status === "CANCELLED" ? "REFUND_DUE" : "PAID";
    const status = order.status === "PLACED" ? "ACCEPTED" : order.status;
    await client.query("UPDATE orders SET status = $2, payment_status = $3 WHERE id = $1", [
      order.id, status, paymentStatus,
    ]);
    if (status === "ACCEPTED") await markAccepted(client, order.id);
    return true;
  });
  // After the commit, tell anyone watching this order.
  if (isNew) await publish(orderChannel(event.data.order_id));
  return isNew;
}
