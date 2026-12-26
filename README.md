# Tomato

A food delivery dispatch system. A customer orders, the restaurant cooks, the nearest
free rider gets a 30 second offer, and the customer follows the delivery live.

## How it fits together

```
browser (web/, Vercel)
   |  HTTPS
 Caddy
   |
 api/  (Next.js route handlers) ----> Postgres   the truth: orders, offers, payments
   |                        \
   |  adds jobs              `------> Redis      rider positions, job queue, live events
   v                                    ^
 worker/ (separate Node process) -------'        gives orders to riders, repairs leftovers
```

| Folder | What is in it |
|---|---|
| `api/src/app/api` | Thin routes: check the caller, validate, call a service, reply |
| `api/src/modules` | The work: auth, orders, payments, riders, dispatch, tracking, support |
| `api/worker` | Dispatch and recovery, outside Next.js |
| `api/migrations` | Plain SQL, applied once each at startup |
| `web` | A live city to watch, and customer, restaurant and rider screens. No secrets, rules or database access |

## The rules it keeps

| Rule | How |
|---|---|
| One order per click | Idempotency key and order saved in one transaction |
| Only legal status moves | One transition map that also checks role and ownership; illegal is 409 |
| A payment counts once | Signed webhook; the event id is a primary key |
| One live offer per order | A partial unique index |
| A rider is never over capacity | `UPDATE ... SET load = load + 1 WHERE load < capacity` |
| Only one accept wins | Row locks, always in the order: order, offer, rider |
| Nothing stays stuck | Every 5 seconds the worker expires offers and re-queues waiting orders |

## Run it

You need Docker and Node 24.

```bash
cp .env.example .env        # then set the three secrets; ENABLE_EVAL=true for the demo
docker compose up -d --build
```

The API is at `https://localhost` (its certificate is self-made, so accept the warning
once) and its documentation at `https://localhost/docs`.

Screens:

```bash
cp web/.env.example web/.env.local
cd web && npm install && npm run dev      # http://localhost:3000
```

## Test it

With the Docker stack running:

```bash
cd api && npm install
npm run typecheck
npm test
```

The tests use their own database (`tomato_test`) and Redis database, so they do not
touch your data. They include three races against real Postgres and Redis: 50 accepts of
one offer, 20 orders for one rider of capacity 2, and accepting at the moment of expiry.

On Windows, if every test file fails with "failed to find the current suite", start the
terminal in a path with an upper case drive letter (`C:\`, not `c:\`).

## Simulate a busy evening

200 orders, 100 moving riders, 20 restaurants, all through the public API.
It needs `ENABLE_EVAL=true` and `npm install` in `api`.

```bash
NODE_TLS_REJECT_UNAUTHORIZED=0 node --env-file=.env api/scripts/simulate.ts https://localhost
```

In PowerShell:

```powershell
$env:NODE_TLS_REJECT_UNAUTHORIZED='0'; node --env-file=.env api/scripts/simulate.ts https://localhost
```

Turning certificate checks off is only for `localhost`; leave that part out for a real
domain. One run on a laptop: 200 of 200 delivered in 82 seconds, no rider above 2.

## Deploy

See [DEPLOY.md](DEPLOY.md) for the server and Vercel.

## Limits you should know

- There is no real login. Accounts come from `/api/eval/actors`, and while it is enabled
  anyone can create them.
- There is no menu table: the server adds up the prices the client sends.
- A rider who lets an offer expire is not asked about that order again.
- There is no rate limit, which matters if an AI key is set.
- The support AI has only been tested against a fake; without a key it uses a template.
- A second, different payment for a paid order is recorded but not flagged.

Guesses about unclear requirements are in `api/src/lib/assumptions.ts`, and file by file
notes are in [LEARN.md](LEARN.md).
