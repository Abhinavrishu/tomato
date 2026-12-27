import { z } from "zod";

const configSchema = z.object({
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  WEBHOOK_SECRET: z.string().min(16),
  WEB_ORIGIN: z.url().transform((value) => new URL(value).origin),
  ENABLE_EVAL: z.enum(["true", "false"]).default("false"),
  ANTHROPIC_API_KEY: z.string().optional(),
  SUPPORT_AI_MODEL: z.string().default("claude-opus-5-6"),
});

export type Config = z.infer<typeof configSchema>;

export function getConfig(): Config {
  const result = configSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Bad environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
