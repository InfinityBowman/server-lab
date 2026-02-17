export type Framework = 'express' | 'fastify' | 'hono'
export type ORM = 'drizzle' | 'prisma'
export type Database = 'postgres' | 'sqlite'

export interface StackConfig {
  framework: Framework
  orm: ORM
  database: Database
  port: number
  postgres: {
    host: string
    port: number
    database: string
    user: string
    password: string
    poolSize: number
  }
  sqlite: {
    path: string
  }
}

const config: StackConfig = {
  framework: (process.env.FRAMEWORK as Framework) || 'fastify',
  orm: (process.env.ORM as ORM) || 'drizzle',
  database: (process.env.DATABASE as Database) || 'postgres',
  port: parseInt(process.env.PORT || '3000', 10),
  postgres: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    database: process.env.POSTGRES_DB || 'serverlab',
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    poolSize: parseInt(process.env.POOL_SIZE || '10', 10),
  },
  sqlite: {
    path: process.env.SQLITE_PATH || './data/serverlab.db',
  },
}

export default config
