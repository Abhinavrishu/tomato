// Reads every setting from environment variables and checks it.
// Used by anything that needs a URL or a secret: db, redis, tokens, proxy, routes, worker.
import { z } from "zod";

const configSchema = z.object({
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  // A short secret can be guessed, and then anyone can make their own tokens.
  JWT_SECRET: z.string().min(32),
  // Shared with the payment provider; used to check webhook signatures.
  WEBHOOK_SECRET: z.string().min(16),
  // Browsers send an origin without a trailing slash, so we trim the URL down to that.
  WEB_ORIGIN: z.url().transform((value) => new URL(value).origin),
  ENABLE_EVAL: z.enum(["true", "false"]).default("false"),
  // Optional: without it, support answers come from the template.
  ANTHROPIC_API_KEY: z.string().optional(),
  SUPPORT_AI_MODEL: z.string().default("claude-opus-5-6"),
});

export type Config = z.infer<typeof configSchema>;

// A function, not a constant: `next build` imports our files before any settings exist.
export function getConfig(): Config {
  const result = configSchema.safeParse(process.env);
  if (!result.success) {
    // A plain Error on purpose: errorResponse() would blame a ZodError on the caller.
    throw new Error(`Bad environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
