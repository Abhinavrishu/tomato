# Tomato

A food delivery dispatch system. A customer orders, the restaurant cooks, the nearest
free rider gets a 30 second offer, and the customer follows the delivery live.

- Live app: https://web-psi-azure-51.vercel.app
- API documentation: https://13-232-65-225.sslip.io/docs
- Design, data model and trade-offs: [ARCHITECTURE.md](ARCHITECTURE.md)

## Test logins

There are no passwords. Open the live app and press **Open the city**: it creates 8
restaurants, 24 riders and 32 customers for you. Then use the Customer, Restaurant and
Rider pages and choose who you want to be.

To get tokens for the API directly:

```bash
curl -X POST https://13-232-65-225.sslip.io/api/eval/actors \
  -H "Content-Type: application/json" \
  -d '{"riders":2,"restaurants":1,"customers":1,"near":{"lat":12.97,"lng":77.59},"rider_capacity":2}'
```

Send a token as `Authorization: Bearer <token>`. Tokens last 24 hours. An admin token is
made on the server only, with `npm run admin-token` in `api`.

## Feature status

| Feature | Status |
|---|---|
| Orders with idempotency keys, status rules, cancelling | Done, tested |
| Signed payment webhook, duplicates ignored | Done, tested |
| Rider location, going offline after 60 seconds | Done, tested |
| Dispatch, 30 second offers, capacity, recovery | Done, tested with races |
| Live tracking (SSE) and ETA | Done, tested |
| Support answers from a template, with delay reasons | Done, tested |
| Support answers from AI | Written, tested only against a fake AI. Needs `ANTHROPIC_API_KEY` |
| Customer, restaurant and rider screens, live city | Done, checked by hand and in a browser |
| Real login, menu table, refunds, rate limits | Not built |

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
cp .env.example .env        # then fill it in, see below
docker compose up -d --build
```

In [.env.example](.env.example) every setting is explained. Set `POSTGRES_PASSWORD`,
`JWT_SECRET` and `WEBHOOK_SECRET`, and `ENABLE_EVAL=true` for the demo.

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

## AI usage log

This project was built with Claude Code (Anthropic).

| Part | How AI was used |
|---|---|
| Plan | Work started from a written brief: the API contract, 15 rules that must never break, and 10 phases |
| Backend, worker, migrations, tests | Written by Claude Code from that brief, one phase at a time, with questions and explanations after the phases |
| Screens and the live city | Designed and written by Claude Code on request, then fixed after hands-on testing found stuck orders |
| Documentation | Drafted by Claude Code |
| Checking | Claude Code ran the tests, the simulator, and browser checks |

One bug found this way: with two tabs open, a hidden tab kept control of the city and
orders stayed at PLACED. Now the tab you look at takes over.

## Limits you should know

- There is no real login. Accounts come from `/api/eval/actors`, and while it is enabled
  anyone can create them.
- There is no menu table: the server adds up the prices the client sends.
- A rider who lets an offer expire is not asked about that order again.
- There is no rate limit, which matters if an AI key is set.
- The support AI has only been tested against a fake; without a key it uses a template.
- A second, different payment for a paid order is recorded but not flagged.

Our guesses about unclear requirements, and what every file does, are in [ARCHITECTURE.md](ARCHITECTURE.md).
