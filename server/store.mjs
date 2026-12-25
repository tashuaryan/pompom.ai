import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './config.mjs'
import { createId } from './ids.mjs'

const FILE = path.join(DATA_DIR, 'sessions.json')
let sessions = new Map()

export function loadSessions() {
  try {
    if (!fs.existsSync(FILE)) return
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    if (Array.isArray(parsed)) {
      sessions = new Map(parsed.map((s) => [s.id, s]))
    }
  } catch {
    // Ignore corrupt or unavailable storage on read-only filesystems.
  }
}

function saveSessions() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify([...sessions.values()].slice(-30)))
  } catch {
    // Vercel serverless filesystem is read-only — in-memory sessions only.
  }
}

export function listSessions() {
  loadSessions()
  return [...sessions.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((s) => ({
      id: s.id,
      title: s.title,
      messageCount: s.messages.length,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }))
}

export function getSession(id) {
  loadSessions()
  return sessions.get(id) || null
}

export function createSession(title = 'New Pompom session') {
  loadSessions()
  const now = new Date().toISOString()
  const session = { id: createId(), title, messages: [], createdAt: now, updatedAt: now }
  sessions.set(session.id, session)
  saveSessions()
  return session
}

export function appendMessages(id, entries) {
  loadSessions()
  let session = sessions.get(id)
  if (!session) session = createSession()
  const now = new Date().toISOString()
  for (const entry of entries) {
    session.messages.push({ ...entry, timestamp: now })
  }
  session.updatedAt = now
  if (session.messages.length && session.title === 'New Pompom session') {
    session.title = String(session.messages[0].content || 'New session').slice(0, 46)
  }
  sessions.set(session.id, session)
  saveSessions()
  return session
}

loadSessions()
