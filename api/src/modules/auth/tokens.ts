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
  const { payload } = await jwtVerify(token, getSecretKey(), { algorithms: ["HS256"] });
  return actorSchema.parse({ id: payload.sub, role: payload.role });
}
