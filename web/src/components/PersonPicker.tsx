// A dropdown to choose whose screen you are looking at.
// Used by the customer, restaurant and rider screens.
"use client";

import type { Person } from "../lib/session";

export default function PersonPicker({ label, people, value, onChoose }: {
  label: string; people: Person[]; value: string; onChoose: (id: string) => void;
}) {
  return (
    <label className="picker">
      {label}
      <select value={value} onChange={(event) => onChoose(event.target.value)}>
        {people.map((person) => (
          <option key={person.id} value={person.id}>{person.name}, {person.area}</option>
        ))}
      </select>
    </label>
  );
}
