// POST /api/orders/:id/status: moves an order to its next status, or cancels it.
// Used by the customer, restaurant, rider and admin screens.
import { errorResponse, methodNotAllowed, readJsonBody } from "../../../../../lib/errors.ts";
import { requireActor } from "../../../../../modules/auth/require-actor.ts";
import { changeStatus } from "../../../../../modules/orders/change-status.ts";
import { changeStatusSchema } from "../../../../../modules/orders/schemas.ts";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  try {
    const actor = await requireActor(request, ["customer", "restaurant", "rider", "admin"]);
    const { id } = await context.params;
    const { status } = changeStatusSchema.parse(await readJsonBody(request));
    return Response.json(await changeStatus(id, status, actor));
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
