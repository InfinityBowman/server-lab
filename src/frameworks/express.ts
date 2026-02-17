import express, { type Express } from 'express'
import type { Server } from 'node:http'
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

export function createExpressAdapter(): FrameworkAdapter {
  let server: Server | null = null

  return {
    async start(port, repo) {
      const app: Express = express()
      app.use(express.json())

      app.use((req, res, next) => {
        if (req.path !== '/health') {
          const start = Date.now()
          res.on('finish', () => {
            log('info', `${req.method} ${req.path}`, {
              status: res.statusCode,
              duration: Date.now() - start,
            })
          })
        }
        next()
      })

      app.get('/health', async (_req, res) => {
        res.json(await healthHandler())
      })

      app.get('/users', async (req, res) => {
        const query = req.query as { limit?: string; offset?: string }
        res.json(await listUsersHandler(repo, query))
      })

      app.post('/users', async (req, res) => {
        res.json(await createUserHandler(repo, req.body))
      })

      app.get('/posts', async (req, res) => {
        const query = req.query as { limit?: string; offset?: string }
        res.json(await listPostsHandler(repo, query))
      })

      app.post('/posts', async (req, res) => {
        res.json(await createPostHandler(repo, req.body))
      })

      app.get('/feed', async (req, res) => {
        const query = req.query as { limit?: string }
        res.json(await feedHandler(repo, query))
      })

      app.post('/seed', async (req, res) => {
        res.json(await seedHandler(repo, req.body || {}))
      })

      await new Promise<void>((resolve) => {
        server = app.listen(port, '0.0.0.0', () => resolve())
      })
      log('info', `Express listening on port ${port}`)
    },

    async stop() {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close((err) => (err ? reject(err) : resolve()))
        })
        server = null
      }
    },
  }
}
