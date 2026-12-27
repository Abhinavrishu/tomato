import { randomUUID } from "node:crypto";
import { signToken } from "../src/modules/auth/tokens.ts";

console.log(await signToken({ id: randomUUID(), role: "admin" }));
