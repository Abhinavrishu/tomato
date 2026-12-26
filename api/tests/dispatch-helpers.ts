// Setup shared by the offer tests: makes an area, orders, and calls the offer routes.
// Used by dispatch.test.ts and race.test.ts; it is not a test itself.
import { POST as postStatus } from "../src/app/api/orders/[id]/status/route.ts";
import { POST as accept } from "../src/app/api/riders/[id]/offers/[offerId]/accept/route.ts";
import { GET as getOffers } from "../src/app/api/riders/[id]/offers/route.ts";
import { getPool } from "../src/lib/db.ts";
import { createEvalActors } from "../src/modules/auth/eval-actors.ts";
import { offersResponseSchema } from "../src/modules/dispatch/schemas.ts";
import { saveRiderLocation } from "../src/modules/riders/location.ts";
import { jsonRequest, newOrder } from "./helpers.ts";

export type Actor = { id: string; token: string };

// Each test gets its own random place on the map, so it only sees its own riders.
export async function makeArea(riders: number, capacity = 2) {
  const near = { lat: Math.random() * 100 - 50, lng: Math.random() * 340 - 170 };
  const actors = await createEvalActors({
    riders, restaurants: 1, customers: 1, near, rider_capacity: capacity,
  });
  const restaurant = actors.restaurants[0];
  return { near, restaurant, customer: actors.customers[0], riders: actors.riders };
}

export type Area = Awaited<ReturnType<typeof makeArea>>;

export async function move(orderId: string, actor: Actor, status: string): Promise<number> {
  const context = { params: Promise.resolve({ id: orderId }) };
  return (await postStatus(jsonRequest(actor.token, { status }), context)).status;
}

export async function readyOrder(area: Area): Promise<string> {
  const { id } = await newOrder(area.customer.token, area.restaurant.id);
  await move(id, area.restaurant, "ACCEPTED");
  await move(id, area.restaurant, "READY");
  return id;
}

export async function offersOf(rider: Actor) {
  const request = new Request("http://test", {
    headers: { Authorization: `Bearer ${rider.token}` },
  });
  const response = await getOffers(request, { params: Promise.resolve({ id: rider.id }) });
  return offersResponseSchema.parse(await response.json()).offers;
}

export async function acceptAs(rider: Actor, offerId: string): Promise<number> {
  const context = { params: Promise.resolve({ id: rider.id, offerId }) };
  return (await accept(jsonRequest(rider.token, {}), context)).status;
}

export async function loadOf(rider: Actor): Promise<number> {
  const result = await getPool().query<{ load: number }>(
    "SELECT load FROM riders WHERE id = $1", [rider.id],
  );
  return result.rows[0].load;
}

export async function makeOverdue(orderId: string): Promise<void> {
  await getPool().query(
    "UPDATE offers SET expires_at = now() - interval '1 second' WHERE order_id = $1", [orderId],
  );
}

// 1 degree of latitude is about 111 km.
export async function moveRider(rider: Actor, area: Area, kilometres: number): Promise<void> {
  const point = { lat: area.near.lat + kilometres / 111, lng: area.near.lng };
  await saveRiderLocation(rider.id, point, Date.now() + 1);
}
