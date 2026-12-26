// Shows a screen only when there is a city, and says so when the city is not running here.
// Used by the customer, restaurant and rider screens.
"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEngine, type CityState, type Engine } from "../lib/engine";
import { useCity, type City } from "../lib/session";

export type ScreenProps = { city: City; engine: Engine; state: CityState };

export function CityNotice({ engine, state }: { engine: Engine; state: CityState }) {
  if (state.problem) return <p className="notice error">{state.problem}. Trying again…</p>;
  if (state.phase === "elsewhere") {
    return (
      <p className="notice">
        The city moved to another tab.{" "}
        <button onClick={() => engine.touch()}>Continue here</button>
      </p>
    );
  }
  if (state.phase === "asleep") {
    return (
      <p className="notice">
        The city went to sleep because nothing was happening.{" "}
        <button onClick={() => engine.touch()}>Wake it up</button>
      </p>
    );
  }
  return null;
}

function Running({ city, children }: { city: City; children: (props: ScreenProps) => ReactNode }) {
  const [engine, state] = useEngine(city);
  return (
    <div className="screen">
      <CityNotice engine={engine} state={state} />
      {state.phase !== "elsewhere" && children({ city, engine, state })}
    </div>
  );
}

export default function CityGate({ children }: { children: (props: ScreenProps) => ReactNode }) {
  const [city] = useCity();
  if (city === undefined) return null;
  if (city === null) {
    return <div className="screen"><p>There is no city yet. <Link href="/">Open one first.</Link></p></div>;
  }
  return <Running city={city}>{children}</Running>;
}
