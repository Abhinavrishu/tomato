// Places an order exactly once for each Idempotency-Key.
// Used by POST /api/orders.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { withTransaction } from "../../lib/db.ts";
import { AppError } from "../../lib/errors.ts";
import type { CreateOrderInput, OrderResponse } from "./schemas.ts";
import { findOrder, toOrderResponse } from "./store.ts";

export type CreateResult = { order: OrderResponse; created: boolean };

// A short fingerprint of the body. Zod has already put the keys in a fixed order.
function hashBody(input: CreateOrderInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

// The key was used before: return that order, unless the body changed.
async function replayOrder(
  client: pg.PoolClient, customerId: string, key: string, hash: string,
): Promise<CreateResult> {
  const saved = await client.query<{ request_hash: string; order_id: string }>(
    "SELECT request_hash, order_id FROM idempotency_keys WHERE customer_id = $1 AND key = $2",
    [customerId, key],
  );
  if (saved.rows[0].request_hash !== hash) {
    throw new AppError(422, "IDEMPOTENCY_MISMATCH", "This key was used with a different body");
  }
  const order = await findOrder(client, saved.rows[0].order_id);
  return { order: toOrderResponse(order), created: false };
}

async function insertOrder(
  client: pg.PoolClient, orderId: string, customerId: string, input: CreateOrderInput,
): Promise<OrderResponse> {
  const restaurant = await client.query("SELECT 1 FROM restaurants WHERE id = $1", [
    input.restaurant_id,
  ]);
  if (restaurant.rowCount === 0) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found");
  }
  // The server adds up the total. A total sent by the client is ignored.
  let total = 0;
  for (const item of input.items) {
    total += item.price * item.quantity;
  }
  await client.query(
    `INSERT INTO orders (id, customer_id, restaurant_id, total, items, drop_lat, drop_lng)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [orderId, customerId, input.restaurant_id, total, JSON.stringify(input.items),
      input.drop.lat, input.drop.lng],
  );
  return toOrderResponse(await findOrder(client, orderId));
}

export async function createOrder(
  customerId: string, key: string, input: CreateOrderInput,
): Promise<CreateResult> {
  const hash = hashBody(input);
  const orderId = randomUUID();
  // TRANSACTION: the key and the order are saved together or not at all.
  return await withTransaction(async (client) => {
    // Claim the key first. A second request with the same key waits here until we commit,
    // then inserts nothing, so two clicks can never make two orders.
    const claim = await client.query(
      `INSERT INTO idempotency_keys (customer_id, key, request_hash, order_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT (customer_id, key) DO NOTHING`,
      [customerId, key, hash, orderId],
    );
    if (claim.rowCount === 0) {
      return await replayOrder(client, customerId, key, hash);
    }
    const order = await insertOrder(client, orderId, customerId, input);
    return { order, created: true };
  });
}
