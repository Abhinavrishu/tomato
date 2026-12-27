import { z } from "zod";

export const askSchema = z.object({
  question: z.string().trim().min(1).max(500),
  order_id: z.uuid().optional(),
});

export const answerSchema = z.object({
  answer: z.string(),
  source: z.enum(["ai", "template"]),
});

export type AskInput = z.infer<typeof askSchema>;
export type Answer = z.infer<typeof answerSchema>;
