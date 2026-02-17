import Fastify, { type FastifyInstance } from 'fastify'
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

export function createFastifyAdapter(): FrameworkAdapter {
  let server: FastifyInstance | null = null

  return {
    async start(port, repo) {
      server = Fastify()

      server.addHook('onResponse', (req, reply, done) => {
        if (req.url !== '/health') {
          log('info', `${req.method} ${req.url}`, {
            status: reply.statusCode,
            duration: Math.round(reply.elapsedTime),
          })
        }
        done()
      })

      server.get('/health', async () => healthHandler())

      server.get('/users', async (req) => {
        const query = req.query as { limit?: string; offset?: string }
        return listUsersHandler(repo, query)
      })

      server.post('/users', async (req) => {
        const body = req.body as { name: string; email: string }
        return createUserHandler(repo, body)
      })

      server.get('/posts', async (req) => {
        const query = req.query as { limit?: string; offset?: string }
        return listPostsHandler(repo, query)
      })

      server.post('/posts', async (req) => {
        const body = req.body as { title: string; body: string; authorId: number }
        return createPostHandler(repo, body)
      })

      server.get('/feed', async (req) => {
        const query = req.query as { limit?: string }
        return feedHandler(repo, query)
      })

      server.post('/seed', async (req) => {
        const body = (req.body || {}) as { count?: number }
        return seedHandler(repo, body)
      })

      await server.listen({ port, host: '0.0.0.0' })
      log('info', `Fastify listening on port ${port}`)
    },

    async stop() {
      if (server) {
        await server.close()
        server = null
      }
    },
  }
}
