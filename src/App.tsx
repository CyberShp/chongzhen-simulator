import { AISettingsModal } from './components/AISettingsModal'
import { AudienceModal } from './components/AudienceModal'
import { CodexModal } from './components/CodexModal'
import { CourtPanel } from './components/CourtPanel'
import { EmpireMap } from './components/EmpireMap'
import { EndingScroll } from './components/EndingScroll'
import { MemorialDesk } from './components/MemorialDesk'
import { ChronicleModal, QuarterModal } from './components/QuarterModal'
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
        <div className="game-shell">
          <TopBar />
          <div className="desk-layout">
            <EmpireMap />
            <MemorialDesk />
            <CourtPanel />
          </div>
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
