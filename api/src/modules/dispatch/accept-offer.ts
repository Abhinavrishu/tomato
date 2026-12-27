import type pg from "pg";
import { z } from "zod";
import { getPool, withTransaction } from "../../lib/db.ts";
import { AppError } from "../../lib/errors.ts";
import { orderChannel, publish } from "../../lib/events.ts";
import { lockOrder } from "../orders/store.ts";
import type { Offer } from "./schemas.ts";

function notAvailable(): AppError {
  return new AppError(409, "OFFER_NOT_AVAILABLE", "This offer cannot be accepted");
}

async function findOrderId(riderId: string, offerId: string): Promise<string> {
  if (!z.uuid().safeParse(offerId).success) throw notAvailable();
  const result = await getPool().query<{ order_id: string }>(
    "SELECT order_id FROM offers WHERE id = $1 AND rider_id = $2", [offerId, riderId],
  );
  if (result.rows.length === 0) throw notAvailable();
  return result.rows[0].order_id;
}

async function lockPendingOffer(client: pg.PoolClient, offerId: string): Promise<void> {
  const result = await client.query(
    "SELECT 1 FROM offers WHERE id = $1 AND status = 'PENDING' AND expires_at > now() FOR UPDATE",
    [offerId],
  );
  if (result.rowCount === 0) throw notAvailable();
}

export async function acceptOffer(riderId: string, offerId: string): Promise<Offer> {
  const orderId = await findOrderId(riderId, offerId);
  await withTransaction(async (client) => {
    const order = await lockOrder(client, orderId);
    await lockPendingOffer(client, offerId);
    if (order.status !== "READY" || order.rider_id !== null) throw notAvailable();

    await client.query("UPDATE offers SET status = 'ACCEPTED' WHERE id = $1", [offerId]);
    await client.query("UPDATE orders SET rider_id = $2 WHERE id = $1", [orderId, riderId]);
  });
  await publish(orderChannel(orderId));
  return { offer_id: offerId, order_id: orderId };
}
