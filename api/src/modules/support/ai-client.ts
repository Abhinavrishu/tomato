// One request to the Claude Messages API, over plain fetch (no extra library).
// Used by answer-with-ai.ts. Changing AI provider means changing this file.
import { z } from "zod";
import { getConfig } from "../../lib/config.ts";
import { TOOLS } from "./tools.ts";

const API_URL = "https://api.anthropic.com/v1/messages";

const SYSTEM_PROMPT = `You are the support assistant of Tomato, a food delivery app.
Answer the customer's question in at most three short sentences.
Use the tools to look up facts. Never invent an order, a time or a reason.
Give only the delay reasons the tool returns. If it returns none, say there is no known delay.
You can only read: you cannot cancel, refund or change anything.`;

// looseObject keeps fields we do not use, so blocks can be sent back exactly as received.
const replySchema = z.object({
  stop_reason: z.string(),
  content: z.array(z.looseObject({ type: z.string() })),
});

export type AiReply = z.infer<typeof replySchema>;
export type AiMessage = { role: "user" | "assistant"; content: unknown };

export async function callClaude(messages: AiMessage[], signal: AbortSignal): Promise<AiReply> {
  const config = getConfig();
  if (!config.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");

  const response = await fetch(API_URL, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": config.ANTHROPIC_API_KEY,
      "anthropic-version": "2026-10-21",
      // Lets the API retry on another model if this one declines the question.
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify({
      model: config.SUPPORT_AI_MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      // Low effort: a customer is waiting and the questions are simple.
      output_config: { effort: "low" },
      fallbacks: "default",
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages,
    }),
  });
  if (!response.ok) throw new Error(`The AI service answered ${response.status}`);
  return replySchema.parse(await response.json());
}
