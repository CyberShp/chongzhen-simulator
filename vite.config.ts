import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Optional local development proxy for BYOK LLM endpoints that do not emit browser CORS headers.
 * The client sends POST /api/llm-proxy with header `x-target-url` and standard Authorization header.
 */
function devLlmProxyPlugin(): Plugin {
  return {
    name: 'dev-llm-proxy',
    configureServer(server) {
      server.middlewares.use('/api/llm-proxy', async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Headers', '*')
          res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
          res.end()
          return
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ error: 'Method Not Allowed' }))
          return
        }

        const targetUrl = req.headers['x-target-url']
        if (typeof targetUrl !== 'string' || !/^https?:\/\//i.test(targetUrl)) {
          res.statusCode = 400
          res.end(JSON.stringify({ error: 'Missing or invalid x-target-url header' }))
          return
        }

        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
          }
          const rawBody = Buffer.concat(chunks)

          const forwardHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
          }
          if (typeof req.headers.authorization === 'string') {
            forwardHeaders['Authorization'] = req.headers.authorization
          }
          if (typeof req.headers['http-referer'] === 'string') {
            forwardHeaders['HTTP-Referer'] = req.headers['http-referer']
          }
          if (typeof req.headers['x-title'] === 'string') {
            forwardHeaders['X-Title'] = req.headers['x-title']
          }

          const upstream = await fetch(targetUrl, {
            method: 'POST',
            headers: forwardHeaders,
            body: rawBody,
          })

          res.statusCode = upstream.status
          const contentType = upstream.headers.get('content-type')
          if (contentType) {
            res.setHeader('Content-Type', contentType)
          }

          if (!upstream.body) {
            res.end()
            return
          }

          const reader = upstream.body.getReader()
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(Buffer.from(value))
          }
          res.end()
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Upstream LLM proxy error',
            }),
          )
        }
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), devLlmProxyPlugin()],
})
