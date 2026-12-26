// Everything a tracking screen shows, read fresh from Postgres and Redis.
// Used by stream.ts.
import { getPool } from "../../lib/db.ts";
import { getRedis } from "../../lib/redis.ts";
import { findOrder, type OrderRow } from "../orders/store.ts";
import { RIDER_POSITIONS_KEY, type Point } from "../riders/location.ts";
import { etaSeconds } from "./eta.ts";
import type { Snapshot } from "./schemas.ts";

async function riderPosition(order: OrderRow): Promise<Point | null> {
  // Once the order is over, the customer must not keep watching where the rider goes.
  if (order.rider_id === null) return null;
  if (order.status === "DELIVERED" || order.status === "CANCELLED") return null;
  // GEOPOS: [longitude, latitude] of this member, or null if the rider is offline.
  const [position] = await getRedis().geopos(RIDER_POSITIONS_KEY, order.rider_id);
  if (!position) return null;
  return { lat: Number(position[1]), lng: Number(position[0]) };
}

export async function buildSnapshot(orderId: string): Promise<Snapshot> {
  const order = await findOrder(getPool(), orderId);
  const restaurant = await getPool().query<Point>(
    "SELECT lat, lng FROM restaurants WHERE id = $1", [order.restaurant_id],
  );
  const rider = await riderPosition(order);
  const eta = etaSeconds({
    status: order.status,
    acceptedAt: order.accepted_at,
    restaurant: restaurant.rows[0],
    drop: { lat: order.drop_lat, lng: order.drop_lng },
    rider,
  });
  return {
    order_id: order.id,
    status: order.status,
    rider_id: order.rider_id,
    rider_location: rider,
    eta_seconds: eta,
  };
}
