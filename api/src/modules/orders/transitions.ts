// The one map of which status may follow which, and which role may make each move.
// Used by change-status.ts. Ownership is checked in store.ts.
import { AppError } from "../../lib/errors.ts";
import type { Role } from "../auth/tokens.ts";
import type { OrderStatus } from "./schemas.ts";

// Read it as: from this status, to that status, allowed for these roles.
const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, Role[]>>> = {
  PLACED: { ACCEPTED: ["restaurant"], CANCELLED: ["customer", "restaurant", "admin"] },
  ACCEPTED: { READY: ["restaurant"], CANCELLED: ["customer", "restaurant", "admin"] },
  READY: { PICKED_UP: ["rider"], CANCELLED: ["restaurant", "admin"] },
  PICKED_UP: { DELIVERED: ["rider"] },
  DELIVERED: {},
  CANCELLED: {},
};

// Can this role ever set this status, from anywhere?
function canEverSet(role: Role, to: OrderStatus): boolean {
  return Object.values(TRANSITIONS).some((moves) => moves[to]?.includes(role));
}

export function assertMoveAllowed(from: OrderStatus, to: OrderStatus, role: Role): void {
  // 403: this role never does this, whatever state the order is in.
  if (!canEverSet(role, to)) {
    throw new AppError(403, "FORBIDDEN", `A ${role} cannot set an order to ${to}`);
  }
  // 409: the role is right, but the order is in the wrong state for it.
  if (!TRANSITIONS[from][to]?.includes(role)) {
    throw new AppError(409, "ILLEGAL_MOVE", `Cannot move from ${from} to ${to}`, { from, to });
  }
}
