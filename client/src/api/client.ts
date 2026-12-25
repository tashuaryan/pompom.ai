import type { MascotState } from '../config/mascots'
import type { AgentId } from '../data/agents'

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || ''

export type ProviderStatus = {
  ok: boolean
  freeOnly: boolean
  configuredProviders: string[]
  agentCount: number
  mode: 'live' | 'preview'
  supabase: string
}

export type RouteEvent = {
  agent: string
  task: string
  provider: string | null
  providerName?: string
  model?: string | null
  reason?: string
  fallback?: string[]
}

export type StreamEvent =
  | { event: 'session'; data: { sessionId: string } }
  | { event: 'status'; data: { state?: MascotState; label: string; agent?: string; task?: string } }
  | { event: 'route'; data: RouteEvent }
  | { event: 'token'; data: { agent: string; text: string } }
  | {
      event: 'message'
      data: {
        agent: string
        role: 'assistant'
        content: string
        provider?: string
        model?: string
        task?: string
        preview?: boolean
      }
    }
  | { event: 'tool'; data: { agent: string; tool: string; input?: string; output?: string } }
  | { event: 'error'; data: { agent?: string; message: string } }
  | { event: 'done'; data: { mode?: string; usage?: Record<string, unknown> } }

export async function fetchHealth(): Promise<ProviderStatus | null> {
  try {
    const response = await fetch(`${API_BASE}/api/health`, {
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) return null
    return (await response.json()) as ProviderStatus
  } catch {
    return null
  }
}

/** Streams real multi-agent SSE events from the pompom.ai backend. */
export async function runAgents(
  payload: {
    message: string
    sessionId?: string
    enabledAgents?: Record<AgentId, boolean>
  },
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/agents/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok || !response.body) {
    let message = `API request failed (${response.status})`
    try {
      const body = await response.json()
      if (body?.error) message = body.error
    } catch {
      // ignore malformed error body
    }
    throw new Error(message)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const processBlock = (block: string) => {
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (!dataLines.length) return
    try {
      onEvent({
        event: eventName,
        data: JSON.parse(dataLines.join('\n')),
      } as StreamEvent)
    } catch {
      // Ignore malformed SSE frames.
    }
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let boundary = buffer.indexOf('\n\n')
    while (boundary !== -1) {
      processBlock(buffer.slice(0, boundary))
      buffer = buffer.slice(boundary + 2)
      boundary = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim()) processBlock(buffer)
}
