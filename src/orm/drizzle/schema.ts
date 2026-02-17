import { pgTable, serial, text, integer, timestamp } from 'drizzle-orm/pg-core'
import { sqliteTable, text as sqliteText, integer as sqliteInteger } from 'drizzle-orm/sqlite-core'

// Postgres schema
export const pgUsers = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { mode: 'date' }).defaultNow().notNull(),
})

export const pgPosts = pgTable('posts', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  authorId: integer('author_id')
    .notNull()
    .references(() => pgUsers.id),
  createdAt: timestamp('created_at', { mode: 'date' }).defaultNow().notNull(),
})

export const pgComments = pgTable('comments', {
  id: serial('id').primaryKey(),
  body: text('body').notNull(),
  postId: integer('post_id')
    .notNull()
    .references(() => pgPosts.id),
  authorId: integer('author_id')
    .notNull()
    .references(() => pgUsers.id),
  createdAt: timestamp('created_at', { mode: 'date' }).defaultNow().notNull(),
})

// SQLite schema
export const sqliteUsers = sqliteTable('users', {
  id: sqliteInteger('id').primaryKey({ autoIncrement: true }),
  name: sqliteText('name').notNull(),
  email: sqliteText('email').notNull(),
  createdAt: sqliteText('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
})

export const sqlitePosts = sqliteTable('posts', {
  id: sqliteInteger('id').primaryKey({ autoIncrement: true }),
  title: sqliteText('title').notNull(),
  body: sqliteText('body').notNull(),
  authorId: sqliteInteger('author_id')
    .notNull()
    .references(() => sqliteUsers.id),
  createdAt: sqliteText('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
})

export const sqliteComments = sqliteTable('comments', {
  id: sqliteInteger('id').primaryKey({ autoIncrement: true }),
  body: sqliteText('body').notNull(),
  postId: sqliteInteger('post_id')
    .notNull()
    .references(() => sqlitePosts.id),
  authorId: sqliteInteger('author_id')
    .notNull()
    .references(() => sqliteUsers.id),
  createdAt: sqliteText('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
})
