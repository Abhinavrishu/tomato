// The rider screen: any of the 24 riders, with their offers and deliveries.
// The rider moves by themselves; by hand means you answer offers and confirm each stop.
"use client";

import CityGate, { type ScreenProps } from "../../components/CityGate";
import PersonPicker from "../../components/PersonPicker";
import { shortId } from "../../lib/api";
import { distanceKm, type Engine, type LiveOrder, type LiveRider, type Offer } from "../../lib/engine";
import { usePersona } from "../../lib/session";
import { useAction } from "../../lib/use-action";

function OfferCard({ offer, rider, order, engine, byHand }: {
  offer: Offer; rider: LiveRider; order: LiveOrder | undefined; engine: Engine; byHand: boolean;
}) {
  const { error, busy, run } = useAction();
  return (
    <li className="slip offer">
      <p><strong>New offer {shortId(offer.order_id)}</strong></p>
      {order && (
        <p>
          Collect from {engine.nameOf(order.restaurant_id)},{" "}
          {distanceKm(rider.point, engine.targetOf(order)).toFixed(1)} km away
        </p>
      )}
      <p className="quiet">It goes to another rider after 30 seconds.</p>
      {byHand && (
        <button disabled={busy} onClick={() => run(() => engine.accept(rider.id, offer))}>
          Accept
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </li>
  );
}

function DeliveryCard({ order, rider, engine, byHand }: {
  order: LiveOrder; rider: LiveRider; engine: Engine; byHand: boolean;
}) {
  const { error, busy, run } = useAction();
  const carrying = order.status === "PICKED_UP";
  const goal = engine.nameOf(carrying ? order.customer_id : order.restaurant_id);
  const next = carrying ? "DELIVERED" : "PICKED_UP";
  return (
    <li className="slip">
      <p><strong>{shortId(order.id)}</strong></p>
      <p>
        {carrying ? "Take it to" : "Collect from"} {goal},{" "}
        {distanceKm(rider.point, engine.targetOf(order)).toFixed(1)} km away
      </p>
      {byHand && (
        <button disabled={busy} onClick={() => run(() => engine.setStatus(order.id, next, rider.token))}>
          {carrying ? "Delivered" : "Picked up"}
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </li>
  );
}

function RiderScreen({ city, engine, state }: ScreenProps) {
  const [person, choose] = usePersona("rider", city.riders);
  const rider = state.riders.find((one) => one.id === person.id);
  if (rider === undefined) return null;
  const byHand = state.handRun.includes(rider.id);
  const jobs = engine.jobsOf(rider.id);
  const offline = rider.offlineUntil > Date.now();

  return (
    <>
      <PersonPicker label="Rider" people={city.riders} value={rider.id} onChoose={choose} />
      <h1>{rider.name} has {jobs.length} of 2 orders</h1>
      <p>
        {offline ? "No signal right now. " : ""}
        {byHand ? "You answer the offers now." : "This rider works alone."}{" "}
        <button className="plain" onClick={() => engine.setHandRun(rider.id, !byHand)}>
          {byHand ? "Let them work alone" : "Answer offers myself"}
        </button>
      </p>
      <ul className="slips">
        {rider.offers.map((offer) => (
          <OfferCard key={offer.offer_id} offer={offer} rider={rider} engine={engine}
            order={state.orders.find((order) => order.id === offer.order_id)} byHand={byHand} />
        ))}
        {jobs.map((order) => (
          <DeliveryCard key={order.id} order={order} rider={rider} engine={engine} byHand={byHand} />
        ))}
      </ul>
      {rider.offers.length === 0 && jobs.length === 0 && (
        <p className="quiet">
          Waiting for an offer. Offers go to the nearest free rider, and only when food is ready.
          {state.pace === "paused" && " No new orders are coming in: choose a busier time on the home screen."}
        </p>
      )}
    </>
  );
}

export default function RiderPage() {
  return <CityGate>{(props) => <RiderScreen {...props} />}</CityGate>;
}
