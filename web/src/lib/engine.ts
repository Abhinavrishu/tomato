// Runs the city from the browser: customers order, kitchens cook, riders ride.
// It only uses the public API, like real phones would. Every screen reads its state from here.
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { apiRequest, shortId, type Order, type OrderStatus } from "./api";
import type { City, Kitchen, Person, Point } from "./session";

export type LiveOrder = Order & {
  firstSeen: number;
  // When its kitchen finishes cooking. The kitchen decides this, not the API.
  readyAt: number;
  // Every rider who was offered this order, in turn.
  asked: string[];
};
export type Offer = { offer_id: string; order_id: string };
export type LiveRider = Person & {
  offers: Offer[];
  offlineUntil: number;
  lastPing: number;
};
export type CityEvent = { id: number; at: number; orderId: string | null; text: string };
export type Pace = "paused" | "steady" | "dinner" | "rush";
export type CityState = {
  phase: "starting" | "live" | "elsewhere" | "asleep";
  pace: Pace;
  orders: LiveOrder[];
  riders: LiveRider[];
  events: CityEvent[];
  delivered: number;
  cancelled: number;
  mostHeld: number;
  handRun: string[];
  problem: string | null;
};

const TICK = 2000;
// Far faster than real, so a delivery takes under a minute instead of half an hour.
const KM_PER_SECOND = 0.25;
const IDLE_PING_EVERY = 10_000;
const PAUSE_BETWEEN_ORDERS: Record<Exclude<Pace, "paused">, number> = {
  steady: 5000, dinner: 2200, rush: 1000,
};
// Nobody watching a forgotten tab: stop, so the server is not kept busy for nothing.
const ORDERS_STOP_AFTER = 10 * 60_000;
const SLEEP_AFTER = 3 * 60_000;
const IGNORES_OFFER = 0.12;
const CHANGES_MIND = 0.05;
const OFFLINE_FOR = 90_000;
// Most people order from a kitchen that is not across the whole city.
const ORDERS_WITHIN_KM = 5;

const RANK: Record<OrderStatus, number> = {
  PLACED: 0, ACCEPTED: 1, READY: 2, PICKED_UP: 3, DELIVERED: 4, CANCELLED: 5,
};

const EMPTY: CityState = {
  phase: "starting", pace: "paused", orders: [], riders: [], events: [], delivered: 0,
  cancelled: 0, mostHeld: 0, handRun: [], problem: null,
};

const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const pick = <Item,>(items: Item[]): Item => items[Math.floor(Math.random() * items.length)];
const between = (low: number, high: number) => low + Math.random() * (high - low);

export function isOpen(order: Order): boolean {
  return order.status !== "DELIVERED" && order.status !== "CANCELLED";
}

export function needsRider(order: Order): boolean {
  return order.status === "READY" && order.rider_id === null;
}

export function distanceKm(from: Point, to: Point): number {
  const north = (to.lat - from.lat) * 111.32;
  const east = (to.lng - from.lng) * 111.32 * Math.cos((from.lat * Math.PI) / 180);
  return Math.hypot(north, east);
}

class Engine {
  city: City;
  stopped = false;
  private state: CityState;
  private listeners = new Set<() => void>();
  private orders = new Map<string, LiveOrder>();
  private riders: LiveRider[];
  // What a rider will do with an offer: the time to accept it, or null to ignore it.
  private plans = new Map<string, number | null>();
  private loadedKitchens = new Set<string>();
  private nextEventId = 1;
  private nextOrderAt = 0;
  private paceSince = 0;
  private lastUse = Date.now();
  private lastRide = Date.now();
  private turn: { over: boolean } | null = null;
  private listening = new AbortController();
  private raceWaiting: ((result: string) => void) | null = null;

  constructor(city: City) {
    this.city = city;
    this.riders = city.riders.map((rider) => ({
      ...rider, offers: [], offlineUntil: 0, lastPing: 0,
    }));
    // Already busy, so there is something to see without pressing anything.
    this.state = { ...EMPTY, pace: "dinner", riders: this.riders };
    this.paceSince = Date.now();
    this.watchTab();
    void this.takeTurn(true);
  }

  // --- what React reads ---

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getState = () => this.state;

  private update(change: Partial<CityState> = {}): void {
    this.state = {
      ...this.state,
      ...change,
      orders: [...this.orders.values()].sort((a, b) => a.firstSeen - b.firstSeen),
      riders: this.riders.map((rider) => ({ ...rider })),
    };
    for (const listener of this.listeners) listener();
  }

  private say(text: string, orderId: string | null = null): void {
    const event = { id: this.nextEventId++, at: Date.now(), orderId, text };
    this.state = { ...this.state, events: [event, ...this.state.events].slice(0, 60) };
  }

  // --- starting and stopping ---

  // Two tabs running the same riders would fight, so a browser lock lets only one run them.
  // The tab you look at or click in takes the lock from the others (`now`).
  private takeTurn = async (now: boolean): Promise<void> => {
    if (this.turn !== null || this.stopped) return;
    const turn = { over: false };
    this.turn = turn;
    try {
      await navigator.locks.request("tomato-city", now ? { steal: true } : { ifAvailable: true },
        async (lock) => {
          if (lock === null) return;
          this.lastUse = Date.now();
          this.lastRide = Date.now();
          this.update({ phase: "live" });
          await Promise.all([this.loop(turn, this.runKitchens), this.loop(turn, this.runRiders),
            this.loop(turn, this.runCustomers, 300)]);
        });
    } catch {
      // Another tab took the lock. That is normal; this one continues when you come back.
    } finally {
      turn.over = true;
      this.turn = null;
      if (!this.stopped) this.update({ phase: "elsewhere" });
    }
  };

  private watchTab(): void {
    const { signal } = this.listening;
    const takeOver = () => {
      if (document.visibilityState === "visible") void this.takeTurn(true);
    };
    document.addEventListener("visibilitychange", takeOver, { signal });
    window.addEventListener("focus", takeOver, { signal });
    window.addEventListener("pointerdown", takeOver, { signal });
    // The tab that ran the city may simply have been closed.
    const timer = setInterval(() => void this.takeTurn(false), 1500);
    signal.addEventListener("abort", () => clearInterval(timer));
  }

  private async loop(
    turn: { over: boolean }, round: () => Promise<void>, pause = TICK,
  ): Promise<void> {
    while (!this.stopped && !turn.over) {
      if (this.state.phase === "live") {
        try {
          await round();
          if (this.state.problem !== null) this.update({ problem: null });
          else this.update();
        } catch (error) {
          this.update({ problem: error instanceof Error ? error.message : "Something went wrong" });
          await wait(3000);
        }
      }
      await wait(pause);
    }
  }

  stop(): void {
    this.stopped = true;
    this.listening.abort();
  }

  setPace(pace: Pace): void {
    this.touch();
    this.paceSince = Date.now();
    this.nextOrderAt = 0;
    this.update({ pace });
  }

  // Someone used the page, so it should stay awake.
  touch(): void {
    this.lastUse = Date.now();
    void this.takeTurn(true);
    if (this.state.phase === "asleep") this.update({ phase: "live" });
  }

  // A kitchen or rider run by hand is left alone; its screen has the buttons.
  setHandRun(id: string, byHand: boolean): void {
    this.touch();
    const others = this.state.handRun.filter((other) => other !== id);
    this.update({ handRun: byHand ? [...others, id] : others });
  }

  // --- orders ---

  private kitchen(order: Order): Kitchen {
    return this.city.kitchens.find((kitchen) => kitchen.id === order.restaurant_id)!;
  }

  nameOf(id: string): string {
    const everyone = [...this.city.customers, ...this.city.riders, ...this.city.kitchens];
    return everyone.find((person) => person.id === id)?.name ?? "Someone";
  }

  // Takes in what the API says about an order, and tells the story of what changed.
  private learn(order: Order, quiet = false): LiveOrder {
    const known = this.orders.get(order.id);
    if (known === undefined) {
      const fresh: LiveOrder = {
        ...order, firstSeen: Date.now(), readyAt: Date.now() + between(7000, 20_000), asked: [],
      };
      this.orders.set(order.id, fresh);
      if (!quiet) {
        this.say(`${this.nameOf(order.customer_id)} ordered from ${this.kitchen(order).name}`,
          order.id);
      }
      return fresh;
    }
    // A slow reply can be older than what we already know. Orders never move backwards.
    if (RANK[order.status] < RANK[known.status]) return known;
    if (known.rider_id === null && order.rider_id !== null) {
      known.rider_id = order.rider_id;
      this.say(`${this.nameOf(order.rider_id)} accepted the delivery`, order.id);
    }
    if (order.status !== known.status) {
      known.status = order.status;
      known.payment_status = order.payment_status;
      this.tellStatus(known);
    }
    return known;
  }

  private tellStatus(order: LiveOrder): void {
    const rider = order.rider_id === null ? "" : this.nameOf(order.rider_id);
    const kitchen = this.kitchen(order).name;
    const customer = this.nameOf(order.customer_id);
    if (order.status === "ACCEPTED") this.say(`${kitchen} started cooking`, order.id);
    if (order.status === "READY") this.say(`${kitchen} is ready and needs a rider`, order.id);
    if (order.status === "PICKED_UP") this.say(`${rider} picked up from ${kitchen}`, order.id);
    if (order.status === "DELIVERED") {
      this.say(`${rider} delivered to ${customer}`, order.id);
      this.state = { ...this.state, delivered: this.state.delivered + 1 };
    }
    if (order.status === "CANCELLED") {
      this.say(`Order for ${customer} was cancelled`, order.id);
      this.state = { ...this.state, cancelled: this.state.cancelled + 1 };
    }
  }

  async setStatus(orderId: string, status: OrderStatus, token: string): Promise<void> {
    this.learn(await apiRequest<Order>(`/api/orders/${orderId}/status`, token, { body: { status } }));
    this.update();
  }

  async placeOrder(
    customer: Person, kitchen: Kitchen, items: Order["items"], key: string,
  ): Promise<string> {
    const placed = await apiRequest<Order>("/api/orders", customer.token, {
      headers: { "Idempotency-Key": key },
      body: { restaurant_id: kitchen.id, items, drop: customer.point },
    });
    this.learn(placed);
    this.update();
    return placed.id;
  }

  private async placeRandom(): Promise<string> {
    // The customer you are playing never orders by themselves.
    const mine = localStorage.getItem("tomato-customer");
    const customer = pick(this.city.customers.filter((person) => person.id !== mine));
    // Everyone has the kitchen of their own area nearby, so this is never empty.
    const kitchen = pick(this.city.kitchens.filter((one) =>
      distanceKm(one.point, customer.point) < ORDERS_WITHIN_KM));
    const items = [{ ...pick(kitchen.dishes), quantity: Math.ceil(Math.random() * 3) }];
    return await this.placeOrder(customer, kitchen, items, crypto.randomUUID());
  }

  // --- the three rounds ---

  private runCustomers = async (): Promise<void> => {
    const { pace } = this.state;
    const now = Date.now();
    const anyOpen = [...this.orders.values()].some(isOpen);
    if (pace === "paused") {
      if (!anyOpen && now - this.lastUse > SLEEP_AFTER) this.update({ phase: "asleep" });
      return;
    }
    if (now - this.paceSince > ORDERS_STOP_AFTER) {
      this.say("New orders paused after 10 minutes, to spare the server");
      this.lastUse = now;
      return this.update({ pace: "paused" });
    }
    if (now < this.nextOrderAt) return;
    this.nextOrderAt = now + PAUSE_BETWEEN_ORDERS[pace] * between(0.6, 1.4);
    await this.placeRandom();
  };

  private runKitchens = async (): Promise<void> => {
    await Promise.all(this.city.kitchens.map((kitchen) => this.runKitchen(kitchen)));
    this.forgetOldOrders();
  };

  private async runKitchen(kitchen: Kitchen): Promise<void> {
    const reply = await apiRequest<{ orders: Order[] }>(
      `/api/restaurants/${kitchen.id}/orders`, kitchen.token,
    );
    const firstTime = !this.loadedKitchens.has(kitchen.id);
    this.loadedKitchens.add(kitchen.id);
    // Oldest first, so the activity list reads in the right order.
    for (const order of reply.orders.reverse()) this.learn(order, firstTime);

    // The list holds only the newest 20, so ask one by one about older open orders.
    const listed = new Set(reply.orders.map((order) => order.id));
    const open = [...this.orders.values()].filter((order) =>
      order.restaurant_id === kitchen.id && isOpen(order));
    for (const order of open.filter((one) => !listed.has(one.id))) {
      this.learn(await apiRequest<Order>(`/api/orders/${order.id}`, kitchen.token));
    }
    if (this.state.handRun.includes(kitchen.id)) return;
    await Promise.all(open.map((order) => this.cook(order, kitchen)));
  }

  private async cook(order: LiveOrder, kitchen: Kitchen): Promise<void> {
    const now = Date.now();
    if (order.status === "PLACED" && now - order.firstSeen > 1500) {
      const customer = this.city.customers.find((person) => person.id === order.customer_id);
      const mine = customer?.id === localStorage.getItem("tomato-customer");
      if (customer && !mine && Math.random() < CHANGES_MIND) {
        return await this.setStatus(order.id, "CANCELLED", customer.token);
      }
      await this.trySetStatus(order, "ACCEPTED", kitchen.token);
    } else if (order.status === "ACCEPTED" && now > order.readyAt) {
      await this.trySetStatus(order, "READY", kitchen.token);
    }
  }

  // The order may have been cancelled a moment ago. The API then refuses, which is correct,
  // and the next round shows the real status.
  private async trySetStatus(order: LiveOrder, status: OrderStatus, token: string): Promise<void> {
    try {
      await this.setStatus(order.id, status, token);
    } catch (error) {
      console.warn(`${shortId(order.id)} could not become ${status}:`, error);
    }
  }

  private forgetOldOrders(): void {
    const finished = [...this.orders.values()].filter((order) => !isOpen(order));
    for (const order of finished.slice(0, -120)) this.orders.delete(order.id);
  }

  private runRiders = async (): Promise<void> => {
    const now = Date.now();
    // A throttled background tab ticks rarely; the limit stops riders jumping across town.
    const kilometres = Math.min((now - this.lastRide) / 1000, 6) * KM_PER_SECOND;
    this.lastRide = now;
    await Promise.all(this.riders.map((rider) => this.runRider(rider, kilometres)));
  };

  jobsOf(riderId: string): LiveOrder[] {
    return [...this.orders.values()].filter((order) => order.rider_id === riderId && isOpen(order));
  }

  // Where this order sends its rider next: the kitchen, or the customer.
  targetOf(order: Order): Point {
    return order.status === "PICKED_UP" ? order.drop : this.kitchen(order).point;
  }

  private async runRider(rider: LiveRider, kilometres: number): Promise<void> {
    const online = rider.offlineUntil < Date.now();
    if (online) await this.ride(rider, kilometres);
    const someoneWaits = [...this.orders.values()].some(needsRider);
    if (someoneWaits || rider.offers.length > 0) await this.checkOffers(rider, online);
  }

  private async ride(rider: LiveRider, kilometres: number): Promise<void> {
    const jobs = this.jobsOf(rider.id);
    this.state = { ...this.state, mostHeld: Math.max(this.state.mostHeld, jobs.length) };
    const distance = (order: Order) => distanceKm(rider.point, this.targetOf(order));
    const next = jobs.sort((a, b) => distance(a) - distance(b))[0];
    const byHand = this.state.handRun.includes(rider.id);
    // Offers go to the nearest rider, so one you play waits at the kitchen of their area.
    const waitingSpot = this.city.kitchens.find((kitchen) => kitchen.area === rider.area)!.point;
    const target = next ? this.targetOf(next) : byHand ? waitingSpot : rider.point;
    const share = Math.min(1, kilometres / Math.max(distanceKm(rider.point, target), 0.001));
    rider.point = {
      lat: rider.point.lat + (target.lat - rider.point.lat) * share,
      lng: rider.point.lng + (target.lng - rider.point.lng) * share,
    };
    // The API forgets a rider after 60 silent seconds, so a parked one still reports.
    if (next || byHand || Date.now() - rider.lastPing > IDLE_PING_EVERY) {
      await apiRequest(`/api/riders/${rider.id}/location`, rider.token, { body: rider.point });
      rider.lastPing = Date.now();
    }
    if (next && share === 1 && !byHand) {
      const status = next.status === "PICKED_UP" ? "DELIVERED" : "PICKED_UP";
      await this.trySetStatus(next, status, rider.token);
    }
  }

  private async checkOffers(rider: LiveRider, online: boolean): Promise<void> {
    const reply = await apiRequest<{ offers: Offer[] }>(
      `/api/riders/${rider.id}/offers`, rider.token,
    );
    rider.offers = reply.offers;
    for (const offer of reply.offers) {
      this.noticeOffer(rider, offer);
      const acceptAt = this.plans.get(offer.offer_id);
      const byHand = this.state.handRun.includes(rider.id);
      if (!online || byHand || acceptAt == null || acceptAt > Date.now()) continue;
      try {
        if (this.raceWaiting) await this.raceForOffer(rider, offer);
        else await this.accept(rider.id, offer);
      } catch (error) {
        // Expired or cancelled just before. The next round asks again.
        console.warn(`${rider.name} was too late:`, error);
      }
    }
  }

  private noticeOffer(rider: LiveRider, offer: Offer): void {
    if (this.plans.has(offer.offer_id)) return;
    const ignores = Math.random() < IGNORES_OFFER;
    this.plans.set(offer.offer_id, ignores ? null : Date.now() + between(500, 4000));
    const order = this.orders.get(offer.order_id);
    if (order === undefined) return;
    const previous = order.asked.at(-1);
    order.asked.push(rider.id);
    const kilometres = distanceKm(rider.point, this.kitchen(order).point).toFixed(1);
    this.say(previous === undefined
      ? `Asked ${rider.name}, ${kilometres} km away`
      : `${this.nameOf(previous)} did not answer. Asked ${rider.name}, ${kilometres} km away`,
    order.id);
  }

  async accept(riderId: string, offer: Offer): Promise<void> {
    const rider = this.riders.find((one) => one.id === riderId)!;
    await apiRequest(`/api/riders/${rider.id}/offers/${offer.offer_id}/accept`, rider.token, {
      body: {},
    });
    this.accepted(rider, offer);
  }

  private accepted(rider: LiveRider, offer: Offer): void {
    rider.offers = rider.offers.filter((other) => other.offer_id !== offer.offer_id);
    const order = this.orders.get(offer.order_id);
    if (order) this.learn({ ...order, rider_id: rider.id });
    this.update();
  }

  // --- experiments: each reports what the API really answered ---

  async burst(count: number): Promise<string> {
    this.touch();
    const orders = Array.from({ length: count }, () => this.placeRandom());
    const results = await Promise.allSettled(orders);
    const placed = results.filter((result) => result.status === "fulfilled").length;
    return `${placed} of ${count} orders went in together.`;
  }

  async sendOneOrderManyTimes(times: number): Promise<string> {
    this.touch();
    const kitchen = pick(this.city.kitchens);
    const customer = pick(this.city.customers);
    const items = [{ ...kitchen.dishes[0], quantity: 1 }];
    const key = crypto.randomUUID();
    const ids = await Promise.all(Array.from({ length: times }, () =>
      this.placeOrder(customer, kitchen, items, key)));
    const created = new Set(ids).size;
    return `${customer.name} sent the same order ${times} times. Orders created: ${created}.`;
  }

  async raceNextOffer(): Promise<string> {
    this.touch();
    if (this.state.pace === "paused") await this.placeRandom();
    return await new Promise((done) => {
      this.raceWaiting = done;
      setTimeout(() => {
        if (this.raceWaiting !== done) return;
        this.raceWaiting = null;
        done("No rider got an offer within a minute. Try again at a busier time.");
      }, 60_000);
    });
  }

  private async raceForOffer(rider: LiveRider, offer: Offer): Promise<void> {
    const report = this.raceWaiting!;
    this.raceWaiting = null;
    const path = `/api/riders/${rider.id}/offers/${offer.offer_id}/accept`;
    const tries = Array.from({ length: 10 }, () => apiRequest(path, rider.token, { body: {} }));
    const results = await Promise.allSettled(tries);
    const won = results.filter((result) => result.status === "fulfilled").length;
    report(`${rider.name} accepted one offer 10 times at once. ${won} worked, ${10 - won} refused.`);
    if (won > 0) this.accepted(rider, offer);
  }

  async dropRiders(count: number): Promise<string> {
    this.touch();
    const online = this.riders.filter((rider) => rider.offlineUntil < Date.now());
    const free = online.filter((rider) => this.jobsOf(rider.id).length === 0);
    const dropped = free.slice(0, count);
    if (dropped.length === 0) return "Every rider is busy. Try again when some are free.";
    for (const rider of dropped) rider.offlineUntil = Date.now() + OFFLINE_FOR;
    const names = dropped.map((rider) => rider.name).join(", ");
    this.say(`Lost signal from ${names}`);
    this.update();
    return `${names} lost signal for 90 seconds. Unanswered offers move on after 30.`;
  }
}

// One engine for the whole tab, so it keeps running while you move between screens.
let engine: Engine | null = null;
// While developing, a saved file loads this module again. The old engine must stop then.
const shared = globalThis as { tomatoEngine?: Engine };

function engineFor(city: City): Engine {
  if (engine?.city.createdAt === city.createdAt) return engine;
  shared.tomatoEngine?.stop();
  engine = new Engine(city);
  shared.tomatoEngine = engine;
  return engine;
}

export type { Engine };

export function useEngine(city: City): [Engine, CityState] {
  const current = engineFor(city);
  const state = useSyncExternalStore(current.subscribe, current.getState, () => EMPTY);
  // Opening a screen counts as using the page.
  useEffect(() => current.touch(), [current]);
  return [current, state];
}
