// Lists a rider's offers, and ends an offer while giving the rider's slot back.
// Used by the offers route, change-status.ts and recovery.ts.
import type pg from "pg";
import { getPool } from "../../lib/db.ts";
import type { Offer, OffersResponse } from "./schemas.ts";

// Only call this after a live offer was really ended, so a slot is freed exactly once.
export async function freeSlot(client: pg.PoolClient, riderId: string): Promise<void> {
  // LOCK: the UPDATE locks the rider row until commit. Rider is always locked last.
  await client.query("UPDATE riders SET load = load - 1 WHERE id = $1", [riderId]);
}

// The caller must already hold the order lock.
export async function endLiveOffer(
  client: pg.PoolClient, orderId: string, status: "RELEASED" | "COMPLETED",
): Promise<void> {
  // LOCK: locks the offer row. A second call finds no live offer, so nothing is freed twice.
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
  // An overdue offer is hidden even before the worker has marked it EXPIRED.
  const result = await getPool().query<Offer>(
    `SELECT id AS offer_id, order_id FROM offers
     WHERE rider_id = $1 AND status = 'PENDING' AND expires_at > now()
     ORDER BY created_at`,
    [riderId],
  );
  return { offers: result.rows };
}
