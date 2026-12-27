import { buildOpenApiDocument } from "../../../lib/openapi.ts";

export function GET(): Response {
  return Response.json(buildOpenApiDocument());
}
