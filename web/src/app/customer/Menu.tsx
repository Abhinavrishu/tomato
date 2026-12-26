// One kitchen's menu: choose quantities and place the order.
// Used by the customer page.
"use client";

import { useRef, useState } from "react";
import { rupees } from "../../lib/api";
import type { Engine } from "../../lib/engine";
import type { Kitchen, Person } from "../../lib/session";
import { useAction } from "../../lib/use-action";

export default function Menu({ engine, customer, kitchen, onPlaced }: {
  engine: Engine; customer: Person; kitchen: Kitchen; onPlaced: (orderId: string) => void;
}) {
  const [quantities, setQuantities] = useState(kitchen.dishes.map(() => 0));
  const { error, busy, run } = useAction();
  // The same key is sent again if the button is clicked twice or the network fails,
  // so the API creates only one order.
  const key = useRef(crypto.randomUUID());
  const items = kitchen.dishes
    .map((dish, index) => ({ ...dish, quantity: quantities[index] }))
    .filter((dish) => dish.quantity > 0);
  // For display only. The server computes the real total.
  const total = items.reduce((sum, dish) => sum + dish.price * dish.quantity, 0);

  function change(index: number, by: number): void {
    // A different basket is a different order, so it needs a new key.
    key.current = crypto.randomUUID();
    setQuantities(quantities.map((old, position) =>
      (position === index ? Math.min(20, Math.max(0, old + by)) : old)));
  }

  async function order(): Promise<void> {
    await run(async () => {
      onPlaced(await engine.placeOrder(customer, kitchen, items, key.current));
      key.current = crypto.randomUUID();
      setQuantities(kitchen.dishes.map(() => 0));
    });
  }

  return (
    <div className="menu">
      {kitchen.dishes.map((dish, index) => (
        <div key={dish.name} className="dish">
          <span>{dish.name}</span>
          <span className="quiet">{rupees(dish.price)}</span>
          <span className="stepper">
            <button className="plain" onClick={() => change(index, -1)}
              disabled={quantities[index] === 0} aria-label={`One less ${dish.name}`}>−</button>
            <output>{quantities[index]}</output>
            <button className="plain" onClick={() => change(index, 1)}
              aria-label={`One more ${dish.name}`}>+</button>
          </span>
        </div>
      ))}
      <button onClick={order} disabled={total === 0 || busy}>
        {total === 0 ? "Place order" : `Place order for ${rupees(total)}`}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
