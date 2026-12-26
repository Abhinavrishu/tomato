// POST /api/eval/actors: creates test riders, restaurants and customers.
// Used by tests, the simulator and graders. Answers 404 unless ENABLE_EVAL=true.
import { getConfig } from "../../../../lib/config.ts";
import { AppError, errorResponse, methodNotAllowed, readJsonBody } from "../../../../lib/errors.ts";
import { createEvalActors } from "../../../../modules/auth/eval-actors.ts";
import { evalActorsRequestSchema } from "../../../../modules/auth/schemas.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    // 404, not 403: a switched-off test endpoint should look like it does not exist.
    if (getConfig().ENABLE_EVAL !== "true") {
      throw new AppError(404, "NOT_FOUND", "No such endpoint");
    }
    const input = evalActorsRequestSchema.parse(await readJsonBody(request));
    return Response.json(await createEvalActors(input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

// One function, exported once for each method this URL does not support.
export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
};
