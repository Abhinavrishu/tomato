import { AppError } from "../../lib/errors.ts";
import { verifyToken, type Actor, type Role } from "./tokens.ts";

const BEARER_PREFIX = "Bearer ";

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
  if (!allowedRoles.includes(actor.role)) {
    throw new AppError(403, "FORBIDDEN", "Your role is not allowed to do this");
  }
  return actor;
}
