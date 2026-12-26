// POST /api/riders/:id/location: a rider's phone reports where it is.
// Sent every few seconds. Writes to Redis only.
import { AppError, errorResponse, methodNotAllowed, readJsonBody } from "../../../../../lib/errors.ts";
import { requireActor } from "../../../../../modules/auth/require-actor.ts";
import { recordPing } from "../../../../../modules/riders/location.ts";
import { locationPingSchema } from "../../../../../modules/riders/schemas.ts";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  try {
    const actor = await requireActor(request, ["rider"]);
    const { id } = await context.params;
    // A rider may only report their own position.
    if (actor.id !== id) {
      throw new AppError(403, "FORBIDDEN", "You can only send your own location");
    }
    const ping = locationPingSchema.parse(await readJsonBody(request));
    // An ignored old ping is not an error, so it is still 200.
    return Response.json({ accepted: await recordPing(actor.id, ping) });
  } catch (error) {
    return errorResponse(error);
  }
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
};
