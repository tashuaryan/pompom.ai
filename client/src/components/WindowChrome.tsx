import type { ReactNode } from 'react'
import { type LucideIcon } from 'lucide-react'

export type PastelTone =
  | 'butter'
  | 'sky'
  | 'lilac'
  | 'peach'
  | 'pink'
  | 'mint'
  | 'cream'

interface WindowBarProps {
  title: string
  badge?: string
  tone?: PastelTone
  icon?: LucideIcon
  right?: ReactNode
}

export function WindowBar({
  title,
  badge,
  tone = 'cream',
  icon: Icon,
  right,
}: WindowBarProps) {
  return (
    <div className={`window-bar window-bar-${tone}`}>
      <div className="window-controls" aria-hidden="true">
        <span className="window-control window-min" />
        <span className="window-control window-max" />
        <span className="window-control window-close" />
      </div>

      <div className="window-title">
        {Icon && <Icon size={14} strokeWidth={2} />}
        <span>{title}</span>
        {badge && <span className={`pill-badge badge-${tone}`}>{badge}</span>}
      </div>

      <div className="window-bar-right">{right}</div>
    </div>
  )
}

interface SoftProgressProps {
  value: number
  tone?: PastelTone
  label?: string
  showValue?: boolean
}

export function SoftProgress({
  value,
  tone = 'mint',
  label,
  showValue = false,
}: SoftProgressProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)))

  return (
    <div className="progress-block">
      {(label || showValue) && (
        <div className="progress-label">
          {label && <span>{label}</span>}
          {showValue && <span className="mono">{clamped}%</span>}
        </div>
      )}
      <div
        className={`soft-progress progress-${tone}`}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'Task progress'}
      >
        <div
          className="soft-progress-fill"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  )
}

interface PillTabsProps<T extends string> {
  tabs: { id: T; label: string; icon?: LucideIcon }[]
  active: T
  onChange: (id: T) => void
  className?: string
  ariaLabel?: string
}

export function PillTabs<T extends string>({
  tabs,
  active,
  onChange,
  className = '',
  ariaLabel = 'View tabs',
}: PillTabsProps<T>) {
  return (
    <div
      className={`pill-tabs ${className}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={`pill-tab ${active === tab.id ? 'active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {Icon && <Icon size={13} strokeWidth={2.2} />}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
