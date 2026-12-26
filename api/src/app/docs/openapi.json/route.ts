// GET /docs/openapi.json: the OpenAPI document itself.
// Read by the /docs page, and by any tool that wants to know our API.
import { buildOpenApiDocument } from "../../../lib/openapi.ts";

export function GET(): Response {
  return Response.json(buildOpenApiDocument());
}
