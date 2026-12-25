import { getConfig, isConfigured } from './config.mjs'
import { getCount, isCooledDown } from './usage.mjs'

/** Capability weights per task type — decides which free API is most compatible. */
export const TASK_PROFILES = {
  plan: {
    label: 'Planning & reasoning',
    weights: { reasoning: 3.0, longContext: 1.2, code: 0.6, fast: 0.3 },
    maxTokens: 900,
  },
  code: {
    label: 'Code generation',
    weights: { code: 3.2, reasoning: 1.0, fast: 0.5, longContext: 0.5 },
    maxTokens: 1400,
  },
  debug: {
    label: 'Debugging & root-cause',
    weights: { reasoning: 2.4, code: 2.0, fast: 1.0, longContext: 0.8 },
    maxTokens: 1100,
  },
  review: {
    label: 'Fast review',
    weights: { fast: 2.4, code: 2.0, reasoning: 1.0, longContext: 0.4 },
    maxTokens: 750,
  },
  explain: {
    label: 'Explanation & docs',
    weights: { longContext: 2.4, reasoning: 1.2, fast: 1.0, code: 0.4 },
    maxTokens: 900,
  },
  chat: {
    label: 'Conversation',
    weights: { fast: 1.6, reasoning: 1.2, code: 0.5, longContext: 0.6 },
    maxTokens: 700,
  },
}

export function detectTask(prompt = '', agentHint = 'chat') {
  const text = prompt.toLowerCase()
  if (/^(create|make|write|build)?\s*(a\s+)?(plan|roadmap|strategy)\b/.test(text)) {
    return 'plan'
  }
  if (
    /\b(error|exception|stack\s*trace|typeerror|failed|bug|crash|fix|debug)\b/.test(text)
  ) {
    return 'debug'
  }
  if (/\b(write|implement|create|edit|refactor|function|component|code|patch)\b/.test(text)) {
    return 'code'
  }
  if (/\b(plan|roadmap|steps|architecture|design|strategy|organize)\b/.test(text)) {
    return 'plan'
  }
  if (/\b(explain|documentation|docs|summary|summarize|how does)\b/.test(text)) {
    return 'explain'
  }
  if (/\b(review|check|audit|lint|quality|improve)\b/.test(text)) {
    return 'review'
  }
  return TASK_PROFILES[agentHint] ? agentHint : 'chat'
}

/**
 * Score configured free LLM providers by capability compatibility.
 * Returns an ordered fallback chain of { id, score, reason, model, name }.
 */
export function routeLLM(task, { cfg = getConfig(), signalText = '' } = {}) {
  const profile = TASK_PROFILES[task] || TASK_PROFILES.chat
  const candidates = []

  for (const id of ['openrouter', 'gemini', 'groq', 'cloudflare', 'ollama']) {
    if (!isConfigured(id, cfg)) continue
    const provider = cfg[id]
    let score = 0
    for (const [cap, weight] of Object.entries(profile.weights)) {
      score += (provider.caps?.[cap] || 0) * weight
    }
    // Prefer providers with remaining daily free quota and no active cooldown.
    const used = getCount(id)
    const cap = id === 'ollama' ? 10000 : 200
    score -= (used / cap) * 0.9
    if (isCooledDown(id)) score -= 8

    // Ollama is a local fallback, not the first cloud choice.
    if (id === 'ollama') score -= 1.2

    const topCap = Object.entries(profile.weights)
      .sort((a, b) => b[1] - a[1])[0]?.[0]
    candidates.push({
      id,
      name: provider.name,
      model: provider.model,
      score: Number(score.toFixed(2)),
      reason: `best ${topCap} match for ${profile.label.toLowerCase()}`,
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  return { task, profile, chain: candidates }
}

export function routeResearch(prompt = '', { cfg = getConfig() } = {}) {
  const text = prompt.toLowerCase()
  const needsSearch = /\b(search|latest|news|web|find online|look up|docs|documentation|current)\b/.test(text)
  const needsCrawl = /https?:\/\//.test(text)
  const chain = []
  if (isConfigured('tavily', cfg)) chain.push('tavily')
  if (isConfigured('exa', cfg)) chain.push('exa')
  return { needsSearch, needsCrawl, chain }
}

export function detectGitHubRepo(prompt = '') {
  const match = prompt.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/)
  if (!match) return null
  return { owner: match[1], repo: match[2].replace(/\.git$/, '') }
}
