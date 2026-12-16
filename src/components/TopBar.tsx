import {
  Activity,
  BookMarked,
  Coins,
  Cpu,
  Crown,
  Flame,
  Gauge,
  Heart,
  Home,
  ScrollText,
  Sparkles,
  Vault,
  Waves,
} from 'lucide-react'
import { isAIConfigured } from '../ai/client'
import { formatImperialDate, getClimateForTurn } from '../engine/dateUtils'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'

export function TopBar() {
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const setShowCodex = useGameStore((s) => s.setShowCodex)
  const returnToTitle = useGameStore((s) => s.returnToTitle)
  const openWindow = useWindowStore((s) => s.openWindow)

  const dateLabel = formatImperialDate(game.turn)
  const climate = getClimateForTurn(game.turn)
  const aiReady = isAIConfigured(aiConfig)
  const canalHealth = game.grainCanalHealth ?? 70
  const efficiencyPct = Math.round((game.executionEfficiency ?? 0.85) * 100)

  return (
    <header className="top-bar">
      <div className="top-brand">
        <span className="imperial-chop" aria-hidden="true">
          祯
        </span>
        <div className="top-era-badge">
          <div className="top-era-title">
            <span>{dateLabel}</span>
            <span className="top-era-turn">第 {game.turn} / 67 季</span>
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

      <div className="top-metrics" aria-label="大明核心国势（点击快速开启对应系统窗口）">
        <button
          type="button"
          className={`metric-chip ${game.fiscal.taicang <= 25 ? 'danger' : ''}`}
          title="太仓公库（万两）：点击打开【户部变法】窗口"
          onClick={() => openWindow('reforms')}
        >
          <Coins size={14} color="#e5bc69" />
          <div>
            <div className="metric-chip-label">太仓银</div>
            <div className="metric-chip-value">{Math.round(game.fiscal.taicang)} 万</div>
          </div>
        </button>

        <button
          type="button"
          className={`metric-chip ${game.fiscal.neitang <= 20 ? 'danger' : ''}`}
          title="皇帝私库内帑（万两）：点击打开【户部变法】窗口"
          onClick={() => openWindow('reforms')}
        >
          <Vault size={14} color="#d4a06a" />
          <div>
            <div className="metric-chip-label">内帑</div>
            <div className="metric-chip-value">{Math.round(game.fiscal.neitang)} 万</div>
          </div>
        </button>

        <button
          type="button"
          className={`metric-chip ${game.peopleMorale <= 30 ? 'danger' : ''}`}
          title="天下民心：点击查看【圣躬御览】与京报舆情"
          onClick={() => openWindow('emperor')}
        >
          <Heart size={14} color="#ea7d73" />
          <div>
            <div className="metric-chip-label">民心</div>
            <div className="metric-chip-value">{game.peopleMorale}</div>
          </div>
        </button>

        <button
          type="button"
          className={`metric-chip ${game.emperor.prestige <= 28 ? 'danger' : ''}`}
          title="皇帝威望：点击查看【圣躬御览】"
          onClick={() => openWindow('emperor')}
        >
          <Crown size={14} color="#f0ca78" />
          <div>
            <div className="metric-chip-label">威望</div>
            <div className="metric-chip-value">{game.emperor.prestige}</div>
          </div>
        </button>

        <button
          type="button"
          className={`metric-chip ${game.emperor.health <= 35 ? 'danger' : ''}`}
          title="龙体健康：点击查看【圣躬御览】"
          onClick={() => openWindow('emperor')}
        >
          <Activity size={14} color="#6cd4a4" />
          <div>
            <div className="metric-chip-label">龙体</div>
            <div className="metric-chip-value">{game.emperor.health}</div>
          </div>
        </button>

        <button
          type="button"
          className={`metric-chip ${game.qingPressure >= 75 || game.rebelStrength >= 75 ? 'danger' : ''}`}
          title="辽东后金压力 / 中原流寇声势：点击打开【兵部军机】"
          onClick={() => openWindow('military')}
        >
          <Flame size={14} color="#ee6b5a" />
          <div>
            <div className="metric-chip-label">清 / 寇</div>
            <div className="metric-chip-value">
              {game.qingPressure} / {game.rebelStrength}
            </div>
          </div>
        </button>

        <button
          id="metric-grain-canal"
          type="button"
          className={`metric-chip ${canalHealth < 45 ? 'danger' : ''}`}
          title="江南大运河漕运命脉：点击打开【兵部军机】查看与疏浚"
          onClick={() => openWindow('military')}
        >
          <Waves size={14} color={canalHealth < 45 ? '#f06e63' : '#66d1c6'} />
          <div>
            <div className="metric-chip-label">漕运</div>
            <div className="metric-chip-value">{canalHealth}</div>
          </div>
        </button>

        <button
          id="metric-execution-efficiency"
          type="button"
          className={`metric-chip ${efficiencyPct < 72 ? 'danger' : ''}`}
          title="朝堂政令通达率：点击打开【六部朝堂】调和政敌与官署"
          onClick={() => openWindow('court')}
        >
          <Gauge size={14} color={efficiencyPct < 72 ? '#f06e63' : '#e0bb6f'} />
          <div>
            <div className="metric-chip-label">政令</div>
            <div className="metric-chip-value">{efficiencyPct}%</div>
          </div>
        </button>

        <div className="metric-chip metric-chip-ap" title="本季剩余勤政行动点（用于政令、人事、召对与调度）">
          <Sparkles size={14} color="#f5dc93" />
          <div>
            <div className="metric-chip-label">政令点</div>
            <div className="metric-chip-value">
              {game.actionPoints}/{game.maxActionPoints}
            </div>
          </div>
        </div>
      </div>

      <div className="top-controls">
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
          {aiReady ? 'AI 译官' : '配置 AI'}
        </button>

        <button
          id="btn-return-title"
          type="button"
          className="btn btn-ghost-dark"
          onClick={returnToTitle}
          title="返回封面（当前进度已自动保存）"
        >
          <Home size={14} />
        </button>
      </div>
    </header>
  )
}
