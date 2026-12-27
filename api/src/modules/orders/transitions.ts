import { AppError } from "../../lib/errors.ts";
import type { Role } from "../auth/tokens.ts";
import type { OrderStatus } from "./schemas.ts";

const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, Role[]>>> = {
  PLACED: { ACCEPTED: ["restaurant"], CANCELLED: ["customer", "restaurant", "admin"] },
  ACCEPTED: { READY: ["restaurant"], CANCELLED: ["customer", "restaurant", "admin"] },
  READY: { PICKED_UP: ["rider"], CANCELLED: ["restaurant", "admin"] },
  PICKED_UP: { DELIVERED: ["rider"] },
  DELIVERED: {},
  CANCELLED: {},
};

function canEverSet(role: Role, to: OrderStatus): boolean {
  return Object.values(TRANSITIONS).some((moves) => moves[to]?.includes(role));
}

export function assertMoveAllowed(from: OrderStatus, to: OrderStatus, role: Role): void {
  if (!canEverSet(role, to)) {
    throw new AppError(403, "FORBIDDEN", `A ${role} cannot set an order to ${to}`);
  }
  if (!TRANSITIONS[from][to]?.includes(role)) {
    throw new AppError(409, "ILLEGAL_MOVE", `Cannot move from ${from} to ${to}`, { from, to });
  }
}
