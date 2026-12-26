// The newest orders of one restaurant.
// Used by GET /api/restaurants/:id/orders.
import { getPool } from "../../lib/db.ts";
import type { OrderResponse } from "./schemas.ts";
import { toOrderResponse, type OrderRow } from "./store.ts";

export async function listRestaurantOrders(
  restaurantId: string,
): Promise<{ orders: OrderResponse[] }> {
  // LIMIT: a busy restaurant has thousands of orders and the screen shows the latest.
  const result = await getPool().query<OrderRow>(
    "SELECT * FROM orders WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 20",
    [restaurantId],
  );
  return { orders: result.rows.map(toOrderResponse) };
}
