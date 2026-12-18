import { Component, type ErrorInfo, lazy, type ReactNode, Suspense, useEffect } from 'react'
import { soundEngine } from './audio/soundEngine'
import { AudienceModal } from './components/AudienceModal'
import { BattleModal } from './components/BattleModal'
import { CourtWindow } from './components/CourtWindow'
import { EmperorWindow } from './components/EmperorWindow'
import { MemorialDesk } from './components/MemorialDesk'
import { MilitaryWindow } from './components/MilitaryWindow'
import { OnboardingTour } from './components/OnboardingTour'
import { ChronicleModal, QuarterModal } from './components/QuarterModal'
import { ReformsWindow } from './components/ReformsWindow'
import { StrategyMapCanvas } from './components/StrategyMapCanvas'
import { SystemDock } from './components/SystemDock'
import { TitleScreen } from './components/TitleScreen'
import { TopBar } from './components/TopBar'
import { useGameStore } from './store/gameStore'
import { useWindowStore } from './store/windowStore'

const AISettingsModal = lazy(() =>
  import('./components/AISettingsModal').then((m) => ({ default: m.AISettingsModal })),
)
const CodexModal = lazy(() =>
  import('./components/CodexModal').then((m) => ({ default: m.CodexModal })),
)
const EndingScroll = lazy(() =>
  import('./components/EndingScroll').then((m) => ({ default: m.EndingScroll })),
)
const SaveManagerModal = lazy(() =>
  import('./components/SaveManagerModal').then((m) => ({ default: m.SaveManagerModal })),
)
const ScrollExportModal = lazy(() =>
  import('./components/ScrollExportModal').then((m) => ({ default: m.ScrollExportModal })),
)

interface ModalBoundaryState {
  hasError: boolean
}

class ModalErrorBoundary extends Component<{ children: ReactNode }, ModalBoundaryState> {
  state: ModalBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ModalBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(_err: Error, _info: ErrorInfo) {
    // Gracefully contain chunk or modal errors instead of blanking the whole viewport
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="modal-backdrop" role="alertdialog" aria-label="窗口加载异常">
          <div className="modal-window" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h2 className="modal-title">内阁卷宗加载异常</h2>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                网络波动或资源分包未能及时拉取，已保护当前朝局进度未丢失。请点击重试或刷新页面。
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-sm btn-gold"
                onClick={() => this.setState({ hasError: false })}
              >
                重试加载
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export function App() {
  const screen = useGameStore((s) => s.screen)
  const season = useGameStore((s) => s.game.season)
  const climateSeverity = useGameStore((s) => s.game.climateSeverity)
  const hasEnding = useGameStore((s) => Boolean(s.game.ending))
  const hasActiveAudience = useGameStore((s) => Boolean(s.activeAudience))
  const showBattle = useGameStore((s) =>
    !s.showQuarterModal && Boolean(s.game.activeBattle && (!s.game.ending || s.game.activeBattle.resolved)),
  )
  const showSaveManager = useGameStore((s) => s.showSaveManager)
  const showAISettings = useGameStore((s) => s.showAISettings)
  const showCodex = useGameStore((s) => s.showCodex)
  const showScrollExport = useGameStore((s) => s.showScrollExport)
  const toasts = useGameStore((s) => s.toasts)
  const dismissToast = useGameStore((s) => s.dismissToast)

  // Clamp floating HUD windows cleanly whenever the browser viewport resizes
  useEffect(() => {
    const onResize = () => {
      useWindowStore.getState().clampAllToViewport()
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Sync subtle Little Ice Age ambient wind soundscape with current season & severity
  useEffect(() => {
    const severity = season === 'winter' ? Math.max(3, climateSeverity) : climateSeverity
    soundEngine.syncAmbient(screen === 'playing' && !hasEnding, severity)
  }, [screen, season, climateSeverity, hasEnding])

  return (
    <>
      {screen === 'title' ? (
        <TitleScreen />
      ) : (
        <div className="game-viewport">
          {/* Full-Viewport Live Ming Strategy Map Layer */}
          <StrategyMapCanvas />

          {/* Sculpted Top Empire Telemetry HUD */}
          <TopBar />

          {/* Left System Dock + Bottom Gazette Ticker + Bottom-Right End-Turn Medallion */}
          <SystemDock />

          {/* Draggable Multi-System Floating Steam Game Windows */}
          <div className="windows-layer" aria-label="大明多系统政务浮窗">
            <MemorialDesk />
            <MilitaryWindow />
            <CourtWindow />
            <ReformsWindow />
            <EmperorWindow />
          </div>

          {/* Cinematic & Narrative Modals */}
          {hasActiveAudience && <AudienceModal />}
          {showBattle && <BattleModal />}
          <QuarterModal />
          <ChronicleModal />
          <ModalErrorBoundary>
            <Suspense fallback={null}>
              {hasEnding && !showBattle && <EndingScroll />}
            </Suspense>
          </ModalErrorBoundary>
          <OnboardingTour />
        </div>
      )}

      <ModalErrorBoundary>
        <Suspense fallback={null}>
          {showSaveManager && <SaveManagerModal />}
          {showAISettings && <AISettingsModal />}
          {showCodex && <CodexModal />}
          {showScrollExport && <ScrollExportModal />}
        </Suspense>
      </ModalErrorBoundary>

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`toast-item ${t.tone}`}
              role="status"
              onClick={() => dismissToast(t.id)}
              style={{ cursor: 'pointer' }}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default App
