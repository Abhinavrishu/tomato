// CORS: lets only the web app (WEB_ORIGIN) call this API from a browser.
// Next.js runs this file before every request under /api.
import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "./lib/config.ts";

export const config = { matcher: "/api/:path*" };

function addCorsHeaders(headers: Headers, origin: string): void {
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
  // The reply depends on who asked, so a cache must not reuse it for another website.
  headers.set("Vary", "Origin");
}

export function proxy(request: NextRequest): Response {
  const { WEB_ORIGIN } = getConfig();
  const isAllowed = request.headers.get("origin") === WEB_ORIGIN;

  // Before a cross-site request with a token, the browser first asks with OPTIONS.
  if (request.method === "OPTIONS") {
    const preflight = new Response(null, { status: 204 });
    if (isAllowed) addCorsHeaders(preflight.headers, WEB_ORIGIN);
    return preflight;
  }
  const response = NextResponse.next();
  if (isAllowed) addCorsHeaders(response.headers, WEB_ORIGIN);
  return response;
}
