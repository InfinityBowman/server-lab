import { Hono } from 'hono'
import { serve, type ServerType } from '@hono/node-server'
import type { FrameworkAdapter, Repository } from '../types.js'
import {
  healthHandler,
  listUsersHandler,
  createUserHandler,
  listPostsHandler,
  createPostHandler,
  feedHandler,
  seedHandler,
} from '../routes.js'
import { log } from '../logger.js'

export function createHonoAdapter(): FrameworkAdapter {
  let server: ServerType | null = null

  return {
    async start(port, repo) {
      const app = new Hono()

      app.use(async (c, next) => {
        if (c.req.path !== '/health') {
          const start = Date.now()
          await next()
          log('info', `${c.req.method} ${c.req.path}`, {
            status: c.res.status,
            duration: Date.now() - start,
          })
        } else {
          await next()
        }
      })

      app.get('/health', async (c) => c.json(await healthHandler()))

      app.get('/users', async (c) => {
        const query = { limit: c.req.query('limit'), offset: c.req.query('offset') }
        return c.json(await listUsersHandler(repo, query))
      })

      app.post('/users', async (c) => {
        const body = await c.req.json()
        return c.json(await createUserHandler(repo, body))
      })

      app.get('/posts', async (c) => {
        const query = { limit: c.req.query('limit'), offset: c.req.query('offset') }
        return c.json(await listPostsHandler(repo, query))
      })

      app.post('/posts', async (c) => {
        const body = await c.req.json()
        return c.json(await createPostHandler(repo, body))
      })

      app.get('/feed', async (c) => {
        const query = { limit: c.req.query('limit') }
        return c.json(await feedHandler(repo, query))
      })

      app.post('/seed', async (c) => {
        const body = await c.req.json().catch(() => ({}))
        return c.json(await seedHandler(repo, body))
      })

      await new Promise<void>((resolve) => {
        server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => resolve())
      })
      log('info', `Hono listening on port ${port}`)
    },

    async stop() {
      if (server) {
        server.close()
        server = null
      }
    },
  }
}
