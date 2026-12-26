// Checks that the caller is a rider asking about their own offers.
// Used by the two offer routes.
import { AppError } from "../../lib/errors.ts";
import { requireActor } from "../auth/require-actor.ts";

export async function requireRider(request: Request, riderId: string): Promise<void> {
  const actor = await requireActor(request, ["rider"]);
  if (actor.id !== riderId) {
    throw new AppError(403, "FORBIDDEN", "These are not your offers");
  }
}
