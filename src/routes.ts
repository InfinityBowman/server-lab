import type { Repository } from './types.js'

const INSTANCE_ID = process.env.INSTANCE_ID || `inst-${Math.random().toString(36).slice(2, 8)}`
const startTime = Date.now()

export async function healthHandler() {
  return {
    status: 'ok',
    instanceId: INSTANCE_ID,
    uptime: Math.floor((Date.now() - startTime) / 1000),
    stack: {
      framework: process.env.FRAMEWORK || 'fastify',
      orm: process.env.ORM || 'drizzle',
      database: process.env.DATABASE || 'postgres',
    },
  }
}

export async function listUsersHandler(repo: Repository, query: { limit?: string; offset?: string }) {
  const limit = parseInt(query.limit || '20', 10)
  const offset = parseInt(query.offset || '0', 10)
  const users = await repo.listUsers(limit, offset)
  return { users, limit, offset }
}

export async function createUserHandler(repo: Repository, body: { name: string; email: string }) {
  const user = await repo.createUser({ name: body.name, email: body.email })
  return { user }
}

export async function listPostsHandler(repo: Repository, query: { limit?: string; offset?: string }) {
  const limit = parseInt(query.limit || '20', 10)
  const feed = await repo.getFeed(limit)
  return { posts: feed }
}

export async function createPostHandler(repo: Repository, body: { title: string; body: string; authorId: number }) {
  const post = await repo.createPost({ title: body.title, body: body.body, authorId: body.authorId })
  return { post }
}

export async function feedHandler(repo: Repository, query: { limit?: string }) {
  const limit = parseInt(query.limit || '50', 10)
  const feed = await repo.getFeed(limit)
  return { feed, count: feed.length }
}

export async function seedHandler(repo: Repository, body: { count?: number }) {
  const count = body.count || 100
  await repo.seed(count)
  return { seeded: count }
}
