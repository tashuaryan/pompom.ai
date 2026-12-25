import { getConfig } from './config.mjs'
import { callFirecrawl, callGitHub, callLLM, callSearch, ProviderError } from './providers.mjs'
import { detectGitHubRepo, detectTask, routeLLM, routeResearch, TASK_PROFILES } from './router.mjs'
import { getUsageReport } from './usage.mjs'

export const AGENT_DEFINITIONS = {
  planner: {
    name: 'Planner',
    task: 'plan',
    tone: 'butter',
    prompt:
      'You are Pompom Planner, a friendly, concise planning agent in a cozy AI coding studio. Break the user goal into 3 short numbered steps. Note any relevant research or repository context. Keep under 110 words.',
    workState: 'thinking',
  },
  coder: {
    name: 'Coder',
    task: 'code',
    tone: 'sky',
    prompt:
      'You are Pompom Coder, a careful coding agent. Provide clean, working TypeScript/React/CSS code in a fenced code block with the target file path in a comment on the first line. Prefer small, correct changes. Keep explanation under 60 words.',
    workState: 'coding',
  },
  debugger: {
    name: 'Debugger',
    task: 'debug',
    tone: 'peach',
    prompt:
      'You are Pompom Debugger. Identify likely root causes, check imports/types/state boundaries, and give 2-3 concrete fixes. Be concise (under 110 words).',
    workState: 'coding',
  },
  reviewer: {
    name: 'Reviewer',
    task: 'review',
    tone: 'lilac',
    prompt:
      'You are Pompom Reviewer. Give a short quality checklist: correctness, responsiveness, accessibility and performance. Mention any risk in 1-2 lines. Under 90 words.',
    workState: 'thinking',
  },
}

const ORDER_BY_TASK = {
  debug: ['debugger', 'coder', 'planner', 'reviewer'],
  code: ['planner', 'coder', 'debugger', 'reviewer'],
  plan: ['planner', 'coder', 'reviewer', 'debugger'],
  review: ['reviewer', 'debugger', 'coder', 'planner'],
  explain: ['planner', 'reviewer', 'coder', 'debugger'],
  chat: ['planner', 'reviewer', 'coder', 'debugger'],
}

function chunkText(text, size = 90) {
  const chunks = []
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size))
  }
  return chunks
}

/** Never echo raw API keys (or Authorization headers) into SSE logs. */
function safeReason(value) {
  return String(value || '')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(sk-or-v1-|sk-|gsk_|AIza|cf_)[A-Za-z0-9_-]+/g, '[redacted]')
    .slice(0, 180)
}

/**
 * Runs the multi-agent pipeline, emitting SSE events through `emit(event, data)`.
 * Each agent is routed independently to the best compatible FREE API.
 */
export async function runPipeline({
  message,
  history = [],
  enabledAgents,
  emit,
  signal,
  cfg = getConfig(),
}) {
  const task = detectTask(message)
  const profile = TASK_PROFILES[task] || TASK_PROFILES.chat
  emit('status', { state: 'thinking', label: 'Pompom is thinking...', task })

  // ---- Task-compatible research & repository tools (free tiers) ----
  const contextParts = []
  const research = routeResearch(message, { cfg })
  const repo = detectGitHubRepo(message)

  if (repo && cfg.github.key) {
    try {
      emit('tool', { agent: 'Planner', tool: 'github.repo', input: `${repo.owner}/${repo.repo}` })
      const info = await callGitHub('repo', repo, { signal })
      contextParts.push(`GitHub repo ${info.full_name}: ${info.description || 'no description'} (default branch: ${info.default_branch})`)
      emit('tool', { agent: 'Planner', tool: 'github.tree', input: 'files', output: 'ok' })
      const tree = await callGitHub('tree', { ...repo, branch: info.default_branch }, { signal })
      contextParts.push(`Repo files: ${tree.files.slice(0, 25).join(', ')}`)
    } catch (error) {
      emit('tool', { agent: 'Planner', tool: 'github.repo', output: `skipped: ${error.message}` })
    }
  }

  if (research.needsSearch && research.chain.length) {
    for (const searchProvider of research.chain.slice(0, 2)) {
      try {
        emit('tool', { agent: 'Planner', tool: `${searchProvider}.search`, input: message.slice(0, 120) })
        const results = await callSearch(searchProvider, message, { signal })
        if (results.length) {
          contextParts.push(
            `Web results (${searchProvider}):\n` +
              results.map((r) => `- ${r.title}: ${r.snippet} (${r.url})`).join('\n'),
          )
          emit('tool', { agent: 'Planner', tool: `${searchProvider}.search`, output: `${results.length} results` })
          break
        }
      } catch (error) {
        emit('tool', { agent: 'Planner', tool: `${searchProvider}.search`, output: `skipped: ${error.message}` })
      }
    }
  }

  if (research.needsCrawl && cfg.firecrawl.key) {
    const url = message.match(/https?:\/\/\S+/)?.[0]
    if (url) {
      try {
        emit('tool', { agent: 'Planner', tool: 'firecrawl.scrape', input: url })
        const page = await callFirecrawl(url, { signal })
        contextParts.push(`Page ${page.url}:\n${page.content.slice(0, 2000)}`)
        emit('tool', { agent: 'Planner', tool: 'firecrawl.scrape', output: `${page.content.length} chars` })
      } catch (error) {
        emit('tool', { agent: 'Planner', tool: 'firecrawl.scrape', output: `skipped: ${error.message}` })
      }
    }
  }

  const orderedAgents = (ORDER_BY_TASK[task] || ORDER_BY_TASK.chat).filter(
    (id) => enabledAgents?.[id] !== false,
  )
  if (!orderedAgents.length) {
    emit('status', { state: 'idle', label: 'No agents enabled' })
    emit('done', { usage: getUsageReport(cfg) })
    return
  }

  const hasAnyLLM = ['openrouter', 'gemini', 'groq', 'cloudflare'].some((id) => cfg[id].key)
  if (!hasAnyLLM) {
    const friendly =
      'Pompom is in **free preview mode** — no AI API key is configured yet. ' +
      'Add any free key (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`) ' +
      'in `.env` or Vercel Project Settings. Then each task automatically routes to the best compatible free API.'
    for (const id of orderedAgents) {
      const def = AGENT_DEFINITIONS[id]
      emit('route', { agent: def.name, task: def.task, provider: null, model: null, reason: 'no free API configured' })
    }
    emit('status', { state: 'thinking', label: 'Pompom is thinking...' })
    for (const chunk of chunkText(friendly, 110)) {
      emit('token', { agent: 'Pompom', text: chunk })
    }
    emit('message', { agent: 'Pompom', role: 'assistant', content: friendly, preview: true })
    emit('status', { state: 'idle', label: 'Pompom is ready when you are' })
    emit('done', { usage: getUsageReport(cfg), mode: 'preview' })
    return
  }

  const priorOutputs = []
  const recentHistory = history.slice(-4).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)

  for (const agentId of orderedAgents) {
    const def = AGENT_DEFINITIONS[agentId]
    const agentTask = agentId === 'planner' && task !== 'plan' ? task : def.task
    const { chain } = routeLLM(agentTask, { cfg })

    if (!chain.length) {
      emit('route', { agent: def.name, task: agentTask, provider: null, reason: 'free quota exhausted' })
      continue
    }

    const chosen = chain[0]
    emit('route', {
      agent: def.name,
      task: agentTask,
      provider: chosen.id,
      providerName: chosen.name,
      model: chosen.model,
      reason: chosen.reason,
      fallback: chain.slice(1).map((c) => c.id),
    })
    emit('status', {
      agent: def.name,
      state: def.workState,
      label:
        def.workState === 'coding'
          ? `${def.name} is working...`
          : 'Pompom is thinking...',
    })

    const systemContent = [
      def.prompt,
      `Current task type: ${agentTask} (${profile.label}).`,
      contextParts.length ? `Context:\n${contextParts.join('\n\n')}` : '',
      priorOutputs.length ? `Other agents so far:\n${priorOutputs.join('\n\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    const messages = [
      { role: 'system', content: systemContent },
      ...recentHistory.map((line) => ({ role: 'user', content: line })),
      { role: 'user', content: message },
    ]

    let response = null
    let lastError = ''
    for (const candidate of chain) {
      try {
        response = await callLLM(candidate.id, {
          messages,
          maxTokens: agentTask === 'code' ? 1100 : 650,
          signal,
          cfg,
        })
        if (response.provider !== chosen.id) {
          emit('route', {
            agent: def.name,
            task: agentTask,
            provider: response.provider,
            providerName: getConfig()[response.provider]?.name || response.provider,
            model: response.model,
            reason: `free fallback from ${chosen.id}`,
            fallback: chain.filter((c) => c.id !== response.provider).map((c) => c.id),
          })
        }
        break
      } catch (error) {
        lastError = safeReason(error instanceof ProviderError ? error.message : String(error))
        if (signal?.aborted) throw error
        emit('tool', {
          agent: def.name,
          tool: 'fallback',
          output: `${candidate.id} skipped: ${lastError}`,
        })
      }
    }

    if (!response) {
      emit('error', {
        agent: def.name,
        message: `No compatible free API succeeded (${lastError || 'quota exceeded'}).`,
      })
      continue
    }

    for (const piece of chunkText(response.text)) {
      if (signal?.aborted) break
      emit('token', { agent: def.name, text: piece })
    }

    emit('message', {
      agent: def.name,
      role: 'assistant',
      content: response.text,
      provider: response.provider,
      model: response.model,
      task: agentTask,
    })
    priorOutputs.push(`${def.name}: ${response.text.slice(0, 600)}`)
  }

  emit('status', { state: 'idle', label: 'Pompom is ready when you are' })
  emit('done', { usage: getUsageReport(cfg) })
}
