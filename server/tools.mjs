import fs from 'node:fs'
import path from 'node:path'
import { CLIENT_DIST, ENABLE_WRITES, IS_VERCEL } from './config.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const ALLOWED_ROOTS = [path.join(ROOT, 'client', 'src'), path.join(ROOT, 'client', 'public')]
const MAX_BYTES = 120_000

function resolveSafe(relPath) {
  const normalized = path.normalize(String(relPath || '')).replace(/^([/\\])+/, '')
  if (!normalized || normalized.includes('..')) return null
  const full = path.resolve(ROOT, normalized)
  const allowed = ALLOWED_ROOTS.some((base) => full === base || full.startsWith(base + path.sep))
  return allowed ? full : null
}

export function listWorkspaceFiles() {
  if (IS_VERCEL && !fs.existsSync(path.join(ROOT, 'client', 'src'))) {
    return [
      { path: 'client/src/App.tsx', bytes: 0 },
      { path: 'client/src/styles.css', bytes: 0 },
      { path: 'client/src/config/mascots.ts', bytes: 0 },
    ]
  }
  const files = []
  for (const base of ALLOWED_ROOTS) {
    if (!fs.existsSync(base)) continue
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
        const full = path.join(dir, entry.name)
        const rel = path.relative(ROOT, full).replace(/\\/g, '/')
        if (entry.isDirectory()) walk(full)
        else if (files.length < 80) files.push({ path: rel, bytes: fs.statSync(full).size })
      }
    }
    walk(base)
  }
  return files
}

export function readWorkspaceFile(relPath) {
  const full = resolveSafe(relPath)
  if (!full) return { error: 'Path outside allowed workspace' }
  try {
    const stat = fs.statSync(full)
    if (stat.size > MAX_BYTES) return { error: 'File too large to read' }
    return { path: relPath, content: fs.readFileSync(full, 'utf8') }
  } catch (error) {
    return { error: error.code === 'ENOENT' ? 'File not found' : 'Unable to read file' }
  }
}

export function proposeOrWriteFile(relPath, content, { approved = false } = {}) {
  const full = resolveSafe(relPath)
  if (!full) return { error: 'Path outside allowed workspace', applied: false }
  if (String(content).length > MAX_BYTES) return { error: 'Content too large', applied: false }
  if (!ENABLE_WRITES || IS_VERCEL || !approved) {
    return {
      applied: false,
      approved: false,
      path: relPath,
      proposal: String(content).slice(0, MAX_BYTES),
      note: ENABLE_WRITES
        ? 'Approval required before writing.'
        : 'Write disabled (deployed or POMPOM_ENABLE_WRITES=false). Returned as proposal only.',
    }
  }
  try {
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, String(content))
    return { applied: true, approved: true, path: relPath }
  } catch (error) {
    return { applied: false, error: error.message }
  }
}

export function staticFile(pathname) {
  const rel = path.normalize(pathname).replace(/^([/\\])+/, '')
  const full = path.resolve(CLIENT_DIST, rel || 'index.html')
  if (!full.startsWith(CLIENT_DIST + path.sep) && full !== CLIENT_DIST) return null
  let target = full
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html')
  }
  if (!fs.existsSync(target)) {
    // SPA fallback for client-side navigation
    const index = path.join(CLIENT_DIST, 'index.html')
    return fs.existsSync(index) ? index : null
  }
  return target
}
