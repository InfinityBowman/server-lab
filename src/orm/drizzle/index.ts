import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js'
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3'
import { eq, sql, desc } from 'drizzle-orm'
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator'
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator'
import { faker } from '@faker-js/faker'
import type { Repository, User, Post, Comment, FeedItem } from '../../types.js'
import type { StackConfig } from '../../../stack.config.js'
import { createPostgresConnection } from '../../db/postgres.js'
import { createSqliteConnection } from '../../db/sqlite.js'
import {
  pgUsers, pgPosts, pgComments,
  sqliteUsers, sqlitePosts, sqliteComments,
} from './schema.js'

export function createDrizzleRepo(config: StackConfig): Repository {
  if (config.database === 'postgres') {
    return createPostgresDrizzleRepo(config)
  }
  return createSqliteDrizzleRepo(config)
}

function createPostgresDrizzleRepo(config: StackConfig): Repository {
  const client = createPostgresConnection(config.postgres)
  const db = drizzlePg(client)

  return {
    async createUser(data) {
      const [user] = await db.insert(pgUsers).values(data).returning()
      return user as User
    },

    async getUser(id) {
      const [user] = await db.select().from(pgUsers).where(eq(pgUsers.id, id))
      return (user as User) || null
    },

    async listUsers(limit = 20, offset = 0) {
      const rows = await db.select().from(pgUsers).limit(limit).offset(offset).orderBy(desc(pgUsers.createdAt))
      return rows as User[]
    },

    async createPost(data) {
      const [post] = await db.insert(pgPosts).values(data).returning()
      return post as Post
    },

    async getPost(id) {
      const [post] = await db.select().from(pgPosts).where(eq(pgPosts.id, id))
      return (post as Post) || null
    },

    async createComment(data) {
      const [comment] = await db.insert(pgComments).values(data).returning()
      return comment as Comment
    },

    async getFeed(limit = 50) {
      const rows = await db
        .select({
          postId: pgPosts.id,
          title: pgPosts.title,
          body: pgPosts.body,
          authorName: pgUsers.name,
          authorEmail: pgUsers.email,
          commentCount: sql<number>`cast(count(${pgComments.id}) as int)`,
          createdAt: pgPosts.createdAt,
        })
        .from(pgPosts)
        .innerJoin(pgUsers, eq(pgPosts.authorId, pgUsers.id))
        .leftJoin(pgComments, eq(pgComments.postId, pgPosts.id))
        .groupBy(pgPosts.id, pgUsers.id)
        .orderBy(desc(pgPosts.createdAt))
        .limit(limit)
      return rows as FeedItem[]
    },

    async close() {
      await client.end()
    },

    async runMigrations() {
      await migratePg(db, { migrationsFolder: 'src/orm/drizzle/migrations' })
    },

    async seed(count = 100) {
      const userCount = Math.max(10, Math.floor(count / 10))
      const postCount = Math.floor(count * 0.3)
      const commentCount = count - userCount - postCount

      const users = await db
        .insert(pgUsers)
        .values(
          Array.from({ length: userCount }, () => ({
            name: faker.person.fullName(),
            email: faker.internet.email(),
          })),
        )
        .returning()

      const posts = await db
        .insert(pgPosts)
        .values(
          Array.from({ length: postCount }, () => ({
            title: faker.lorem.sentence(),
            body: faker.lorem.paragraphs(2),
            authorId: users[Math.floor(Math.random() * users.length)].id,
          })),
        )
        .returning()

      if (posts.length > 0) {
        await db.insert(pgComments).values(
          Array.from({ length: commentCount }, () => ({
            body: faker.lorem.sentence(),
            postId: posts[Math.floor(Math.random() * posts.length)].id,
            authorId: users[Math.floor(Math.random() * users.length)].id,
          })),
        )
      }
    },
  }
}

function createSqliteDrizzleRepo(config: StackConfig): Repository {
  const client = createSqliteConnection(config.sqlite)
  const db = drizzleSqlite(client)

  return {
    async createUser(data) {
      const result = db.insert(sqliteUsers).values(data).returning().get()
      return { ...result, createdAt: new Date(result.createdAt) } as User
    },

    async getUser(id) {
      const row = db.select().from(sqliteUsers).where(eq(sqliteUsers.id, id)).get()
      if (!row) return null
      return { ...row, createdAt: new Date(row.createdAt) } as User
    },

    async listUsers(limit = 20, offset = 0) {
      const rows = db.select().from(sqliteUsers).limit(limit).offset(offset).orderBy(desc(sqliteUsers.createdAt)).all()
      return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })) as User[]
    },

    async createPost(data) {
      const result = db.insert(sqlitePosts).values(data).returning().get()
      return { ...result, createdAt: new Date(result.createdAt) } as Post
    },

    async getPost(id) {
      const row = db.select().from(sqlitePosts).where(eq(sqlitePosts.id, id)).get()
      if (!row) return null
      return { ...row, createdAt: new Date(row.createdAt) } as Post
    },

    async createComment(data) {
      const result = db.insert(sqliteComments).values(data).returning().get()
      return { ...result, createdAt: new Date(result.createdAt) } as Comment
    },

    async getFeed(limit = 50) {
      const rows = db
        .select({
          postId: sqlitePosts.id,
          title: sqlitePosts.title,
          body: sqlitePosts.body,
          authorName: sqliteUsers.name,
          authorEmail: sqliteUsers.email,
          commentCount: sql<number>`cast(count(${sqliteComments.id}) as int)`,
          createdAt: sqlitePosts.createdAt,
        })
        .from(sqlitePosts)
        .innerJoin(sqliteUsers, eq(sqlitePosts.authorId, sqliteUsers.id))
        .leftJoin(sqliteComments, eq(sqliteComments.postId, sqlitePosts.id))
        .groupBy(sqlitePosts.id, sqliteUsers.id)
        .orderBy(desc(sqlitePosts.createdAt))
        .limit(limit)
        .all()
      return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })) as FeedItem[]
    },

    async close() {
      client.close()
    },

    async runMigrations() {
      migrateSqlite(db, { migrationsFolder: 'src/orm/drizzle/migrations-sqlite' })
    },

    async seed(count = 100) {
      const userCount = Math.max(10, Math.floor(count / 10))
      const postCount = Math.floor(count * 0.3)
      const commentCount = count - userCount - postCount

      const users = db
        .insert(sqliteUsers)
        .values(
          Array.from({ length: userCount }, () => ({
            name: faker.person.fullName(),
            email: faker.internet.email(),
          })),
        )
        .returning()
        .all()

      const posts = db
        .insert(sqlitePosts)
        .values(
          Array.from({ length: postCount }, () => ({
            title: faker.lorem.sentence(),
            body: faker.lorem.paragraphs(2),
            authorId: users[Math.floor(Math.random() * users.length)].id,
          })),
        )
        .returning()
        .all()

      if (posts.length > 0) {
        db.insert(sqliteComments)
          .values(
            Array.from({ length: commentCount }, () => ({
              body: faker.lorem.sentence(),
              postId: posts[Math.floor(Math.random() * posts.length)].id,
              authorId: users[Math.floor(Math.random() * users.length)].id,
            })),
          )
          .run()
      }
    },
  }
}
