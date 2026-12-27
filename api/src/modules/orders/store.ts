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

type Database = pg.Pool | pg.PoolClient;

async function selectOrder(database: Database, orderId: string, lock: string): Promise<OrderRow> {
  if (!z.uuid().safeParse(orderId).success) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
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

export async function lockOrder(client: pg.PoolClient, orderId: string): Promise<OrderRow> {
  return await selectOrder(client, orderId, "FOR UPDATE");
}

export async function markAccepted(client: pg.PoolClient, orderId: string): Promise<void> {
  await client.query(
    "UPDATE orders SET accepted_at = now() WHERE id = $1 AND accepted_at IS NULL", [orderId],
  );
}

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
