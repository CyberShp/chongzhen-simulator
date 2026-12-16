import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TelemetryBreakdown } from '../engine/telemetry'

interface TelemetryTooltipProps {
  breakdown: TelemetryBreakdown
  align?: 'left' | 'center' | 'right'
  children: ReactNode
}

export function TelemetryTooltip({
  breakdown,
  align = 'center',
  children,
}: TelemetryTooltipProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  const openTooltip = () => {
    const el = hostRef.current
    if (!el || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const cardWidth = 310
    const vw = window.innerWidth
    let rawLeft =
      align === 'left'
        ? rect.left
        : align === 'right'
          ? rect.right - cardWidth
          : rect.left + rect.width / 2 - cardWidth / 2
    rawLeft = Math.max(10, Math.min(vw - cardWidth - 10, rawLeft))
    setPos({ left: Math.round(rawLeft), top: Math.round(rect.bottom + 8) })
  }

  const closeTooltip = () => setPos(null)

  return (
    <div
      ref={hostRef}
      className="telemetry-tooltip-host"
      onMouseEnter={openTooltip}
      onMouseLeave={closeTooltip}
      onFocus={openTooltip}
      onBlur={closeTooltip}
    >
      {children}
      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="telemetry-tooltip-card"
            role="tooltip"
            aria-label={breakdown.title}
            style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
          >
            <div className="tt-header">
              <div className="tt-title">{breakdown.title}</div>
              <div className="tt-headline">{breakdown.headline}</div>
            </div>

            <div className="tt-lines">
              {breakdown.lines.map((line, idx) => (
                <div key={idx} className="tt-line">
                  <span className="tt-line-label">{line.label}</span>
                  <strong className={`tt-line-val tone-${line.tone}`}>{line.value}</strong>
                </div>
              ))}
            </div>

            <div className="tt-tip">{breakdown.tip}</div>
          </div>,
          document.body,
        )}
    </div>
  )
}
