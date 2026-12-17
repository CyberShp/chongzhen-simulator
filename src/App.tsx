import { lazy, Suspense, useEffect } from 'react'
import { soundEngine } from './audio/soundEngine'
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
const AudienceModal = lazy(() =>
  import('./components/AudienceModal').then((m) => ({ default: m.AudienceModal })),
)
const BattleModal = lazy(() =>
  import('./components/BattleModal').then((m) => ({ default: m.BattleModal })),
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

export function App() {
  const screen = useGameStore((s) => s.screen)
  const season = useGameStore((s) => s.game.season)
  const climateSeverity = useGameStore((s) => s.game.climateSeverity)
  const hasEnding = useGameStore((s) => Boolean(s.game.ending))
  const hasActiveAudience = useGameStore((s) => Boolean(s.activeAudience))
  const hasActiveBattle = useGameStore((s) => Boolean(s.game.activeBattle))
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
          <Suspense fallback={null}>
            {hasActiveAudience && <AudienceModal />}
            {hasActiveBattle && <BattleModal />}
          </Suspense>
          <QuarterModal />
          <ChronicleModal />
          <Suspense fallback={null}>
            {hasEnding && <EndingScroll />}
          </Suspense>
          <OnboardingTour />
        </div>
      )}

      <Suspense fallback={null}>
        {showSaveManager && <SaveManagerModal />}
        {showAISettings && <AISettingsModal />}
        {showCodex && <CodexModal />}
        {showScrollExport && <ScrollExportModal />}
      </Suspense>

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
