// Reads order rows, and decides who may see or touch one.
// Used by the other order modules, record-payment.ts and the order route.
import type pg from "pg";
import { z } from "zod";
import { AppError } from "../../lib/errors.ts";
import type { Actor } from "../auth/tokens.ts";
import type { OrderResponse, OrderStatus } from "./schemas.ts";

export type OrderRow = {
  id: string;
  customer_id: string;
  restaurant_id: string;
  rider_id: string | null;
  status: OrderStatus;
  payment_status: OrderResponse["payment_status"];
  total: number;
  items: OrderResponse["items"];
  drop_lat: number;
  drop_lng: number;
  accepted_at: Date | null;
  created_at: Date;
};

// A pool or one borrowed connection: both can run a query.
type Database = pg.Pool | pg.PoolClient;

async function selectOrder(database: Database, orderId: string, lock: string): Promise<OrderRow> {
  // A malformed id would make Postgres throw (500), so we answer 404 ourselves.
  if (!z.uuid().safeParse(orderId).success) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  // `lock` is only ever "" or "FOR UPDATE", written below. It never comes from a caller.
  const result = await database.query<OrderRow>(
    `SELECT * FROM orders WHERE id = $1 ${lock}`,
    [orderId],
  );
  if (result.rows.length === 0) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  return result.rows[0];
}

export async function findOrder(database: Database, orderId: string): Promise<OrderRow> {
  return await selectOrder(database, orderId, "");
}

// LOCK: others who want to change this order wait until our transaction ends.
export async function lockOrder(client: pg.PoolClient, orderId: string): Promise<OrderRow> {
  return await selectOrder(client, orderId, "FOR UPDATE");
}

// Remembers when preparation started. Only the first time counts.
export async function markAccepted(client: pg.PoolClient, orderId: string): Promise<void> {
  await client.query(
    "UPDATE orders SET accepted_at = now() WHERE id = $1 AND accepted_at IS NULL", [orderId],
  );
}

// Ownership: the right role is not enough, it must be this person's own order.
export function assertOwnOrder(order: OrderRow, actor: Actor): void {
  const isOwner =
    actor.role === "admin" ||
    (actor.role === "customer" && order.customer_id === actor.id) ||
    (actor.role === "restaurant" && order.restaurant_id === actor.id) ||
    (actor.role === "rider" && order.rider_id === actor.id);
  if (!isOwner) {
    throw new AppError(403, "FORBIDDEN", "This is not your order");
  }
}

export function toOrderResponse(order: OrderRow): OrderResponse {
  return {
    id: order.id,
    status: order.status,
    total: order.total,
    payment_status: order.payment_status,
    customer_id: order.customer_id,
    restaurant_id: order.restaurant_id,
    rider_id: order.rider_id,
    items: order.items,
    drop: { lat: order.drop_lat, lng: order.drop_lng },
  };
}
