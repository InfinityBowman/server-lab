import config from '../stack.config.js'
import { log } from './logger.js'
import type { Repository, FrameworkAdapter } from './types.js'

async function loadRepo(): Promise<Repository> {
  if (config.orm === 'drizzle') {
    const { createDrizzleRepo } = await import('./orm/drizzle/index.js')
    return createDrizzleRepo(config)
  }
  const { createPrismaRepo } = await import('./orm/prisma/index.js')
  return createPrismaRepo(config)
}

async function loadFramework(): Promise<FrameworkAdapter> {
  switch (config.framework) {
    case 'fastify': {
      const { createFastifyAdapter } = await import('./frameworks/fastify.js')
      return createFastifyAdapter()
    }
    case 'express': {
      const { createExpressAdapter } = await import('./frameworks/express.js')
      return createExpressAdapter()
    }
    case 'hono': {
      const { createHonoAdapter } = await import('./frameworks/hono.js')
      return createHonoAdapter()
    }
  }
}

async function main() {
  log('info', 'Starting ServerForge', {
    framework: config.framework,
    orm: config.orm,
    database: config.database,
  })

  const repo = await loadRepo()

  try {
    await repo.runMigrations()
    log('info', 'Migrations complete')
  } catch (err) {
    log('error', 'Migration failed', { error: String(err) })
  }

  const framework = await loadFramework()
  await framework.start(config.port, repo)

  const shutdown = async () => {
    log('info', 'Shutting down...')
    await framework.stop()
    await repo.close()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  log('error', 'Fatal error', { error: String(err) })
  process.exit(1)
})
