import postgres from 'postgres'
import type { StackConfig } from '../../stack.config.js'

export function createPostgresConnection(config: StackConfig['postgres']) {
  return postgres({
    host: config.host,
    port: config.port,
    database: config.database,
    username: config.user,
    password: config.password,
    max: config.poolSize,
  })
}
