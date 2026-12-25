import { FREE_ONLY, getConfig, isConfigured } from './config.mjs'
import { coolDown, hasQuota, recordUsage } from './usage.mjs'

export class ProviderError extends Error {
  constructor(message, { provider, status = 500, retryable = false } = {}) {
    super(message)
    this.name = 'ProviderError'
    this.provider = provider
    this.status = status
    this.retryable = retryable
  }
}

function timeoutSignal(ms, external) {
  const timer = AbortSignal.timeout(ms)
  return external ? AbortSignal.any([timer, external]) : timer
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: timeoutSignal(options.timeoutMs ?? 30000, options.signal),
  })
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { raw: text.slice(0, 600) }
  }
  if (!response.ok) {
    const err = data?.error?.message || data?.message || data?.error || text.slice(0, 200)
    throw new ProviderError(String(err), {
      provider: options.provider,
      status: response.status,
      retryable: response.status === 429 || response.status >= 500,
    })
  }
  return data
}

/** Enforce ₹0 free-tier-only model selection before any network call. */
export function assertFreeModel(id, cfg = getConfig()) {
  if (!FREE_ONLY) return
  const model = cfg[id]?.model || ''
  if (id === 'openrouter' && model !== 'openrouter/free' && !model.endsWith(':free')) {
    throw new ProviderError(
      `FREE_ONLY is enabled: OpenRouter model "${model}" is not a free model. Use a :free model or openrouter/free.`,
      { provider: id, status: 400 },
    )
  }
}

function checkBudget(id) {
  if (!isConfigured(id)) {
    throw new ProviderError(`${id} is not configured`, { provider: id, status: 400 })
  }
  if (!hasQuota(id)) {
    coolDown(id, 300)
    throw new ProviderError(`${id} free daily quota reached`, {
      provider: id,
      status: 429,
      retryable: true,
    })
  }
  assertFreeModel(id)
}

function toOpenAIMessages(messages) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user',
    content: m.content,
  }))
}

export async function callLLM(id, { messages, maxTokens = 900, signal, cfg = getConfig() }) {
  checkBudget(id, cfg)
  const p = cfg[id]
  const headers = { 'Content-Type': 'application/json' }
  let url
  let body

  switch (id) {
    case 'openrouter': {
      url = 'https://openrouter.ai/api/v1/chat/completions'
      headers.Authorization = `Bearer ${p.key}`
      headers['HTTP-Referer'] = 'https://pompom.ai'
      headers['X-Title'] = 'pompom.ai'
      body = { model: p.model, messages: toOpenAIMessages(messages), max_tokens: maxTokens, temperature: 0.4 }
      break
    }
    case 'groq': {
      url = 'https://api.groq.com/openai/v1/chat/completions'
      headers.Authorization = `Bearer ${p.key}`
      body = { model: p.model, messages: toOpenAIMessages(messages), max_tokens: maxTokens, temperature: 0.4 }
      break
    }
    case 'gemini': {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent?key=${encodeURIComponent(p.key)}`
      const systemParts = messages.filter((m) => m.role === 'system').map((m) => m.content)
      body = {
        contents: messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 },
      }
      if (systemParts.length) {
        body.systemInstruction = { parts: [{ text: systemParts.join('\n\n') }] }
      }
      break
    }
    case 'cloudflare': {
      url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(p.accountId)}/ai/run/${p.model}`
      headers.Authorization = `Bearer ${p.key}`
      body = { messages: toOpenAIMessages(messages), max_tokens: maxTokens }
      break
    }
    case 'ollama': {
      url = `${p.url.replace(/\/$/, '')}/api/chat`
      body = { model: p.model, messages: toOpenAIMessages(messages), stream: false }
      break
    }
    default:
      throw new ProviderError(`Unknown LLM provider: ${id}`, { provider: id, status: 400 })
  }

  try {
    const data = await requestJson(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      provider: id,
      signal,
      timeoutMs: 45000,
    })
    recordUsage(id)

    let text = ''
    if (id === 'gemini') {
      text = (data.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || '')
        .join('')
    } else if (id === 'cloudflare') {
      text = data.result?.response || data.result?.text || data.response || ''
    } else {
      text = data.choices?.[0]?.message?.content || ''
    }
    if (!text.trim()) {
      throw new ProviderError(`${p.name} returned an empty response`, {
        provider: id,
        status: 502,
        retryable: true,
      })
    }
    return { text: text.trim(), model: p.model, provider: id }
  } catch (error) {
    if (error instanceof ProviderError && error.retryable) coolDown(id, 45)
    throw error
  }
}

export async function callSearch(id, query, { maxResults = 5, signal } = {}) {
  checkBudget(id)
  const p = getConfig()[id]
  let url
  let options

  if (id === 'tavily') {
    url = 'https://api.tavily.com/search'
    options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: p.key,
        query,
        max_results: maxResults,
        search_depth: 'basic',
      }),
    }
  } else if (id === 'exa') {
    url = 'https://api.exa.ai/search'
    options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': p.key },
      body: JSON.stringify({
        query,
        numResults: maxResults,
        contents: { text: { maxCharacters: 1000 } },
      }),
    }
  } else {
    throw new ProviderError(`Unknown search provider: ${id}`, { provider: id, status: 400 })
  }

  try {
    const data = await requestJson(url, { ...options, provider: id, signal, timeoutMs: 18000 })
    recordUsage(id)
    const results =
      id === 'tavily'
        ? data.results || []
        : (data.results || []).map((r) => ({
            title: r.title,
            url: r.url,
            content: r.text || r.summary || '',
          }))
    return results.slice(0, maxResults).map((r) => ({
      title: r.title || r.url,
      url: r.url || '',
      snippet: String(r.content || '').slice(0, 500),
    }))
  } catch (error) {
    if (error instanceof ProviderError && error.retryable) coolDown(id, 45)
    throw error
  }
}

export async function callFirecrawl(urlToScrape, { signal } = {}) {
  const id = 'firecrawl'
  checkBudget(id)
  try {
    const data = await requestJson('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getConfig()[id].key}`,
      },
      body: JSON.stringify({ url: urlToScrape, formats: ['markdown'] }),
      provider: id,
      signal,
      timeoutMs: 25000,
    })
    recordUsage(id)
    const markdown = data.data?.markdown || data.markdown || ''
    return { url: urlToScrape, content: String(markdown).slice(0, 6000) }
  } catch (error) {
    if (error instanceof ProviderError && error.retryable) coolDown(id, 45)
    throw error
  }
}

export async function callGitHub(action, args = {}, { signal } = {}) {
  const id = 'github'
  checkBudget(id)
  const token = getConfig()[id].key
  const { owner, repo, branch = 'main', path: filePath, query } = args
  const base = 'https://api.github.com'
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'pompom-ai',
  }

  let url
  if (action === 'repo') url = `${base}/repos/${owner}/${repo}`
  else if (action === 'tree') url = `${base}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`
  else if (action === 'file') url = `${base}/repos/${owner}/${repo}/contents/${filePath}`
  else if (action === 'issues') url = `${base}/repos/${owner}/${repo}/issues?state=open&per_page=5`
  else if (action === 'search') url = `${base}/search/issues?q=${encodeURIComponent(query)}&per_page=5`
  else throw new ProviderError(`Unknown GitHub action: ${action}`, { provider: id, status: 400 })

  try {
    const data = await requestJson(url, { headers, provider: id, signal, timeoutMs: 18000 })
    recordUsage(id)
    if (action === 'tree') {
      return {
        files: (data.tree || []).filter((f) => f.type === 'blob').slice(0, 60).map((f) => f.path),
        truncated: Boolean(data.truncated),
      }
    }
    if (action === 'file') {
      const raw = await requestJson(data.download_url || url, {
        headers: {
          ...headers,
          Accept: 'application/vnd.github.raw+json',
        },
        provider: id,
        signal,
        timeoutMs: 18000,
      })
      return { path: filePath, content: typeof raw === 'string' ? raw.slice(0, 8000) : JSON.stringify(raw).slice(0, 8000) }
    }
    if (action === 'repo') {
      return {
        full_name: data.full_name,
        description: data.description,
        default_branch: data.default_branch,
        language: data.language,
        stars: data.stargazers_count,
      }
    }
    return {
      items: (data.items || []).slice(0, 5).map((i) => ({
        title: i.title,
        url: i.html_url,
        body: String(i.body || '').slice(0, 300),
      })),
    }
  } catch (error) {
    if (error instanceof ProviderError && error.retryable) coolDown(id, 45)
    throw error
  }
}
