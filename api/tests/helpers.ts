// Shared setup for the order and payment tests: makes actors, orders and requests.
// Used by the test files; it is not a test itself.
import { randomUUID } from "node:crypto";
import { POST as placeOrder } from "../src/app/api/orders/route.ts";
import { createEvalActors } from "../src/modules/auth/eval-actors.ts";
import { orderResponseSchema, type OrderResponse } from "../src/modules/orders/schemas.ts";

export async function makeActors() {
  const near = { lat: 12.9716, lng: 77.5946 };
  const actors = await createEvalActors({
    riders: 1, restaurants: 1, customers: 2, near, rider_capacity: 2,
  });
  const [customer, otherCustomer] = actors.customers;
  return { customer, otherCustomer, restaurant: actors.restaurants[0], rider: actors.riders[0] };
}

export function jsonRequest(token: string, payload: unknown, key?: string): Request {
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (key !== undefined) headers.set("Idempotency-Key", key);
  return new Request("http://test", { method: "POST", headers, body: JSON.stringify(payload) });
}

// Total is 2 x 10000 + 1 x 5000 = 25000 paise.
export function orderBody(restaurantId: string) {
  return {
    restaurant_id: restaurantId,
    items: [
      { name: "Dosa", quantity: 2, price: 10000 },
      { name: "Chai", quantity: 1, price: 5000 },
    ],
    drop: { lat: 12.98, lng: 77.6 },
  };
}

export async function newOrder(token: string, restaurantId: string): Promise<OrderResponse> {
  const request = jsonRequest(token, orderBody(restaurantId), randomUUID());
  const response = await placeOrder(request);
  return orderResponseSchema.parse(await response.json());
}
