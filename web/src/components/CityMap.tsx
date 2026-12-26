// The live map: kitchens, moving riders, and a line for where each rider is heading.
// Used by the home screen.
"use client";

import { AREAS } from "../lib/city-data";
import { isOpen, needsRider, type CityState, type LiveOrder, type LiveRider } from "../lib/engine";
import type { City, Point } from "../lib/session";

// One unit on the map is 10 metres.
const UNITS_PER_KM = 100;
const EDGE_KM = 1.35;
const KM_PER_LAT = 111.32;
const KM_PER_LNG = 111.32 * Math.cos((12.95 * Math.PI) / 180);
const NORTH = Math.max(...AREAS.map((area) => area.lat));
const SOUTH = Math.min(...AREAS.map((area) => area.lat));
const WEST = Math.min(...AREAS.map((area) => area.lng));
const EAST = Math.max(...AREAS.map((area) => area.lng));
const WIDTH = ((EAST - WEST) * KM_PER_LNG + 2 * EDGE_KM) * UNITS_PER_KM;
const HEIGHT = ((NORTH - SOUTH) * KM_PER_LAT + 2 * EDGE_KM) * UNITS_PER_KM;

// Main roads, as pairs of positions in AREAS. Only for orientation: riders go straight.
const ROADS = [[0, 1], [0, 3], [0, 4], [1, 2], [1, 3], [2, 3], [2, 5], [3, 4], [3, 5], [4, 6],
  [5, 6], [5, 7], [6, 7], [2, 7]];

type Spot = { x: number; y: number };

function place(point: Point, shift: number): Spot {
  return {
    x: ((point.lng - shift - WEST) * KM_PER_LNG + EDGE_KM) * UNITS_PER_KM,
    y: ((NORTH - point.lat) * KM_PER_LAT + EDGE_KM) * UNITS_PER_KM,
  };
}

// Riders stand around a spot, not on it, so a parked rider never hides a kitchen's number.
const STAND_APART = 36;

function standNear(spot: Spot, index: number): Spot {
  // 2.4 radians apart: neighbours in the list land on different sides.
  return {
    x: spot.x + Math.cos(index * 2.4) * STAND_APART,
    y: spot.y + Math.sin(index * 2.4) * STAND_APART,
  };
}

function Line({ from, to, kind }: { from: Spot; to: Spot; kind: string }) {
  return <line className={kind} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
}

function RiderMark({ rider, spot, jobs, dim }: {
  rider: LiveRider; spot: Spot; jobs: number; dim: boolean;
}) {
  const offline = rider.offlineUntil > Date.now();
  const look = offline ? "offline" : jobs > 0 ? "busy" : "free";
  return (
    <g className={`rider ${look}${dim ? " dim" : ""}`}
      style={{ transform: `translate(${spot.x}px, ${spot.y}px)` }}>
      <title>{`${rider.name}: ${offline ? "no signal" : `${jobs} of 2 orders`}`}</title>
      <circle r={jobs > 0 ? 17 : 12} />
      {jobs > 0 && <text dy="8">{jobs}</text>}
    </g>
  );
}

// `selected` is the order whose journey stands out from the rest.
export default function CityMap({ city, state, selected }: {
  city: City; state: CityState; selected: LiveOrder | null;
}) {
  const at = (point: Point) => place(point, city.shift);
  const riderAt = (rider: LiveRider) =>
    standNear(at(rider.point), city.riders.findIndex((one) => one.id === rider.id));
  const open = state.orders.filter(isOpen);
  const kitchenOf = (order: LiveOrder) =>
    city.kitchens.find((kitchen) => kitchen.id === order.restaurant_id)!;
  const riderIsInvolved = (rider: LiveRider) =>
    selected === null || selected.rider_id === rider.id || selected.asked.includes(rider.id);

  return (
    <svg className="map" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img"
      aria-label={`Map of the city with ${open.length} open orders`}>
      {ROADS.map(([a, b]) => (
        <Line key={`${a}-${b}`} kind="road" from={place(AREAS[a], 0)} to={place(AREAS[b], 0)} />
      ))}

      {open.filter((order) => order.rider_id !== null).map((order) => {
        const rider = state.riders.find((one) => one.id === order.rider_id);
        if (rider === undefined) return null;
        const target = order.status === "PICKED_UP" ? order.drop : kitchenOf(order).point;
        const dim = selected !== null && selected.id !== order.id;
        return (
          <g key={order.id} className={dim ? "dim" : undefined}>
            <Line kind={order.status === "PICKED_UP" ? "carrying" : "fetching"}
              from={riderAt(rider)} to={at(target)} />
            {order.status === "PICKED_UP" && (
              <circle className="drop" r="8" cx={at(target).x} cy={at(target).y} />
            )}
          </g>
        );
      })}
      {state.riders.flatMap((rider) => rider.offers.map((offer) => {
        const order = open.find((one) => one.id === offer.order_id);
        if (order === undefined || order.rider_id !== null) return null;
        const dim = selected !== null && selected.id !== order.id;
        return (
          <g key={offer.offer_id} className={dim ? "dim" : undefined}>
            <Line kind="asking" from={at(kitchenOf(order).point)} to={riderAt(rider)} />
          </g>
        );
      }))}
      {selected !== null && (
        <circle className="drop chosen" r="13" cx={at(selected.drop).x} cy={at(selected.drop).y} />
      )}

      {city.kitchens.map((kitchen) => {
        const mine = open.filter((order) => order.restaurant_id === kitchen.id);
        const here = mine.filter((order) => order.status !== "PICKED_UP").length;
        const spot = at(kitchen.point);
        const dim = selected !== null && selected.restaurant_id !== kitchen.id;
        return (
          <g key={kitchen.id} className={`kitchen${dim ? " dim" : ""}`}
            transform={`translate(${spot.x} ${spot.y})`}>
            <title>{`${kitchen.name}: ${here} orders inside`}</title>
            {mine.some(needsRider) && <rect className="needs" x="-31" y="-31" width="62" height="62" rx="14" />}
            <rect x="-22" y="-22" width="44" height="44" rx="8" />
            <text dy="10">{here}</text>
            <text className="area" dy="58">{kitchen.area}</text>
          </g>
        );
      })}
      {state.riders.map((rider) => {
        const jobs = open.filter((order) => order.rider_id === rider.id).length;
        return (
          <RiderMark key={rider.id} rider={rider} spot={riderAt(rider)} jobs={jobs}
            dim={!riderIsInvolved(rider)} />
        );
      })}
    </svg>
  );
}
