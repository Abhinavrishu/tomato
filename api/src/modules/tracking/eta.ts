import { PREP_TIME_MINUTES } from "../../lib/assumptions.ts";
import type { OrderStatus } from "../orders/schemas.ts";
import type { Point } from "../riders/location.ts";

const EARTH_RADIUS_KM = 6371;
const ROAD_FACTOR = 1.4;
const SPEED_KM_PER_HOUR = 20;

export function distanceKm(from: Point, to: Point): number {
  const radians = Math.PI / 180;
  const latDifference = (to.lat - from.lat) * radians;
  const lngDifference = (to.lng - from.lng) * radians;
  const a =
    Math.sin(latDifference / 2) ** 2 +
    Math.cos(from.lat * radians) * Math.cos(to.lat * radians) * Math.sin(lngDifference / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function prepSecondsLeft(status: OrderStatus, acceptedAt: Date | null): number {
  if (status !== "PLACED" && status !== "ACCEPTED") return 0;
  const total = PREP_TIME_MINUTES * 60;
  if (acceptedAt === null) return total;
  const passed = (Date.now() - acceptedAt.getTime()) / 1000;
  return Math.max(0, total - passed);
}

export type EtaInput = {
  status: OrderStatus;
  acceptedAt: Date | null;
  restaurant: Point;
  drop: Point;
  rider: Point | null;
};

function kilometresLeft(input: EtaInput): number {
  if (input.status === "PICKED_UP") {
    return distanceKm(input.rider ?? input.restaurant, input.drop);
  }
  const toRestaurant = input.rider === null ? 0 : distanceKm(input.rider, input.restaurant);
  return toRestaurant + distanceKm(input.restaurant, input.drop);
}

export function etaSeconds(input: EtaInput): number | null {
  if (input.status === "DELIVERED" || input.status === "CANCELLED") return null;
  const travel = ((kilometresLeft(input) * ROAD_FACTOR) / SPEED_KM_PER_HOUR) * 3600;
  return Math.round(travel + prepSecondsLeft(input.status, input.acceptedAt));
}
