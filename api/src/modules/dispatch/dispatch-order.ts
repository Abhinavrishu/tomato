import type pg from "pg";
import { withTransaction } from "../../lib/db.ts";
import { lockOrder, type OrderRow } from "../orders/store.ts";
import type { Point } from "../riders/location.ts";
import { findRidersNear } from "./find-riders.ts";

const SEARCH_RADII_KM = [3, 5, 8];
const OFFER_LIFETIME_SECONDS = 30;
const RETRY_AFTER_SECONDS = 15;

async function needsRider(client: pg.PoolClient, order: OrderRow): Promise<boolean> {
  if (order.status !== "READY" || order.rider_id !== null) return false;
  const live = await client.query(
    "SELECT 1 FROM offers WHERE order_id = $1 AND status IN ('PENDING', 'ACCEPTED')",
    [order.id],
  );
  return live.rowCount === 0;
}

async function reserveSlot(client: pg.PoolClient, riderId: string): Promise<boolean> {
  const reserved = await client.query(
    "UPDATE riders SET load = load + 1 WHERE id = $1 AND load < capacity",
    [riderId],
  );
  return reserved.rowCount === 1;
}

async function offerToNearestRider(client: pg.PoolClient, order: OrderRow): Promise<boolean> {
  const restaurant = await client.query<Point>(
    "SELECT lat, lng FROM restaurants WHERE id = $1", [order.restaurant_id],
  );
  const earlier = await client.query<{ rider_id: string }>(
    "SELECT rider_id FROM offers WHERE order_id = $1", [order.id],
  );
  const alreadyAsked = new Set(earlier.rows.map((row) => row.rider_id));

  for (const radiusKm of SEARCH_RADII_KM) {
    for (const riderId of await findRidersNear(restaurant.rows[0], radiusKm)) {
      if (alreadyAsked.has(riderId)) continue;
      if (!(await reserveSlot(client, riderId))) continue;
      await client.query(
        `INSERT INTO offers (order_id, rider_id, expires_at)
         VALUES ($1, $2, now() + make_interval(secs => $3))`,
        [order.id, riderId, OFFER_LIFETIME_SECONDS],
      );
      return true;
    }
  }
  return false;
}

export async function dispatchOrder(orderId: string): Promise<void> {
  await withTransaction(async (client) => {
    const order = await lockOrder(client, orderId);
    if (!(await needsRider(client, order))) return;
    if (await offerToNearestRider(client, order)) return;

    await client.query(
      "UPDATE orders SET dispatch_after = now() + make_interval(secs => $2) WHERE id = $1",
      [order.id, RETRY_AFTER_SECONDS],
    );
  });
}
