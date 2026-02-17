import Database, { type Database as DatabaseType } from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { StackConfig } from '../../stack.config.js'

export function createSqliteConnection(config: StackConfig['sqlite']): DatabaseType {
  mkdirSync(dirname(config.path), { recursive: true })
  return new Database(config.path)
}
