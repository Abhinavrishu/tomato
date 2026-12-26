// POST /api/orders: a customer places an order.
// Send an Idempotency-Key header, so a retry never creates a second order.
import { AppError, errorResponse, methodNotAllowed, readJsonBody } from "../../../lib/errors.ts";
import { requireActor } from "../../../modules/auth/require-actor.ts";
import { createOrder } from "../../../modules/orders/create-order.ts";
import { createOrderSchema } from "../../../modules/orders/schemas.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    const actor = await requireActor(request, ["customer"]);
    const key = request.headers.get("idempotency-key");
    if (key === null || key === "" || key.length > 200) {
      throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header");
    }
    const input = createOrderSchema.parse(await readJsonBody(request));
    const result = await createOrder(actor.id, key, input);
    // 201 for a new order, 200 when we are repeating a saved one.
    return Response.json(result.order, { status: result.created ? 201 : 200 });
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
