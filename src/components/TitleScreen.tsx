import { Archive, BookMarked, BookOpen, Compass, Cpu, Play, RotateCcw, Scroll, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { isAIConfigured } from '../ai/client'
import { ACHIEVEMENTS_CATALOG, ENDINGS_CATALOG } from '../data/codexCatalog'
import { formatImperialDate } from '../engine/dateUtils'
import { IMPERIAL_MANDATES, mandateFunds } from '../engine/mandates'
import { HISTORICAL_SCENARIOS, getScenarioDef, scenarioFunds } from '../engine/scenarios'
import type { Difficulty, ImperialMandateId, ScenarioId } from '../engine/types'
import { useCodexStore } from '../store/codexStore'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'

const MANDATE_SHORT_HINTS: Record<ImperialMandateId, { gain: string; cost: string }> = {
  canonical_crisis: { gain: '沿用剧本国势', cost: '无先发银粮扶持' },
  fiscal_reformer: { gain: '太仓+30·商税宗禄30%', cost: '东林勋贵警觉-12' },
  western_enlightenment: { gain: '西学+22·火器40%开海25%', cost: '太仓至多扣12·清流非议' },
  iron_eunuch_purge: { gain: '内帑+45·威望+10·京营30%', cost: '猜忌+14·寒心+14' },
  southern_contingency: { gain: '南迁+28·漕运+12·留都强', cost: '威望-10·辽东承压' },
}

export function TitleScreen() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('tianqi_accession')
  const [difficulty, setDifficulty] = useState<Difficulty>('standard')
  const [mandate, setMandate] = useState<ImperialMandateId>('canonical_crisis')
  const [ironman, setIronman] = useState(false)

  const hasSavedGame = useGameStore((s) => s.hasSavedGame)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const startNewGame = useGameStore((s) => s.startNewGame)
  const continueSavedGame = useGameStore((s) => s.continueSavedGame)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const setShowCodex = useGameStore((s) => s.setShowCodex)
  const setShowSaveManager = useGameStore((s) => s.setShowSaveManager)
  const codex = useCodexStore((s) => s.codex)

  const aiReady = isAIConfigured(aiConfig)
  const activeMandate = IMPERIAL_MANDATES.find((m) => m.id === mandate) ?? IMPERIAL_MANDATES[0]
  const activeScenario = getScenarioDef(scenarioId)
  const funds = mandateFunds(scenarioFunds(scenarioId, difficulty), mandate)
  const unlockedEndingsCount = Object.keys(codex.unlockedEndings).length
  const unlockedAchievementsCount = codex.unlockedAchievements.length

  return (
    <main className="title-screen">
      <div className="title-backdrop" aria-hidden="true" />
      <div className="title-scrim" aria-hidden="true" />
      <div className="title-snow" aria-hidden="true" />

      <section className="title-content">
        <div className="title-era-line">
          <span>{formatImperialDate(activeScenario.startTurn)}</span>
          <span>·</span>
          <span>大明十七年危局政略</span>
        </div>

        <div className="title-heading-row">
          <h1 className="title-h1">崇祯模拟器</h1>
          <span className="title-vertical-seal" aria-hidden="true">
            乾清御览
          </span>
        </div>
        <a className="yuji-entry" href="./yuji/index.html">
          <span>新章 · 御极之日</span>
          <span>登基至元年秋　五季朱批与廷议　→</span>
        </a>

        <p className="title-subtitle">
          {activeScenario.summary}
          第 67 季迎来崇祯十七年春。届时若胜负未分，最迟于第 80 季定局。
        </p>

        {/* V3.0 Three Historical Scenarios Selector */}
        <div className="scenario-selector-block">
          <div className="mandate-section-head">
            <span className="mandate-section-title">
              <Compass size={13} color="#e5bc69" />
              选择剧本（全本 / 中局 / 绝境推演）
            </span>
            <span className="mandate-section-rec">
              {activeScenario.eraLabel} · {activeScenario.targetLengthLabel}
            </span>
          </div>
          <div className="scenario-grid" role="radiogroup" aria-label="选择历史剧本">
            {HISTORICAL_SCENARIOS.map((sc) => {
              const isSelected = sc.id === scenarioId
              return (
                <button
                  key={sc.id}
                  id={`btn-scenario-${sc.id}`}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`scenario-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setScenarioId(sc.id)}
                >
                  <div className="scenario-card-top">
                    <strong>{sc.title}</strong>
                    <span className={`seal-stamp ${isSelected ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}>
                      {sc.badge}
                    </span>
                  </div>
                  <div className="scenario-card-era">
                    {sc.eraLabel} · {sc.targetLengthLabel}
                  </div>
                  <p className="scenario-card-desc">{sc.summary}</p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="title-difficulty-row" role="radiogroup" aria-label="选择游戏难度">
          <button
            id="btn-diff-standard"
            type="button"
            role="radio"
            aria-checked={difficulty === 'standard'}
            className={`difficulty-card ${difficulty === 'standard' ? 'selected' : ''}`}
            onClick={() => setDifficulty('standard')}
          >
            <strong>
              历史压迫
              {difficulty === 'standard' && <span className="seal-stamp">已选</span>}
            </strong>
            <span>完整奏折迷雾与双线困局，善用厂卫密查与平衡术初见亦有翻盘希望。</span>
          </button>

          <button
            id="btn-diff-hell"
            type="button"
            role="radio"
            aria-checked={difficulty === 'hell'}
            className={`difficulty-card ${difficulty === 'hell' ? 'selected' : ''}`}
            onClick={() => setDifficulty('hell')}
          >
            <strong>
              历史炼狱
              {difficulty === 'hell' && <span className="seal-stamp seal-stamp-solid">已选</span>}
            </strong>
            <span>太仓骤减、灾荒与建奴压迫加剧，还原明末极窒息难度，一步踏错即上煤山。</span>
          </button>
        </div>

        {/* Ironman Mode Toggle Strip */}
        <label className={`ironman-toggle-strip ${ironman ? 'active' : ''}`} htmlFor="chk-ironman-mode">
          <input
            id="chk-ironman-mode"
            type="checkbox"
            checked={ironman}
            onChange={(e) => setIronman(e.target.checked)}
          />
          <ShieldAlert size={15} color={ironman ? '#f0c25b' : '#b8a58c'} />
          <span>
            <strong>铁人鉴证模式</strong>：锁定上季回档与中途多槽读档（落子无悔，终局本纪加盖「铁人鉴证」朱印）
          </span>
        </label>

        {/* Starting Mandate Selector: 先帝遗诏 · 潜邸密志 */}
        <div className="mandate-selector-block">
          <div className="mandate-section-head">
            <span className="mandate-section-title">
              <Scroll size={13} color="#e5bc69" />
              先帝遗诏 · 潜邸密志
            </span>
            <span className="mandate-section-rec">适于：{activeMandate.recommendedFor}</span>
          </div>

          <div className="mandate-grid" role="radiogroup" aria-label="选择先帝遗诏开局特质">
            {IMPERIAL_MANDATES.map((m) => {
              const isSelected = mandate === m.id
              const [mainTitle, subTitle] = m.title.split(' · ')
              const hints = MANDATE_SHORT_HINTS[m.id]
              return (
                <button
                  key={m.id}
                  id={`btn-mandate-${m.id}`}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`mandate-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setMandate(m.id)}
                >
                  <div className="mandate-card-top">
                    <strong>{mainTitle}</strong>
                    {subTitle && <span className="mandate-card-sub">{subTitle}</span>}
                  </div>
                  <div className="mandate-card-cue gain">+ {hints.gain}</div>
                  <div className="mandate-card-cue cost">− {hints.cost}</div>
                </button>
              )
            })}
          </div>

          <div className="mandate-detail-ribbon">
            <div className="mandate-detail-tagline">
              <strong>{activeMandate.title}</strong>
              <span>{activeMandate.subtitle}</span>
            </div>
            <div className="mandate-detail-tagline" aria-live="polite">
              <strong>开局钱粮</strong>
              <span>太仓 {funds.taicang} 万两 · 内帑 {funds.neitang} 万两（已计难度与遗诏）</span>
            </div>
            <div className="mandate-detail-cols">
              <div className="mandate-detail-list">
                {activeMandate.bonuses.map((b, idx) => (
                  <div key={idx} className="mandate-bullet gain">
                    ▲ {b}
                  </div>
                ))}
              </div>
              <div className="mandate-detail-list">
                {activeMandate.penalties.map((p, idx) => (
                  <div key={idx} className="mandate-bullet cost">
                    ▼ {p}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="title-actions">
          <button
            id="btn-start-new-game"
            type="button"
            className="btn btn-vermilion"
            onClick={() => {
              useWindowStore.getState().resetLayout()
              startNewGame(difficulty, mandate, ironman, scenarioId)
            }}
          >
            <Play size={16} />
            开始执政（新开一局）
          </button>

          {hasSavedGame && (
            <button
              id="btn-continue-game"
              type="button"
              className="btn btn-gold"
              onClick={() => {
                useWindowStore.getState().resetLayout()
                continueSavedGame()
              }}
            >
              <RotateCcw size={16} />
              续批旧档
            </button>
          )}

          <button
            id="btn-title-save-manager"
            type="button"
            className="btn"
            onClick={() => setShowSaveManager(true)}
          >
            <Archive size={16} color="#e5bc69" />
            御档库 / 多槽读档
          </button>

          <button
            id="btn-title-codex"
            type="button"
            className="btn"
            onClick={() => setShowCodex(true)}
          >
            <BookMarked size={16} color="#e5bc69" />
            大明图鉴（{unlockedEndingsCount}/{ENDINGS_CATALOG.length} 终局 ·{' '}
            {unlockedAchievementsCount}/{ACHIEVEMENTS_CATALOG.length} 勋章）
          </button>

          <button
            id="btn-title-ai-settings"
            type="button"
            className="btn"
            onClick={() => setShowAISettings(true)}
          >
            <Cpu size={16} />
            司礼监 AI 译官（{aiReady ? '已联通' : '未配置·可单机'}）
          </button>
        </div>

        <div className="title-features">
          <div>
            <b>御前廷议 · 自由插话</b>：点名质询、纵臣互辩并随时拍案打断，实时牵动大臣承压与殿堂张力。
          </div>
          <div>
            <b>动态奏折 · 跨季事件链</b>：三季连环大案紧扣你的朱批与密查演化分支，AI 续写因果余波。
          </div>
          <div>
            <b>起居注长图 · 决战战报</b>：一键生成 2x 高清锦绫起居注、兵部急递战报与《毅宗本纪》收藏长卷。
          </div>
          <div>
            <b>十重终局 · 三剧本开局</b>：天启七年 / 崇祯九年 / 甲申百日三剧本，收录 30 名臣工笔画像与铁人鉴证。
          </div>
        </div>

        <p
          style={{
            marginTop: '14px',
            fontSize: '0.76rem',
            color: 'var(--ink-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <BookOpen size={14} />
          支持 DeepSeek / 硅基流动 / 通义 / 智谱 / Kimi / Gemini / OpenAI / Ollama / LM Studio 及自定义 CORS 代理；无 Key 亦可 100% 单机游玩。
        </p>
      </section>
    </main>
  )
}

