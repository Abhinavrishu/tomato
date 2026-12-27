import type pg from "pg";
import { getPool } from "../../lib/db.ts";
import type { Offer, OffersResponse } from "./schemas.ts";

export async function freeSlot(client: pg.PoolClient, riderId: string): Promise<void> {
  await client.query("UPDATE riders SET load = load - 1 WHERE id = $1", [riderId]);
}

export async function endLiveOffer(
  client: pg.PoolClient, orderId: string, status: "RELEASED" | "COMPLETED",
): Promise<void> {
  const ended = await client.query<{ rider_id: string }>(
    `UPDATE offers SET status = $2
     WHERE order_id = $1 AND status IN ('PENDING', 'ACCEPTED')
     RETURNING rider_id`,
    [orderId, status],
  );
  if (ended.rows.length === 0) return;
  await freeSlot(client, ended.rows[0].rider_id);
}

export async function listOffers(riderId: string): Promise<OffersResponse> {
  const result = await getPool().query<Offer>(
    `SELECT id AS offer_id, order_id FROM offers
     WHERE rider_id = $1 AND status = 'PENDING' AND expires_at > now()
     ORDER BY created_at`,
    [riderId],
  );
  return { offers: result.rows };
}
