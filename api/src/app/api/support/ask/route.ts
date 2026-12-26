// POST /api/support/ask: a customer asks about their orders.
// Used by the customer's screen.
import { errorResponse, methodNotAllowed, readJsonBody } from "../../../../lib/errors.ts";
import { requireActor } from "../../../../modules/auth/require-actor.ts";
import { askSupport } from "../../../../modules/support/ask.ts";
import { askSchema } from "../../../../modules/support/schemas.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    // The customer id is taken from the token, never from the body.
    const actor = await requireActor(request, ["customer"]);
    const input = askSchema.parse(await readJsonBody(request));
    return Response.json(await askSupport(actor.id, input));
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
