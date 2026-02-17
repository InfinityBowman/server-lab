import config from '../stack.config.js'
import { log } from './logger.js'

const count = parseInt(process.argv[2] || '100', 10)

async function main() {
  let repo
  if (config.orm === 'drizzle') {
    const { createDrizzleRepo } = await import('./orm/drizzle/index.js')
    repo = createDrizzleRepo(config)
  } else {
    const { createPrismaRepo } = await import('./orm/prisma/index.js')
    repo = createPrismaRepo(config)
  }

  log('info', `Seeding ${count} records...`)
  await repo.seed(count)
  log('info', 'Seeding complete')
  await repo.close()
}

main().catch((err) => {
  log('error', 'Seed failed', { error: String(err) })
  process.exit(1)
})
