// The one error shape of this API: {"error":{"code","message","details"}}.
// Modules throw AppError; every route passes what it catches to errorResponse().
import { z } from "zod";

// Extending Error keeps the stack trace and lets us test with `instanceof`.
export class AppError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function jsonError(status: number, code: string, message: string, details: unknown): Response {
  return Response.json({ error: { code, message, details } }, { status });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return jsonError(error.status, error.code, error.message, error.details);
  }
  if (error instanceof z.ZodError) {
    return jsonError(400, "VALIDATION_ERROR", "The request is not valid", error.issues);
  }
  // Anything else is our bug. Log it, but never send it: it may contain SQL or secrets.
  console.error(error);
  return jsonError(500, "INTERNAL_ERROR", "Something went wrong", null);
}

// A body that is not JSON is the caller's mistake (400), not a crash (500).
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "The request body must be valid JSON");
  }
}

// Next.js answers a wrong method with an empty 405. Routes export this to keep our shape.
export function methodNotAllowed(): Response {
  return errorResponse(new AppError(405, "METHOD_NOT_ALLOWED", "Method not allowed"));
}
