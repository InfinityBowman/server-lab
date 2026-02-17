import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/orm/drizzle/schema.ts',
  out: './src/orm/drizzle/migrations-sqlite',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.SQLITE_PATH || './data/serverlab.db',
  },
})
