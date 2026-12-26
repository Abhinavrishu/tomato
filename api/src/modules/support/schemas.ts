// Shapes of the support request and reply.
// Used by the support route, ask.ts and openapi.ts.
import { z } from "zod";

export const askSchema = z.object({
  // A length limit, because every character sent to the AI costs money.
  question: z.string().trim().min(1).max(500),
  order_id: z.uuid().optional(),
});

export const answerSchema = z.object({
  answer: z.string(),
  source: z.enum(["ai", "template"]),
});

export type AskInput = z.infer<typeof askSchema>;
export type Answer = z.infer<typeof answerSchema>;
