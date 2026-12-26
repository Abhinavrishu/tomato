// GET /api/restaurants/:id/orders: the orders a restaurant has to cook.
// Used by the restaurant screen. Not in the brief's contract; see assumptions.ts.
import { AppError, errorResponse, methodNotAllowed } from "../../../../../lib/errors.ts";
import { requireActor } from "../../../../../modules/auth/require-actor.ts";
import { listRestaurantOrders } from "../../../../../modules/orders/list-restaurant-orders.ts";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const actor = await requireActor(request, ["restaurant"]);
    const { id } = await context.params;
    if (actor.id !== id) {
      throw new AppError(403, "FORBIDDEN", "These are not your orders");
    }
    return Response.json(await listRestaurantOrders(id));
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
