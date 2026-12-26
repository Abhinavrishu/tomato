// Moves an order to a new status, under a row lock.
// Used by POST /api/orders/:id/status.
import type pg from "pg";
import { withTransaction } from "../../lib/db.ts";
import { orderChannel, publish } from "../../lib/events.ts";
import { queueDispatch } from "../../lib/queue.ts";
import type { Actor } from "../auth/tokens.ts";
import { endLiveOffer } from "../dispatch/offers.ts";
import type { OrderResponse, OrderStatus } from "./schemas.ts";
import {
  assertOwnOrder, lockOrder, markAccepted, toOrderResponse, type OrderRow,
} from "./store.ts";
import { assertMoveAllowed } from "./transitions.ts";

async function saveStatus(
  client: pg.PoolClient, order: OrderRow, status: OrderStatus,
): Promise<void> {
  // Money already taken for a cancelled order must be returned.
  const needsRefund = status === "CANCELLED" && order.payment_status === "PAID";
  const paymentStatus = needsRefund ? "REFUND_DUE" : order.payment_status;
  await client.query("UPDATE orders SET status = $2, payment_status = $3 WHERE id = $1", [
    order.id, status, paymentStatus,
  ]);
  order.status = status;
  order.payment_status = paymentStatus;
}

export async function changeStatus(
  orderId: string, status: OrderStatus, actor: Actor,
): Promise<OrderResponse> {
  // TRANSACTION: check and change together, so two requests cannot both pass the check.
  const changed = await withTransaction(async (client) => {
    const order = await lockOrder(client, orderId);
    assertOwnOrder(order, actor);
    // Repeating the current status is a retry: answer 200 and change nothing.
    if (order.status === status) return toOrderResponse(order);

    assertMoveAllowed(order.status, status, actor.role);
    await saveStatus(client, order, status);
    if (status === "ACCEPTED") await markAccepted(client, order.id);
    // A finished order ends its offer, which gives the rider's slot back.
    if (status === "DELIVERED") await endLiveOffer(client, order.id, "COMPLETED");
    if (status === "CANCELLED") await endLiveOffer(client, order.id, "RELEASED");
    return toOrderResponse(order);
  });
  // Commit first, then queue: the worker must be able to see the READY order.
  if (changed.status === "READY") await queueDispatch(changed.id);
  // Also after the commit: anyone watching re-reads and sees the new status.
  await publish(orderChannel(changed.id));
  return changed;
}
