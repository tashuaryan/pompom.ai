import { useMemo, useState } from 'react'
import { Check, Copy, FileCode2, Terminal, Wallet } from 'lucide-react'
import type { MascotState } from '../config/mascots'
import { PillTabs } from './WindowChrome'

export type PreviewTab = 'code' | 'output' | 'log'

const CODE_SNIPPET = `// pompom.ai — live multi-agent config
import { MASCOTS, type MascotState } from './config/mascots'

export const AGENTS = [
  { name: 'Planner',   tone: 'butter', status: 'ready' },
  { name: 'Coder',     tone: 'sky',    status: 'ready' },
  { name: 'Debugger',  tone: 'peach',  status: 'ready' },
  { name: 'Reviewer',  tone: 'lilac',  status: 'ready' },
] as const

export function mascotFor(state: MascotState) {
  const asset = MASCOTS[state]
  return {
    src: asset.src,
    status: asset.statusText,
    blend: asset.blend,
  }
}`

const TOKEN_REGEX =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\b(?:import|export|from|const|let|type|interface|return|function|as|if|else|true|false|null|undefined|string|number|boolean|Record|as const)\b|\b\d+\b)/g

function tokenClass(token: string): string {
  if (token.startsWith('//') || token.startsWith('/*')) return 'tok-comment'
  if (
    token.startsWith("'") ||
    token.startsWith('"') ||
    token.startsWith('`')
  ) {
    return 'tok-string'
  }
  if (/^\d+$/.test(token)) return 'tok-number'
  return 'tok-keyword'
}

function highlightLine(line: string) {
  return line.split(TOKEN_REGEX).map((part, index) =>
    part ? (
      <span key={index} className={tokenClass(part)}>
        {part}
      </span>
    ) : null,
  )
}

interface CodePreviewProps {
  tab: PreviewTab
  onTabChange: (tab: PreviewTab) => void
  mascotState: MascotState
  activeProject: string
  messageCount: number
  runLog: string[]
  isRunning: boolean
}

export function CodePreview({
  tab,
  onTabChange,
  mascotState,
  activeProject,
  messageCount,
  runLog,
  isRunning,
}: CodePreviewProps) {
  const [copied, setCopied] = useState(false)
  const lines = useMemo(() => CODE_SNIPPET.split('\n'), [])

  const logLines = useMemo(
    () => [...runLog.slice(-70), `[${new Date().toTimeString().slice(0, 8)}] system    • ${messageCount} messages · ${activeProject}`],
    [runLog, messageCount, activeProject],
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CODE_SNIPPET)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="code-preview">
      <div className="code-preview-bar">
        <PillTabs<PreviewTab>
          tabs={[
            { id: 'code', label: 'code', icon: FileCode2 },
            { id: 'output', label: 'output', icon: Wallet },
            { id: 'log', label: 'agent log', icon: Terminal },
          ]}
          active={tab}
          onChange={onTabChange}
          ariaLabel="Code preview tabs"
        />
        {tab === 'code' && (
          <button
            type="button"
            className="code-copy-button"
            onClick={handleCopy}
            aria-label={copied ? 'Copied code' : 'Copy code'}
            title={copied ? 'Copied!' : 'Copy snippet'}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        )}
      </div>

      {tab === 'code' && (
        <div className="code-surface">
          <div className="code-file-tab">
            <span className="file-dot" />
            src/config/mascots.ts
            <span className="code-file-status mono">TS · UTF-8</span>
          </div>
          <div className="code-scroll" role="region" aria-label="Code preview">
            <pre className="code-lines">
              <code>
                {lines.map((line, index) => (
                  <div className="code-line" key={index}>
                    <span className="code-line-no" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span className="code-line-text">
                      {highlightLine(line)}
                      {mascotState === 'coding' &&
                        index === lines.length - 1 && (
                          <span className="code-cursor" aria-hidden="true" />
                        )}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>
      )}

      {tab === 'output' && (
        <div className="output-surface">
          <div className="output-card output-card-butter">
            <span className="pill-badge badge-butter">ACTIVE SESSION</span>
            <strong>{activeProject}</strong>
            <span className="mono">local workspace · 4 agents online</span>
          </div>
          <div className="output-files">
            <div className="output-files-title">Recent files &amp; runs</div>
            {[
              { name: 'src/config/mascots.ts', note: 'asset config', tone: 'sky' },
              { name: 'src/App.tsx', note: 'multi-agent UI', tone: 'lilac' },
              { name: 'src/styles.css', note: 'pastel theme', tone: 'mint' },
            ].map((file) => (
              <div className="output-file-row" key={file.name}>
                <span className={`file-chip file-${file.tone}`}>
                  <FileCode2 size={14} />
                </span>
                <span className="mono output-file-name">{file.name}</span>
                <span className="output-file-note">{file.note}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'log' && (
        <div className="log-surface" role="log" aria-label="Agent activity log">
          {logLines.map((line, index) => (
            <div
              className={`log-line ${isRunning && line.includes('•') && !line.includes('handshake') ? 'log-active' : ''}`}
              key={`${line}-${index}`}
            >
              {line}
            </div>
          ))}
          {isRunning && (
            <div className="log-line log-cursor-line">
              <span className="code-cursor" aria-hidden="true" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
