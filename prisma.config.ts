import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'src/orm/prisma/schema.prisma',
  migrations: {
    path: 'src/orm/prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/serverlab',
  },
})
