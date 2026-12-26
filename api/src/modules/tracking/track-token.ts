// A short-lived token that opens the live tracking of one order and nothing else.
// EventSource cannot send headers, so this one travels in the URL.
import { jwtVerify, SignJWT } from "jose";
import { TRACK_TOKEN_LIFETIME } from "../../lib/assumptions.ts";
import { getConfig } from "../../lib/config.ts";
import { AppError } from "../../lib/errors.ts";

function secretKey(): Uint8Array {
  return new TextEncoder().encode(getConfig().JWT_SECRET);
}

// It has no role, so requireActor() rejects it: it cannot be used as a login.
export async function signTrackToken(orderId: string): Promise<string> {
  return await new SignJWT({ scope: "track" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(orderId)
    .setExpirationTime(TRACK_TOKEN_LIFETIME)
    .sign(secretKey());
}

async function readClaims(token: string): Promise<{ scope?: unknown; sub?: string }> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload;
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "The tracking token is invalid or has expired");
  }
}

export async function assertTrackToken(token: string, orderId: string): Promise<void> {
  const claims = await readClaims(token);
  if (claims.scope !== "track" || claims.sub !== orderId) {
    throw new AppError(401, "UNAUTHORIZED", "This token is not for tracking this order");
  }
}
