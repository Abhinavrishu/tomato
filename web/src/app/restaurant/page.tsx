// The restaurant screen: any of the 8 kitchens, with its orders in columns by stage.
// Which moves are allowed is decided by the API, not here.
"use client";

import CityGate, { type ScreenProps } from "../../components/CityGate";
import PersonPicker from "../../components/PersonPicker";
import { rupees, shortId, type OrderStatus } from "../../lib/api";
import type { Engine, LiveOrder } from "../../lib/engine";
import { usePersona, type Kitchen } from "../../lib/session";
import { useAction } from "../../lib/use-action";

const COLUMNS: { title: string; status: OrderStatus; next?: { label: string; status: OrderStatus } }[] = [
  { title: "New", status: "PLACED", next: { label: "Start cooking", status: "ACCEPTED" } },
  { title: "Cooking", status: "ACCEPTED", next: { label: "Food is ready", status: "READY" } },
  { title: "Ready for pickup", status: "READY" },
  { title: "Out for delivery", status: "PICKED_UP" },
];

function riderLine(order: LiveOrder, engine: Engine): string {
  if (order.rider_id) return `${engine.nameOf(order.rider_id)} has this one`;
  if (order.status !== "READY") return `For ${engine.nameOf(order.customer_id)}`;
  if (order.asked.length === 0) return "Looking for a rider";
  return `Asked ${order.asked.map((id) => engine.nameOf(id)).join(", ")}`;
}

function OrderCard({ order, kitchen, engine, byHand, next }: {
  order: LiveOrder; kitchen: Kitchen; engine: Engine; byHand: boolean;
  next?: { label: string; status: OrderStatus };
}) {
  const { error, busy, run } = useAction();
  const move = (status: OrderStatus) => run(() => engine.setStatus(order.id, status, kitchen.token));
  return (
    <li className="slip">
      <p><strong>{shortId(order.id)}</strong> <span>{rupees(order.total)}</span></p>
      <p>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</p>
      <p className="quiet">{riderLine(order, engine)}</p>
      {byHand && next && (
        <button disabled={busy} onClick={() => move(next.status)}>{next.label}</button>
      )}
      {byHand && order.status !== "PICKED_UP" && (
        <button className="plain" disabled={busy} onClick={() => move("CANCELLED")}>Cancel</button>
      )}
      {error && <p className="error">{error}</p>}
    </li>
  );
}

function RestaurantScreen({ city, engine, state }: ScreenProps) {
  const [kitchen, choose] = usePersona("kitchen", city.kitchens);
  const byHand = state.handRun.includes(kitchen.id);
  const orders = state.orders.filter((order) => order.restaurant_id === kitchen.id);
  const done = orders.filter((order) => order.status === "DELIVERED").length;

  return (
    <>
      <PersonPicker label="Kitchen" people={city.kitchens} value={kitchen.id} onChoose={choose} />
      <h1>{kitchen.name}</h1>
      <p>
        {done} delivered. {byHand ? "You run this kitchen now." : "This kitchen runs by itself."}{" "}
        <button className="plain" onClick={() => engine.setHandRun(kitchen.id, !byHand)}>
          {byHand ? "Let it run by itself" : "Run it myself"}
        </button>
      </p>
      <div className="kanban">
        {COLUMNS.map((column) => {
          const here = orders.filter((order) => order.status === column.status);
          return (
            <section key={column.status}>
              <h2>{column.title} <span>{here.length}</span></h2>
              <ul>
                {here.map((order) => (
                  <OrderCard key={order.id} order={order} kitchen={kitchen} engine={engine}
                    byHand={byHand} next={column.next} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

export default function RestaurantPage() {
  return <CityGate>{(props) => <RestaurantScreen {...props} />}</CityGate>;
}
