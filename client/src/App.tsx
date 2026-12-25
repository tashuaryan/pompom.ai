import type React from 'react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Code2,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  House,
  Download,
  LayoutDashboard,
  LayoutTemplate,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  Moon,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  User,
  Sparkles,
  Sun,
  Terminal,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'

import type { Page, ChatMessage } from './types'
import { fetchHealth, runAgents, type ProviderStatus, type RouteEvent, type StreamEvent } from './api/client'
import { getMascot, type MascotState } from './config/mascots'
import { createId } from './utils/helpers'
import { useInstallPrompt } from './pwa'
import {
  consumeAuthHash,
  getAuthUser,
  loadChatSessions,
  saveChatSession,
  type AuthUser,
  type SavedChat,
} from './lib/supabase'
import { Mascot } from './components/Mascot'
import { AuthModal } from './components/AuthModal'
import {
  PillTabs,
  SoftProgress,
  WindowBar,
  type PastelTone,
} from './components/WindowChrome'
import { CodePreview, type PreviewTab } from './components/CodePreview'
import {
  AGENTS,
  getAgentStatus,
  STATUS_LABELS,
  type AgentId,
} from './data/agents'

/* ======================================================
   NAVIGATION CONFIGURATION
====================================================== */

type NavigationEntry = {
  id: Page
  label: string
  icon: LucideIcon
  group: string
}

const NAVIGATION: NavigationEntry[] = [
  { id: 'home', label: 'Home', icon: House, group: 'MAIN' },
  { id: 'chat', label: 'AI Chat', icon: MessageCircle, group: 'MAIN' },
  { id: 'projects', label: 'Projects', icon: Folder, group: 'MAIN' },
  { id: 'workspace', label: 'Workspace', icon: HardDrive, group: 'DEVELOPMENT' },
  { id: 'planner', label: 'Planner', icon: CalendarDays, group: 'DEVELOPMENT' },
  { id: 'code', label: 'Code Library', icon: Code2, group: 'DEVELOPMENT' },
  { id: 'tools', label: 'Tools', icon: Wrench, group: 'DEVELOPMENT' },
  { id: 'notes', label: 'Notes', icon: FileText, group: 'KNOWLEDGE' },
  { id: 'knowledge', label: 'Knowledge', icon: BookOpen, group: 'KNOWLEDGE' },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate, group: 'KNOWLEDGE' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'SYSTEM' },
]

const TOP_TABS: { id: Page; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'chat', label: 'Workspace', icon: MessageCircle },
  { id: 'workspace', label: 'Files', icon: FolderOpen },
  { id: 'projects', label: 'Projects', icon: Folder },
]

const PAGE_TITLES: Record<Page, string> = {
  home: 'Home',
  chat: 'AI Chat',
  projects: 'Projects',
  workspace: 'Workspace',
  planner: 'Planner',
  code: 'Code Library',
  tools: 'Tools',
  notes: 'Notes',
  knowledge: 'Knowledge',
  templates: 'Templates',
  settings: 'Settings',
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'welcome',
    role: 'assistant',
    content:
      "Hello! I'm Pompom, your personal AI coding companion. I can help you understand your projects, plan development, write code and investigate errors. What would you like to work on today?",
    timestamp: new Date().toISOString(),
  },
]

const SIDEBAR_GROUPS = ['MAIN', 'DEVELOPMENT', 'KNOWLEDGE', 'SYSTEM']

/* ======================================================
   MAIN APPLICATION
====================================================== */

function initialPage(): Page {
  const view = new URLSearchParams(window.location.search).get('view')
  return view && view in PAGE_TITLES ? (view as Page) : 'home'
}

export default function App() {
  const [activePage, setActivePage] = useState<Page>(initialPage)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(false)
  const [activeProject, setActiveProject] = useState('Pompom AI')
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [attachmentNames, setAttachmentNames] = useState<string[]>([])
  const [toast, setToast] = useState('')
  const [showProjectMenu, setShowProjectMenu] = useState(false)
  const { canInstall, standalone, install } = useInstallPrompt()
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [savedChats, setSavedChats] = useState<SavedChat[]>([])

  /* Live multi-agent API state — real SSE events drive mascot & routing UI. */
  const [mascotState, setMascotState] = useState<MascotState>('idle')
  const [workspaceTab, setWorkspaceTab] = useState<PreviewTab>('log')
  const [activeAgents, setActiveAgents] = useState<Record<AgentId, boolean>>({
    planner: true,
    coder: true,
    debugger: true,
    reviewer: true,
  })
  const [serverStatus, setServerStatus] = useState<ProviderStatus | null>(null)
  const [routes, setRoutes] = useState<RouteEvent[]>([])
  const [runLog, setRunLog] = useState<string[]>([
    '[pompom] backend handshake...',
  ])
  const [statusLabel, setStatusLabel] = useState('Connecting to Pompom API...')
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [isRunning, setIsRunning] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const toastTimerRef = useRef<number | undefined>(undefined)
  const abortRef = useRef<AbortController | null>(null)
  const streamingAgentRef = useRef<string | null>(null)
  const chatIdRef = useRef<string>(createId())

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const fromHash = await consumeAuthHash()
      const user = fromHash || (await getAuthUser())
      if (cancelled) return
      setAuthUser(user)
      if (user) {
        const chats = await loadChatSessions(user)
        if (cancelled) return
        setSavedChats(chats)
        if (chats.length && chats[0].messages.length) {
          chatIdRef.current = chats[0].id
          setMessages([
            INITIAL_MESSAGES[0],
            ...chats[0].messages.map((m) => ({ ...m, streaming: false })),
          ])
        }
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!authUser) return
    if (!messages.some((m) => m.role === 'user')) return
    if (messages.some((m) => m.streaming)) return
    const timer = window.setTimeout(() => {
      const clean = messages.map((m) => ({
        id: m.id,
        role: m.role,
        agent: m.agent,
        content: m.content,
        timestamp: m.timestamp,
        provider: m.provider || undefined,
        model: m.model || undefined,
        task: m.task,
      }))
      const title = messages.find((m) => m.role === 'user')?.content.slice(0, 42) || 'New chat'
      saveChatSession(authUser, {
        id: chatIdRef.current,
        title,
        messages: clean,
        updatedAt: new Date().toISOString(),
      })
        .then(() => loadChatSessions(authUser))
        .then(setSavedChats)
        .catch(() => {})
    }, 700)
    return () => window.clearTimeout(timer)
  }, [messages, authUser])

  useEffect(() => {
    fetchHealth()
      .then((status) => {
        setServerStatus(status)
        if (status) {
          setStatusLabel(
            status.mode === 'live'
              ? `${status.configuredProviders.length} free APIs ready`
              : 'Free preview mode · add an API key',
          )
          setRunLog((prev) => [
            ...prev,
            `[pompom] connected · freeOnly=${status.freeOnly} · mode=${status.mode}`,
          ])
        } else {
          setStatusLabel('Backend offline · run npm run dev')
          setRunLog((prev) => [...prev, '[pompom] API unreachable · start the server'])
        }
      })
    return () => {
      abortRef.current?.abort()
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSearchOpen(false)
      setShowNotifications(false)
      setShowProjectMenu(false)
      setMobileMenuOpen(false)
      setAuthModalOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const filteredNavigation = useMemo(() => {
    if (!searchQuery.trim()) return NAVIGATION

    return NAVIGATION.filter((item) =>
      item.label.toLowerCase().includes(searchQuery.toLowerCase()),
    )
  }, [searchQuery])

  const enabledAgentCount = useMemo(
    () => Object.values(activeAgents).filter(Boolean).length,
    [activeAgents],
  )

  const taskProgress =
    mascotState === 'thinking'
      ? 42
      : mascotState === 'coding'
        ? 78
        : messages.length > 1
          ? 100
          : 18

  const showToast = (message: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast(message)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3000)
  }

  const navigate = (page: Page) => {
    setActivePage(page)
    setMobileMenuOpen(false)
    setSearchOpen(false)
    setSearchQuery('')
    setShowProjectMenu(false)
  }

  const toggleAgent = (id: AgentId) => {
    setActiveAgents((previous) => ({ ...previous, [id]: !previous[id] }))
  }

  const handleAttachment = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files ?? [])
    setAttachmentNames((previous) => [
      ...previous,
      ...files.map((file) => file.name),
    ])

    event.target.value = ''
  }

  const scrollChatToBottom = () => {
    window.setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, 80)
  }

  /** Streams real multi-agent responses from the capability-routed free APIs. */
  const runAgentPipeline = async (text: string) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setIsRunning(true)
    setRoutes([])
    setMascotState('thinking')
    setStatusLabel('Pompom is thinking...')
    setWorkspaceTab('log')
    streamingAgentRef.current = null

    const clock = () => new Date().toTimeString().slice(0, 8)

    const handleEvent = (event: StreamEvent) => {
      switch (event.event) {
        case 'session':
          setSessionId(event.data.sessionId)
          break

        case 'route': {
          const route = event.data
          setRoutes((previous) => [...previous.filter((r) => r.agent !== route.agent), route])
          setRunLog((previous) => [
            ...previous,
            `[${clock()}] router    • ${route.agent} → ${route.providerName || route.provider || 'none'} (${route.task})`,
          ])
          break
        }

        case 'status':
          if (event.data.state) setMascotState(event.data.state)
          setStatusLabel(event.data.label)
          setRunLog((previous) => [
            ...previous,
            `[${clock()}] ${(event.data.agent || 'pompom').toLowerCase().padEnd(9)} • ${event.data.label}`,
          ])
          break

        case 'tool':
          setRunLog((previous) => [
            ...previous,
            `[${clock()}] tool      • ${event.data.tool} ${event.data.output || event.data.input || ''}`,
          ])
          break

        case 'token':
          if (streamingAgentRef.current !== event.data.agent) {
            streamingAgentRef.current = event.data.agent
            setMessages((previous) =>
              previous.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
            )
          }
          setMessages((previous) => {
            const last = previous[previous.length - 1]
            if (last?.streaming && last.agent === event.data.agent) {
              const next = [...previous]
              next[next.length - 1] = { ...last, content: last.content + event.data.text }
              return next
            }
            return [
              ...previous,
              {
                id: createId(),
                role: 'assistant',
                agent: event.data.agent,
                content: event.data.text,
                timestamp: new Date().toISOString(),
                streaming: true,
              },
            ]
          })
          scrollChatToBottom()
          break

        case 'message': {
          const data = event.data
          setMessages((previous) => {
            const index = [...previous]
              .reverse()
              .findIndex((m) => m.streaming && m.agent === data.agent)
            if (index === -1) {
              return [
                ...previous,
                {
                  id: createId(),
                  role: 'assistant',
                  agent: data.agent,
                  content: data.content,
                  timestamp: new Date().toISOString(),
                  provider: data.provider,
                  model: data.model,
                  task: data.task,
                },
              ]
            }
            const realIndex = previous.length - 1 - index
            const next = [...previous]
            next[realIndex] = {
              ...next[realIndex],
              content: data.content,
              streaming: false,
              provider: data.provider,
              model: data.model,
              task: data.task,
            }
            return next
          })
          break
        }

        case 'error':
          setRunLog((previous) => [...previous, `[${clock()}] error     • ${event.data.message}`])
          showToast(event.data.message)
          break

        case 'done':
          setRunLog((previous) => [...previous, `[${clock()}] system    • run complete`])
          fetchHealth().then(setServerStatus)
          break
      }
    }

    try {
      await runAgents(
        { message: text, sessionId, enabledAgents: activeAgents },
        handleEvent,
        controller.signal,
      )
    } catch (error) {
      if (!controller.signal.aborted) {
        const reason = error instanceof Error ? error.message : String(error)
        setRunLog((previous) => [...previous, `[${clock()}] error     • ${reason}`])
        setStatusLabel('Backend unavailable')
        showToast(`Pompom API: ${reason}`)
      }
    } finally {
      setIsRunning(false)
      setMascotState('idle')
      setMessages((previous) =>
        previous.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
      )
    }
  }

  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isRunning || (!chatInput.trim() && attachmentNames.length === 0)) return

    const content = chatInput.trim()
    const newMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content,
      timestamp: new Date().toISOString(),
      attachments: attachmentNames,
    }

    setMessages((previous) => [...previous, newMessage])
    setChatInput('')
    setAttachmentNames([])
    scrollChatToBottom()
    void runAgentPipeline(content || 'Review the attached files.')
  }

  const startNewChat = () => {
    abortRef.current?.abort()
    setIsRunning(false)
    setMascotState('idle')
    chatIdRef.current = createId()
    setMessages(INITIAL_MESSAGES)
    setChatInput('')
    setAttachmentNames([])
    setRoutes([])
    setSessionId(undefined)
    setStatusLabel(serverStatus?.mode === 'live' ? 'Ready for your next task' : 'Free preview mode · add an API key')
    navigate('chat')
  }

  const loadSavedChat = (chat: SavedChat) => {
    abortRef.current?.abort()
    setIsRunning(false)
    setMascotState('idle')
    chatIdRef.current = chat.id
    setMessages([
      INITIAL_MESSAGES[0],
      ...chat.messages.map((m) => ({ ...m, streaming: false })),
    ])
    setRoutes([])
    navigate('chat')
    scrollChatToBottom()
  }

  const activeTab =
    TOP_TABS.some((tab) => tab.id === activePage) ? activePage : undefined

  return (
    <div className={`app-shell ${darkMode ? 'dark-theme' : ''}`}>
      {/* ================= TOP BAR ================= */}
      <header className="topbar">
        <div className="topbar-left">
          <button
            className="mobile-menu-button icon-button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>

          <button className="brand-button" onClick={() => navigate('home')}>
            <img
              className="brand-avatar"
              src="/images/pompom-avatar.jpg"
              alt="pompom.ai avatar"
            />
            <span className="brand-name">
              pompom<span>.ai</span>
            </span>
          </button>

          <span className="topbar-divider" aria-hidden="true" />

          <PillTabs<Page>
            tabs={TOP_TABS}
            active={activeTab ?? 'home'}
            onChange={navigate}
            className="topbar-pills"
            ariaLabel="Workspace views"
          />
        </div>

        <div className="topbar-right">
          <div className="project-selector">
            <Folder size={15} />
            <button
              type="button"
              className="project-selector-button"
              onClick={() => setShowProjectMenu(!showProjectMenu)}
              aria-expanded={showProjectMenu}
              aria-haspopup="menu"
            >
              <span>{activeProject}</span>
              <ChevronDown size={14} />
            </button>

            {showProjectMenu && (
              <div className="project-dropdown" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActiveProject('Pompom AI')
                    setShowProjectMenu(false)
                  }}
                >
                  <Folder size={15} /> Pompom AI
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActiveProject('New Project')
                    setShowProjectMenu(false)
                  }}
                >
                  <Plus size={15} /> New Project
                </button>
                <div className="dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigate('projects')}
                >
                  <FolderOpen size={15} /> Manage projects
                </button>
              </div>
            )}
          </div>

          <button
            className="icon-button"
            aria-label="Search"
            aria-pressed={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen)
              setShowNotifications(false)
            }}
          >
            <Search size={17} />
          </button>

          <button
            className="icon-button notification-button"
            aria-label="Notifications"
            aria-pressed={showNotifications}
            onClick={() => {
              setShowNotifications(!showNotifications)
              setSearchOpen(false)
            }}
          >
            <Bell size={17} />
            <span className="notification-dot" aria-hidden="true" />
          </button>

          <button
            className="icon-button"
            aria-label="Toggle theme"
            aria-pressed={darkMode}
            onClick={() => setDarkMode(!darkMode)}
          >
            {darkMode ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            className={`profile-avatar ${authUser ? 'profile-photo' : 'profile-login'}`}
            title={authUser ? `${authUser.email} · click for account` : 'Log in to save chats'}
            aria-label={authUser ? 'Account' : 'Log in'}
            onClick={() => setAuthModalOpen(true)}
          >
            {authUser ? (
              <img src="/images/pompom-avatar.jpg" alt="Account avatar" />
            ) : (
              <LogIn size={15} />
            )}
          </button>
        </div>
      </header>

      {/* ================= SEARCH BAR ================= */}
      {searchOpen && (
        <div className="global-search">
          <Search size={18} />
          <input
            autoFocus
            placeholder="Search pages..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            aria-label="Search pages"
          />
          <button
            className="icon-button"
            onClick={() => {
              setSearchOpen(false)
              setSearchQuery('')
            }}
            aria-label="Close search"
          >
            <X size={16} />
          </button>

          {searchQuery && (
            <div className="search-results">
              {filteredNavigation.map((item) => (
                <button key={item.id} type="button" onClick={() => navigate(item.id)}>
                  <item.icon size={16} />
                  {item.label}
                </button>
              ))}
              {filteredNavigation.length === 0 && (
                <p>No matching pages found.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= NOTIFICATIONS ================= */}
      {showNotifications && (
        <div className="notification-panel">
          <div className="panel-heading">
            <strong>Notifications</strong>
            <button
              className="icon-button"
              onClick={() => setShowNotifications(false)}
              aria-label="Close notifications"
            >
              <X size={16} />
            </button>
          </div>
          <div className="notification-empty">
            <Mascot
              state="idle"
              size="sm"
              animated={false}
              showSparkles={false}
            />
            <p>No new notifications.</p>
          </div>
        </div>
      )}

      {/* ================= MAIN BODY ================= */}
      <div className="app-body">
        {mobileMenuOpen && (
          <button
            className="sidebar-backdrop"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside
          className={[
            'sidebar',
            sidebarCollapsed ? 'sidebar-collapsed' : '',
            mobileMenuOpen ? 'sidebar-mobile-open' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="sidebar-scroll">
            <button
              type="button"
              className="new-session-button"
              onClick={startNewChat}
              title="New session"
            >
              <Plus size={17} />
              {!sidebarCollapsed && (
                <>
                  <span>New Session</span>
                  <span className="session-shortcut mono">⌘ N</span>
                </>
              )}
            </button>

            {!sidebarCollapsed && (
              <div className="sidebar-group">
                <div className="sidebar-group-title">CHATS &amp; PROJECTS</div>
                <button
                  type="button"
                  className={`sidebar-list-item ${activeProject === 'Pompom AI' ? 'active' : ''}`}
                  onClick={() => navigate('projects')}
                >
                  <FolderOpen size={16} />
                  <span className="sidebar-list-text">
                    <strong>Pompom AI</strong>
                    <small>Active project</small>
                  </span>
                  <span className="sidebar-list-dot" />
                </button>
                <button
                  type="button"
                  className="sidebar-list-item"
                  onClick={() => navigate('chat')}
                >
                  <MessageSquare size={16} />
                  <span className="sidebar-list-text">
                    <strong>Current session</strong>
                    <small>{messages.length} messages</small>
                  </span>
                </button>
                {authUser && savedChats.length > 0 && (
                  <>
                    <div className="sidebar-group-title" style={{ paddingTop: 6 }}>
                      SAVED CHATS
                    </div>
                    {savedChats.slice(0, 6).map((chat) => (
                      <button
                        type="button"
                        key={chat.id}
                        className={`sidebar-list-item sidebar-chat-item ${chat.id === chatIdRef.current ? 'active' : ''}`}
                        onClick={() => loadSavedChat(chat)}
                        title={chat.title}
                      >
                        <MessageSquare size={15} />
                        <span className="sidebar-list-text">
                          <strong>{chat.title}</strong>
                          <small>{chat.messages.length} messages</small>
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {messages
                  .filter((message) => message.role === 'user')
                  .slice(-2)
                  .reverse()
                  .map((message, index) => (
                    <button
                      type="button"
                      className="sidebar-list-item sidebar-chat-item"
                      key={`${message.id}-${index}`}
                      onClick={() => navigate('chat')}
                      title={message.content || 'Attachment'}
                    >
                      <MessageCircle size={15} />
                      <span className="sidebar-list-text">
                        <strong>
                          {message.content
                            ? message.content.slice(0, 30) +
                              (message.content.length > 30 ? '…' : '')
                            : 'Attachment'}
                        </strong>
                      </span>
                    </button>
                  ))}
              </div>
            )}

            <div className="sidebar-group">
              <div className="sidebar-group-title">
                {sidebarCollapsed ? 'AGENTS' : 'AGENT ROSTER'}
              </div>
              {AGENTS.map((agent) => {
                const Icon = agent.icon
                const enabled = activeAgents[agent.id]
                const status = getAgentStatus(agent.id, mascotState, enabled)

                return (
                  <button
                    type="button"
                    key={agent.id}
                    className={`agent-roster-item ${enabled ? 'enabled' : 'disabled'} ${status !== 'idle' ? `status-${status}` : ''}`}
                    onClick={() => toggleAgent(agent.id)}
                    aria-pressed={enabled}
                    title={
                      sidebarCollapsed
                        ? `${agent.name} · ${STATUS_LABELS[status]}`
                        : `${agent.role} — click to ${enabled ? 'disable' : 'enable'}`
                    }
                  >
                    <span className={`agent-roster-icon tone-${agent.tone}`}>
                      <Icon size={15} />
                    </span>
                    {!sidebarCollapsed && (
                      <>
                        <span className="agent-roster-name">{agent.name}</span>
                        <span
                          className={`agent-status-dot status-${status}`}
                          aria-label={STATUS_LABELS[status]}
                        />
                      </>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="sidebar-group">
              <div className="sidebar-group-title">
                {sidebarCollapsed ? 'MENU' : 'NAVIGATION'}
              </div>
              {SIDEBAR_GROUPS.map((group) => (
                <div className="nav-group" key={group}>
                  {!sidebarCollapsed && (
                    <div className="nav-group-title">{group}</div>
                  )}
                  {NAVIGATION.filter((item) => item.group === group).map(
                    (item) => {
                      const Icon = item.icon
                      const selected = activePage === item.id
                      return (
                        <button
                          type="button"
                          key={item.id}
                          className={`nav-item ${selected ? 'active' : ''}`}
                          onClick={() => navigate(item.id)}
                          title={sidebarCollapsed ? item.label : ''}
                        >
                          <Icon size={17} strokeWidth={1.9} />
                          {!sidebarCollapsed && <span>{item.label}</span>}
                          {selected && !sidebarCollapsed && (
                            <span className="nav-active-indicator" />
                          )}
                        </button>
                      )
                    },
                  )}
                </div>
              ))}
            </div>
          </div>

          {!sidebarCollapsed && (
            <div className="sidebar-bottom">
              <div className="sidebar-mascot">
                <Mascot state={mascotState} size="sm" />
                <div>
                  <strong>
                    {mascotState === 'idle' ? 'Need some help?' : 'Pompom is on it'}
                  </strong>
                  <span>
                    {mascotState === 'idle'
                      ? 'Ask Pompom anything.'
                      : getMascot(mascotState).statusText}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="sidebar-help"
                onClick={() => navigate('settings')}
              >
                <Settings size={15} />
                Settings
              </button>
            </div>
          )}

          <button
            type="button"
            className="sidebar-collapse"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <ChevronRight size={16} />
            ) : (
              <ChevronLeft size={16} />
            )}
          </button>
        </aside>

        {/* PAGE CONTENT */}
        <main className="main-content">
          {activePage === 'home' && (
            <HomePage
              navigate={navigate}
              messages={messages}
              onNewChat={startNewChat}
              mascotState={mascotState}
              activeProject={activeProject}
              activeAgents={activeAgents}
            />
          )}

          {activePage === 'chat' && (
            <ChatPage
              messages={messages}
              input={chatInput}
              setInput={setChatInput}
              onSubmit={sendMessage}
              onNewChat={startNewChat}
              fileInputRef={fileInputRef}
              onAttachment={handleAttachment}
              attachmentNames={attachmentNames}
              onRemoveAttachment={(name, index) =>
                setAttachmentNames((previous) =>
                  previous.filter((_, itemIndex) => itemIndex !== index),
                )
              }
              chatEndRef={chatEndRef}
              mascotState={mascotState}
              activeProject={activeProject}
              workspaceTab={workspaceTab}
              setWorkspaceTab={setWorkspaceTab}
              taskProgress={taskProgress}
              enabledAgentCount={enabledAgentCount}
              activeAgents={activeAgents}
              routes={routes}
              runLog={runLog}
              serverStatus={serverStatus}
              isRunning={isRunning}
            />
          )}

          {activePage !== 'home' && activePage !== 'chat' && (
            <GenericPage
              page={activePage}
              navigate={navigate}
              showToast={showToast}
              mascotState={mascotState}
              serverStatus={serverStatus}
              authUser={authUser}
              onOpenAuth={() => setAuthModalOpen(true)}
              canInstall={canInstall}
              standalone={standalone}
              onInstall={() => void install()}
            />
          )}
        </main>
      </div>

      {/* ================= STATUS BAR ================= */}
      <footer className="statusbar">
        <div className="status-left">
          <span className="status-item">
            <span className={`status-dot ${serverStatus ? 'live' : 'offline'}`} />
            {statusLabel}
          </span>

          <span className="status-divider">|</span>

          <span className="status-item">
            <Bot size={13} />
            FREE_ONLY · {serverStatus?.configuredProviders.length ?? 0} APIs · {mascotState}
          </span>
        </div>

        <div className="status-right">
          <span>{activeProject}</span>
          <span className="status-divider">|</span>
          <span>{serverStatus?.mode === 'live' ? 'Multi-API routed' : 'Free preview'}</span>
        </div>
      </footer>

      {toast && (
        <div className="toast-message" role="status" aria-live="polite">
          <Check size={16} />
          {toast}
        </div>
      )}

      {authModalOpen && (
        <AuthModal
          user={authUser}
          onClose={() => setAuthModalOpen(false)}
          onAuth={(user) => {
            setAuthUser(user)
            if (!user) {
              setSavedChats([])
              chatIdRef.current = createId()
            } else {
              loadChatSessions(user).then(setSavedChats).catch(() => {})
            }
          }}
          onNotify={showToast}
        />
      )}
    </div>
  )
}

/* ======================================================
   HOME PAGE — COZY PASTEL BENTO DASHBOARD
====================================================== */

function HomePage({
  navigate,
  messages,
  onNewChat,
  mascotState,
  activeProject,
  activeAgents,
}: {
  navigate: (page: Page) => void
  messages: ChatMessage[]
  onNewChat: () => void
  mascotState: MascotState
  activeProject: string
  activeAgents: Record<AgentId, boolean>
}) {
  const actions: {
    title: string
    description: string
    icon: LucideIcon
    page: Page
    tone: PastelTone
  }[] = [
    {
      title: 'Start a conversation',
      description: 'Ask Pompom to help with your code.',
      icon: MessageCircle,
      page: 'chat',
      tone: 'butter',
    },
    {
      title: 'Create a project',
      description: 'Start a new development workspace.',
      icon: Folder,
      page: 'projects',
      tone: 'sky',
    },
    {
      title: 'Debug your code',
      description: 'Investigate an error or bug.',
      icon: Wrench,
      page: 'tools',
      tone: 'lilac',
    },
    {
      title: 'Plan your work',
      description: 'Organize tasks and deadlines.',
      icon: CalendarDays,
      page: 'planner',
      tone: 'peach',
    },
  ]

  const enabledCount = Object.values(activeAgents).filter(Boolean).length

  return (
    <div className="home-page">
      <section className="hero-banner">
        <div className="hero-content">
          <span className="eyebrow-pill">
            <Sparkles size={13} /> YOUR COZY AI WORKSPACE
          </span>
          <h1>
            Hello, welcome to <span>pompom.ai</span>!
          </h1>
          <p>
            Your ideas deserve to become reality. Gather your agents, grab a
            warm cup of tea, and let&apos;s build something lovely today.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => navigate('chat')}
            >
              <Sparkles size={16} />
              Start building
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={onNewChat}
            >
              <Plus size={16} />
              New session
            </button>
          </div>
        </div>

        <div className="hero-mascot-wrap">
          <Mascot state="idle" size="xl" className="hero-mascot" />
          <div className="mascot-decoration decoration-one" aria-hidden="true">
            <Sparkles size={18} />
          </div>
          <div className="mascot-decoration decoration-two" aria-hidden="true">
            <Code2 size={17} />
          </div>
          <span className="hero-mascot-caption mono">pompom · idle</span>
        </div>
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <h2>What would you like to do?</h2>
            <p>Quick access to your favorite corners.</p>
          </div>
          <span className="pill-badge badge-cream">QUICK START</span>
        </div>

        <div className="quick-action-grid">
          {actions.map((action) => {
            const Icon = action.icon
            return (
              <button
                type="button"
                key={action.title}
                className={`bento-card quick-action-card tone-${action.tone}`}
                onClick={() => navigate(action.page)}
              >
                <span className="quick-action-icon">
                  <Icon size={20} />
                </span>
                <strong>{action.title}</strong>
                <span>{action.description}</span>
                <ChevronRight size={16} className="action-arrow" />
              </button>
            )
          })}
        </div>
      </section>

      <div className="dashboard-columns">
        <section className="retro-window dashboard-window">
          <WindowBar
            title="workspace-overview"
            badge="ACTIVE"
            tone="sky"
            icon={FolderOpen}
          />
          <div className="window-body">
            <div className="workspace-preview">
              <span className="workspace-preview-icon">
                <FolderOpen size={22} />
              </span>
              <div className="workspace-preview-info">
                <strong>{activeProject}</strong>
                <span>Your personal AI coding assistant</span>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => navigate('workspace')}
                aria-label="Open workspace"
              >
                <ArrowUp size={16} />
              </button>
            </div>

            <SoftProgress value={28} tone="sky" label="Workspace setup" showValue />

            <div className="workspace-shortcuts">
              <button type="button" onClick={() => navigate('planner')}>
                <CalendarDays size={15} /> Planner
              </button>
              <button type="button" onClick={() => navigate('notes')}>
                <FileText size={15} /> Notes
              </button>
              <button type="button" onClick={() => navigate('knowledge')}>
                <BookOpen size={15} /> Knowledge
              </button>
            </div>
          </div>
        </section>

        <section className="retro-window dashboard-window">
          <WindowBar
            title="recent-activity"
            badge="HISTORY"
            tone="lilac"
            icon={Activity}
          />
          <div className="window-body">
            {messages.length > 1 ? (
              <div className="activity-list">
                {messages
                  .slice(-3)
                  .reverse()
                  .map((message, index) => (
                    <div
                      className="activity-row"
                      key={`${message.id}-${index}`}
                    >
                      <MessageSquare size={16} />
                      <div>
                        <strong>{message.role === 'user' ? 'You' : 'Pompom'}</strong>
                        <span>{message.content.slice(0, 62)}</span>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="empty-activity">
                <Mascot state="idle" size="sm" animated={false} />
                <strong>No recent activity</strong>
                <span>Start a conversation with Pompom.</span>
                <button type="button" className="secondary-button" onClick={onNewChat}>
                  New conversation
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="home-bottom-grid">
        <section className="bento-card mascot-tip tone-butter">
          <Mascot state="thinking" size="md" className="tip-mascot" />
          <div className="tip-copy">
            <span className="eyebrow-text">A LITTLE TIP FROM POMPOM</span>
            <strong>Good projects start with a clear plan.</strong>
            <p>Describe your goal, and break big tasks into smaller steps.</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => navigate('planner')}
            >
              Open planner <ChevronRight size={15} />
            </button>
          </div>
        </section>

        <section className="bento-card agent-overview tone-mint">
          <div className="agent-overview-head">
            <span className="pill-badge badge-mint">AGENT ROSTER</span>
            <span className="mono">{enabledCount}/4 enabled</span>
          </div>
          <div className="agent-overview-list">
            {AGENTS.map((agent) => {
              const Icon = agent.icon
              return (
                <div
                  className={`agent-overview-row ${activeAgents[agent.id] ? '' : 'muted'}`}
                  key={agent.id}
                >
                  <span className={`agent-roster-icon tone-${agent.tone}`}>
                    <Icon size={14} />
                  </span>
                  <strong>{agent.name}</strong>
                  <span>{agent.role}</span>
                  <span className="agent-mini-dot" />
                </div>
              )
            })}
          </div>
          <span className="agent-overview-status mono">
            {mascotState === 'idle'
              ? 'All agents standing by'
              : getMascot(mascotState).statusText}
          </span>
        </section>
      </div>
    </div>
  )
}

/* ======================================================
   CHAT / MULTI-AGENT WORKSPACE
====================================================== */

function ChatPage({
  messages,
  input,
  setInput,
  onSubmit,
  onNewChat,
  fileInputRef,
  onAttachment,
  attachmentNames,
  onRemoveAttachment,
  chatEndRef,
  mascotState,
  activeProject,
  workspaceTab,
  setWorkspaceTab,
  taskProgress,
  enabledAgentCount,
  activeAgents,
  routes,
  runLog,
  serverStatus,
  isRunning,
}: {
  messages: ChatMessage[]
  input: string
  setInput: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onNewChat: () => void
  fileInputRef: React.RefObject<HTMLInputElement>
  onAttachment: (event: React.ChangeEvent<HTMLInputElement>) => void
  attachmentNames: string[]
  onRemoveAttachment: (name: string, index: number) => void
  chatEndRef: React.RefObject<HTMLDivElement>
  mascotState: MascotState
  activeProject: string
  workspaceTab: PreviewTab
  setWorkspaceTab: (tab: PreviewTab) => void
  taskProgress: number
  enabledAgentCount: number
  activeAgents: Record<AgentId, boolean>
  routes: RouteEvent[]
  runLog: string[]
  serverStatus: ProviderStatus | null
  isRunning: boolean
}) {
  const suggestions = [
    'Help me understand my project structure.',
    'Find the cause of a TypeScript error.',
    'Create a development plan.',
    'Explain how an API works.',
  ]

  const mascot = getMascot(mascotState)

  return (
    <div className="workspace-page">
      {/* ---- Session header & connected agent pills ---- */}
      <header className="workspace-header">
        <div className="session-title">
          <span className="session-kicker mono">SESSION · {activeProject}</span>
          <h1>Chat with Pompom</h1>
        </div>

        <div className="agent-pills" aria-label="Connected agents">
          {AGENTS.map((agent) => {
            const enabled = activeAgents[agent.id]
            const status = getAgentStatus(agent.id, mascotState, enabled)
            return (
              <span
                key={agent.id}
                className={`agent-pill pill-${agent.tone} ${status !== 'idle' || enabled ? 'is-active' : 'is-disabled'}`}
                title={`${agent.name} · ${enabled ? STATUS_LABELS[status] : 'Disabled'}`}
              >
                <span className={`status-dot status-${status}`} />
                {agent.name}
              </span>
            )
          })}
        </div>

        <div className="workspace-header-actions">
          <button type="button" className="secondary-button" onClick={onNewChat}>
            <Plus size={15} /> New chat
          </button>
          <button type="button" className="icon-button" title="More options" aria-label="More options">
            <MoreHorizontal size={18} />
          </button>
        </div>
      </header>

      {/* ---- Live capability-based routing pills ---- */}
      <div className="routing-bar" aria-label="Task-to-API routing">
        <span className="routing-label mono">
          <Zap size={12} /> AUTO-ROUTE · FREE ONLY
        </span>
        {routes.length > 0 ? (
          routes.map((route) => (
            <span
              className="routing-pill"
              key={route.agent}
              title={route.reason || `${route.task} task`}
            >
              <strong>{route.agent}</strong>
              <span>→</span>
              <em>{route.providerName || route.provider || 'none'}</em>
            </span>
          ))
        ) : (
          <span className="routing-hint">
            {serverStatus?.mode === 'live'
              ? `${serverStatus.configuredProviders.join(' · ')} ready · each task picks its best compatible free API`
              : 'Add a free API key on the server to enable live answers — preview mode is active'}
          </span>
        )}
      </div>

      {/* ---- Bento summary strip ---- */}
      <div className="bento-strip">
        <div className="bento-mini tone-butter">
          <div className="bento-mini-top">
            <span className="pill-badge badge-butter">AGENTS</span>
            <Bot size={15} />
          </div>
          <strong>{enabledAgentCount}/4 active</strong>
          <span>Planner · Coder · Debugger · Reviewer</span>
        </div>

        <div className="bento-mini tone-sky">
          <div className="bento-mini-top">
            <span className="pill-badge badge-sky">TASK</span>
            <Activity size={15} />
          </div>
          <SoftProgress
            value={taskProgress}
            tone="sky"
            label={mascotState === 'idle' ? 'Ready to start' : mascot.label}
            showValue
          />
        </div>

        <div className="bento-mini tone-mint">
          <div className="bento-mini-top">
            <span className="pill-badge badge-mint">FILES</span>
            <FileCode2 size={15} />
          </div>
          <strong className="mono">3 recent files</strong>
          <span>App.tsx · styles.css · mascots.ts</span>
        </div>

        <div className="bento-mini bento-mini-mascot tone-peach">
          <Mascot state={mascotState} size="sm" className="strip-mascot" />
          <div className="strip-mascot-copy">
            <span className="pill-badge badge-peach">POMPOM</span>
            <strong>{mascot.statusText}</strong>
            <SoftProgress value={taskProgress} tone="pink" />
          </div>
        </div>
      </div>

      {/* ---- Dual retro-desktop windows ---- */}
      <div className="workspace-grid">
        <section className="retro-window chat-window">
          <WindowBar
            title="pompom — multi-agent stream"
            badge={mascotState === 'idle' ? 'READY' : mascotState.toUpperCase()}
            tone={mascotState === 'coding' ? 'peach' : 'sky'}
            icon={MessageCircle}
            right={
              <span className="window-meta mono">
                {messages.length} msgs
              </span>
            }
          />

          <div className="chat-conversation">
            {messages.length <= 1 && (
              <div className="chat-welcome">
                <Mascot state="idle" size="lg" />
                <h2>What are we building today?</h2>
                <p>
                  Ask questions, discuss ideas, or get help with your
                  development projects. Your agents are ready.
                </p>
                <div className="suggestion-grid">
                  {suggestions.map((suggestion) => (
                    <button
                      type="button"
                      key={suggestion}
                      onClick={() => setInput(suggestion)}
                    >
                      <Sparkles size={14} />
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="message-list">
              {messages.map((message, messageIndex) => (
                <div
                  className={`message-row ${
                    message.role === 'user'
                      ? 'message-user'
                      : 'message-assistant'
                  }`}
                  key={`${message.id}-${messageIndex}`}
                >
                  {message.role === 'assistant' && (
                    <Mascot
                      state="idle"
                      size="xs"
                      rounded="circle"
                      animated={false}
                      showSparkles={false}
                    />
                  )}

                  <div className="message-content">
                    <div className="message-author">
                      {message.role === 'user'
                        ? 'You'
                        : message.agent && message.agent !== 'Pompom'
                          ? `Pompom · ${message.agent}`
                          : 'Pompom'}
                      {message.provider && (
                        <span className="message-provider mono">via {message.provider}</span>
                      )}
                      {message.streaming && <span className="streaming-dot" aria-label="Streaming" />}
                    </div>
                    {message.content && (
                      <div className="message-bubble">{message.content}</div>
                    )}
                    {message.attachments?.map((attachment, attachmentIndex) => (
                      <div
                        className="message-attachment"
                        key={`${attachment}-${attachmentIndex}`}
                      >
                        <FileText size={14} />
                        {attachment}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {mascotState !== 'idle' && (
                <div className="message-row message-assistant agent-live-row" role="status">
                  <Mascot state={mascotState} size="xs" rounded="circle" />
                  <div className="message-content">
                    <div className="message-author">
                      {mascotState === 'thinking' ? 'Planner' : 'Coder + Debugger'}
                    </div>
                    <div className="agent-live-card">
                      <div className="agent-live-head">
                        <span className={`status-dot status-${mascotState}`} />
                        <strong>{mascot.statusText}</strong>
                      </div>
                      <SoftProgress
                        value={taskProgress}
                        tone={mascotState === 'coding' ? 'peach' : 'butter'}
                      />
                      <span className="mono agent-live-hint">
                        {mascotState === 'thinking'
                          ? 'mapping tasks → preparing file edits'
                          : 'streaming changes → checking types'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          </div>

          <div className="chat-composer-container">
            {attachmentNames.length > 0 && (
              <div className="attachment-list">
                {attachmentNames.map((name, index) => (
                  <span key={`${name}-${index}`}>
                    <FileText size={13} />
                    {name}
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment(name, index)}
                      aria-label={`Remove ${name}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <form className="chat-composer" onSubmit={onSubmit}>
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Message Pompom... (Enter to send, Shift+Enter for newline)"
                rows={2}
                aria-label="Message Pompom"
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    event.currentTarget.form?.requestSubmit()
                  }
                }}
              />

              <div className="composer-toolbar">
                <div className="composer-tools">
                  <button
                    type="button"
                    title="Attach file"
                    aria-label="Attach file"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip size={17} />
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    hidden
                    onChange={onAttachment}
                  />

                  <button
                    type="button"
                    title="Voice input"
                    aria-label="Voice input"
                    onClick={() =>
                      alert('Voice input will be connected in a later integration.')
                    }
                  >
                    <Mic size={17} />
                  </button>

                  <span className="model-indicator">
                    <Sparkles size={13} />
                    {serverStatus?.mode === 'live'
                      ? `${serverStatus.configuredProviders.length} free APIs · auto-route`
                      : 'Free preview · add an API key'}
                  </span>
                </div>

                <button
                  className="send-button"
                  type="submit"
                  disabled={isRunning || (!input.trim() && attachmentNames.length === 0)}
                  aria-label={isRunning ? 'Agents are working' : 'Send message'}
                >
                  <Send size={17} />
                </button>
              </div>
            </form>

            <p className="chat-disclaimer">
              {serverStatus?.mode === 'live'
                ? 'FREE_ONLY · tasks route automatically to the best compatible free API. Keys stay on the server.'
                : 'Free preview mode · configure any free API key on the server for live multi-agent answers.'}
            </p>
          </div>
        </section>

        <section className="retro-window code-window">
          <WindowBar
            title="pompom-studio · code preview"
            badge={mascotState === 'coding' ? 'WRITING' : isRunning ? 'RUNNING' : 'PREVIEW'}
            tone={mascotState === 'coding' ? 'peach' : 'lilac'}
            icon={Code2}
            right={<span className="window-meta mono">main</span>}
          />
          <CodePreview
            tab={workspaceTab}
            onTabChange={setWorkspaceTab}
            mascotState={mascotState}
            activeProject={activeProject}
            messageCount={messages.length}
            runLog={runLog}
            isRunning={isRunning}
          />
        </section>
      </div>
    </div>
  )
}

/* ======================================================
   OTHER PAGE SHELLS
====================================================== */

function GenericPage({
  page,
  navigate,
  showToast,
  mascotState,
  serverStatus,
  authUser,
  onOpenAuth,
  canInstall,
  standalone,
  onInstall,
}: {
  page: Page
  navigate: (page: Page) => void
  showToast: (message: string) => void
  mascotState: MascotState
  serverStatus: ProviderStatus | null
  authUser: AuthUser | null
  onOpenAuth: () => void
  canInstall: boolean
  standalone: boolean
  onInstall: () => void
}) {
  const pageInfo: Record<
    Page,
    {
      description: string
      icon: LucideIcon
      actions: string[]
      tone: PastelTone
      mascot?: MascotState
    }
  > = {
    home: {
      description: 'Your personal development dashboard.',
      icon: LayoutDashboard,
      actions: [],
      tone: 'cream',
    },
    chat: {
      description: 'Your AI conversation workspace.',
      icon: MessageCircle,
      actions: [],
      tone: 'sky',
    },
    projects: {
      description: 'Create and organize your development projects.',
      icon: Folder,
      actions: ['Create project', 'Import project'],
      tone: 'butter',
    },
    workspace: {
      description: 'Explore your project files and code.',
      icon: HardDrive,
      actions: ['Open folder', 'Refresh files'],
      tone: 'sky',
      mascot: 'thinking',
    },
    planner: {
      description: 'Organize your tasks, milestones and deadlines.',
      icon: CalendarDays,
      actions: ['Add task', 'View calendar'],
      tone: 'mint',
    },
    code: {
      description: 'Your personal collection of reusable code.',
      icon: Code2,
      actions: ['New snippet', 'Browse snippets'],
      tone: 'lilac',
      mascot: 'coding',
    },
    tools: {
      description: 'Your development tools and integrations.',
      icon: Wrench,
      actions: ['Debug code', 'Explore tools'],
      tone: 'peach',
      mascot: 'coding',
    },
    notes: {
      description: 'Keep your ideas and important notes organized.',
      icon: FileText,
      actions: ['New note', 'Browse notes'],
      tone: 'butter',
    },
    knowledge: {
      description: 'Build a knowledge base for your projects.',
      icon: BookOpen,
      actions: ['Add knowledge', 'Explore knowledge'],
      tone: 'pink',
    },
    templates: {
      description: 'Reusable development and project templates.',
      icon: LayoutTemplate,
      actions: ['Browse templates', 'Create template'],
      tone: 'mint',
    },
    settings: {
      description: 'Configure your Pompom AI workspace.',
      icon: Settings,
      actions: ['General', 'AI providers', 'Permissions'],
      tone: 'lilac',
      mascot: 'idle',
    },
  }

  const info = pageInfo[page]
  const Icon = info.icon
  const pageMascot = info.mascot ?? mascotState

  return (
    <section className="generic-page">
      <div className={`generic-page-heading bento-card tone-${info.tone}`}>
        <div>
          <span className="eyebrow-pill">
            <Sparkles size={12} /> POMPOM WORKSPACE
          </span>
          <h1>{PAGE_TITLES[page]}</h1>
          <p>{info.description}</p>
        </div>
        <span className="generic-page-icon">
          <Icon size={26} />
        </span>
      </div>

      <div className="retro-window generic-window">
        <WindowBar
          title={`${page}.pompom — local shell`}
          badge="READY"
          tone={info.tone}
          icon={Terminal}
        />
        <div className="generic-page-content">
          <Mascot state={pageMascot} size="lg" className="generic-mascot" />

          <div className="generic-placeholder">
            <div className="generic-placeholder-icon">
              <Icon size={24} />
            </div>

            <h2>{PAGE_TITLES[page]} is ready for development</h2>
            <p>
              This section will contain the complete{' '}
              {PAGE_TITLES[page].toLowerCase()} experience. Its dedicated
              functionality will be implemented next.
            </p>

            <div className="generic-actions">
              {info.actions.map((action) => (
                <button
                  type="button"
                  className="secondary-button"
                  key={action}
                  onClick={() =>
                    showToast(`${action} functionality will be implemented next.`)
                  }
                >
                  <Plus size={15} />
                  {action}
                </button>
              ))}
            </div>

            {page === 'workspace' && (
              <button
                type="button"
                className="primary-button"
                onClick={() => showToast('Workspace API is not connected yet.')}
              >
                <FolderOpen size={16} />
                Connect workspace
              </button>
            )}

            {page === 'settings' && (
              <div className="provider-status-grid">
                <div className="provider-status-card">
                  <span className="pill-badge badge-mint">FREE_ONLY</span>
                  <strong>{serverStatus ? `${serverStatus.configuredProviders.length} free APIs connected` : 'Backend offline'}</strong>
                  <span className="mono">
                    {serverStatus?.configuredProviders.length
                      ? serverStatus.configuredProviders.join(' · ')
                      : 'OPENROUTER · GEMINI · GROQ · CLOUDFLARE · TAVILY · EXA · FIRECRAWL · GITHUB'}
                  </span>
                </div>
                <div className="provider-status-card">
                  <span className="pill-badge badge-butter">SECURITY</span>
                  <strong>Keys never reach the browser</strong>
                  <span>Configure env vars locally (.env) or in Vercel Project Settings. Supabase publishable key is browser-safe; secret key stays server-side.</span>
                </div>
                <div className="provider-status-card">
                  <span className="pill-badge badge-lilac">ACCOUNT</span>
                  <strong>{authUser ? `Signed in as ${authUser.email || 'user'}` : 'Guest mode'}</strong>
                  <span>
                    {authUser
                      ? 'Your chats are saved to Supabase automatically.'
                      : 'Log in with Supabase to save and sync your chats across devices.'}
                  </span>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={onOpenAuth}
                  >
                    {authUser ? <LogOut size={15} /> : <LogIn size={15} />}
                    {authUser ? 'Manage account' : 'Log in / Sign up'}
                  </button>
                </div>
                <div className="provider-status-card">
                  <span className="pill-badge badge-pink">MOBILE APP</span>
                  <strong>{standalone ? 'Installed as an app' : 'Free installable app'}</strong>
                  <span>
                    Android: Chrome menu → Install app. iPhone: Safari Share → Add to Home Screen.
                  </span>
                  {canInstall && !standalone && (
                    <button type="button" className="secondary-button" onClick={onInstall}>
                      <Smartphone size={15} /> Install pompom.ai
                    </button>
                  )}
                  {!canInstall && !standalone && (
                    <span className="mono"><Download size={12} /> Works offline after first load</span>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              className="text-button"
              onClick={() => navigate('chat')}
            >
              Ask Pompom about this section <ArrowDown size={14} />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
