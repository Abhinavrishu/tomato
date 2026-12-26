// Answers a support question: the AI if it works, a fixed template if it does not.
// Used by POST /api/support/ask.
import { AppError } from "../../lib/errors.ts";
import { answerWithAi } from "./answer-with-ai.ts";
import { listRecentOrderIds, readOrderFacts, type OrderFacts } from "./facts.ts";
import type { Answer, AskInput } from "./schemas.ts";

function templateText(facts: OrderFacts | null): string {
  if (facts === null) return "You have no orders yet.";
  const parts = [`Your order is ${facts.status.replace("_", " ").toLowerCase()}.`];
  if (facts.eta_minutes !== null) {
    parts.push(`It should arrive in about ${facts.eta_minutes} minutes.`);
  }
  parts.push(...facts.delay_reasons);
  return parts.join(" ");
}

export async function askSupport(customerId: string, input: AskInput): Promise<Answer> {
  // Checked before the AI is called, so someone else's order id never reaches it.
  const orderId = input.order_id ?? (await listRecentOrderIds(customerId))[0];
  const facts = orderId === undefined ? null : await readOrderFacts(customerId, orderId);
  if (input.order_id !== undefined && facts === null) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const about = input.order_id === undefined ? "" : `\n(About order ${input.order_id})`;
  try {
    return { answer: await answerWithAi(customerId, input.question + about), source: "ai" };
  } catch (error) {
    // The customer still gets an answer; the reason is only for our log.
    console.error("AI answer failed:", error instanceof Error ? error.message : error);
    return { answer: templateText(facts), source: "template" };
  }
}
