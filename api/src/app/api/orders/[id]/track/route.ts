// GET /api/orders/:id/track: live updates as Server-Sent Events.
// The customer's tracking page opens it with ?token=<track_token>.
import { getPool } from "../../../../../lib/db.ts";
import { errorResponse, methodNotAllowed } from "../../../../../lib/errors.ts";
import { requireActor } from "../../../../../modules/auth/require-actor.ts";
import { assertOwnOrder, findOrder } from "../../../../../modules/orders/store.ts";
import { createTrackingStream } from "../../../../../modules/tracking/stream.ts";
import { assertTrackToken } from "../../../../../modules/tracking/track-token.ts";

type Context = { params: Promise<{ id: string }> };

// Either the tracking token in the URL, or a normal login header from a script.
async function assertMayTrack(request: Request, orderId: string): Promise<void> {
  const token = new URL(request.url).searchParams.get("token");
  if (token !== null) {
    await assertTrackToken(token, orderId);
    await findOrder(getPool(), orderId);
    return;
  }
  const actor = await requireActor(request, ["customer", "restaurant", "rider", "admin"]);
  assertOwnOrder(await findOrder(getPool(), orderId), actor);
}

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const { id } = await context.params;
    // Checked before the stream starts, so a refusal is a normal JSON error.
    await assertMayTrack(request, id);
    return new Response(createTrackingStream(id, request.signal), {
      headers: {
        "Content-Type": "text/event-stream",
        // no-transform stops compression, which would hold events back.
        "Cache-Control": "no-cache, no-transform",
      },
    });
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
