import { getPool } from "../../../../../lib/db.ts";
import { errorResponse, methodNotAllowed } from "../../../../../lib/errors.ts";
import { requireActor } from "../../../../../modules/auth/require-actor.ts";
import { assertOwnOrder, findOrder } from "../../../../../modules/orders/store.ts";
import { createTrackingStream } from "../../../../../modules/tracking/stream.ts";
import { assertTrackToken } from "../../../../../modules/tracking/track-token.ts";

type Context = { params: Promise<{ id: string }> };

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
    await assertMayTrack(request, id);
    return new Response(createTrackingStream(id, request.signal), {
      headers: {
        "Content-Type": "text/event-stream",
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
