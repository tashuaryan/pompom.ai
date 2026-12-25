import { spawn } from 'node:child_process'

const children = [
  spawn('npm', ['--prefix', 'client', 'run', 'dev'], {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  }),
  spawn(process.execPath, ['server/index.mjs'], {
    stdio: 'inherit',
    env: process.env,
  }),
]

let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM')
  }
  process.exit(code)
}

for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 0)
  })
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
