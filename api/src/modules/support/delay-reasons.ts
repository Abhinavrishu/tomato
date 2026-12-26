// Says why an order is late, using fixed rules. The AI never decides this.
// Used by facts.ts. No database here, so it is easy to test.
import { PREP_TIME_MINUTES, SLOW_ACCEPT_MINUTES } from "../../lib/assumptions.ts";
import type { OrderStatus } from "../orders/schemas.ts";

export type DelayInput = {
  status: OrderStatus;
  createdAt: Date;
  acceptedAt: Date | null;
  hasRider: boolean;
  riderSignal: boolean;
};

function minutesSince(moment: Date): number {
  return (Date.now() - moment.getTime()) / 60_000;
}

export function delayReasons(input: DelayInput): string[] {
  const { status } = input;
  if (status === "DELIVERED" || status === "CANCELLED") return [];
  const reasons: string[] = [];
  if (status === "PLACED" && minutesSince(input.createdAt) > SLOW_ACCEPT_MINUTES) {
    reasons.push("The restaurant has not accepted the order yet.");
  }
  const cookingFor = input.acceptedAt === null ? 0 : minutesSince(input.acceptedAt);
  if (status === "ACCEPTED" && cookingFor > PREP_TIME_MINUTES) {
    reasons.push("The restaurant is taking longer than usual to prepare the food.");
  }
  if (status === "READY" && !input.hasRider) {
    reasons.push("The food is ready and we are still looking for a rider.");
  }
  if (input.hasRider && !input.riderSignal) {
    reasons.push("We have lost the rider's location signal for the moment.");
  }
  return reasons;
}
