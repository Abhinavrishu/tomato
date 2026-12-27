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
  const changed = await withTransaction(async (client) => {
    const order = await lockOrder(client, orderId);
    assertOwnOrder(order, actor);
    if (order.status === status) return toOrderResponse(order);

    assertMoveAllowed(order.status, status, actor.role);
    await saveStatus(client, order, status);
    if (status === "ACCEPTED") await markAccepted(client, order.id);
    if (status === "DELIVERED") await endLiveOffer(client, order.id, "COMPLETED");
    if (status === "CANCELLED") await endLiveOffer(client, order.id, "RELEASED");
    return toOrderResponse(order);
  });
  if (changed.status === "READY") await queueDispatch(changed.id);
  await publish(orderChannel(changed.id));
  return changed;
}
