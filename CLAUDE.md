# ServerForge

## Project overview

A Docker-based platform for experimenting with different Node.js server stacks under real-world scenarios (load testing, migrations under load, rolling updates, pool exhaustion). Not a production app — a learning/experimentation tool.

## Stack

- **Frameworks**: Express 5, Fastify 5, Hono 4 (swappable via `stack.config.ts` or `FRAMEWORK` env var)
- **ORMs**: Drizzle ORM, Prisma 7 (swappable via `ORM` env var)
- **Databases**: Postgres 16 (primary), SQLite via better-sqlite3 (swappable via `DATABASE` env var)
- **Load testing**: k6 (grafana/k6 Docker image)
- **Load balancing**: nginx (for multi-instance scenarios)
- **Runtime**: Node 22, TypeScript, tsx, pnpm

## Architecture

All route handlers are framework-agnostic functions in `src/routes.ts`. Framework adapters in `src/frameworks/` wire HTTP to these handlers. The `Repository` interface in `src/types.ts` abstracts the ORM layer. `src/index.ts` reads `stack.config.ts` and dynamically imports the selected framework + ORM.

## Key files

- `stack.config.ts` — active stack selection, env var overrides
- `src/types.ts` — Repository and FrameworkAdapter interfaces
- `src/routes.ts` — all route handler logic
- `src/frameworks/{express,fastify,hono}.ts` — framework adapters
- `src/orm/drizzle/index.ts` — Drizzle repo factory (Postgres + SQLite)
- `src/orm/drizzle/schema.ts` — Drizzle table definitions (both dialects)
- `src/orm/prisma/index.ts` — Prisma repo factory (uses v7 adapter pattern)
- `src/orm/prisma/schema.prisma` — Prisma schema (no `url` in datasource — Prisma 7)
- `prisma.config.ts` — Prisma 7 CLI config (datasource URL lives here)
- `src/logger.ts` — structured JSON logging with instance ID
- `src/dashboard-api.ts` — Fastify API server (port 4001) for the dashboard UI
- `ui/` — React + Vite + Tailwind v4 + shadcn dashboard app

## Dashboard UI

The dashboard (`ui/`) provides a browser-based control panel for the lab. It talks to a Fastify API server (`src/dashboard-api.ts`) on port 4001.

### Key UI files

- `ui/src/App.tsx` — main layout with tabs (Control, Results, Logs)
- `ui/src/components/control/` — stack selector, Docker controls, status cards, scenario launcher, seed controls
- `ui/src/components/results/` — results list + detail view with parsed k6 metrics
- `ui/src/components/logs/` — streaming Docker log viewer
- `ui/src/hooks/` — `use-api`, `use-docker-status` (3s polling), `use-sse`
- `ui/src/lib/parse-k6.ts` — k6 output parser

### Dashboard API endpoints (port 4001)

- `GET/POST /api/stack` — read/update stack config
- `POST /api/docker/{up,multi,down,rebuild}` — Docker lifecycle
- `GET /api/docker/status` — container status
- `GET /api/health-proxy` — proxy to app health endpoint
- `POST /api/seed` — proxy seed to running app
- `POST /api/scenario/:name` — launch scenario (SSE stream)
- `GET /api/scenario/status` — active scenario status
- `GET /api/results` — list saved results
- `GET /api/results/:file` — read specific result
- `GET /api/logs` — streaming Docker logs (SSE)

## Commands

```bash
# Local dev
pnpm dev                        # tsx watch

# Dashboard
pnpm dashboard                  # API + UI concurrently
pnpm dashboard:api              # API server only (port 4001)
pnpm dashboard:ui               # Vite dev server only

# Docker — single instance
pnpm docker:up                  # app + postgres
pnpm docker:down                # tear down + delete volumes

# Docker — multi instance (3 replicas + nginx)
pnpm docker:multi

# Load tests (requires docker:up first)
pnpm k6:baseline                # 10 VUs, 30s
pnpm k6:spike                   # 10→200→10 VUs
pnpm k6:sustained               # 100 VUs, 5 min

# Scenarios (self-contained — manage their own docker lifecycle)
pnpm scenario:migration         # ALTER TABLE under load
pnpm scenario:rolling           # rolling restart of replicas
pnpm scenario:pool              # pool exhaustion with pool_size=5
pnpm scenario:compare-frameworks
pnpm scenario:compare-orms
pnpm scenario:single-deploy      # deploy to single instance under traffic
pnpm scenario:blue-green         # zero-downtime blue-green deploy
pnpm scenario:minimal-rolling    # zero-downtime 1→2→1 deploy
```

## Stack switching

Change the active stack via env vars when running Docker:

```bash
FRAMEWORK=hono ORM=prisma docker compose up -d --build
```

Or edit `stack.config.ts` defaults directly.

## Prisma 7 notes

- Uses `prisma-client` generator (not `prisma-client-js`), output to `src/orm/prisma/generated/`
- No `url` in `datasource` block — connection string is in `prisma.config.ts`
- Runtime uses `@prisma/adapter-pg` (PrismaPg adapter)
- `runMigrations()` creates tables via raw SQL for lab convenience (no `prisma migrate` needed)
- Run `pnpm exec prisma generate --schema=src/orm/prisma/schema.prisma` after schema changes

## Drizzle notes

- Two migration folders: `migrations/` (Postgres), `migrations-sqlite/` (SQLite)
- Two drizzle configs: `drizzle.config.ts` (Postgres), `drizzle-sqlite.config.ts` (SQLite)
- Run `npx drizzle-kit generate` to regenerate Postgres migrations
- Run `npx drizzle-kit generate --config drizzle-sqlite.config.ts` for SQLite

## Data model

- **users**: id, name, email, created_at
- **posts**: id, title, body, author_id (FK → users), created_at
- **comments**: id, body, post_id (FK → posts), author_id (FK → users), created_at
- `getFeed()` joins all three with comment counts — the perf-critical query

## Code conventions

- `INSTANCE_ID` is exported from `src/logger.ts` — import it from there, don't regenerate it
- Dashboard API results endpoints use `resolve()` + prefix checking to prevent path traversal — maintain this pattern for any new file-serving endpoints
- SSE endpoints (`/api/docker/logs`, `/api/scenarios/stream`) must guard all `reply.raw.write()` calls with `reply.raw.destroyed` checks and attach `proc.on('error')` handlers to spawned processes
- Scenario shell scripts each contain their own boilerplate (colors, log helpers, cleanup trap) — duplicated intentionally for now but a `scenarios/common.sh` extraction would be a good cleanup
- Prisma seed uses individual `create()` calls while Drizzle uses batch `insert().values()` — this is a known difference, not a bug
- Framework adapters don't have explicit error handling — Fastify handles it automatically, Express/Hono will return 500s. Acceptable for a lab tool
