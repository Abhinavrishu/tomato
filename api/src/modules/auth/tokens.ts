// Creates and checks login tokens (JWT: signed text that says who you are).
// Used by require-actor.ts, eval-actors.ts and scripts/admin-token.ts.
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { TOKEN_LIFETIME } from "../../lib/assumptions.ts";
import { getConfig } from "../../lib/config.ts";

const actorSchema = z.object({
  id: z.uuid(),
  role: z.enum(["customer", "restaurant", "rider", "admin"]),
});

export type Actor = z.infer<typeof actorSchema>;
export type Role = Actor["role"];

// jose wants the secret as bytes, not as a string.
function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getConfig().JWT_SECRET);
}

export async function signToken(actor: Actor): Promise<string> {
  const unsigned = new SignJWT({ role: actor.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(actor.id)
    .setIssuedAt()
    .setExpirationTime(TOKEN_LIFETIME);
  return await unsigned.sign(getSecretKey());
}

export async function verifyToken(token: string): Promise<Actor> {
  // Throws on a wrong signature or an expired token.
  // Naming the algorithm stops a forged token from choosing how it is checked.
  const { payload } = await jwtVerify(token, getSecretKey(), { algorithms: ["HS256"] });
  return actorSchema.parse({ id: payload.sub, role: payload.role });
}
