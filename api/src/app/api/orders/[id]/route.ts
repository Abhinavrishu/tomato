// GET /api/orders/:id: one order, for the people who are part of it.
// Used by the web app and by tests.
import { getPool } from "../../../../lib/db.ts";
import { errorResponse, methodNotAllowed } from "../../../../lib/errors.ts";
import { requireActor } from "../../../../modules/auth/require-actor.ts";
import { signTrackToken } from "../../../../modules/tracking/track-token.ts";
import { assertOwnOrder, findOrder, toOrderResponse } from "../../../../modules/orders/store.ts";

// Next.js passes the [id] part of the URL as a promise.
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const actor = await requireActor(request, ["customer", "restaurant", "rider", "admin"]);
    const { id } = await context.params;
    const order = await findOrder(getPool(), id);
    assertOwnOrder(order, actor);
    // EventSource cannot send our login header, so hand out a token just for tracking.
    const track_token = await signTrackToken(order.id);
    return Response.json({ ...toOrderResponse(order), track_token });
  } catch (error) {
    return errorResponse(error);
  }
}

export {
  methodNotAllowed as POST,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
};
