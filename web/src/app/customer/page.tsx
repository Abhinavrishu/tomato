// The customer screen: choose a kitchen, order, and follow several orders at once.
// While you play a customer, the city never places orders for them.
"use client";

import { useState } from "react";
import CityGate, { type ScreenProps } from "../../components/CityGate";
import PersonPicker from "../../components/PersonPicker";
import SupportBox from "../../components/SupportBox";
import Tracking from "../../components/Tracking";
import { rupees, shortId, type Order } from "../../lib/api";
import { distanceKm, isOpen, type Engine } from "../../lib/engine";
import { usePersona, type Person } from "../../lib/session";
import { useAction } from "../../lib/use-action";
import Menu from "./Menu";

function OrderDetails({ order, customer, engine }: {
  order: Order; customer: Person; engine: Engine;
}) {
  const { error, busy, run } = useAction();
  // A customer may cancel only before the food is ready. The API enforces this too.
  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
  return (
    <div className="details">
      <Tracking orderId={order.id} token={customer.token} />
      {order.rider_id && <p>{engine.nameOf(order.rider_id)} is your rider.</p>}
      {canCancel && (
        <button className="plain" disabled={busy}
          onClick={() => run(() => engine.setStatus(order.id, "CANCELLED", customer.token))}>
          Cancel order
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <SupportBox orderId={order.id} token={customer.token} />
    </div>
  );
}

function CustomerScreen({ city, engine, state }: ScreenProps) {
  const [customer, choose] = usePersona("customer", city.customers);
  const [kitchenId, setKitchenId] = useState(city.kitchens[0].id);
  const [openId, setOpenId] = useState<string | null>(null);
  const kitchen = city.kitchens.find((one) => one.id === kitchenId)!;
  const mine = state.orders.filter((order) => order.customer_id === customer.id).reverse();
  const waitingAt = (id: string) => state.orders.filter((order) =>
    order.restaurant_id === id && isOpen(order) && order.status !== "PICKED_UP").length;

  return (
    <>
      <PersonPicker label="Ordering as" people={city.customers} value={customer.id}
        onChoose={(id) => { choose(id); setOpenId(null); }} />
      <div className="columns">
        <section>
          <h1>Where from?</h1>
          <ul className="choices">
            {city.kitchens.map((one) => (
              <li key={one.id}>
                <button aria-pressed={one.id === kitchenId} onClick={() => setKitchenId(one.id)}>
                  <strong>{one.name}</strong>
                  <span>
                    {distanceKm(one.point, customer.point).toFixed(1)} km away,{" "}
                    {waitingAt(one.id)} orders ahead
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{kitchen.name}</h2>
          {/* key: another customer or kitchen starts with an empty basket. */}
          <Menu key={customer.id + kitchen.id} engine={engine} customer={customer}
            kitchen={kitchen} onPlaced={setOpenId} />
          <h2>{customer.name}’s orders</h2>
          {mine.length === 0 && <p className="quiet">None yet. Order from two kitchens to see them race.</p>}
          {mine.map((order) => (
            <div key={order.id} className="order">
              <button className="summary" aria-expanded={order.id === openId}
                onClick={() => setOpenId(order.id === openId ? null : order.id)}>
                <strong>{shortId(order.id)}</strong>
                <span>{engine.nameOf(order.restaurant_id)}</span>
                <span>{rupees(order.total)}</span>
                <span className={`badge ${order.status}`}>{order.status.replace("_", " ").toLowerCase()}</span>
              </button>
              {/* Only one open at a time: every live stream holds a browser connection. */}
              {order.id === openId && (
                <OrderDetails order={order} customer={customer} engine={engine} />
              )}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}

export default function CustomerPage() {
  return <CityGate>{(props) => <CustomerScreen {...props} />}</CityGate>;
}
