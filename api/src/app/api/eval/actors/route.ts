import { getConfig } from "../../../../lib/config.ts";
import { AppError, errorResponse, methodNotAllowed, readJsonBody } from "../../../../lib/errors.ts";
import { createEvalActors } from "../../../../modules/auth/eval-actors.ts";
import { evalActorsRequestSchema } from "../../../../modules/auth/schemas.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    if (getConfig().ENABLE_EVAL !== "true") {
      throw new AppError(404, "NOT_FOUND", "No such endpoint");
    }
    const input = evalActorsRequestSchema.parse(await readJsonBody(request));
    return Response.json(await createEvalActors(input), { status: 201 });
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
