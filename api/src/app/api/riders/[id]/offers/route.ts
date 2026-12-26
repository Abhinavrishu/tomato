// GET /api/riders/:id/offers: the offers waiting for this rider.
// The rider's screen asks every few seconds.
import { errorResponse, methodNotAllowed } from "../../../../../lib/errors.ts";
import { listOffers } from "../../../../../modules/dispatch/offers.ts";
import { requireRider } from "../../../../../modules/dispatch/require-rider.ts";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const { id } = await context.params;
    await requireRider(request, id);
    return Response.json(await listOffers(id));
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
