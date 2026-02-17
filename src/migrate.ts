import config from '../stack.config.js'
import { log } from './logger.js'

async function main() {
  if (config.orm === 'drizzle') {
    const { createDrizzleRepo } = await import('./orm/drizzle/index.js')
    const repo = createDrizzleRepo(config)
    await repo.runMigrations()
    log('info', 'Drizzle migrations applied')
    await repo.close()
  } else {
    log('info', 'For Prisma, run: pnpm prisma migrate deploy')
  }
}

main().catch((err) => {
  log('error', 'Migration failed', { error: String(err) })
  process.exit(1)
})
