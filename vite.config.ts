import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'

async function forwardProxyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  allowedMethod: 'GET' | 'POST',
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-target-url, HTTP-Referer, X-Title',
    )
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.end()
    return
  }

  if (req.method !== allowedMethod) {
    res.statusCode = 405
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: `Method Not Allowed (expected ${allowedMethod})` }))
    return
  }

  const targetUrl = req.headers['x-target-url']
  if (typeof targetUrl !== 'string' || !/^https?:\/\//i.test(targetUrl)) {
    res.statusCode = 400
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Missing or invalid x-target-url header' }))
    return
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 50000)

  try {
    const forwardHeaders: Record<string, string> = {}
    if (allowedMethod === 'POST') {
      forwardHeaders['Content-Type'] = 'application/json'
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

    let rawBody: Buffer | undefined
    if (allowedMethod === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      rawBody = Buffer.concat(chunks)
    }

    const fetchInit: RequestInit = {
      method: allowedMethod,
      headers: forwardHeaders,
      signal: controller.signal,
    }
    if (allowedMethod === 'POST' && rawBody) {
      fetchInit.body = new Uint8Array(rawBody)
    }

    const upstream = await fetch(targetUrl, fetchInit)

    clearTimeout(timeoutId)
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
    clearTimeout(timeoutId)
    res.statusCode = 502
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Upstream LLM proxy error',
      }),
    )
  }
}

/**
 * Local development CORS proxy for BYOK LLM endpoints (supports both POST /api/llm-proxy
 * for chat completions / SSE streaming and GET /api/llm-models for live model discovery).
 */
function devLlmProxyPlugin(): Plugin {
  return {
    name: 'dev-llm-proxy',
    configureServer(server) {
      server.middlewares.use('/api/llm-proxy', (req, res) => {
        void forwardProxyRequest(req, res, 'POST')
      })
      server.middlewares.use('/api/llm-models', (req, res) => {
        void forwardProxyRequest(req, res, 'GET')
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), devLlmProxyPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 50,
            },
            {
              name: 'vendor-ui',
              test: /node_modules[\\/](lucide-react|zustand|zod)[\\/]/,
              priority: 40,
            },
            {
              name: 'catalog-data',
              test: /src[\\/]data[\\/](historicalEvents|sideMemorials|palaceEvents|codexCatalog)/,
              priority: 35,
            },
            {
              name: 'game-engine',
              test: /src[\\/]engine[\\/]|src[\\/]data[\\/](fallbackMemorials|ministers|ministerPortraits)/,
              priority: 25,
            },
            {
              name: 'ai-orchestrator',
              test: /src[\\/]ai[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
})
