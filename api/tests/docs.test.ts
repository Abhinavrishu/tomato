// Checks the /docs page, and that the OpenAPI document really comes from the Zod schemas.
// Run with: npm test
import { describe, expect, it } from "vitest";
import { GET as getOpenApiJson } from "../src/app/docs/openapi.json/route.ts";
import { GET as getDocsPage } from "../src/app/docs/route.ts";
import { buildOpenApiDocument } from "../src/lib/openapi.ts";

describe("docs", () => {
  it("serves a page that loads the OpenAPI document", async () => {
    const response = getDocsPage();

    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("/docs/openapi.json");
  });

  it("serves the document as JSON", async () => {
    const response = getOpenApiJson();

    expect(await response.json()).toMatchObject({ openapi: "3.1.0" });
  });

  it("describes the eval request with the fields of its Zod schema", () => {
    const operation = buildOpenApiDocument().paths["/api/eval/actors"].post;
    const schema = operation.requestBody.content["application/json"].schema;

    expect(Object.keys(schema.properties ?? {})).toEqual([
      "riders",
      "restaurants",
      "customers",
      "near",
      "rider_capacity",
    ]);
  });
});
