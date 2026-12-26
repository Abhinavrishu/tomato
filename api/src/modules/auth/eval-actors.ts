// Creates test restaurants, customers and riders close to a point, each with a token.
// Used only by POST /api/eval/actors.
import type pg from "pg";
import { EVAL_PLACEMENT_RADIUS_METERS } from "../../lib/assumptions.ts";
import { withTransaction } from "../../lib/db.ts";
import { saveRiderLocation, type Point } from "../riders/location.ts";
import type { EvalActorsRequest, EvalActorsResponse } from "./schemas.ts";
import { signToken } from "./tokens.ts";

const METERS_PER_DEGREE = 111_320;

type NewIds = { riders: string[]; restaurants: string[]; customers: string[] };

// A random point inside the radius. A degree of longitude shrinks away from the equator.
function randomPointNear(center: Point): Point {
  const distance = Math.random() * EVAL_PLACEMENT_RADIUS_METERS;
  const angle = Math.random() * 2 * Math.PI;
  const metersPerDegreeLng = METERS_PER_DEGREE * Math.cos((center.lat * Math.PI) / 180);
  return {
    lat: center.lat + (distance * Math.sin(angle)) / METERS_PER_DEGREE,
    lng: center.lng + (distance * Math.cos(angle)) / metersPerDegreeLng,
  };
}

// $1, $2... are sent apart from the SQL text, so a value can never become SQL (injection).
async function insertAndReturnId(
  client: pg.PoolClient,
  sql: string,
  values: unknown[],
): Promise<string> {
  const result = await client.query<{ id: string }>(sql, values);
  return result.rows[0].id;
}

async function insertActors(input: EvalActorsRequest): Promise<NewIds> {
  // TRANSACTION: if one insert fails, no half-made set of actors is left behind.
  return await withTransaction(async (client) => {
    const ids: NewIds = { riders: [], restaurants: [], customers: [] };
    for (let number = 1; number <= input.riders; number++) {
      const sql = "INSERT INTO riders (name, capacity) VALUES ($1, $2) RETURNING id";
      const values = [`Rider ${number}`, input.rider_capacity];
      ids.riders.push(await insertAndReturnId(client, sql, values));
    }
    for (let number = 1; number <= input.restaurants; number++) {
      const point = randomPointNear(input.near);
      const sql = "INSERT INTO restaurants (name, lat, lng) VALUES ($1, $2, $3) RETURNING id";
      const values = [`Restaurant ${number}`, point.lat, point.lng];
      ids.restaurants.push(await insertAndReturnId(client, sql, values));
    }
    for (let number = 1; number <= input.customers; number++) {
      const sql = "INSERT INTO customers (name) VALUES ($1) RETURNING id";
      ids.customers.push(await insertAndReturnId(client, sql, [`Customer ${number}`]));
    }
    return ids;
  });
}

export async function createEvalActors(input: EvalActorsRequest): Promise<EvalActorsResponse> {
  const ids = await insertActors(input);
  const actors: EvalActorsResponse = { riders: [], restaurants: [], customers: [] };

  // Redis is written after the commit, so it never knows a rider that Postgres does not.
  for (const id of ids.riders) {
    await saveRiderLocation(id, randomPointNear(input.near), Date.now());
    const token = await signToken({ id, role: "rider" });
    actors.riders.push({ id, token, capacity: input.rider_capacity });
  }
  for (const id of ids.restaurants) {
    actors.restaurants.push({ id, token: await signToken({ id, role: "restaurant" }) });
  }
  for (const id of ids.customers) {
    actors.customers.push({ id, token: await signToken({ id, role: "customer" }) });
  }
  return actors;
}
