// Buttons that put the system under stress and show what the API really answered.
// Used by the home screen.
"use client";

import { useState } from "react";
import type { Engine } from "../lib/engine";
import { useAction } from "../lib/use-action";

const EXPERIMENTS: { label: string; about: string; run: (engine: Engine) => Promise<string> }[] = [
  { label: "Send 20 orders at once", about: "More work than the nearest riders can take.",
    run: (engine) => engine.burst(20) },
  { label: "Cut off 5 riders", about: "Their phones go silent. Orders must find someone else.",
    run: (engine) => engine.dropRiders(5) },
  { label: "Send one order 5 times", about: "A customer with a bad network taps again and again.",
    run: (engine) => engine.sendOneOrderManyTimes(5) },
  { label: "Accept one offer 10 times", about: "Ten requests race for the same delivery.",
    run: (engine) => engine.raceNextOffer() },
];

function Experiment({ engine, label, about, run }: {
  engine: Engine; label: string; about: string; run: (engine: Engine) => Promise<string>;
}) {
  const [result, setResult] = useState("");
  const action = useAction();
  return (
    <li>
      <button className="plain" disabled={action.busy}
        onClick={() => action.run(async () => setResult(await run(engine)))}>
        {label}
      </button>
      <span role="status" className={action.error ? "error" : result && !action.busy ? "result" : "quiet"}>
        {action.error ?? (action.busy ? "Waiting for the answer…" : result || about)}
      </span>
    </li>
  );
}

export default function Experiments({ engine }: { engine: Engine }) {
  return (
    <section>
      <h2>Try to break it</h2>
      <ul className="experiments">
        {EXPERIMENTS.map((one) => <Experiment key={one.label} engine={engine} {...one} />)}
      </ul>
    </section>
  );
}
