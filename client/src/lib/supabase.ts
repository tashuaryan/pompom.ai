/**
 * Minimal Supabase Auth + Data client (HTTP only, no SDK dependency).
 * Uses the *publishable* key on the browser; the secret key stays server-side.
 * Everything degrades gracefully to guest mode when Supabase env vars are unset.
 */

export interface AuthUser {
  id: string
  email: string
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export interface SavedChat {
  id: string
  title: string
  messages: Array<{
    id: string
    role: 'user' | 'assistant'
    agent?: string
    content: string
    timestamp: string
    provider?: string
    model?: string
    task?: string
  }>
  updatedAt: string
}

const URL_BASE = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
const STORAGE_KEY = 'pompom.sb.session'

export const isSupabaseConfigured = Boolean(URL_BASE && PUBLISHABLE_KEY)

function headers(token?: string, extra: Record<string, string> = {}) {
  return {
    apikey: PUBLISHABLE_KEY,
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

function readStored(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthUser
    return parsed.accessToken && parsed.refreshToken ? parsed : null
  } catch {
    return null
  }
}

function store(user: AuthUser | null) {
  try {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore storage failures */
  }
}

async function toAuthUser(data: {
  access_token: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  user?: { id: string; email?: string }
}): Promise<AuthUser | null> {
  if (!data.access_token) return null
  let profile: { id?: string; email?: string } | undefined = data.user
  if (!profile?.id) {
    const res = await fetch(`${URL_BASE}/auth/v1/user`, {
      headers: headers(data.access_token),
    })
    if (!res.ok) return null
    profile = await res.json()
  }
  if (!profile?.id) return null
  const user: AuthUser = {
    id: profile.id,
    email: profile.email || '',
    accessToken: data.access_token,
    refreshToken: data.refresh_token || readStored()?.refreshToken || '',
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  }
  store(user)
  return user
}

/** Reads `#access_token=...&refresh_token=...` from a magic-link redirect. */
export async function consumeAuthHash(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured || !window.location.hash.includes('access_token=')) return null
  const params = new URLSearchParams(window.location.hash.slice(1))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  if (!accessToken) return null
  history.replaceState(null, '', window.location.pathname + window.location.search)
  return toAuthUser({
    access_token: accessToken,
    refresh_token: refreshToken || undefined,
    expires_in: Number(params.get('expires_in') || 3600),
  })
}

export async function getAuthUser(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured) return null
  let user = readStored()
  if (!user) return null

  if (user.expiresAt - 60_000 < Date.now() && user.refreshToken) {
    const res = await fetch(
      `${URL_BASE}/auth/v1/token?grant_type=refresh_token`,
      {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ refresh_token: user.refreshToken }),
      },
    )
    if (!res.ok) {
      store(null)
      return null
    }
    const data = await res.json()
    user = await toAuthUser({ ...data, refresh_token: data.refresh_token || user.refreshToken })
    return user
  }

  const check = await fetch(`${URL_BASE}/auth/v1/user`, {
    headers: headers(user.accessToken),
  })
  if (!check.ok) {
    store(null)
    return null
  }
  return user
}

export async function signIn(email: string, password: string): Promise<AuthUser> {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || 'Sign in failed')
  const user = await toAuthUser(data)
  if (!user) throw new Error('Sign in did not return a session')
  return user
}

export async function signUp(email: string, password: string): Promise<AuthUser | null> {
  const res = await fetch(`${URL_BASE}/auth/v1/signup`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || 'Sign up failed')
  if (!data.access_token) return null // email confirmation required
  return toAuthUser(data)
}

export async function sendMagicLink(email: string): Promise<void> {
  const res = await fetch(`${URL_BASE}/auth/v1/otp`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      email,
      create_user: true,
      email_redirect_to: window.location.origin,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || 'Could not send magic link')
}

export async function signOut(): Promise<void> {
  const user = readStored()
  if (user) {
    await fetch(`${URL_BASE}/auth/v1/logout`, {
      method: 'POST',
      headers: headers(user.accessToken),
    }).catch(() => {})
  }
  store(null)
}

export async function saveChatSession(user: AuthUser, chat: SavedChat): Promise<void> {
  if (!isSupabaseConfigured) return
  const res = await fetch(`${URL_BASE}/rest/v1/chat_sessions`, {
    method: 'POST',
    headers: headers(user.accessToken, { Prefer: 'resolution=merge-duplicates' }),
    body: JSON.stringify({
      id: chat.id,
      user_id: user.id,
      title: chat.title,
      messages: chat.messages,
      updated_at: new Date().toISOString(),
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Could not save chat: ${text.slice(0, 140)}`)
  }
}

export async function loadChatSessions(user: AuthUser): Promise<SavedChat[]> {
  if (!isSupabaseConfigured) return []
  const res = await fetch(
    `${URL_BASE}/rest/v1/chat_sessions?select=id,title,messages,updated_at&order=updated_at.desc&limit=30`,
    { headers: headers(user.accessToken) },
  )
  if (!res.ok) return []
  const rows = await res.json()
  return (rows || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    title: String(r.title || 'Chat'),
    messages: Array.isArray(r.messages) ? (r.messages as SavedChat['messages']) : [],
    updatedAt: String(r.updated_at || ''),
  }))
}

export async function deleteChatSession(user: AuthUser, id: string): Promise<void> {
  if (!isSupabaseConfigured) return
  await fetch(`${URL_BASE}/rest/v1/chat_sessions?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(user.accessToken),
  }).catch(() => {})
}
