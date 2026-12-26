// The facts about a customer's orders. Every query here only reads.
// Used by tools.ts (for the AI) and ask.ts (for the template answer).
import { getPool } from "../../lib/db.ts";
import { findOrder } from "../orders/store.ts";
import { buildSnapshot } from "../tracking/snapshot.ts";
import { delayReasons } from "./delay-reasons.ts";

export type OrderFacts = {
  order_id: string;
  status: string;
  payment_status: string;
  total_rupees: number;
  eta_minutes: number | null;
  delay_reasons: string[];
};

export async function listRecentOrderIds(customerId: string): Promise<string[]> {
  const result = await getPool().query<{ id: string }>(
    "SELECT id FROM orders WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 5",
    [customerId],
  );
  return result.rows.map((row) => row.id);
}

// Returns null when the order is not this customer's, exactly as if it did not exist.
export async function readOrderFacts(
  customerId: string, orderId: string,
): Promise<OrderFacts | null> {
  const owned = await getPool().query(
    "SELECT 1 FROM orders WHERE id = $1 AND customer_id = $2", [orderId, customerId],
  );
  if (owned.rowCount === 0) return null;

  const order = await findOrder(getPool(), orderId);
  const snapshot = await buildSnapshot(orderId);
  // No rider id or coordinates: the AI only needs what it may tell the customer.
  return {
    order_id: order.id,
    status: order.status,
    payment_status: order.payment_status,
    total_rupees: order.total / 100,
    eta_minutes: snapshot.eta_seconds === null ? null : Math.ceil(snapshot.eta_seconds / 60),
    delay_reasons: delayReasons({
      status: order.status,
      createdAt: order.created_at,
      acceptedAt: order.accepted_at,
      hasRider: order.rider_id !== null,
      riderSignal: snapshot.rider_location !== null,
    }),
  };
}
