# ServerForge

A local Docker-based lab for experimenting with different server stacks and observing what happens under real-world scenarios: migrations under load, rolling updates, connection pool exhaustion, multi-instance load balancing, and more.

## Stack Options

| Layer     | Options                |
| --------- | ---------------------- |
| Framework | Express, Fastify, Hono |
| ORM       | Drizzle, Prisma        |
| Database  | Postgres, SQLite       |

## Quick Start

```bash
pnpm install

# Start with defaults (Fastify + Drizzle + Postgres)
pnpm docker:up

# Check it's running
curl http://localhost:3000/health

# Seed some data
curl -X POST http://localhost:3000/seed -H 'Content-Type: application/json' -d '{"count":1000}'

# Run a load test
pnpm k6:baseline

# Tear down
pnpm docker:down
```

Or use the dashboard UI to do all of the above from the browser:

```bash
pnpm install      # installs everything (workspace includes ui/)
pnpm dashboard    # opens API + UI at http://localhost:5173
```

## Switching Stacks

Swap the entire stack via environment variables:

```bash
# Hono + Prisma
FRAMEWORK=hono ORM=prisma pnpm docker:up --build

# Express + Drizzle
FRAMEWORK=express ORM=drizzle pnpm docker:up --build
```

Or edit the defaults in `stack.config.ts`.

## Multi-Instance Mode

Run 3 app replicas behind an nginx load balancer:

```bash
pnpm docker:multi
```

Hit the health endpoint a few times to see round-robin in action:

```bash
curl http://localhost:3000/health  # → instance A
curl http://localhost:3000/health  # → instance B
curl http://localhost:3000/health  # → instance C
```

## Load Tests

All tests use a weighted mix: 60% feed queries, 20% user listings, 10% user creation, 10% post creation.

| Script    | Pattern                | Command             |
| --------- | ---------------------- | ------------------- |
| Baseline  | 10 VUs, 30s            | `pnpm k6:baseline`  |
| Spike     | 10→200→10 VUs over 60s | `pnpm k6:spike`     |
| Sustained | 100 VUs, 5 minutes     | `pnpm k6:sustained` |

## Scenarios

Self-contained experiments that manage their own Docker lifecycle, run load tests, trigger events, and collect results.

### Migration Under Load

Applies an `ALTER TABLE` while traffic is flowing. Shows whether the migration locks the table and what happens to in-flight queries.

```bash
pnpm scenario:migration
```

### Rolling Update

Boots 3 replicas behind nginx, starts traffic, then restarts containers one at a time. Shows whether any requests fail during the rollover.

```bash
pnpm scenario:rolling
```

### Pool Exhaustion

Starts with a tiny connection pool (5 connections) and ramps to 500 concurrent users. Shows at what concurrency the pool exhausts and what errors appear.

```bash
pnpm scenario:pool
```

### Framework Comparison

Runs the same baseline load test against Express, Fastify, and Hono sequentially and outputs a comparison table with p50/p95/p99 latencies and requests/sec.

```bash
pnpm scenario:compare-frameworks
```

### ORM Comparison

Same as above but compares Drizzle vs Prisma with the same framework.

```bash
pnpm scenario:compare-orms
```

### Single-Instance Deploy

Simulates pushing an update to a single server (like one EC2 instance) while users are hitting it. Stops the container, rebuilds, and restarts — measuring exact downtime and failed requests.

```bash
pnpm scenario:single-deploy
```

### Blue-Green Deploy

Zero-downtime deployment using two environments. Spins up a "green" instance alongside the running "blue" one, health-checks it, then flips nginx to green and tears down blue. Both share the same Postgres database.

```bash
pnpm scenario:blue-green
```

### Minimal Rolling Deploy (1→2→1)

Budget-friendly zero-downtime strategy. Starts with 1 instance behind nginx, spins up a 2nd, adds it to the load balancer, drains the old one, then stops it. You only run 2 instances for ~10 seconds during the transition.

```bash
pnpm scenario:minimal-rolling
```

## Endpoints

| Method | Path      | Description                          |
| ------ | --------- | ------------------------------------ |
| GET    | `/health` | Status, uptime, instance ID, stack   |
| GET    | `/users`  | List users (paginated)               |
| POST   | `/users`  | Create user                          |
| GET    | `/posts`  | List posts with author               |
| POST   | `/posts`  | Create post                          |
| GET    | `/feed`   | Join query: posts + authors + counts |
| POST   | `/seed`   | Seed N random records                |

## Dashboard

A browser-based control panel for managing the lab. Switch stacks, start/stop Docker, launch scenarios, view results, and stream logs — all from one UI.

```bash
pnpm dashboard        # Runs API (port 4001) + Vite dev server (port 5173)
pnpm dashboard:api    # API server only
pnpm dashboard:ui     # Vite dev server only
```

**Control tab** — Stack selector (framework/ORM/database dropdowns), Docker lifecycle buttons (Start/Multi/Rebuild/Stop) with container status badges, live health polling, scenario launcher with streaming terminal output, and database seeding.

**Results tab** — Browse saved scenario/load test results with parsed k6 metrics and comparison tables for multi-test runs.

**Logs tab** — Stream Docker container logs in real time with connect/disconnect and auto-scroll.

### Dashboard stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, shadcn/ui (gray theme)
- **API**: Fastify on port 4001 with CORS, SSE streaming for scenarios and logs
- **Proxy**: Vite dev server proxies `/api/*` to the dashboard API

## Project Structure

```
ServerForge/
├── stack.config.ts              # Active framework + ORM + DB selection
├── docker-compose.yml               # Single instance: app + postgres + k6
├── docker-compose.multi.yml         # Overlay: 3 replicas + nginx
├── docker-compose.blue-green.yml    # Blue-green deploy scenario
├── docker-compose.minimal-rolling.yml # Minimal rolling deploy scenario
├── nginx/
│   ├── nginx.conf                   # Multi-instance round-robin
│   ├── blue-green-blue.conf         # Blue-green: routes to blue
│   ├── blue-green-green.conf        # Blue-green: routes to green
│   ├── minimal-rolling-single.conf  # Rolling: single instance
│   ├── minimal-rolling-both.conf    # Rolling: both instances
│   └── minimal-rolling-new.conf     # Rolling: new instance only
├── src/
│   ├── index.ts                 # Reads config, boots selected stack
│   ├── types.ts                 # Repository, FrameworkAdapter interfaces
│   ├── routes.ts                # Framework-agnostic route handlers
│   ├── logger.ts                # Structured JSON logging
│   ├── dashboard-api.ts         # Dashboard API server (Fastify, port 4001)
│   ├── frameworks/
│   │   ├── express.ts
│   │   ├── fastify.ts
│   │   └── hono.ts
│   ├── orm/
│   │   ├── drizzle/
│   │   │   ├── index.ts         # Postgres + SQLite repo factories
│   │   │   ├── schema.ts        # Table definitions (both dialects)
│   │   │   └── migrations/      # Generated by drizzle-kit
│   │   └── prisma/
│   │       ├── index.ts         # Prisma 7 repo factory (adapter pattern)
│   │       └── schema.prisma
│   └── db/
│       ├── postgres.ts
│       └── sqlite.ts
├── ui/                          # Dashboard frontend
│   └── src/
│       ├── App.tsx              # Main layout with tabs
│       ├── components/
│       │   ├── control/         # Stack selector, Docker controls, status,
│       │   │                    #   scenario launcher, seed controls
│       │   ├── results/         # Results list + detail with k6 metrics
│       │   ├── logs/            # Streaming Docker log viewer
│       │   └── ui/              # shadcn components
│       ├── hooks/               # use-api, use-docker-status, use-sse
│       └── lib/
│           └── parse-k6.ts      # k6 output parser
├── k6/
│   ├── helpers.js               # Shared request functions + workload mix
│   ├── baseline.js
│   ├── spike.js
│   └── sustained.js
├── scenarios/
│   ├── migration-under-load.sh
│   ├── rolling-update.sh
│   ├── pool-exhaustion.sh
│   ├── framework-compare.sh
│   ├── orm-compare.sh
│   ├── single-deploy.sh
│   ├── blue-green-deploy.sh
│   └── minimal-rolling.sh
└── results/                     # Timestamped output from scenario runs
```

## Prerequisites

- Docker and Docker Compose
- Node.js 22+
- pnpm
