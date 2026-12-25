import type {
  Project,
  Task,
  Note,
  CodeSnippet,
  KnowledgeItem,
  PlannerEvent,
  Conversation,
} from '../types'

const now = new Date().toISOString()

export const defaultProjects: Project[] = [
  {
    id: 'pompom-main',
    name: 'Pompom AI',
    description: 'Your personal AI coding assistant.',
    status: 'active',
    progress: 0,
    createdAt: now,
    updatedAt: now,
    color: '#E9B8D8',
  },
]

export const defaultTasks: Task[] = [
  {
    id: 'task-1',
    title: 'Set up the application interface',
    description: 'Build the main Pompom workspace.',
    projectId: 'pompom-main',
    priority: 'high',
    completed: false,
    dueDate: '',
    createdAt: now,
  },
  {
    id: 'task-2',
    title: 'Connect the AI backend',
    description: 'Integrate the chat API.',
    projectId: 'pompom-main',
    priority: 'high',
    completed: false,
    dueDate: '',
    createdAt: now,
  },
]

export const defaultNotes: Note[] = [
  {
    id: 'note-1',
    title: 'Pompom development vision',
    content:
      'Build a project-aware AI coding assistant with workspace access, planning, debugging and persistent memory.',
    projectId: 'pompom-main',
    category: 'Project',
    pinned: true,
    createdAt: now,
    updatedAt: now,
  },
]

export const defaultSnippets: CodeSnippet[] = []

export const defaultKnowledge: KnowledgeItem[] = [
  {
    id: 'knowledge-1',
    title: 'Frontend technology',
    content: 'React, TypeScript, Vite and CSS.',
    category: 'Architecture',
    projectId: 'pompom-main',
    createdAt: now,
    updatedAt: now,
  },
]

export const defaultPlanner: PlannerEvent[] = []

export const defaultConversations: Conversation[] = []