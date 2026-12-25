import fs from 'node:fs'
import path from 'node:path'
import { DAILY_CAPS, DATA_DIR } from './config.mjs'

const FILE = path.join(DATA_DIR, 'usage.json')
const usage = new Map()
const cooldowns = new Map()

function today() {
  return new Date().toISOString().slice(0, 10)
}

export function loadUsage() {
  try {
    if (!fs.existsSync(FILE)) return
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    if (parsed.date === today() && parsed.counts) {
      for (const [id, count] of Object.entries(parsed.counts)) {
        usage.set(id, Number(count) || 0)
      }
    }
  } catch {
    // Ephemeral or unreadable usage file is harmless.
  }
}

function saveUsage() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(
      FILE,
      JSON.stringify({ date: today(), counts: Object.fromEntries(usage) }),
    )
  } catch {
    // Serverless read-only filesystem — keep in-memory counts.
  }
}

export function getCount(id) {
  if (usage.get('__date') !== today()) {
    usage.clear()
    usage.set('__date', today())
    loadUsage()
  }
  return usage.get(id) || 0
}

export function hasQuota(id) {
  return getCount(id) < (DAILY_CAPS[id] ?? 200)
}

export function recordUsage(id) {
  usage.set('__date', today())
  usage.set(id, getCount(id) + 1)
  saveUsage()
}

export function getUsageReport(cfg) {
  return Object.fromEntries(
    Object.keys(cfg).map((id) => [
      id,
      {
        used: getCount(id),
        cap: DAILY_CAPS[id] ?? 200,
        cooledDownUntil: cooldowns.get(id) ?? null,
      },
    ]),
  )
}

export function coolDown(id, seconds = 45) {
  cooldowns.set(id, Date.now() + seconds * 1000)
}

export function isCooledDown(id) {
  const until = cooldowns.get(id)
  if (!until) return false
  if (Date.now() >= until) {
    cooldowns.delete(id)
    return false
  }
  return true
}

loadUsage()
