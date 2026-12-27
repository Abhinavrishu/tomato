import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "./lib/config.ts";

export const config = { matcher: "/api/:path*" };

function addCorsHeaders(headers: Headers, origin: string): void {
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
  headers.set("Vary", "Origin");
}

export function proxy(request: NextRequest): Response {
  const { WEB_ORIGIN } = getConfig();
  const isAllowed = request.headers.get("origin") === WEB_ORIGIN;

  if (request.method === "OPTIONS") {
    const preflight = new Response(null, { status: 204 });
    if (isAllowed) addCorsHeaders(preflight.headers, WEB_ORIGIN);
    return preflight;
  }
  const response = NextResponse.next();
  if (isAllowed) addCorsHeaders(response.headers, WEB_ORIGIN);
  return response;
}
