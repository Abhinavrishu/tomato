// Checks who gets in: a good token, and missing, expired, forged and wrong-role ones.
// Run with: npm test
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { getConfig } from "../src/lib/config.ts";
import { requireActor } from "../src/modules/auth/require-actor.ts";
import { signToken } from "../src/modules/auth/tokens.ts";

const riderId = "11111111-1111-4111-8111-111111111111";

function requestWithToken(token: string): Request {
  return new Request("http://test", { headers: { Authorization: `Bearer ${token}` } });
}

// Signs a token by hand, so a test can pick a wrong secret or an expiry in the past.
async function signByHand(secret: string, expiry: string): Promise<string> {
  const unsigned = new SignJWT({ role: "rider" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(riderId)
    .setExpirationTime(expiry);
  return await unsigned.sign(new TextEncoder().encode(secret));
}

describe("requireActor", () => {
  it("accepts a good token and returns who it is", async () => {
    const token = await signToken({ id: riderId, role: "rider" });

    const actor = await requireActor(requestWithToken(token), ["rider"]);

    expect(actor).toEqual({ id: riderId, role: "rider" });
  });

  it("answers 401 when there is no token", async () => {
    const request = new Request("http://test");

    await expect(requireActor(request, ["rider"])).rejects.toMatchObject({ status: 401 });
  });

  it("answers 401 for an expired token", async () => {
    const token = await signByHand(getConfig().JWT_SECRET, "1 minute ago");

    const result = requireActor(requestWithToken(token), ["rider"]);

    await expect(result).rejects.toMatchObject({ status: 401 });
  });

  it("answers 401 for a token signed with another secret", async () => {
    const token = await signByHand("an-attackers-own-secret-of-32-characters", "1 hour");

    const result = requireActor(requestWithToken(token), ["rider"]);

    await expect(result).rejects.toMatchObject({ status: 401 });
  });

  it("answers 403 when the role is not allowed", async () => {
    const token = await signToken({ id: riderId, role: "rider" });

    const result = requireActor(requestWithToken(token), ["restaurant", "admin"]);

    await expect(result).rejects.toMatchObject({ status: 403 });
  });
});
