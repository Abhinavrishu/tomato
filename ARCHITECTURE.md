# Tomato architecture: how every file connects

`->` means "calls" or "uses".

## 1. The running parts

```
  Browser (web/)  :3000 on a laptop, Vercel when deployed
        |  HTTPS, JSON, Server-Sent Events
        v
  caddy  :443                          container
        |
        v
  api    :3000  Next.js                container  ----+----> postgres :5432  (the truth)
                                                      |
  worker        plain Node             container  ----+----> redis :6379     (positions,
                                                                              queue, events)
```

`api` and `worker` never call each other. They communicate through **Redis** (the job queue)
and **Postgres** (the data).

## 2. The layers inside the API

```
request
  -> src/proxy.ts                 CORS: is this website allowed?
  -> src/app/api/**/route.ts      check the token, validate, call one service, reply
  -> src/modules/**               the actual work and its SQL
  -> src/lib/**                   database, Redis, queue, events, config, errors
  -> Postgres / Redis
```

A route never contains SQL. A module never reads an HTTP request.

## 3. One order from start to finish

```
1 Customer orders
  web customer/Menu.tsx -> lib/engine.ts -> POST /api/orders -> orders/create-order.ts -> Postgres
     (idempotency key and order in one transaction)

2 Paid, or accepted by the restaurant
  POST /api/payments/webhook -> payments/signature.ts -> payments/record-payment.ts
  restaurant/page.tsx -> lib/engine.ts -> POST /api/orders/:id/status -> orders/change-status.ts
     -> orders/transitions.ts (is this move allowed?)

3 Food is READY
  orders/change-status.ts -> commit -> lib/queue.ts -> Redis queue

4 Finding a rider
  worker/index.ts takes the job -> dispatch/dispatch-order.ts
     -> dispatch/find-riders.ts -> Redis GEO (3, 5, 8 km)
     -> reserves a slot, writes a PENDING offer (30 seconds)

5 Rider accepts
  lib/engine.ts -> GET offers -> dispatch/offers.ts
                -> POST accept -> dispatch/accept-offer.ts (locks order, then offer)

6 Live tracking
  components/Tracking.tsx -> GET /track -> tracking/stream.ts
     -> subscribes through lib/events.ts, sends tracking/snapshot.ts + tracking/eta.ts
  Whoever changes something publishes "changed":
     change-status, record-payment, accept-offer, riders/location.ts

7 Delivered
  rider -> status DELIVERED -> change-status.ts -> dispatch/offers.ts frees the slot

Safety net, every 5 seconds
  worker -> riders/location.ts (remove silent riders)
         -> dispatch/recovery.ts (expire offers, re-queue waiting orders)
```

## 4. Data model

```
customers 1 --- n orders n --- 1 restaurants
                  |  n --- 0..1 riders        (rider_id, set when an offer is accepted)
                  |
                  |-- 1 --- n offers n --- 1 riders
                  |-- 1 --- n payment_events
                  `-- 1 --- 1 idempotency_keys
```

| Table | Important columns | What the database itself guarantees |
|---|---|---|
| `customers` | `name` | |
| `restaurants` | `name`, `lat`, `lng` | |
| `riders` | `capacity`, `load` | `load` stays between 0 and `capacity` |
| `orders` | `status`, `payment_status`, `total` (paise), `items` (JSON), `rider_id`, `dispatch_after` | Only known statuses; total above 0 |
| `idempotency_keys` | `customer_id`, `key`, `request_hash`, `order_id` | A key is used once per customer |
| `payment_events` | `id`, `order_id`, `amount` | A payment event is stored once |
| `offers` | `order_id`, `rider_id`, `status`, `expires_at` | One PENDING or ACCEPTED offer per order |

Redis holds only what can be lost and rebuilt: rider positions, last-seen times, the job
queue and live events.

## 5. Trade-offs

| Choice | What we gain | What it costs |
|---|---|---|
| Postgres is the truth, Redis is a helper | A lost job or position is repaired from Postgres or the next ping | Accepting and dispatching wait for row locks |
| Commit first, then queue the job | The worker never sees an unsaved order | A crash in between loses the job, so the 5 second loop finds it again |
| One offer at a time, not many riders at once | No rider accepts and then loses the order | A silent rider can cost 30 seconds |
| Nearest rider first, straight-line distance | Simple and fast, no map service | Not always the quickest rider by road; the ETA is an estimate |
| The slot is reserved when the offer is made | A rider can never go over capacity | A slot is held for up to 30 seconds by an unanswered offer |
| SSE, not WebSockets | Plain HTTP, and tracking is one-way anyway | A browser allows few open streams at once |
| Rider and kitchen screens poll | Simple, no second live channel | More requests, slightly later updates |
| Delay reasons come from fixed rules, not AI | Always true, and still work without AI | Only the reasons we wrote can be given |
| Everything on one server | Cheap and easy to run | One server failing stops the backend |
| No real login, accounts from `/api/eval/actors` | Anyone can test every role at once | Not safe for real customers until replaced |

## 6. Assumptions

Where the brief did not say, we chose:

- Money is a whole number of paise (Rs 1 = 100), which avoids rounding errors.
- There is no menu table, so the server adds up the prices the client sends.
- A payment moves an order from PLACED to ACCEPTED. A second, different payment is recorded but changes nothing.
- Asking for the status an order already has returns 200. A wrong role gets 403; the right role at the wrong moment gets 409.
- An admin can only cancel. Cancelling a paid order marks it REFUND_DUE.
- Invalid input returns 400. 422 is kept for a reused Idempotency-Key.
- A location ping is `{ lat, lng, recorded_at? }`, with `recorded_at` in milliseconds.
- A rider is asked only once about an order. A rider who goes silent after accepting keeps it.
- Preparation takes 15 minutes from acceptance, and zero once the food is READY.
- `GET /api/orders/:id` also returns `track_token`, valid for 10 minutes, to open the live stream.
- Support takes `{ question, order_id? }` and returns `{ answer, source }`, where source is "ai" or "template".
- `GET /api/restaurants/:id/orders` is an extra endpoint, so the restaurant screen can list its orders.

## 7. Every file

### Top folder

| File | What it does | Connected to |
|---|---|---|
| `docker-compose.yml` | Starts postgres, redis, api, worker, caddy | `.env`, `api/Dockerfile`, `Caddyfile` |
| `Caddyfile` | HTTPS, passes requests to `api:3000` | the caddy container |
| `.env` | Your real secrets (never committed) | read by compose, `lib/config.ts` |
| `.env.example` | Template for `.env` | you copy it |
| `.gitignore` | What git must not save | git |
| `README.md`, `DEPLOY.md`, this file | Documentation | you |

### api: setup

| File | What it does | Connected to |
|---|---|---|
| `package.json`, `package-lock.json` | Libraries and commands | npm, Dockerfile |
| `tsconfig.json` | TypeScript rules | type check, build |
| `Dockerfile`, `.dockerignore` | Builds one image for api and worker | compose |
| `vitest.config.ts` | Test settings | `tests/test-database.ts` |
| `migrations/001_actors.sql` | customers, restaurants, riders | `scripts/migrate.ts` |
| `migrations/002_orders.sql` | orders, idempotency keys, payment events | same |
| `migrations/003_offers.sql` | offers, one live offer per order | same |
| `migrations/004_accepted_at.sql` | when preparation started | same |
| `migrations/005_restaurant_orders_index.sql` | faster restaurant list | same |

### api/src/lib: shared tools

| File | What it does | Used by |
|---|---|---|
| `config.ts` | Reads and checks environment variables | db, redis, queue, tokens, proxy, routes, worker |
| `db.ts` | Postgres pool and `withTransaction` | every module that touches rows |
| `redis.ts` | One Redis connection | riders, find-riders, snapshot, events, worker |
| `queue.ts` | The dispatch queue (BullMQ) | change-status, recovery, worker |
| `events.ts` | Publish and subscribe "changed" | publishers above, stream |
| `errors.ts` | `AppError` and the one error shape | routes and most modules |
| `openapi.ts` | Builds the API description from the Zod schemas | `app/docs/openapi.json` |
| `assumptions.ts` | The numbers we chose, see section 6 | auth, tracking, support |

### api/src/app: the endpoints

| File (under `src/app`) | Endpoint | Calls |
|---|---|---|
| `api/eval/actors/route.ts` | POST test accounts | auth/eval-actors |
| `api/orders/route.ts` | POST order | orders/create-order |
| `api/orders/[id]/route.ts` | GET order + tracking token | orders/store, tracking/track-token |
| `api/orders/[id]/status/route.ts` | POST status | orders/change-status |
| `api/orders/[id]/track/route.ts` | GET live stream | tracking/stream |
| `api/payments/webhook/route.ts` | POST payment | payments/signature, record-payment |
| `api/riders/[id]/location/route.ts` | POST position | riders/location |
| `api/riders/[id]/offers/route.ts` | GET offers | dispatch/offers |
| `api/riders/[id]/offers/[offerId]/accept/route.ts` | POST accept | dispatch/accept-offer |
| `api/restaurants/[id]/orders/route.ts` | GET a restaurant's orders | orders/list-restaurant-orders |
| `api/support/ask/route.ts` | POST question | support/ask |
| `api/[...path]/route.ts` | any unknown `/api` URL: 404 | lib/errors |
| `docs/route.ts` | the `/docs` page | loads the JSON below |
| `docs/openapi.json/route.ts` | the description as JSON | lib/openapi |
| `../proxy.ts` | runs before every `/api` request: CORS | lib/config |

### api/src/modules: the work

| File | What it does | Calls |
|---|---|---|
| `auth/tokens.ts` | Sign and check login tokens | config |
| `auth/require-actor.ts` | Who is calling, is their role allowed | tokens |
| `auth/eval-actors.ts` | Create test accounts, put riders online | db, riders/location, tokens |
| `auth/schemas.ts` | Request and reply shapes | |
| `orders/schemas.ts` | Order shapes and statuses | |
| `orders/store.ts` | Read and lock orders, ownership | |
| `orders/transitions.ts` | The one status map | |
| `orders/create-order.ts` | One order per key | store |
| `orders/change-status.ts` | Move an order | store, transitions, offers, queue, events |
| `orders/list-restaurant-orders.ts` | Newest 20 orders | store |
| `payments/signature.ts` | Is the webhook genuine | |
| `payments/record-payment.ts` | Record a payment once | store, events |
| `riders/schemas.ts` | Shape of a location ping | |
| `riders/location.ts` | Positions in Redis, silent riders | redis, events |
| `dispatch/find-riders.ts` | Nearby riders still pinging | redis |
| `dispatch/dispatch-order.ts` | Offer one order to one rider | store, find-riders |
| `dispatch/offers.ts` | List offers, end offers, free slots | db |
| `dispatch/accept-offer.ts` | Only one accept wins | store, events |
| `dispatch/recovery.ts` | Expire and re-queue | store, offers, queue |
| `dispatch/require-rider.ts` | Your own offers only | require-actor |
| `dispatch/schemas.ts` | Offer shapes | |
| `tracking/track-token.ts` | Token for one order's stream | config |
| `tracking/stream.ts` | One open SSE connection | events, snapshot |
| `tracking/snapshot.ts` | Current status, position, ETA | store, redis, eta |
| `tracking/eta.ts` | The ETA formula | |
| `tracking/schemas.ts` | Event shapes | |
| `support/ask.ts` | AI answer, or template if it fails | answer-with-ai, facts |
| `support/answer-with-ai.ts` | The tool loop | ai-client, tools |
| `support/ai-client.ts` | One request to the AI | config |
| `support/tools.ts` | The two read-only tools | facts |
| `support/facts.ts` | One customer's order facts | store, snapshot, delay-reasons |
| `support/delay-reasons.ts` | Why an order is late, by rules | |
| `support/schemas.ts` | Question and answer shapes | |

### api: worker and scripts

| File | What it does | Connected to |
|---|---|---|
| `worker/index.ts` | Takes queue jobs; cleans up every 5 s | dispatch, recovery, riders/location |
| `scripts/migrate.ts` | Applies new SQL files | run at startup by api and worker |
| `scripts/admin-token.ts` | Prints an admin token | auth/tokens |
| `scripts/smoke.ts` | One delivery, to check a deployment | the public API |
| `scripts/simulate.ts` | 200 orders, 100 riders | `scripts/sim/*` |
| `scripts/sim/client.ts` | Calls the API, counts problems | |
| `scripts/sim/orders.ts` | Places, pays, marks ready | client |
| `scripts/sim/riders.ts` | Moves, accepts, delivers | client |

### api/tests (run with `npm test`)

| File | What it checks |
|---|---|
| `test-database.ts` | Creates the separate test database |
| `helpers.ts`, `dispatch-helpers.ts` | Shared setup |
| `errors`, `auth`, `cors`, `docs`, `eval-actors` `.test.ts` | The basics |
| `orders`, `order-status`, `webhook` `.test.ts` | Idempotency, status rules, payments |
| `rider-location.test.ts` | Pings and going offline |
| `dispatch.test.ts`, `race.test.ts` | Offers, and many requests at once |
| `tracking.test.ts` | The live stream and ETA |
| `support.test.ts` | Support answers with a fake AI |
| `restaurant-orders.test.ts` | The restaurant list |

### web: the screens

```
layout.tsx (+ globals.css) wraps every page
page.tsx             -> lib/session (creates the city's test accounts)
                        CityMap, Board, Experiments
customer/page.tsx    -> Menu.tsx, components/Tracking.tsx, components/SupportBox.tsx
restaurant/page.tsx, rider/page.tsx
all of them          -> lib/engine.ts (plays 8 kitchens, 24 riders and 32 customers)
                     -> lib/api.ts (the only file that knows the API address)
```

The city runs in the browser tab, through the public API only. `lib/engine.ts` polls the
kitchens, moves the riders and places orders; every screen shows its state. A browser lock
lets only one tab run it: the one you look at or click in. New orders stop after 10 minutes, and an idle city goes to sleep.

| File | What it does |
|---|---|
| `src/lib/api.ts` | All requests to the API |
| `src/lib/city-data.ts` | Areas, menus and names. The API has none of these |
| `src/lib/session.ts` | Creates the test accounts and keeps them in the browser |
| `src/lib/engine.ts` | Plays everyone you are not playing yourself |
| `src/lib/use-action.ts` | Runs a button click; shows its error |
| `src/components/CityMap.tsx` | The live map |
| `src/components/Board.tsx` | Open orders by stage |
| `src/components/Experiments.tsx` | The "Try to break it" buttons |
| `src/components/CityGate.tsx`, `PersonPicker.tsx` | Need a city first; choose who you are |
| `src/components/Tracking.tsx` | Live status over SSE |
| `src/components/SupportBox.tsx` | Ask a question |
| `package.json`, `package-lock.json`, `tsconfig.json` | Libraries and TypeScript rules |
| `.env.local`, `.env.example` | The API address |

Files such as `next-env.d.ts`, `tsconfig.tsbuildinfo`, `.next/` and `node_modules/` are
generated by the tools. You never edit them.

## 8. Where to start reading

1. `docker-compose.yml`
2. `api/src/app/api/orders/route.ts`, then `modules/orders/create-order.ts`
3. `modules/orders/transitions.ts` and `change-status.ts`
4. `worker/index.ts`, then `modules/dispatch/dispatch-order.ts`
5. `modules/dispatch/accept-offer.ts`
6. `modules/tracking/stream.ts`
