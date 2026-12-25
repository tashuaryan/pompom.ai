import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { CLIENT_DIST, FREE_ONLY, IS_VERCEL, PORT, envValue, getConfig, isConfigured } from './config.mjs'
import { getUsageReport } from './usage.mjs'
import { routeLLM, routeResearch } from './router.mjs'
import { runPipeline } from './agents.mjs'
import { appendMessages, createSession, getSession, listSessions } from './store.mjs'
import { listWorkspaceFiles, proposeOrWriteFile, readWorkspaceFile, staticFile } from './tools.mjs'
import { callFirecrawl, callGitHub } from './providers.mjs'

const SUPABASE_READY = Boolean(envValue('SUPABASE_URL') && envValue('SUPABASE_SECRET_KEY'))
const SUPABASE_STATUS = SUPABASE_READY ? 'connected' : 'optional'

const LOCAL_ORIGINS = new Set([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  `http://127.0.0.1:${PORT}`,
  `http://localhost:${PORT}`,
])

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function setCors(req, res) {
  const origin = req.headers.origin
  if (origin && (LOCAL_ORIGINS.has(origin) || IS_VERCEL)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  res.setHeader('Vary', 'Origin')
}

function json(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
}

async function readBody(req, limit = 512_000) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function sseHeaders(res) {
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()
}

function makeEmitter(res) {
  let closed = false
  res.on('close', () => {
    closed = true
  })
  return {
    get closed() {
      return closed
    },
    emit(event, data) {
      if (closed || res.writableEnded) return
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    },
  }
}

export async function handleRequest(req, res) {
  setCors(req, res)

  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    return res.end()
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = url.pathname

  try {
    // ---- Health ----
    if (pathname === '/api/health' && req.method === 'GET') {
      const cfg = getConfig()
      const providers = ['openrouter', 'gemini', 'groq', 'cloudflare', 'tavily', 'exa', 'firecrawl', 'github']
        .filter((id) => isConfigured(id, cfg))
      return json(res, 200, {
        ok: true,
        service: 'pompom.ai multi-agent API',
        freeOnly: FREE_ONLY,
        configuredProviders: providers,
        agentCount: 4,
        mode: providers.length ? 'live' : 'preview',
        supabase: SUPABASE_STATUS,
      })
    }

    // ---- Provider capability / routing info (keys never exposed) ----
    if (pathname === '/api/providers' && req.method === 'GET') {
      const cfg = getConfig()
      const llmIds = ['openrouter', 'gemini', 'groq', 'cloudflare', 'ollama']
      const llm = llmIds.map((id) => ({
        id,
        name: cfg[id].name,
        configured: isConfigured(id, cfg),
        model: cfg[id].model,
        caps: cfg[id].caps,
      }))
      const tools = ['tavily', 'exa', 'firecrawl', 'github'].map((id) => ({
        id,
        name: cfg[id].name,
        configured: isConfigured(id, cfg),
      }))
      const sampleRoutes = Object.fromEntries(
        ['plan', 'code', 'debug', 'review', 'explain', 'chat'].map((task) => {
          const r = routeLLM(task, { cfg })
          return [task, r.chain.map((c) => ({ provider: c.id, providerName: c.name, score: c.score }))]
        }),
      )
      return json(res, 200, {
        freeOnly: FREE_ONLY,
        llm,
        tools,
        routes: sampleRoutes,
        research: routeResearch('', { cfg }),
        supabase: { status: SUPABASE_STATUS },
      })
    }

    if (pathname === '/api/usage' && req.method === 'GET') {
      const cfg = getConfig()
      return json(res, 200, {
        freeOnly: FREE_ONLY,
        usage: getUsageReport(cfg),
        configured: Object.fromEntries(
          Object.keys(cfg).map((id) => [id, isConfigured(id, cfg)]),
        ),
      })
    }

    // ---- Sessions ----
    if (pathname === '/api/sessions' && req.method === 'GET') {
      return json(res, 200, { sessions: listSessions() })
    }

    if (pathname === '/api/sessions' && req.method === 'POST') {
      const body = await readBody(req)
      return json(res, 201, { session: createSession(String(body.title || 'New Pompom session').slice(0, 80)) })
    }

    const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/)
    if (sessionMatch && req.method === 'GET') {
      const session = getSession(sessionMatch[1])
      return session
        ? json(res, 200, { session })
        : json(res, 404, { error: 'Session not found' })
    }

    const messagesMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/messages$/)
    if (messagesMatch && req.method === 'POST') {
      const body = await readBody(req)
      if (!Array.isArray(body.messages)) return json(res, 400, { error: 'messages array required' })
      const session = appendMessages(messagesMatch[1], body.messages.slice(0, 20))
      return json(res, 200, { session })
    }

    // ---- Multi-agent SSE run ----
    if (pathname === '/api/agents/run' && req.method === 'POST') {
      const body = await readBody(req)
      const message = String(body.message || '').trim().slice(0, 8000)
      if (!message) return json(res, 400, { error: 'message is required' })

      const sessionId = body.sessionId || createSession().id
      const session = appendMessages(sessionId, [{ role: 'user', content: message }])

      sseHeaders(res)
      const emitter = makeEmitter(res)
      const controller = new AbortController()
      req.on('close', () => controller.abort())

      emitter.emit('session', { sessionId: session.id })

      const collected = []
      try {
        await runPipeline({
          message,
          history: session.messages,
          enabledAgents: body.enabledAgents,
          signal: controller.signal,
          emit: (event, data) => {
            if (event === 'message') collected.push(data)
            emitter.emit(event, data)
          },
        })
      } catch (error) {
        if (!controller.signal.aborted) {
          emitter.emit('error', { message: error.message || 'Pipeline failed' })
        }
      }

      if (collected.length) {
        appendMessages(session.id, collected)
      }
      if (!res.writableEnded) res.end()
      return
    }

    // ---- Workspace tools (sandboxed) ----
    if (pathname === '/api/workspace/files' && req.method === 'GET') {
      return json(res, 200, { files: listWorkspaceFiles() })
    }

    if (pathname === '/api/workspace/file') {
      if (req.method === 'GET') {
        const result = readWorkspaceFile(url.searchParams.get('path'))
        return json(res, result.error ? 403 : 200, result)
      }
      if (req.method === 'POST' || req.method === 'PUT') {
        const body = await readBody(req)
        const result = proposeOrWriteFile(body.path, body.content, { approved: body.approved === true })
        return json(res, result.error ? 403 : 200, result)
      }
    }

    // ---- Direct free-tool endpoints ----
    if (pathname === '/api/tools/search' && req.method === 'POST') {
      const body = await readBody(req)
      const { callSearch } = await import('./providers.mjs')
      const provider = isConfigured(body.provider) ? body.provider : isConfigured('tavily') ? 'tavily' : 'exa'
      try {
        const results = await callSearch(provider, String(body.query || '').slice(0, 500))
        return json(res, 200, { provider, results })
      } catch (error) {
        return json(res, 502, { error: error.message })
      }
    }

    if (pathname === '/api/tools/crawl' && req.method === 'POST') {
      const body = await readBody(req)
      try {
        const page = await callFirecrawl(String(body.url || '').slice(0, 1000))
        return json(res, 200, page)
      } catch (error) {
        return json(res, 502, { error: error.message })
      }
    }

    if (pathname === '/api/tools/github' && req.method === 'POST') {
      const body = await readBody(req)
      try {
        const result = await callGitHub(String(body.action || 'repo'), body.args || {})
        return json(res, 200, result)
      } catch (error) {
        return json(res, 502, { error: error.message })
      }
    }

    // ---- Serve built client locally (npm start) ----
    if (!pathname.startsWith('/api/') && !IS_VERCEL && process.argv.includes('--serve-client')) {
      const target = staticFile(pathname)
      if (target) {
        const ext = path.extname(target)
        res.statusCode = 200
        res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
        fs.createReadStream(target).pipe(res)
        return
      }
    }

    return json(res, 404, { error: 'Not found' })
  } catch (error) {
    return json(res, error.status || 500, { error: error.message || 'Internal server error' })
  }
}

// Start local HTTP server only when executed directly (not imported by api/index.mjs).
if (!IS_VERCEL && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  http.createServer((req, res) => handleRequest(req, res)).listen(PORT, '0.0.0.0', () => {
    console.log(`\n  🐾 pompom.ai API listening on http://localhost:${PORT}`)
    console.log(`     FREE_ONLY=${FREE_ONLY} · static client=${process.argv.includes('--serve-client')}\n`)
  })
}
