// The only things the AI can do: list this customer's orders and read one. No writes.
// Used by ai-client.ts (the descriptions) and answer-with-ai.ts (running them).
import { z } from "zod";
import { listRecentOrderIds, readOrderFacts } from "./facts.ts";

// Neither tool takes a customer id. The model cannot choose whose data to read.
export const TOOLS = [
  {
    name: "list_my_orders",
    description: "The ids of this customer's 5 newest orders, newest first.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_order",
    description: "Status, payment, total, ETA and delay reasons of one of this customer's orders.",
    input_schema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
      additionalProperties: false,
    },
  },
];

const getOrderInput = z.object({ order_id: z.uuid() });

// customerId comes from the login token, never from the model's input.
export async function runTool(customerId: string, name: string, input: unknown): Promise<string> {
  if (name === "list_my_orders") {
    return JSON.stringify(await listRecentOrderIds(customerId));
  }
  if (name !== "get_order") return "Unknown tool";
  // The model's input is checked like any request from outside.
  const parsed = getOrderInput.safeParse(input);
  if (!parsed.success) return "order_id must be an order id";
  const facts = await readOrderFacts(customerId, parsed.data.order_id);
  return facts === null ? "Order not found" : JSON.stringify(facts);
}
