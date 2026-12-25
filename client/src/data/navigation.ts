import {
  Home,
  MessageSquare,
  FolderKanban,
  Monitor,
  CalendarDays,
  Code2,
  Wrench,
  NotebookPen,
  Brain,
  LayoutTemplate,
  Settings,
  type LucideIcon,
} from 'lucide-react'

import type { NavigationItem, Page } from '../types'

export const navigationItems: NavigationItem[] = [
  {
    id: 'home',
    label: 'Home',
    icon: Home,
    description: 'Your personal dashboard',
  },
  {
    id: 'chat',
    label: 'AI Chat',
    icon: MessageSquare,
    description: 'Chat with Pompom AI',
  },
  {
    id: 'projects',
    label: 'Projects',
    icon: FolderKanban,
    description: 'Manage your projects',
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: Monitor,
    description: 'Your development workspace',
  },
  {
    id: 'planner',
    label: 'Planner',
    icon: CalendarDays,
    description: 'Plan tasks and deadlines',
  },
  {
    id: 'code',
    label: 'Code Library',
    icon: Code2,
    description: 'Your reusable code snippets',
  },
  {
    id: 'tools',
    label: 'Tools',
    icon: Wrench,
    description: 'Development tools',
  },
  {
    id: 'notes',
    label: 'Notes',
    icon: NotebookPen,
    description: 'Your saved notes',
  },
  {
    id: 'knowledge',
    label: 'Knowledge',
    icon: Brain,
    description: 'Project knowledge base',
  },
  {
    id: 'templates',
    label: 'Templates',
    icon: LayoutTemplate,
    description: 'Reusable project templates',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    description: 'Configure Pompom AI',
  },
]

export const navigationGroups: {
  label: string
  items: Page[]
}[] = [
  {
    label: 'MAIN MENU',
    items: ['home', 'chat', 'projects', 'workspace'],
  },
  {
    label: 'PRODUCTIVITY',
    items: ['planner', 'code', 'tools', 'notes', 'knowledge', 'templates'],
  },
  {
    label: 'PREFERENCES',
    items: ['settings'],
  },
]

export function getNavigationItem(
  page: Page
): NavigationItem | undefined {
  return navigationItems.find((item) => item.id === page)
}