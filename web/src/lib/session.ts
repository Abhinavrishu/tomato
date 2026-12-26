// Creates the city's test accounts and remembers them in this browser.
// The brief has no login, so every account comes from POST /api/eval/actors.
"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import {
  AREAS, CUSTOMERS_PER_AREA, CUSTOMER_NAMES, RIDERS_PER_AREA, RIDER_CAPACITY, RIDER_NAMES,
  type Dish,
} from "./city-data";

export type Point = { lat: number; lng: number };
type Account = { id: string; token: string };
export type Person = Account & { name: string; area: string; point: Point };
export type Kitchen = Person & { dishes: Dish[] };
export type City = {
  createdAt: number;
  // How far east of the real Bengaluru this copy sits. See createCity.
  shift: number;
  kitchens: Kitchen[];
  riders: Person[];
  customers: Person[];
};

const CITY_KEY = "tomato-city";
// Login tokens last 24 hours, so an older city can no longer do anything.
const USABLE_FOR_MILLISECONDS = 23 * 60 * 60_000;

type ActorsReply = { customers: Account[]; restaurants: Account[]; riders: Account[] };

// Up to about 1.2 km away in each direction.
function near(point: Point): Point {
  const spread = () => (Math.random() - 0.5) * 0.022;
  return { lat: point.lat + spread(), lng: point.lng + spread() };
}

export async function createCity(): Promise<City> {
  // Each city gets its own longitude, so riders of another visitor are never nearby.
  const shift = Math.floor(Math.random() * 400) * 0.2 - 60;
  const city: City = { createdAt: Date.now(), shift, kitchens: [], riders: [], customers: [] };

  // The API puts actors within 1 km of a point, so one request per area spreads them out.
  const replies = await Promise.all(AREAS.map((area) =>
    apiRequest<ActorsReply>("/api/eval/actors", null, {
      body: {
        riders: RIDERS_PER_AREA, restaurants: 1, customers: CUSTOMERS_PER_AREA,
        near: { lat: area.lat, lng: area.lng + shift }, rider_capacity: RIDER_CAPACITY,
      },
    })));

  replies.forEach((reply, index) => {
    const { area, kitchen, dishes, lat, lng } = AREAS[index];
    const point = { lat, lng: lng + shift };
    city.kitchens.push({ ...reply.restaurants[0], name: kitchen, area, dishes, point });
    for (const rider of reply.riders) {
      const name = RIDER_NAMES[city.riders.length];
      city.riders.push({ ...rider, name, area, point: near(point) });
    }
    for (const customer of reply.customers) {
      const name = CUSTOMER_NAMES[city.customers.length];
      city.customers.push({ ...customer, name, area, point: near(point) });
    }
  });
  localStorage.setItem(CITY_KEY, JSON.stringify(city));
  return city;
}

function readCity(): City | null {
  const saved = localStorage.getItem(CITY_KEY);
  if (saved === null) return null;
  const city = JSON.parse(saved) as City;
  return Date.now() - city.createdAt < USABLE_FOR_MILLISECONDS ? city : null;
}

// undefined = still reading, null = no city yet.
export function useCity(): [City | null | undefined, (city: City) => void] {
  const [city, setCity] = useState<City | null | undefined>(undefined);
  // localStorage exists only in the browser, so read it after the first render.
  useEffect(() => setCity(readCity()), []);
  return [city, setCity];
}

// Which customer, kitchen or rider a screen is showing. Survives a page reload.
export function usePersona<Kind extends Person>(
  role: string, people: Kind[],
): [Kind, (id: string) => void] {
  const key = `tomato-${role}`;
  const [id, setId] = useState(() => localStorage.getItem(key));
  const chosen = people.find((person) => person.id === id) ?? people[0];
  // Also remembers the first one shown, so the engine knows whom you are playing.
  useEffect(() => localStorage.setItem(key, chosen.id), [key, chosen.id]);
  return [chosen, setId];
}
