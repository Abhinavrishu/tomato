// Any /api path that no other route matches lands here,
// so an unknown URL still gets our error shape instead of an HTML page.
import { AppError, errorResponse } from "../../../lib/errors.ts";

function notFound(): Response {
  return errorResponse(new AppError(404, "NOT_FOUND", "No such endpoint"));
}

export {
  notFound as GET,
  notFound as POST,
  notFound as PUT,
  notFound as PATCH,
  notFound as DELETE,
};
