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

export function TopBar() {
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const setShowCodex = useGameStore((s) => s.setShowCodex)
  const returnToTitle = useGameStore((s) => s.returnToTitle)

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
            <span>天象：{climate.label}</span>
            <span>·</span>
            <span>三饷 {game.fiscal.sanxiangLevel} 级</span>
            <span>·</span>
            <span>官吏漏银 {Math.round(game.fiscal.corruptionRate * 100)}%</span>
          </div>
        </div>
      </div>

      <div className="top-metrics" aria-label="大明核心国势">
        <div
          className={`metric-chip ${game.fiscal.taicang <= 25 ? 'danger' : ''}`}
          title="太仓公库（万两）：承担军饷、官俸与赈灾"
        >
          <Coins size={14} color="#d6ad5c" />
          <div>
            <div className="metric-chip-label">太仓银</div>
            <div className="metric-chip-value">{Math.round(game.fiscal.taicang)} 万</div>
          </div>
        </div>

        <div
          className={`metric-chip ${game.fiscal.neitang <= 20 ? 'danger' : ''}`}
          title="皇帝私库内帑（万两）：可用于贴补太仓、厂卫密查与救急"
        >
          <Vault size={14} color="#c59765" />
          <div>
            <div className="metric-chip-label">内帑</div>
            <div className="metric-chip-value">{Math.round(game.fiscal.neitang)} 万</div>
          </div>
        </div>

        <div
          className={`metric-chip ${game.peopleMorale <= 30 ? 'danger' : ''}`}
          title="天下民心"
        >
          <Heart size={14} color="#de7a70" />
          <div>
            <div className="metric-chip-label">民心</div>
            <div className="metric-chip-value">{game.peopleMorale}</div>
          </div>
        </div>

        <div
          className={`metric-chip ${game.emperor.prestige <= 28 ? 'danger' : ''}`}
          title="皇帝威望：影响诏令执行、募捐、议和与南迁承受力"
        >
          <Crown size={14} color="#e5c171" />
          <div>
            <div className="metric-chip-label">威望</div>
            <div className="metric-chip-value">{game.emperor.prestige}</div>
          </div>
        </div>

        <div
          className={`metric-chip ${game.emperor.health <= 35 ? 'danger' : ''}`}
          title="龙体健康：勤政过高持续焦劳将损耗龙体"
        >
          <Activity size={14} color="#76c59c" />
          <div>
            <div className="metric-chip-label">龙体</div>
            <div className="metric-chip-value">{game.emperor.health}</div>
          </div>
        </div>

        <div
          className={`metric-chip ${game.qingPressure >= 75 || game.rebelStrength >= 75 ? 'danger' : ''}`}
          title="辽东后金压力 / 中原流寇声势"
        >
          <Flame size={14} color="#e46757" />
          <div>
            <div className="metric-chip-label">清 / 寇</div>
            <div className="metric-chip-value">
              {game.qingPressure} / {game.rebelStrength}
            </div>
          </div>
        </div>

        <div
          id="metric-grain-canal"
          className={`metric-chip ${canalHealth < 45 ? 'danger' : ''}`}
          title="江南大运河漕运命脉：< 45 将导致秋赋缩水与北方驻军吃紧，< 25 则断粮饥荒"
        >
          <Waves size={14} color={canalHealth < 45 ? '#f06e63' : '#74b8c4'} />
          <div>
            <div className="metric-chip-label">漕运命脉</div>
            <div className="metric-chip-value">{canalHealth}</div>
          </div>
        </div>

        <div
          id="metric-execution-efficiency"
          className={`metric-chip ${efficiencyPct < 72 ? 'danger' : ''}`}
          title="朝堂政令通达率：受首辅能忠、派系不满、寒心与政敌内耗影响；< 72% 将触发阳奉阴违折损"
        >
          <Gauge size={14} color={efficiencyPct < 72 ? '#f06e63' : '#d6b46c'} />
          <div>
            <div className="metric-chip-label">政令通达</div>
            <div className="metric-chip-value">{efficiencyPct}%</div>
          </div>
        </div>

        <div className="metric-chip" title="本季剩余勤政行动点（用于政令、人事、召对与调度）">
          <Sparkles size={14} color="#f2d68d" />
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
