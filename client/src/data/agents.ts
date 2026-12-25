import { Bug, Code2, ListChecks, ShieldCheck, type LucideIcon } from 'lucide-react'
import type { MascotState } from '../config/mascots'
import type { PastelTone } from '../components/WindowChrome'

export type AgentId = 'planner' | 'coder' | 'debugger' | 'reviewer'
export type AgentStatus = 'idle' | 'queued' | 'thinking' | 'coding' | 'done'

export interface AgentDefinition {
  id: AgentId
  name: string
  role: string
  tone: PastelTone
  icon: LucideIcon
}

export const AGENTS: AgentDefinition[] = [
  {
    id: 'planner',
    name: 'Planner',
    role: 'Breaks goals into clear steps',
    tone: 'butter',
    icon: ListChecks,
  },
  {
    id: 'coder',
    name: 'Coder',
    role: 'Writes and edits project files',
    tone: 'sky',
    icon: Code2,
  },
  {
    id: 'debugger',
    name: 'Debugger',
    role: 'Traces errors and edge cases',
    tone: 'peach',
    icon: Bug,
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    role: 'Checks quality and polish',
    tone: 'lilac',
    icon: ShieldCheck,
  },
]

export function getAgentStatus(
  id: AgentId,
  state: MascotState,
  enabled: boolean,
): AgentStatus {
  if (!enabled) return 'idle'
  if (state === 'thinking') {
    if (id === 'planner') return 'thinking'
    if (id === 'coder' || id === 'debugger') return 'queued'
    return 'idle'
  }
  if (state === 'coding') {
    if (id === 'coder' || id === 'debugger') return 'coding'
    if (id === 'reviewer') return 'thinking'
    return 'done'
  }
  return 'idle'
}

export const STATUS_LABELS: Record<AgentStatus, string> = {
  idle: 'Idle',
  queued: 'Queued',
  thinking: 'Thinking',
  coding: 'Working',
  done: 'Done',
}
