// POST /api/riders/:id/offers/:offerId/accept: the rider takes the order.
// Used by the rider's screen.
import { errorResponse, methodNotAllowed } from "../../../../../../../lib/errors.ts";
import { acceptOffer } from "../../../../../../../modules/dispatch/accept-offer.ts";
import { requireRider } from "../../../../../../../modules/dispatch/require-rider.ts";

type Context = { params: Promise<{ id: string; offerId: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  try {
    const { id, offerId } = await context.params;
    await requireRider(request, id);
    return Response.json(await acceptOffer(id, offerId));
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
