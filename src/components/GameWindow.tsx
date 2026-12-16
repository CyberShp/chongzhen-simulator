import { GripHorizontal, X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useWindowStore, type WindowId } from '../store/windowStore'

interface GameWindowProps {
  id: WindowId
  title: string
  subtitle?: string
  icon?: ReactNode
  badge?: ReactNode
  maxHeight?: string
  children: ReactNode
}

export function GameWindow({
  id,
  title,
  subtitle,
  icon,
  badge,
  maxHeight = 'calc(100vh - 208px)',
  children,
}: GameWindowProps) {
  const win = useWindowStore((s) => s.windows[id])
  const focusWindow = useWindowStore((s) => s.focusWindow)
  const closeWindow = useWindowStore((s) => s.closeWindow)
  const moveWindow = useWindowStore((s) => s.moveWindow)

  const dragOffset = useRef<{ dx: number; dy: number } | null>(null)

  if (!win.open) return null

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    focusWindow(id)
    dragOffset.current = {
      dx: e.clientX - win.x,
      dy: e.clientY - win.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOffset.current) return
    moveWindow(id, e.clientX - dragOffset.current.dx, e.clientY - dragOffset.current.dy)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOffset.current) return
    dragOffset.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore if capture already released
    }
  }

  return (
    <section
      id={`game-window-${id}`}
      className="game-window"
      role="region"
      aria-label={title}
      style={{
        left: `${win.x}px`,
        top: `${win.y}px`,
        width: `min(${win.width}px, calc(100vw - 96px))`,
        zIndex: win.zIndex,
      }}
      onPointerDown={() => focusWindow(id)}
    >
      {/* Decorative Ming carved bronze corner brackets */}
      <span className="gw-corner gw-tl" aria-hidden="true" />
      <span className="gw-corner gw-tr" aria-hidden="true" />
      <span className="gw-corner gw-bl" aria-hidden="true" />
      <span className="gw-corner gw-br" aria-hidden="true" />

      {/* Draggable Sculpted Titlebar */}
      <header
        className="game-window-header"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <div className="game-window-title-group">
          {icon && <span className="game-window-icon">{icon}</span>}
          <div>
            <div className="game-window-title">{title}</div>
            {subtitle && <div className="game-window-subtitle">{subtitle}</div>}
          </div>
        </div>

        <div className="game-window-controls">
          {badge}
          <span className="gw-drag-hint" title="按住标题栏可拖拽窗口">
            <GripHorizontal size={14} />
          </span>
          <button
            id={`btn-close-window-${id}`}
            type="button"
            className="gw-close-btn"
            aria-label={`关闭${title}窗口`}
            onClick={() => closeWindow(id)}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="game-window-body" style={{ maxHeight }}>
        {children}
      </div>
    </section>
  )
}
