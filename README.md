# Dispatch — Webhook Delivery & Event Gateway

A self-contained webhook delivery platform: ingest events, fan them out to subscriber
endpoints, retry failures with backoff, trip a circuit breaker on chronically-failing
subscribers, sign every payload with HMAC, and watch all of it happen live on a
built-in dashboard — with **zero external services**. No database server, no message
queue, no separate frontend project. `npm install && npm run dev` is the whole setup.

Webhook infrastructure (Svix, Hookdeck, Novu, and similar products) is one of the more
common "build vs. buy" backend decisions teams face, and the reliability patterns
involved (retries, backoff, circuit breaking, idempotency, signed payloads) are core
senior-backend-engineer territory independent of webhooks specifically.

## Why this is genuinely dependency-light, not just "few packages"

| Concern                             | Typical approach                                          | What this project does instead                                                                                            |
| ----------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Database                            | Postgres/MySQL + an ORM, or better-sqlite3 (native addon) | **`node:sqlite`** — built into Node.js itself, nothing to install or compile                                              |
| Background jobs                     | Redis + BullMQ                                            | An in-process `DeliveryQueue` — see [Architecture notes](#architecture-notes) for why that's the right call at this scale |
| Real-time push                      | Socket.io / a WebSocket library                           | **Server-Sent Events** over a plain Fastify response stream — one-directional is all the dashboard needs                  |
| `.env` loading                      | the `dotenv` package                                      | **`process.loadEnvFile()`** — built into Node 20.12+                                                                      |
| Structured logging                  | Winston, or Pino as a separate dependency                 | Fastify's **built-in Pino logger** (`app.log`)                                                                            |
| Test framework                      | Jest / Vitest                                             | **`node:test`** + `node:assert` — built into Node, zero extra dependency                                                  |
| HTTP client (for delivery attempts) | axios                                                     | Platform **global `fetch`** + `AbortSignal.timeout()`                                                                     |
| Demo subscriber                     | "go set up ngrok and a second server"                     | A **built-in mock receiver** route with configurable failure rate and latency                                             |

None of this is dependency-avoidance for its own sake — every substitution above is a
real, current Node.js/platform capability that a senior engineer should know exists
before reaching for a package.

## Tech stack

- **Node.js 24 LTS** (Active LTS as of this writing) — required for the stabilized
  `node:sqlite` API without a flag (available since Node 22.13/23.4, but Node 24 is the
  current recommended baseline for new projects).
- **Fastify 5** with the official `@fastify/helmet`, `@fastify/cors`,
  `@fastify/rate-limit`, and `@fastify/static` plugins (all pinned to majors that
  support Fastify 5 — see `package.json`).
- **TypeScript 5.7**, strict mode, `tsx` for dev execution and `tsc` for the production
  build.
- **Zod 4** for request validation.

## Getting started

```bash
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:4000** — the dashboard loads immediately with one seeded demo
subscription (pointed at the built-in mock receiver, configured to fail ~25% of the
time so retries are visible without any setup). Click **"Send event"** and watch the
live feed, delivery table, and stats update in real time.

```bash
npm run build     # compile to dist/
npm run start       # run the compiled build
npm run test          # node:test — backoff, circuit breaker, signature verification
npm run lint            # eslint
```

See `requests.http` for a ready-to-run set of API calls (VS Code REST Client, or copy
into Postman/Insomnia).

## Project structure

```
src/
├── app.ts                     # Fastify assembly: plugins, routes, error handler
├── server.ts                    # Entry point: migrations, seeding, queue start, graceful shutdown
├── config/env.ts                  # Environment configuration (native .env loading)
├── db/
│   ├── index.ts                      # node:sqlite setup + schema migrations
│   └── seed.ts                         # Demo subscription seeding
├── delivery-engine/
│   ├── queue.ts                          # Polls due deliveries, bounded concurrency
│   ├── dispatcher.ts                       # One HTTP delivery attempt (fetch + signing)
│   ├── backoff.ts                            # Exponential backoff with full jitter
│   ├── circuit-breaker.ts                      # Pure closed/open/half-open state functions
│   └── signature.ts                              # HMAC signing + verification
├── realtime/
│   ├── sse-hub.ts                                   # Broadcasts to connected dashboard tabs
│   └── stream.routes.ts                               # GET /api/stream (SSE)
├── modules/
│   ├── events/          # ingest, list, idempotency, fan-out
│   ├── subscriptions/     # CRUD + circuit state
│   ├── deliveries/          # list, detail, manual replay
│   ├── mock-receiver/         # the built-in fake subscriber endpoint
│   └── health/                   # /api/health, /api/ready
└── utils/errors.ts                    # AppError

public/                # Dashboard: index.html + styles.css + dashboard.js (no build step, no framework)
tests/                   # node:test unit tests for the three pure delivery-engine modules
```

Each module in `src/modules/` follows the same shape: `*.types.ts` (row ↔ domain
mapping), `*.schema.ts` (Zod), `*.repository.ts` (the only place that touches SQLite),
`*.service.ts` (business logic), `*.routes.ts` (HTTP wiring only).

## API overview

| Method | Endpoint                     | Description                                                                            |
| ------ | ---------------------------- | -------------------------------------------------------------------------------------- |
| POST   | `/api/events`                | Ingest an event, fan out to matching subscriptions. Supports `Idempotency-Key` header. |
| GET    | `/api/events`                | List recent events                                                                     |
| GET    | `/api/events/:id`            | Event detail plus its deliveries                                                       |
| POST   | `/api/subscriptions`         | Create a subscription (returns a generated signing secret)                             |
| GET    | `/api/subscriptions`         | List subscriptions                                                                     |
| PATCH  | `/api/subscriptions/:id`     | Update name/URL/event types, pause/resume                                              |
| DELETE | `/api/subscriptions/:id`     | Remove a subscription                                                                  |
| GET    | `/api/deliveries`            | List deliveries, filterable by `status` / `subscriptionId`                             |
| POST   | `/api/deliveries/:id/replay` | Manually requeue a delivery for immediate retry                                        |
| GET    | `/api/stream`                | Server-Sent Events: live `event.created` / `delivery.updated`                          |
| POST   | `/mock-receiver`             | Built-in fake subscriber (`?failRate=`, `?latencyMs=`, `?secret=`)                     |
| GET    | `/api/health` / `/api/ready` | Liveness / readiness probes                                                            |

Every JSON error response has the shape `{ "error": { "message": string, "details"?: unknown } }`.

## Features

- **Reliable fan-out**: one event can match any number of active subscriptions; each
  gets its own independent delivery record and retry lifecycle.
- **Exponential backoff with full jitter** — see `delivery-engine/backoff.ts` for why
  jitter isn't optional once you think through what happens when several deliveries
  fail at the same instant.
- **Per-subscription circuit breaker** (closed → open → half-open) so one broken
  subscriber doesn't burn retries on every event that arrives while it's down — see
  `delivery-engine/circuit-breaker.ts`, which is written as pure functions over
  persisted state specifically so it could be unit tested without touching SQLite.
- **HMAC-SHA256 signed payloads**, Stripe/GitHub-style (`t=<timestamp>,v1=<hmac>`),
  binding the timestamp into the signature so a captured request can't be replayed
  outside a tolerance window.
- **Idempotency keys** on event ingestion — send the same `Idempotency-Key` twice and
  get the original event back instead of a duplicate fan-out.
- **Dead-letter handling** with a manual **Replay** action once you've fixed whatever
  was wrong on the subscriber's end.
- **Live dashboard** — event feed, delivery table with retry countdowns, subscription
  management, all updated over Server-Sent Events with no polling.
- **Built-in mock receiver** so the entire retry/backoff/circuit-breaker pipeline can be
  exercised with a `failRate` query param instead of standing up a second service.
- **Health/readiness probes** that actually check the database connection, not just
  that the process is running.
- **Graceful shutdown** on `SIGTERM`/`SIGINT` — stops accepting new deliveries, closes
  the HTTP server, then closes the database handle, in that order.

## Architecture notes

- **Why an in-process queue instead of Redis + BullMQ**: the honest answer is scale.
  A single-instance polling queue is the right tool when there's one process and
  deliveries number in the thousands, not millions — which describes this project
  exactly. The moment you need multiple worker processes sharing a queue, or delivery
  guarantees that survive a process crash mid-delivery, that's the signal to move to
  Redis/BullMQ (or SQS, or a proper job runner) — not a symptom that the in-process
  version was written wrong for what it's for.
- **Why `node:sqlite` over `better-sqlite3`**: functionally similar (both synchronous),
  but `node:sqlite` ships inside Node itself — no native addon to compile or fetch a
  prebuilt binary for. The trade-off, stated plainly: `node:sqlite` is a Release
  Candidate, not yet fully stable, and `better-sqlite3` is the more battle-tested choice
  for a real production system today. Worth knowing both directions of that trade-off,
  not just the "no dependency" upside.
- **Why the circuit breaker is pure functions, not a stateful class**: subscription
  state already lives in SQLite (one row per subscription), so a second in-memory
  copy of "is this circuit open" would just be a cache-invalidation bug waiting to
  happen. `shouldAllowDelivery` / `recordSuccess` / `recordFailure` take the current
  persisted state in and return the next state out — the repository layer is the only
  thing that actually writes it, and the functions themselves are trivial to unit test.
- **Why signature verification lives in the mock receiver, not just the dispatcher**:
  a signing implementation is only proven correct if something also verifies it. The
  mock receiver's `?secret=` handling exercises the exact code a real subscriber would
  run, which is also why `signature.ts` has unit tests for tampered payloads and
  expired timestamps, not just the happy path.

## Known limitations (by design, for a demo)

- Single-process only — the in-process queue and SQLite file both assume one running
  instance, as covered above.
- The demo mock receiver is, by definition, not a real endpoint — it's there so this
  project needs nothing external to run.
- No auth on the management API — anyone who can reach the server can create
  subscriptions or replay deliveries. A real deployment would put an API key or JWT
  check in front of `/api/*` (the `node-api` project elsewhere in this portfolio shows
  that pattern in full).
- `node:sqlite` is a Release Candidate upstream, not yet Stable — noted above, and
  worth re-checking against current Node.js docs before treating this as a template for
  a real production service.
