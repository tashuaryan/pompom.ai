import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')

/** Minimal .env loader (no external dependency). Never overwrites real env vars. */
export function loadEnv() {
  const file = path.join(ROOT, '.env')
  if (!fs.existsSync(file)) return

  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) process.env[key] = value
  }
}

loadEnv()

export const IS_VERCEL = Boolean(process.env.VERCEL)
export const FREE_ONLY = process.env.FREE_ONLY !== 'false'
export const PORT = Number(process.env.PORT || 8787)
export const ENABLE_WRITES =
  !IS_VERCEL && process.env.POMPOM_ENABLE_WRITES === 'true'

export const DATA_DIR = IS_VERCEL
  ? path.join('/tmp', 'pompom-ai')
  : path.join(ROOT, 'server', 'data')

export const CLIENT_DIST = path.join(ROOT, 'client', 'dist')

/** Conservative daily caps so ₹0 free tiers are never accidentally exhausted. */
export const DAILY_CAPS = {
  openrouter: 50,
  gemini: 200,
  groq: 200,
  cloudflare: 150,
  ollama: 10000,
  tavily: 100,
  exa: 100,
  firecrawl: 50,
  github: 500,
}

export function getConfig() {
  const env = process.env
  return {
    openrouter: {
      key: env.OPENROUTER_API_KEY?.trim() || '',
      model: env.OPENROUTER_MODEL?.trim() || 'openrouter/free',
      kind: 'llm',
      name: 'OpenRouter',
      caps: { reasoning: 2.6, code: 2.8, fast: 1.6, longContext: 2.0 },
    },
    gemini: {
      key: env.GEMINI_API_KEY?.trim() || '',
      model: env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
      kind: 'llm',
      name: 'Google Gemini',
      caps: { reasoning: 2.9, code: 2.7, fast: 2.0, longContext: 3.0 },
    },
    groq: {
      key: env.GROQ_API_KEY?.trim() || '',
      model: env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
      kind: 'llm',
      name: 'Groq',
      caps: { reasoning: 2.5, code: 2.4, fast: 3.0, longContext: 1.4 },
    },
    cloudflare: {
      accountId: env.CLOUDFLARE_ACCOUNT_ID?.trim() || '',
      key: env.CLOUDFLARE_API_TOKEN?.trim() || '',
      model:
        env.CLOUDFLARE_MODEL?.trim() ||
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      kind: 'llm',
      name: 'Cloudflare Workers AI',
      caps: { reasoning: 1.7, code: 1.6, fast: 2.6, longContext: 1.2 },
    },
    ollama: {
      url: env.OLLAMA_URL?.trim() || 'http://127.0.0.1:11434',
      model: env.OLLAMA_MODEL?.trim() || 'qwen2.5-coder:7b',
      key: 'local',
      kind: 'llm',
      name: 'Ollama (local)',
      caps: { reasoning: 2.0, code: 2.4, fast: 1.4, longContext: 1.5 },
      optional: true,
    },
    tavily: {
      key: env.TAVILY_API_KEY?.trim() || '',
      kind: 'research',
      name: 'Tavily',
      caps: { search: 3.0 },
    },
    exa: {
      key: env.EXA_API_KEY?.trim() || '',
      kind: 'research',
      name: 'Exa',
      caps: { search: 2.7, content: 3.0 },
    },
    firecrawl: {
      key: env.FIRECRAWL_API_KEY?.trim() || '',
      kind: 'crawl',
      name: 'Firecrawl',
      caps: { crawl: 3.0 },
    },
    github: {
      key: env.GITHUB_TOKEN?.trim() || '',
      kind: 'dev',
      name: 'GitHub',
      caps: { repo: 3.0 },
    },
  }
}

export function isConfigured(id, cfg = getConfig()) {
  const env = process.env
  const entry = cfg[id]
  if (!entry) return false
  if (id === 'cloudflare') return Boolean(entry.key && entry.accountId)
  if (id === 'ollama') return !IS_VERCEL && env.OLLAMA_ENABLED === 'true'
  return Boolean(entry.key)
}
