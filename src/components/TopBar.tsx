import {
  Activity,
  Archive,
  BookMarked,
  Coins,
  Cpu,
  Crown,
  Flame,
  Gauge,
  Heart,
  HelpCircle,
  Home,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Vault,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from 'lucide-react'
import { isAIConfigured } from '../ai/client'
import { useAudioStore } from '../audio/soundEngine'
import { formatImperialDate, getClimateForTurn } from '../engine/dateUtils'
import {
  buildCanalBreakdown,
  buildCorruptionBreakdown,
  buildEfficiencyBreakdown,
  buildEmperorBreakdown,
  buildFinanceBreakdown,
  buildWarfareBreakdown,
} from '../engine/telemetry'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'
import { TelemetryTooltip } from './TelemetryTooltip'

export function TopBar() {
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const setShowCodex = useGameStore((s) => s.setShowCodex)
  const setShowSaveManager = useGameStore((s) => s.setShowSaveManager)
  const setShowOnboarding = useGameStore((s) => s.setShowOnboarding)
  const returnToTitle = useGameStore((s) => s.returnToTitle)
  const openWindow = useWindowStore((s) => s.openWindow)

  const muted = useAudioStore((s) => s.muted)
  const ambientEnabled = useAudioStore((s) => s.ambientEnabled)
  const toggleMute = useAudioStore((s) => s.toggleMute)
  const toggleAmbient = useAudioStore((s) => s.toggleAmbient)

  const dateLabel = formatImperialDate(game.turn)
  const climate = getClimateForTurn(game.turn)
  const aiReady = isAIConfigured(aiConfig)
  const canalHealth = game.grainCanalHealth ?? 70
  const efficiencyPct = Math.round((game.executionEfficiency ?? 0.85) * 100)

  const financeTip = buildFinanceBreakdown(game)
  const corruptionTip = buildCorruptionBreakdown(game)
  const efficiencyTip = buildEfficiencyBreakdown(game)
  const canalTip = buildCanalBreakdown(game)
  const warfareTip = buildWarfareBreakdown(game)
  const emperorTip = buildEmperorBreakdown(game)

  const history = game.turnHistory ?? []
  const prevSnap = history.length >= 2 ? history[history.length - 2] : null
  const renderDelta = (curr: number, prev: number | undefined, goodWhenUp: boolean) => {
    if (prev === undefined) return null
    const diff = Math.round(curr) - Math.round(prev)
    if (diff === 0) return null
    const good = (diff > 0) === goodWhenUp
    return (
      <span className={`metric-delta ${good ? 'good' : 'bad'}`}>
        {diff > 0 ? '▲' : '▼'}
      </span>
    )
  }

  return (
    <header className="top-bar">
      <TelemetryTooltip breakdown={corruptionTip} align="left">
        <div className="top-brand">
          <span className="imperial-chop" aria-hidden="true">
            祯
          </span>
          <div className="top-era-badge">
            <div className="top-era-title">
              <span>{dateLabel}</span>
              <span className="top-era-turn" title="第 67 季为崇祯十七年春，分母为最晚结算季">第 {game.turn} / {game.maxTurns} 季</span>
              {game.ironman && (
                <span className="top-ironman-pill" title="铁人鉴证模式：禁止上季回档与中途读档">
                  <ShieldAlert size={11} />
                  铁人
                </span>
              )}
            </div>
            <div className="top-era-meta">
              <span>{climate.label}</span>
              <span>·</span>
              <span>三饷 {game.fiscal.sanxiangLevel} 级</span>
              <span>·</span>
              <span>漏银 {Math.round(game.fiscal.corruptionRate * 100)}%</span>
            </div>
          </div>
        </div>
      </TelemetryTooltip>

      <div className="top-metrics" aria-label="大明核心国势（悬停查看实时公式，点击开启对应系统窗口）">
        <TelemetryTooltip breakdown={financeTip} align="left">
          <button
            type="button"
            className={`metric-chip ${game.fiscal.taicang <= 25 ? 'danger' : ''}`}
            onClick={() => openWindow('reforms')}
          >
            <Coins size={14} color="#e5bc69" />
            <div>
              <div className="metric-chip-label">太仓银</div>
              <div className="metric-chip-value">
                {Math.round(game.fiscal.taicang)} 万
                {renderDelta(game.fiscal.taicang, prevSnap?.taicang, true)}
              </div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={financeTip} align="left">
          <button
            type="button"
            className={`metric-chip ${game.fiscal.neitang <= 20 ? 'danger' : ''}`}
            onClick={() => openWindow('reforms')}
          >
            <Vault size={14} color="#d4a06a" />
            <div>
              <div className="metric-chip-label">内帑</div>
              <div className="metric-chip-value">{Math.round(game.fiscal.neitang)} 万</div>
            </div>
          </button>
        </TelemetryTooltip>

        <button
          type="button"
          className={`metric-chip ${game.peopleMorale <= 30 ? 'danger' : ''}`}
          title="天下民心：点击查看【圣躬御览】与京报舆情"
          onClick={() => openWindow('emperor')}
        >
          <Heart size={14} color="#ea7d73" />
          <div>
            <div className="metric-chip-label">民心</div>
            <div className="metric-chip-value">
              {game.peopleMorale}
              {renderDelta(game.peopleMorale, prevSnap?.peopleMorale, true)}
            </div>
          </div>
        </button>

        <TelemetryTooltip breakdown={emperorTip}>
          <button
            type="button"
            className={`metric-chip ${game.emperor.prestige <= 28 ? 'danger' : ''}`}
            onClick={() => openWindow('emperor')}
          >
            <Crown size={14} color="#f0ca78" />
            <div>
              <div className="metric-chip-label">威望</div>
              <div className="metric-chip-value">
                {game.emperor.prestige}
                {renderDelta(game.emperor.prestige, prevSnap?.prestige, true)}
              </div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={emperorTip}>
          <button
            type="button"
            className={`metric-chip ${game.emperor.health <= 35 ? 'danger' : ''}`}
            onClick={() => openWindow('emperor')}
          >
            <Activity size={14} color="#6cd4a4" />
            <div>
              <div className="metric-chip-label">龙体</div>
              <div className="metric-chip-value">{game.emperor.health}</div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={warfareTip}>
          <button
            type="button"
            className={`metric-chip ${game.qingPressure >= 75 || game.rebelStrength >= 75 ? 'danger' : ''}`}
            onClick={() => openWindow('military')}
          >
            <Flame size={14} color="#ee6b5a" />
            <div>
              <div className="metric-chip-label">清 / 寇</div>
              <div className="metric-chip-value">
                {game.qingPressure}
                {renderDelta(game.qingPressure, prevSnap?.qingPressure, false)} /{' '}
                {game.rebelStrength}
                {renderDelta(game.rebelStrength, prevSnap?.rebelStrength, false)}
              </div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={canalTip}>
          <button
            id="metric-grain-canal"
            type="button"
            className={`metric-chip ${canalHealth < 45 ? 'danger' : ''}`}
            onClick={() => openWindow('military')}
          >
            <Waves size={14} color={canalHealth < 45 ? '#f06e63' : '#66d1c6'} />
            <div>
              <div className="metric-chip-label">漕运</div>
              <div className="metric-chip-value">
                {canalHealth}
                {renderDelta(canalHealth, prevSnap?.grainCanalHealth, true)}
              </div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={efficiencyTip} align="right">
          <button
            id="metric-execution-efficiency"
            type="button"
            className={`metric-chip ${efficiencyPct < 72 ? 'danger' : ''}`}
            onClick={() => openWindow('court')}
          >
            <Gauge size={14} color={efficiencyPct < 72 ? '#f06e63' : '#e0bb6f'} />
            <div>
              <div className="metric-chip-label">政令</div>
              <div className="metric-chip-value">{efficiencyPct}%</div>
            </div>
          </button>
        </TelemetryTooltip>

        <TelemetryTooltip breakdown={emperorTip} align="right">
          <div className="metric-chip metric-chip-ap">
            <Sparkles size={14} color="#f5dc93" />
            <div>
              <div className="metric-chip-label">政令点</div>
              <div className="metric-chip-value">
                {game.actionPoints}/{game.maxActionPoints}
              </div>
            </div>
          </div>
        </TelemetryTooltip>
      </div>

      <div className="top-controls">
        <button
          id="btn-open-save-manager"
          type="button"
          className="btn btn-ghost-dark"
          onClick={() => setShowSaveManager(true)}
          title="皇史宬御档库：5 槽存档、上季回档与历史节点快照"
        >
          <Archive size={14} />
          档库
        </button>

        <button
          id="btn-open-codex"
          type="button"
          className="btn btn-ghost-dark"
          onClick={() => setShowCodex(true)}
          title="大明图鉴：十重终局、三十名臣录与功过勋章"
        >
          <BookMarked size={14} />
          图鉴
        </button>

        <button
          id="btn-open-chronicle"
          type="button"
          className="btn btn-ghost-dark"
          onClick={() => setShowChronicle(true)}
        >
          <ScrollText size={14} />
          起居注
        </button>

        <button
          id="btn-open-ai-settings"
          type="button"
          className="btn btn-ghost-dark"
          onClick={() => setShowAISettings(true)}
        >
          <span className={`ai-status-dot ${aiReady ? 'active' : ''}`} />
          <Cpu size={14} />
          {aiReady ? 'AI 译官' : 'AI'}
        </button>

        <button
          id="btn-toggle-sound"
          type="button"
          className="btn btn-ghost-dark top-icon-btn"
          onClick={toggleMute}
          title={muted ? '开启明末声景音效' : '静音全部音效'}
          aria-label={muted ? '开启音效' : '静音'}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} color="#e5bc69" />}
        </button>

        {!muted && (
          <button
            id="btn-toggle-ambient"
            type="button"
            className="btn btn-ghost-dark top-icon-btn"
            onClick={toggleAmbient}
            title={ambientEnabled ? '关闭小冰河环境风声' : '开启小冰河环境风声'}
            aria-label="切换环境风声"
            style={{ opacity: ambientEnabled ? 1 : 0.45 }}
          >
            <Wind size={14} color={ambientEnabled ? '#7ad5c8' : undefined} />
          </button>
        )}

        <button
          id="btn-open-onboarding"
          type="button"
          className="btn btn-ghost-dark top-icon-btn"
          onClick={() => setShowOnboarding(true)}
          title="查看御政指引"
          aria-label="打开新手引导"
        >
          <HelpCircle size={14} />
        </button>

        <button
          id="btn-return-title"
          type="button"
          className="btn btn-ghost-dark top-icon-btn"
          onClick={returnToTitle}
          title="返回封面（当前进度已自动保存）"
          aria-label="返回封面"
        >
          <Home size={14} />
        </button>
      </div>
    </header>
  )
}
