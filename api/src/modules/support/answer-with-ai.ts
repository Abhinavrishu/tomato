import { z } from "zod";
import { callClaude, type AiMessage, type AiReply } from "./ai-client.ts";
import { runTool } from "./tools.ts";

const MAX_ROUNDS = 4;
const DEADLINE_MILLISECONDS = 25_000;

const textBlockSchema = z.object({ type: z.literal("text"), text: z.string() });
const toolUseSchema = z.object({
  type: z.literal("tool_use"), id: z.string(), name: z.string(), input: z.unknown(),
});

function readText(reply: AiReply): string {
  const texts: string[] = [];
  for (const block of reply.content) {
    const text = textBlockSchema.safeParse(block);
    if (text.success) texts.push(text.data.text);
  }
  const answer = texts.join("\n").trim();
  if (answer === "") throw new Error("The AI gave no text");
  return answer;
}

async function runRequestedTools(customerId: string, reply: AiReply): Promise<AiMessage> {
  const results = [];
  for (const block of reply.content) {
    const call = toolUseSchema.safeParse(block);
    if (!call.success) continue;
    const content = await runTool(customerId, call.data.name, call.data.input);
    results.push({ type: "tool_result", tool_use_id: call.data.id, content });
  }
  return { role: "user", content: results };
}

export async function answerWithAi(customerId: string, question: string): Promise<string> {
  const signal = AbortSignal.timeout(DEADLINE_MILLISECONDS);
  const messages: AiMessage[] = [{ role: "user", content: question }];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const reply = await callClaude(messages, signal);
    if (reply.stop_reason === "end_turn") return readText(reply);
    if (reply.stop_reason !== "tool_use") throw new Error(`AI stopped: ${reply.stop_reason}`);
    messages.push({ role: "assistant", content: reply.content });
    messages.push(await runRequestedTools(customerId, reply));
  }
  throw new Error("The AI used too many tool rounds");
}
