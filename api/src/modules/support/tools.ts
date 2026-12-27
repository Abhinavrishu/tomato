import { z } from "zod";
import { listRecentOrderIds, readOrderFacts } from "./facts.ts";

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

export async function runTool(customerId: string, name: string, input: unknown): Promise<string> {
  if (name === "list_my_orders") {
    return JSON.stringify(await listRecentOrderIds(customerId));
  }
  if (name !== "get_order") return "Unknown tool";
  const parsed = getOrderInput.safeParse(input);
  if (!parsed.success) return "order_id must be an order id";
  const facts = await readOrderFacts(customerId, parsed.data.order_id);
  return facts === null ? "Order not found" : JSON.stringify(facts);
}
