// All open orders, one row for each stage of a delivery.
// Used by the home screen. Clicking an order follows it on the map.
"use client";

import { shortId, type Order } from "../lib/api";
import { isOpen, type LiveOrder } from "../lib/engine";

const STAGES: { label: string; holds: (order: Order) => boolean }[] = [
  { label: "New", holds: (order) => order.status === "PLACED" },
  { label: "Cooking", holds: (order) => order.status === "ACCEPTED" },
  { label: "Finding a rider", holds: (order) => order.status === "READY" && !order.rider_id },
  { label: "Rider on the way", holds: (order) => order.status === "READY" && !!order.rider_id },
  { label: "Out for delivery", holds: (order) => order.status === "PICKED_UP" },
];

export default function Board({ orders, selectedId, onSelect }: {
  orders: LiveOrder[]; selectedId: string | null; onSelect: (id: string | null) => void;
}) {
  const open = orders.filter(isOpen);
  return (
    <ol className="board">
      {STAGES.map((stage) => {
        const here = open.filter(stage.holds);
        return (
          <li key={stage.label}>
            <span className="stage">{stage.label}</span>
            <strong>{here.length}</strong>
            <span className="tickets">
              {here.map((order) => (
                <button key={order.id} aria-pressed={order.id === selectedId}
                  className={order.asked.length > 1 ? "ticket retried" : "ticket"}
                  title={order.asked.length > 1 ? `${order.asked.length} riders asked` : undefined}
                  onClick={() => onSelect(order.id === selectedId ? null : order.id)}>
                  {shortId(order.id)}
                </button>
              ))}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
