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

export async function recordPayment(event: PaymentEvent): Promise<boolean> {
  const isNew = await withTransaction(async (client) => {
    const order = await lockOrder(client, event.data.order_id);
    const inserted = await client.query(
      `INSERT INTO payment_events (id, order_id, amount)
       VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
      [event.id, order.id, event.data.amount],
    );
    if (inserted.rowCount === 0) return false;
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
  if (isNew) await publish(orderChannel(event.data.order_id));
  return isNew;
}
