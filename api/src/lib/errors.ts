import { z } from "zod";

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
  console.error(error);
  return jsonError(500, "INTERNAL_ERROR", "Something went wrong", null);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "The request body must be valid JSON");
  }
}

export function methodNotAllowed(): Response {
  return errorResponse(new AppError(405, "METHOD_NOT_ALLOWED", "Method not allowed"));
}
