// Prints a token for an admin, because the brief has no way to log in as one.
// Run by hand: npm run admin-token
import { randomUUID } from "node:crypto";
import { signToken } from "../src/modules/auth/tokens.ts";

// Admins have no table: the signed role inside the token is what gives the rights.
console.log(await signToken({ id: randomUUID(), role: "admin" }));
