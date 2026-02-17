import Fastify from 'fastify'
import cors from '@fastify/cors'
import { spawn, type ChildProcess } from 'child_process'
import { readdir, readFile } from 'fs/promises'
import { join, resolve } from 'path'

const PROJECT_DIR = new URL('..', import.meta.url).pathname

// --- In-memory state ---

let stackConfig = {
  framework: 'fastify' as 'express' | 'fastify' | 'hono',
  orm: 'drizzle' as 'drizzle' | 'prisma',
  database: 'postgres' as 'postgres' | 'sqlite',
}

let activeScenario: {
  name: string
  process: ChildProcess
  output: string[]
  startedAt: number
  done: boolean
} | null = null

// --- Helpers ---

function dockerEnv() {
  return {
    ...process.env,
    FRAMEWORK: stackConfig.framework,
    ORM: stackConfig.orm,
    DATABASE: stackConfig.database,
  }
}

function runDocker(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const proc = spawn('docker', ['compose', ...args], {
      cwd: PROJECT_DIR,
      env: dockerEnv(),
    })
    let output = ''
    proc.stdout.on('data', (d) => (output += d))
    proc.stderr.on('data', (d) => (output += d))
    proc.on('close', (code) => resolve({ code: code ?? 1, output }))
  })
}

// --- Server ---

async function main() {

const app = Fastify({ logger: false })
await app.register(cors, { origin: true })

// Stack endpoints

app.get('/api/stack', async () => stackConfig)

app.post<{ Body: Partial<typeof stackConfig> }>('/api/stack', async (req) => {
  const { framework, orm, database } = req.body
  if (framework) stackConfig.framework = framework
  if (orm) stackConfig.orm = orm
  if (database) stackConfig.database = database
  return stackConfig
})

// Docker endpoints

app.get('/api/docker/status', async () => {
  const { output } = await runDocker(['ps', '--format', 'json'])
  const containers = output
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter(Boolean)
  return { containers }
})

app.post('/api/docker/up', async () => {
  const { code, output } = await runDocker(['up', '-d', '--build', '--wait'])
  return { success: code === 0, output }
})

app.post('/api/docker/multi', async () => {
  const { code, output } = await runDocker([
    '-f', 'docker-compose.yml',
    '-f', 'docker-compose.multi.yml',
    'up', '-d', '--build', '--wait',
  ])
  return { success: code === 0, output }
})

app.post('/api/docker/down', async () => {
  // Try both compose files in case multi was used
  await runDocker(['-f', 'docker-compose.yml', '-f', 'docker-compose.multi.yml', 'down', '-v'])
  return { success: true }
})

app.post('/api/docker/rebuild', async () => {
  await runDocker(['down', '-v'])
  const { code, output } = await runDocker(['up', '-d', '--build', '--wait'])
  return { success: code === 0, output }
})

// Docker logs SSE

app.get('/api/docker/logs', async (req, reply) => {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })

  const proc = spawn('docker', ['compose', 'logs', '-f', '--tail', '100'], {
    cwd: PROJECT_DIR,
    env: dockerEnv(),
  })

  const send = (data: string) => {
    if (reply.raw.destroyed) return
    for (const line of data.split('\n')) {
      if (line) reply.raw.write(`data: ${line}\n\n`)
    }
  }

  proc.stdout.on('data', (d) => send(d.toString()))
  proc.stderr.on('data', (d) => send(d.toString()))
  proc.on('error', (err) => {
    if (!reply.raw.destroyed) {
      reply.raw.write(`event: error\ndata: ${err.message}\n\n`)
      reply.raw.end()
    }
  })
  proc.on('close', () => {
    if (reply.raw.destroyed) return
    reply.raw.write('event: done\ndata: closed\n\n')
    reply.raw.end()
  })

  req.raw.on('close', () => {
    if (!proc.killed) proc.kill()
  })
})

// Health + Seed proxy

app.get('/api/health', async (_req, reply) => {
  try {
    const res = await fetch('http://localhost:3000/health')
    const data = await res.json()
    return data
  } catch {
    reply.code(502)
    return { error: 'App not reachable' }
  }
})

app.post<{ Body: { count?: number } }>('/api/seed', async (_req, reply) => {
  try {
    const body = _req.body ?? {}
    const res = await fetch('http://localhost:3000/seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: body.count ?? 100 }),
    })
    const data = await res.json()
    return data
  } catch {
    reply.code(502)
    return { error: 'App not reachable' }
  }
})

// Scenario endpoints

const SCENARIOS: Record<string, { script: string; description: string }> = {
  'migration-under-load': {
    script: 'scenarios/migration-under-load.sh',
    description: 'ALTER TABLE under sustained traffic',
  },
  'rolling-update': {
    script: 'scenarios/rolling-update.sh',
    description: 'Rolling restart of 3 replicas under load',
  },
  'pool-exhaustion': {
    script: 'scenarios/pool-exhaustion.sh',
    description: 'Ramp to 500 VUs with pool_size=5',
  },
  'framework-compare': {
    script: 'scenarios/framework-compare.sh',
    description: 'Benchmark Express vs Fastify vs Hono',
  },
  'orm-compare': {
    script: 'scenarios/orm-compare.sh',
    description: 'Benchmark Drizzle vs Prisma',
  },
  'single-deploy': {
    script: 'scenarios/single-deploy.sh',
    description: 'Deploy to a single instance under traffic',
  },
  'blue-green-deploy': {
    script: 'scenarios/blue-green-deploy.sh',
    description: 'Zero-downtime deploy: spin up new, flip LB, tear down old',
  },
  'minimal-rolling': {
    script: 'scenarios/minimal-rolling.sh',
    description: 'Zero-downtime 1→2→1 deploy behind nginx',
  },
}

app.get('/api/scenarios', async () => {
  return {
    scenarios: Object.entries(SCENARIOS).map(([name, info]) => ({
      name,
      ...info,
    })),
  }
})

app.post<{ Params: { name: string } }>('/api/scenarios/:name', async (req, reply) => {
  const { name } = req.params
  const scenario = SCENARIOS[name]
  if (!scenario) {
    reply.code(404)
    return { error: `Unknown scenario: ${name}` }
  }

  if (activeScenario && !activeScenario.done) {
    reply.code(409)
    return { error: 'A scenario is already running', active: activeScenario.name }
  }

  const proc = spawn('bash', [scenario.script], {
    cwd: PROJECT_DIR,
    env: { ...process.env, ...dockerEnv() },
  })

  const scenarioState = {
    name,
    process: proc,
    output: [] as string[],
    startedAt: Date.now(),
    done: false,
  }
  activeScenario = scenarioState

  proc.stdout.on('data', (d) => scenarioState.output.push(d.toString()))
  proc.stderr.on('data', (d) => scenarioState.output.push(d.toString()))
  proc.on('close', () => {
    scenarioState.done = true
  })

  reply.code(202)
  return { started: name }
})

app.get('/api/scenarios/active', async () => {
  if (!activeScenario) return { active: false }
  return {
    active: true,
    name: activeScenario.name,
    done: activeScenario.done,
    elapsed: Date.now() - activeScenario.startedAt,
    lines: activeScenario.output.length,
  }
})

app.get('/api/scenarios/stream', async (req, reply) => {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })

  if (!activeScenario) {
    reply.raw.write('event: done\ndata: no active scenario\n\n')
    reply.raw.end()
    return
  }

  // Send buffered output
  for (const line of activeScenario.output) {
    reply.raw.write(`data: ${line.replace(/\n/g, '\ndata: ')}\n\n`)
  }

  if (activeScenario.done) {
    reply.raw.write('event: done\ndata: scenario finished\n\n')
    reply.raw.end()
    return
  }

  const scenario = activeScenario
  let sent = scenario.output.length

  const interval = setInterval(() => {
    if (reply.raw.destroyed) {
      clearInterval(interval)
      return
    }

    if (!activeScenario || activeScenario !== scenario) {
      clearInterval(interval)
      if (!reply.raw.destroyed) {
        reply.raw.write('event: done\ndata: scenario changed\n\n')
        reply.raw.end()
      }
      return
    }

    while (sent < scenario.output.length) {
      if (reply.raw.destroyed) {
        clearInterval(interval)
        return
      }
      reply.raw.write(`data: ${scenario.output[sent].replace(/\n/g, '\ndata: ')}\n\n`)
      sent++
    }

    if (scenario.done) {
      clearInterval(interval)
      if (!reply.raw.destroyed) {
        reply.raw.write('event: done\ndata: scenario finished\n\n')
        reply.raw.end()
      }
    }
  }, 200)

  req.raw.on('close', () => clearInterval(interval))
})

// Results endpoints

app.get('/api/results', async () => {
  const resultsDir = join(PROJECT_DIR, 'results')
  try {
    const entries = await readdir(resultsDir, { withFileTypes: true })
    const dirs = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .reverse()
    return { results: dirs }
  } catch {
    return { results: [] }
  }
})

app.get<{ Params: { name: string } }>('/api/results/:name', async (req, reply) => {
  const resultsRoot = resolve(PROJECT_DIR, 'results')
  const dir = resolve(PROJECT_DIR, 'results', req.params.name)
  if (!dir.startsWith(resultsRoot + '/')) {
    reply.code(400)
    return { error: 'Invalid path' }
  }
  try {
    const files = await readdir(dir)
    return { name: req.params.name, files }
  } catch {
    reply.code(404)
    return { error: 'Result not found' }
  }
})

app.get<{ Params: { name: string; file: string } }>(
  '/api/results/:name/:file',
  async (req, reply) => {
    const resultsRoot = resolve(PROJECT_DIR, 'results')
    const filePath = resolve(PROJECT_DIR, 'results', req.params.name, req.params.file)
    if (!filePath.startsWith(resultsRoot + '/')) {
      reply.code(400)
      return { error: 'Invalid path' }
    }
    try {
      const content = await readFile(filePath, 'utf-8')
      return { file: req.params.file, content }
    } catch {
      reply.code(404)
      return { error: 'File not found' }
    }
  },
)

// Start

const port = 4001
await app.listen({ port, host: '0.0.0.0' })
console.log(`Dashboard API running on http://localhost:${port}`)

} // end main

main().catch((err) => {
  console.error('Dashboard API failed to start:', err)
  process.exit(1)
})
