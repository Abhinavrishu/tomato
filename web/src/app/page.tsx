// The live city: every kitchen, rider and order at the same time.
// The first screen anyone opens. It also creates the city's test accounts.
"use client";

import { useState } from "react";
import Board from "../components/Board";
import { CityNotice } from "../components/CityGate";
import CityMap from "../components/CityMap";
import Experiments from "../components/Experiments";
import { rupees, shortId } from "../lib/api";
import {
  isOpen, needsRider, useEngine, type CityEvent, type CityState, type Engine, type LiveOrder,
  type Pace,
} from "../lib/engine";
import { createCity, useCity, type City } from "../lib/session";
import { useAction } from "../lib/use-action";

const PACES: { pace: Pace; label: string }[] = [
  { pace: "paused", label: "No new orders" },
  { pace: "steady", label: "Quiet afternoon" },
  { pace: "dinner", label: "Dinner time" },
  { pace: "rush", label: "Rush hour" },
];

function Welcome({ onOpen }: { onOpen: (city: City) => void }) {
  const { error, busy, run } = useAction();
  return (
    <div className="welcome">
      <h1>Eight kitchens, 24 riders, 32 hungry customers.</h1>
      <p>
        Open the city and watch every order find a rider. Then cut off riders, flood the
        kitchens, or take over any role yourself.
      </p>
      <button disabled={busy} onClick={() => run(async () => onOpen(await createCity()))}>
        {busy ? "Opening the city…" : "Open the city"}
      </button>
      {error && <p className="error">The city could not open: {error}</p>}
    </div>
  );
}

function Headline({ state }: { state: CityState }) {
  const open = state.orders.filter(isOpen);
  const waiting = open.filter(needsRider).length;
  const online = state.riders.filter((rider) => rider.offlineUntil < Date.now()).length;
  const busy = new Set(open.map((order) => order.rider_id).filter(Boolean)).size;
  return (
    <header>
      <h1>{open.length} {open.length === 1 ? "order" : "orders"} open, {waiting} looking for a rider</h1>
      <p>
        {busy} of {online} riders are busy. {state.delivered} delivered and {state.cancelled}{" "}
        cancelled so far. Most orders one rider has held: {state.mostHeld}, and the limit is 2.
      </p>
    </header>
  );
}

function PacePicker({ engine, pace }: { engine: Engine; pace: Pace }) {
  return (
    <fieldset className="paces">
      <legend>How busy is it?</legend>
      {PACES.map((one) => (
        <label key={one.pace}>
          <input type="radio" name="pace" checked={pace === one.pace}
            onChange={() => engine.setPace(one.pace)} />
          <span>{one.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function OrderStory({ order, engine, onClose }: {
  order: LiveOrder; engine: Engine; onClose: () => void;
}) {
  const asked = order.asked.map((id) => engine.nameOf(id)).join(", then ");
  return (
    <div className="story">
      <p>
        <strong>{shortId(order.id)}</strong>{" "}
        {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")} for{" "}
        {rupees(order.total)}, from {engine.nameOf(order.restaurant_id)} to{" "}
        {engine.nameOf(order.customer_id)}.{" "}
        {asked ? `Riders asked: ${asked}.` : "No rider asked yet."}
      </p>
      <button className="plain" onClick={onClose}>Show all orders</button>
    </div>
  );
}

function Activity({ events, onSelect }: {
  events: CityEvent[]; onSelect: (orderId: string) => void;
}) {
  return (
    <section>
      <h2>What just happened</h2>
      {events.length === 0 && <p className="quiet">Nothing yet. The first orders arrive in a few seconds.</p>}
      <ul className="activity" tabIndex={0} aria-label="Recent activity">
        {events.map((event) => (
          <li key={event.id}>
            {event.orderId
              ? <button className="ticket" onClick={() => onSelect(event.orderId!)}>
                  {shortId(event.orderId)}
                </button>
              : <span />}
            <span>{event.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LiveCity({ city, onReplace }: { city: City; onReplace: (city: City) => void }) {
  const [engine, state] = useEngine(city);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { error, busy, run } = useAction();
  // A finished order has no journey left to show.
  const selected = state.orders.find((order) => order.id === selectedId && isOpen(order)) ?? null;

  return (
    <div className="city">
      <div className="field">
        <CityMap city={city} state={state} selected={selected} />
        <ul className="legend">
          <li><i className="key-kitchen" />Kitchen, with orders inside</li>
          <li><i className="key-free" />Free rider</li>
          <li><i className="key-busy" />Rider carrying orders</li>
          <li><i className="key-asking" />Asking a rider</li>
        </ul>
      </div>
      <div className="side">
        <CityNotice engine={engine} state={state} />
        <Headline state={state} />
        {/* Buttons that cannot work here must not look as if they do. */}
        <fieldset className="controls" disabled={state.phase === "elsewhere"}>
          <PacePicker engine={engine} pace={state.pace} />
          <Board orders={state.orders} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
          {selected && (
            <OrderStory order={selected} engine={engine} onClose={() => setSelectedId(null)} />
          )}
          <div className="pair">
            <Activity events={state.events} onSelect={setSelectedId} />
            <Experiments engine={engine} />
          </div>
        </fieldset>
        <p className="quiet">
          Keep this tab in front: browsers slow down hidden tabs.{" "}
          <button className="link" disabled={busy}
            onClick={() => run(async () => onReplace(await createCity()))}>
            Start over with a new city
          </button>
        </p>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

export default function HomePage() {
  const [city, setCity] = useCity();
  if (city === undefined) return null;
  if (city === null) return <Welcome onOpen={setCity} />;
  return <LiveCity key={city.createdAt} city={city} onReplace={setCity} />;
}
