import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { getMascot, type MascotState } from '../config/mascots'

export type MascotSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

interface MascotProps {
  state?: MascotState
  size?: MascotSize
  className?: string
  animated?: boolean
  showSparkles?: boolean
  rounded?: 'card' | 'circle' | 'bare'
  title?: string
}

export function Mascot({
  state = 'idle',
  size = 'md',
  className = '',
  animated = true,
  showSparkles = true,
  rounded = 'card',
  title,
}: MascotProps) {
  const asset = getMascot(state)
  const sources = [asset.src, ...asset.fallbacks]
  const [sourceIndex, setSourceIndex] = useState(0)

  useEffect(() => {
    setSourceIndex(0)
  }, [state])

  const handleError = () => {
    setSourceIndex((current) =>
      current < sources.length - 1 ? current + 1 : current,
    )
  }

  return (
    <div
      className={[
        'mascot-frame',
        `mascot-${state}`,
        `mascot-size-${size}`,
        `mascot-${rounded}`,
        animated ? 'mascot-animated' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ background: asset.frameBackground }}
      data-state={state}
      title={title ?? asset.label}
    >
      <img
        key={sources[sourceIndex]}
        src={sources[sourceIndex]}
        alt={asset.alt}
        className={`mascot-image ${asset.blend === 'multiply' ? 'mascot-blend' : ''}`}
        onError={handleError}
        draggable={false}
      />

      {showSparkles && state !== 'idle' && (
        <span className="mascot-sparkle mascot-sparkle-one" aria-hidden="true">
          <Sparkles size={Math.max(11, Math.round(size === 'xs' ? 11 : 15))} />
        </span>
      )}
      {showSparkles && state === 'coding' && (
        <span className="mascot-sparkle mascot-sparkle-two" aria-hidden="true">
          <Sparkles size={11} />
        </span>
      )}
      {state === 'thinking' && (
        <span className="mascot-loading-ring" aria-hidden="true" />
      )}
    </div>
  )
}
