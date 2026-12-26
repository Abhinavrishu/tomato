// Reads "Authorization: Bearer <token>" and checks the caller's role.
// Protected routes call requireActor() before doing anything else (first used in Phase 2).
import { AppError } from "../../lib/errors.ts";
import { verifyToken, type Actor, type Role } from "./tokens.ts";

const BEARER_PREFIX = "Bearer ";

// Any reason a token fails (forged, expired, garbled) is the same answer: 401.
async function readActor(token: string): Promise<Actor> {
  try {
    return await verifyToken(token);
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "The token is invalid or has expired");
  }
}

export async function requireActor(request: Request, allowedRoles: Role[]): Promise<Actor> {
  const header = request.headers.get("authorization");
  if (header === null || !header.startsWith(BEARER_PREFIX)) {
    throw new AppError(401, "UNAUTHORIZED", "Send the header Authorization: Bearer <token>");
  }
  const actor = await readActor(header.slice(BEARER_PREFIX.length));
  // 401 means "we do not know who you are". 403 means "we know, and you may not do this".
  if (!allowedRoles.includes(actor.role)) {
    throw new AppError(403, "FORBIDDEN", "Your role is not allowed to do this");
  }
  return actor;
}
