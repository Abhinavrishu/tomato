// Checks that only WEB_ORIGIN gets permission to call the API from a browser.
// Run with: npm test
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { getConfig } from "../src/lib/config.ts";
import { proxy } from "../src/proxy.ts";

// A preflight is the OPTIONS question a browser asks before the real request.
function preflight(origin: string): Response {
  const init = { method: "OPTIONS", headers: { origin } };
  return proxy(new NextRequest("http://test/api/eval/actors", init));
}

describe("CORS", () => {
  it("allows the web app", () => {
    const { WEB_ORIGIN } = getConfig();

    const response = preflight(WEB_ORIGIN);

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(WEB_ORIGIN);
  });

  it("gives no permission to another website", () => {
    const response = preflight("https://evil.example");

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });
});
