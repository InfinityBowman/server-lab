import { PrismaClient } from './generated/client.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { faker } from '@faker-js/faker'
import type { Repository, User, Post, Comment, FeedItem } from '../../types.js'
import type { StackConfig } from '../../../stack.config.js'

export function createPrismaRepo(config: StackConfig): Repository {
  const connectionString = `postgresql://${config.postgres.user}:${config.postgres.password}@${config.postgres.host}:${config.postgres.port}/${config.postgres.database}`

  const adapter = new PrismaPg({ connectionString })
  const prisma = new PrismaClient({ adapter })

  return {
    async createUser(data) {
      const user = await prisma.user.create({ data })
      return user as User
    },

    async getUser(id) {
      const user = await prisma.user.findUnique({ where: { id } })
      return user as User | null
    },

    async listUsers(limit = 20, offset = 0) {
      const users = await prisma.user.findMany({
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
      })
      return users as User[]
    },

    async createPost(data) {
      const post = await prisma.post.create({ data })
      return post as Post
    },

    async getPost(id) {
      const post = await prisma.post.findUnique({ where: { id } })
      return post as Post | null
    },

    async createComment(data) {
      const comment = await prisma.comment.create({ data })
      return comment as Comment
    },

    async getFeed(limit = 50) {
      const posts = await prisma.post.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          author: true,
          _count: { select: { comments: true } },
        },
      })
      return posts.map((p) => ({
        postId: p.id,
        title: p.title,
        body: p.body,
        authorName: p.author.name,
        authorEmail: p.author.email,
        commentCount: p._count.comments,
        createdAt: p.createdAt,
      })) as FeedItem[]
    },

    async close() {
      await prisma.$disconnect()
    },

    async runMigrations() {
      await prisma.$connect()
      // Create tables if they don't exist (lab convenience — avoids needing prisma migrate)
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "users" (
          "id" serial PRIMARY KEY NOT NULL,
          "name" text NOT NULL,
          "email" text NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )
      `)
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "posts" (
          "id" serial PRIMARY KEY NOT NULL,
          "title" text NOT NULL,
          "body" text NOT NULL,
          "author_id" integer NOT NULL REFERENCES "users"("id"),
          "created_at" timestamp DEFAULT now() NOT NULL
        )
      `)
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "comments" (
          "id" serial PRIMARY KEY NOT NULL,
          "body" text NOT NULL,
          "post_id" integer NOT NULL REFERENCES "posts"("id"),
          "author_id" integer NOT NULL REFERENCES "users"("id"),
          "created_at" timestamp DEFAULT now() NOT NULL
        )
      `)
    },

    async seed(count = 100) {
      const userCount = Math.max(10, Math.floor(count / 10))
      const postCount = Math.floor(count * 0.3)
      const commentCount = count - userCount - postCount

      const users = await Promise.all(
        Array.from({ length: userCount }, () =>
          prisma.user.create({
            data: {
              name: faker.person.fullName(),
              email: faker.internet.email(),
            },
          }),
        ),
      )

      const posts = await Promise.all(
        Array.from({ length: postCount }, () =>
          prisma.post.create({
            data: {
              title: faker.lorem.sentence(),
              body: faker.lorem.paragraphs(2),
              authorId: users[Math.floor(Math.random() * users.length)].id,
            },
          }),
        ),
      )

      if (posts.length > 0) {
        await Promise.all(
          Array.from({ length: commentCount }, () =>
            prisma.comment.create({
              data: {
                body: faker.lorem.sentence(),
                postId: posts[Math.floor(Math.random() * posts.length)].id,
                authorId: users[Math.floor(Math.random() * users.length)].id,
              },
            }),
          ),
        )
      }
    },
  }
}
