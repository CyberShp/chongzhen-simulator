import { AISettingsModal } from './components/AISettingsModal'
import { AudienceModal } from './components/AudienceModal'
import { CodexModal } from './components/CodexModal'
import { CourtWindow } from './components/CourtWindow'
import { EmperorWindow } from './components/EmperorWindow'
import { EndingScroll } from './components/EndingScroll'
import { MemorialDesk } from './components/MemorialDesk'
import { MilitaryWindow } from './components/MilitaryWindow'
import { ChronicleModal, QuarterModal } from './components/QuarterModal'
import { ReformsWindow } from './components/ReformsWindow'
import { StrategyMapCanvas } from './components/StrategyMapCanvas'
import { SystemDock } from './components/SystemDock'
import { TitleScreen } from './components/TitleScreen'
import { TopBar } from './components/TopBar'
import { useGameStore } from './store/gameStore'

export function App() {
  const screen = useGameStore((s) => s.screen)
  const toasts = useGameStore((s) => s.toasts)
  const dismissToast = useGameStore((s) => s.dismissToast)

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
          <AudienceModal />
          <QuarterModal />
          <ChronicleModal />
          <EndingScroll />
        </div>
      )}

      <AISettingsModal />
      <CodexModal />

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
