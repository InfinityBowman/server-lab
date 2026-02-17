import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { InfoTip } from '@/components/ui/info-tip'
import { api, postApi } from '@/hooks/use-api'
import { useSSE } from '@/hooks/use-sse'

interface Scenario {
  name: string
  script: string
  description: string
}

interface ActiveStatus {
  active: boolean
  name?: string
  done?: boolean
  elapsed?: number
}

const SCENARIO_DETAILS: Record<string, { title: string; what: string; how: string; watch: string }> = {
  'migration-under-load': {
    title: 'Migration Under Load',
    what: 'Runs an ALTER TABLE (adding a column) on the database while traffic is actively flowing through the app.',
    how: 'Starts the stack, seeds data, begins a k6 load test, then executes the migration mid-test. Compares error rates and latency before vs during vs after the migration.',
    watch: 'Does the migration lock the table? Do in-flight queries fail or queue up? How long does the lock last? Postgres handles this better than most databases — you should see near-zero impact for additive changes.',
  },
  'rolling-update': {
    title: 'Rolling Update',
    what: 'Simulates a zero-downtime deployment by restarting app containers one at a time behind the nginx load balancer.',
    how: 'Boots 3 replicas behind nginx, starts sustained traffic with k6, then restarts each container sequentially with a pause between each.',
    watch: 'Do any requests fail during the rollover? Does nginx detect the downed instance and route around it? Watch the instance IDs in the health endpoint rotate as containers restart.',
  },
  'pool-exhaustion': {
    title: 'Pool Exhaustion',
    what: 'Overwhelms the database connection pool by ramping concurrent users far beyond the pool size.',
    how: 'Starts the app with a tiny connection pool (5 connections), then ramps k6 from 10 to 500 virtual users. The pool can\'t keep up, so requests start queuing and eventually timing out.',
    watch: 'At what concurrency does the pool exhaust? What errors appear — timeouts, connection refused, or ORM-specific errors? How does latency degrade as the pool fills up? Compare Drizzle vs Prisma pool behavior.',
  },
  'framework-compare': {
    title: 'Framework Comparison',
    what: 'Benchmarks Express, Fastify, and Hono head-to-head using the same load test, ORM, and database.',
    how: 'Runs the baseline k6 test (10 VUs, 30s) three times — once per framework — with the same Drizzle + Postgres backend. Collects p50/p95/p99 latencies and req/s for each.',
    watch: 'Fastify and Hono are typically 2-5x faster than Express for JSON APIs. The difference shows most in p99 (tail latency) and raw throughput. The ORM/database is often the real bottleneck though.',
  },
  'orm-compare': {
    title: 'ORM Comparison',
    what: 'Benchmarks Drizzle vs Prisma with the same framework and database.',
    how: 'Runs the baseline k6 test twice — once with Drizzle, once with Prisma — using the same framework (Fastify) and database (Postgres).',
    watch: 'Drizzle generates SQL directly while Prisma uses its own query engine (Rust binary). Look at the getFeed query (3-table join with aggregation) — this is where ORM overhead shows up most. Check p95/p99 for the real story.',
  },
  'single-deploy': {
    title: 'Single-Instance Deploy',
    what: 'Simulates pushing an update to a single server (like one EC2 instance) while users are actively hitting it. The app goes down during the deploy — there\'s no second instance to absorb traffic.',
    how: 'Starts one app instance, seeds data, starts k6 traffic (30 VUs for 120s), then mid-test: stops the container, rebuilds it, and starts it back up. Measures exact downtime and how many requests failed.',
    watch: 'How long is the downtime window? Check the k6 error rate — every failed request is a real user who got an error. The instance ID changes after deploy, confirming a fresh process. This is why production apps use rolling deploys or blue-green — compare this to the rolling-update scenario to see the difference.',
  },
  'blue-green-deploy': {
    title: 'Blue-Green Deploy',
    what: 'The classic zero-downtime strategy. Two identical environments ("blue" and "green") exist, but only one serves traffic at a time. To deploy, you spin up the new version in the idle environment, verify it\'s healthy, then flip the load balancer.',
    how: 'Starts with app-blue behind nginx. Under load, spins up app-green, health-checks it directly, then swaps the nginx config to point to green and reloads. Finally tears down blue. The database (Postgres) is shared — both instances connect to the same data.',
    watch: 'The error rate should be near-zero — nginx reload is atomic, so there\'s no gap. The tradeoff is cost: for a few seconds you\'re running two instances. Compare the k6 errors here vs single-deploy to see why this pattern exists. In AWS this is like launching a new EC2, pointing the ALB target group to it, then terminating the old one.',
  },
  'minimal-rolling': {
    title: 'Minimal Rolling Deploy (1→2→1)',
    what: 'The budget-friendly zero-downtime strategy. You only ever run 1 instance, except for a brief ~10s window during deploys when 2 are running. No wasted capacity outside of deploys.',
    how: 'Starts with 1 instance (app-old) behind nginx. Spins up app-new, health-checks it, adds it to the nginx upstream (both serve traffic via round-robin for a few seconds), then removes app-old from the upstream and stops it.',
    watch: 'During the "both serving" phase, you\'ll see requests alternate between old and new instance IDs — that\'s round-robin. Error rate should be zero since there\'s always at least one healthy instance. The double-instance window is only ~10s. This is the sweet spot for solo devs / small teams who want zero-downtime without paying for idle capacity.',
  },
}

export function ScenarioLauncher() {
  const [scenarios, setScenarios] = useState<Scenario[]>([])
  const [active, setActive] = useState<ActiveStatus>({ active: false })
  const [streaming, setStreaming] = useState(false)

  const sseUrl = streaming ? '/api/scenarios/stream' : null
  const { lines, done } = useSSE(sseUrl)

  useEffect(() => {
    api<{ scenarios: Scenario[] }>('/api/scenarios').then((d) => setScenarios(d.scenarios)).catch(() => {})
  }, [])

  useEffect(() => {
    const poll = setInterval(async () => {
      const status = await api<ActiveStatus>('/api/scenarios/active').catch((): ActiveStatus => ({ active: false }))
      setActive(status)
      if (status.active && !status.done && !streaming) {
        setStreaming(true)
      }
      if (!status.active || status.done) {
        setStreaming(false)
      }
    }, 2000)
    return () => clearInterval(poll)
  }, [streaming])

  const launch = async (name: string) => {
    await postApi(`/api/scenarios/${name}`)
    setActive({ active: true, name })
    setStreaming(true)
  }

  const isRunning = active.active && !active.done

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium flex items-center gap-1.5">Scenarios <InfoTip text="Self-contained experiments that start Docker, run load tests, trigger events, and collect results. Each scenario tests a specific real-world situation." /></CardTitle>
          {isRunning && (
            <Badge variant="secondary" className="text-xs">
              Running: {active.name}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {scenarios.map((s) => {
            const details = SCENARIO_DETAILS[s.name]
            return (
              <div key={s.name} className="relative group">
                <Button
                  variant="outline"
                  size="sm"
                  className="justify-start h-auto py-2 px-3 w-full pr-8"
                  disabled={isRunning}
                  onClick={() => launch(s.name)}
                >
                  <div className="text-left">
                    <div className="font-medium text-xs">{s.name}</div>
                    <div className="text-[10px] text-muted-foreground">{s.description}</div>
                  </div>
                </Button>
                {details && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="absolute top-2 right-2 inline-flex items-center justify-center rounded-full text-muted-foreground/50 hover:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Info className="h-3.5 w-3.5" />
                        <span className="sr-only">Details about {s.name}</span>
                      </button>
                    </PopoverTrigger>
                    <PopoverContent side="top" align="start" className="w-80 text-xs space-y-2.5">
                      <p className="font-semibold text-sm">{details.title}</p>
                      <div>
                        <p className="font-medium text-muted-foreground mb-0.5">What it does</p>
                        <p>{details.what}</p>
                      </div>
                      <div>
                        <p className="font-medium text-muted-foreground mb-0.5">How it works</p>
                        <p>{details.how}</p>
                      </div>
                      <div>
                        <p className="font-medium text-muted-foreground mb-0.5">What to watch for</p>
                        <p>{details.watch}</p>
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            )
          })}
        </div>

        {(lines.length > 0 || isRunning) && (
          <ScrollArea className="h-56 w-full rounded border bg-muted/30 p-3 font-mono text-[11px]">
            {lines.map((line, i) => (
              <div key={i} className="whitespace-pre-wrap break-all">
                {line}
              </div>
            ))}
            {isRunning && !done && (
              <div className="text-muted-foreground animate-pulse">Running...</div>
            )}
            {done && (
              <div className="text-green-600 mt-1">Done.</div>
            )}
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
