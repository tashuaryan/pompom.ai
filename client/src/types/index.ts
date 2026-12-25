import type { LucideIcon } from 'lucide-react'

export type Page =
  | 'home'
  | 'chat'
  | 'projects'
  | 'workspace'
  | 'planner'
  | 'code'
  | 'tools'
  | 'notes'
  | 'knowledge'
  | 'templates'
  | 'settings'

export type ProjectStatus = 'active' | 'completed' | 'archived'


 export interface Project {
  id: string
  name: string
  description: string
  status: ProjectStatus
  progress: number
  color?: string
  createdAt: string
  updatedAt: string
}


export type TaskPriority = 'low' | 'medium' | 'high'

export interface Task {
  id: string
  title: string
  description?: string
  completed: boolean
  priority: TaskPriority
  dueDate?: string
  projectId?: string
  createdAt: string
}
export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  timestamp: string
  attachments?: string[]
  agent?: string
  provider?: string | null
  model?: string | null
  task?: string
  streaming?: boolean
}

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}

export interface Note {
  id: string
  title: string
  content: string
  projectId?: string
  category: string
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export interface CodeSnippet {
  id: string
  title: string
  description: string
  language: string
  code: string
  createdAt: string
}

export interface KnowledgeItem {
  id: string
  title: string
  content: string
  category: string
  projectId?: string
  createdAt: string
  updatedAt: string
}

export interface PlannerEvent {
  id: string
  title: string
  description?: string
  date: string
  completed: boolean
  projectId?: string
}

export type ToastType = 'success' | 'error' | 'info' | 'warning'

export interface ToastData {
  id: string
  message: string
  type: ToastType
}

export interface NavigationItem {
  id: Page
  label: string
  icon: LucideIcon
  description?: string
}