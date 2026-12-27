import { getPool } from "../../lib/db.ts";
import type { OrderResponse } from "./schemas.ts";
import { toOrderResponse, type OrderRow } from "./store.ts";

export async function listRestaurantOrders(
  restaurantId: string,
): Promise<{ orders: OrderResponse[] }> {
  const result = await getPool().query<OrderRow>(
    "SELECT * FROM orders WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 20",
    [restaurantId],
  );
  return { orders: result.rows.map(toOrderResponse) };
}
