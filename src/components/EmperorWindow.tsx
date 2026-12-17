import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  Handshake,
  HeartPulse,
  Newspaper,
  ScrollText,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import { countEnactedReforms } from '../engine/reforms'
import type { FactionId, MemoryRecord } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { EmpireTrendChart } from './EmpireTrendChart'
import { GameWindow } from './GameWindow'

type EmperorTab = 'gazette' | 'chronicle' | 'memories' | 'trends'

interface RouteCheckItem {
  id: string
  label: string
  progressText: string
  met: boolean
}

interface EndingRouteCardData {
  id: string
  title: string
  badgeText: string
  progressPct: number
  fillClass: string
  triggerNote: string
  checks: RouteCheckItem[]
}

const MEMORY_KIND_LABELS: Record<MemoryRecord['kind'], string> = {
  execution: '诛杀重臣',
  scapegoat: '代罪顶缸',
  broken_promise: '圣言失信',
  factional_purge: '党争清洗',
  secret_peace: '关外秘议',
  reform_clash: '变法冲突',
  custom_rescript: '亲笔朱批',
  heroic_save: '起复殊恩',
}

export function EmperorWindow() {
  const [tab, setTab] = useState<EmperorTab>('gazette')
  const [showRouteChecks, setShowRouteChecks] = useState(true)
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null)
  const game = useGameStore((s) => s.game)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)

  const memories = game.courtMemories ?? []
  const enactedReforms = countEnactedReforms(game)
  const canalHealth = Math.round(game.grainCanalHealth ?? 70)
  const zhengFleet = Math.round(game.externalPowers?.zhengFleet ?? 26)
  const nanjingControl = Math.round(game.regions.nanjing.control)
  const jiangnanControl = Math.round(game.regions.jiangnan.control)
  const westernFirearmsEnacted = game.reforms?.western_firearms?.status === 'enacted'
  const maritimeReformEnacted = game.reforms?.maritime_trade?.status === 'enacted'
  const westernReformCount = (westernFirearmsEnacted ? 1 : 0) + (maritimeReformEnacted ? 1 : 0)
  const dualWesternReforms = westernFirearmsEnacted && maritimeReformEnacted
  const seaEscapeReady = zhengFleet >= 65 || Boolean(game.flags.sea_escape_ready)
  const penitenceUnneeded = game.chillingEffect < 15 && game.peopleMorale >= 75

  const resolveActorName = (id: string): string => {
    if (game.ministers[id]) return game.ministers[id].name
    const faction = game.factions[id as FactionId]
    if (faction) return faction.shortName
    return id
  }

  const endingRoutes: EndingRouteCardData[] = [
    {
      id: 'western_modernization',
      title: '西学维新',
      badgeText: `${game.westernTech}%`,
      progressPct: game.westernTech,
      fillClass: 'fill-jade',
      triggerNote: '须挺过崇祯十七年（≥67季）；双成法门槛为西学≥84、清≤48、寇≤38（单开海需西学≥88）。',
      checks: [
        {
          id: 'w-tech',
          label: '西学≥84',
          progressText: `${game.westernTech}/84`,
          met: game.westernTech >= 84,
        },
        {
          id: 'w-reforms',
          label: '开海/火器成法',
          progressText: `${westernReformCount}/2`,
          met: dualWesternReforms,
        },
        {
          id: 'w-qing',
          label: '清≤48',
          progressText: `${game.qingPressure}/≤48`,
          met: game.qingPressure <= 48,
        },
        {
          id: 'w-rebel',
          label: '寇≤38',
          progressText: `${game.rebelStrength}/≤38`,
          met: game.rebelStrength <= 38,
        },
      ],
    },
    {
      id: 'southern_ming',
      title: '南迁留都',
      badgeText: `${game.southernPrep}%`,
      progressPct: game.southernPrep,
      fillClass: 'fill-gold',
      triggerNote: '京师陷落且在位≥28季时触发，凭长江天险与江南财赋保半壁江山。',
      checks: [
        {
          id: 's-prep',
          label: '筹备≥70',
          progressText: `${game.southernPrep}/70`,
          met: game.southernPrep >= 70,
        },
        {
          id: 's-nanjing',
          label: '南京≥55',
          progressText: `${nanjingControl}/55`,
          met: nanjingControl >= 55,
        },
        {
          id: 's-jiangnan',
          label: '江南≥45',
          progressText: `${jiangnanControl}/45`,
          met: jiangnanControl >= 45,
        },
        {
          id: 's-canal',
          label: '漕运≥45',
          progressText: `${canalHealth}/45`,
          met: canalHealth >= 45,
        },
      ],
    },
    {
      id: 'chanyuan_peace',
      title: '关外秘和',
      badgeText: `${game.peaceProgress}%`,
      progressPct: game.peaceProgress,
      fillClass: 'fill-ochre',
      triggerNote: '另需后金压力≥30、京畿掌控≥60且流寇未抵京师城下，即可达澶渊密约结局。',
      checks: [
        {
          id: 'p-active',
          label: '秘议开启',
          progressText: game.secretPeaceActive ? '已启' : '未启',
          met: game.secretPeaceActive,
        },
        {
          id: 'p-prog',
          label: '进度≥85',
          progressText: `${game.peaceProgress}/85`,
          met: game.peaceProgress >= 85,
        },
        {
          id: 'p-rebel',
          label: '寇≤22',
          progressText: `${game.rebelStrength}/≤22`,
          met: game.rebelStrength <= 22,
        },
        {
          id: 'p-turn',
          label: '≥36季',
          progressText: `${game.turn}/36`,
          met: game.turn >= 36,
        },
      ],
    },
    {
      id: 'dongning_sea',
      title: '东宁海师',
      badgeText: `${Math.round(
        ((seaEscapeReady ? 1 : Math.min(1, zhengFleet / 65)) +
          (game.fiscal.maritimeTradeOpen ? 1 : 0) +
          Math.min(1, game.southernPrep / 65) +
          Math.min(1, game.westernTech / 45)) *
          25,
      )}%`,
      progressPct: Math.round(
        ((seaEscapeReady ? 1 : Math.min(1, zhengFleet / 65)) +
          (game.fiscal.maritimeTradeOpen ? 1 : 0) +
          Math.min(1, game.southernPrep / 65) +
          Math.min(1, game.westernTech / 45)) *
          25,
      ),
      fillClass: 'fill-indigo',
      triggerNote: '京师陷落且≥28季、漕运≥40时扬帆东渡东宁（台湾），解锁隐藏海上大明结局。',
      checks: [
        {
          id: 'd-zheng',
          label: '郑氏海师≥65',
          progressText: `${zhengFleet}/65`,
          met: seaEscapeReady,
        },
        {
          id: 'd-sea',
          label: '开海通商',
          progressText: game.fiscal.maritimeTradeOpen ? '已开' : '未开',
          met: game.fiscal.maritimeTradeOpen,
        },
        {
          id: 'd-south',
          label: '南迁≥65',
          progressText: `${game.southernPrep}/65`,
          met: game.southernPrep >= 65,
        },
        {
          id: 'd-tech',
          label: '西学≥45',
          progressText: `${game.westernTech}/45`,
          met: game.westernTech >= 45,
        },
      ],
    },
    {
      id: 'reform_revival',
      title: '变法中兴',
      badgeText: `${enactedReforms}/3 成法`,
      progressPct: Math.round(
        (Math.min(1, enactedReforms / 3) * 0.4 +
          (game.qingPressure <= 45 ? 0.2 : Math.max(0, (100 - game.qingPressure) / 55) * 0.2) +
          (game.rebelStrength <= 35 ? 0.2 : Math.max(0, (100 - game.rebelStrength) / 65) * 0.2) +
          Math.min(1, game.peopleMorale / 52) * 0.2) *
          100,
      ),
      fillClass: 'fill-jade',
      triggerNote: '须挺过崇祯十七年（≥67季）、江南漕运≥50且流寇未临京师城门。',
      checks: [
        {
          id: 'r-enacted',
          label: '成法≥3',
          progressText: `${enactedReforms}/3`,
          met: enactedReforms >= 3,
        },
        {
          id: 'r-qing',
          label: '清≤45',
          progressText: `${game.qingPressure}/≤45`,
          met: game.qingPressure <= 45,
        },
        {
          id: 'r-rebel',
          label: '寇≤35',
          progressText: `${game.rebelStrength}/≤35`,
          met: game.rebelStrength <= 35,
        },
        {
          id: 'r-morale',
          label: '民心≥52',
          progressText: `${game.peopleMorale}/52`,
          met: game.peopleMorale >= 52,
        },
      ],
    },
  ]

  return (
    <GameWindow
      id="emperor"
      title="圣躬御览 · 心境与舆情"
      subtitle={`龙体 ${game.emperor.health} · 威望 ${game.emperor.prestige} · 朝野寒心 ${game.chillingEffect}`}
      icon={<Crown size={16} />}
      badge={
        game.emperor.suspicion >= 62 ? (
          <span className="gw-pill crimson">圣心多疑 {game.emperor.suspicion}</span>
        ) : (
          <span className="gw-pill gold">大明毅宗</span>
        )
      }
    >
      <div className="win-stack">
        {/* CK3-style Emperor Psychology & Hidden Strategic Route Sheet */}
        <section className="hud-card">
          <div className="emperor-sheet-header">
            <div className="emperor-crest" aria-hidden="true">
              崇祯
            </div>
            <div className="emperor-sheet-meta">
              <div className="emperor-sheet-name">
                大明思宗 · 朱由检
                <span className={`seal-stamp ${game.chillingEffect >= 55 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}>
                  朝野寒心 {game.chillingEffect}
                </span>
              </div>
              <div className="hud-subcaption">
                已诛重臣 {game.executedMinisterNames.length} 人 · 御笔亲批 {game.customRescriptHistory.length} 则 · 龙体健康{' '}
                <strong style={{ color: game.emperor.health <= 35 ? 'var(--vermilion)' : 'var(--jade)' }}>
                  {game.emperor.health}/100
                </strong>
              </div>
            </div>
          </div>

          <div className="traits-grid-2">
            <div className="stat-bar-row" title="勤政决定每季政令点；持续超过 82 会损耗龙体健康">
              <div className="stat-bar-meta">
                <span>
                  勤政<span className="trait-caption">增行动点·过劳伤身</span>
                </span>
                <strong>{game.emperor.diligence}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-jade" style={{ width: `${game.emperor.diligence}%` }} />
              </div>
            </div>

            <div className="stat-bar-row" title="猜忌 ≥ 62 显现冲动杀招，≥ 75 锁定部分宽宥选项">
              <div className="stat-bar-meta">
                <span>
                  猜忌<span className="trait-caption">过盛生冲动杀心</span>
                </span>
                <strong style={{ color: game.emperor.suspicion >= 62 ? 'var(--vermilion)' : undefined }}>
                  {game.emperor.suspicion}
                </strong>
              </div>
              <div className="stat-bar-track">
                <div
                  className={`stat-bar-fill ${game.emperor.suspicion >= 62 ? 'fill-vermilion' : 'fill-ochre'}`}
                  style={{ width: `${game.emperor.suspicion}%` }}
                />
              </div>
            </div>

            <div className="stat-bar-row" title="刚愎越高，百官越倾向报喜不报忧、奏折掺水更重">
              <div className="stat-bar-meta">
                <span>
                  刚愎<span className="trait-caption">越高奏折越掺水</span>
                </span>
                <strong>{game.emperor.stubbornness}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-indigo" style={{ width: `${game.emperor.stubbornness}%` }} />
              </div>
            </div>

            <div className="stat-bar-row" title="威望是压制清议、推行商税与南迁议和的政治护城河">
              <div className="stat-bar-meta">
                <span>
                  威望<span className="trait-caption">变法与诏令根基</span>
                </span>
                <strong>{game.emperor.prestige}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-gold" style={{ width: `${game.emperor.prestige}%` }} />
              </div>
            </div>
          </div>

          {game.emperor.suspicion >= 62 && (
            <div className="suspicion-alert">
              圣心多疑警示：奏折已浮现冲动诛杀之念；若猜忌达 75，宽容选项将被圣心锁定。
            </div>
          )}

          {/* Active Imperial Decrees Panel: 帝王亲裁 · 圣心权衡 */}
          <div className="emperor-actions-section">
            <div className="section-subhead emperor-section-head">
              <span>帝王亲裁 · 圣心权衡</span>
              <span>余 {game.actionPoints} 政令点 · 每项耗 1 点</span>
            </div>

            <div className="emperor-actions-grid">
              {/* 1. 颁《罪己诏》 */}
              <div className={`emperor-action-card ${penitenceUnneeded ? 'is-muted' : ''}`}>
                <div className="emperor-action-head">
                  <span className="emperor-action-title">
                    <Sparkles size={13} />
                    颁《罪己诏》
                  </span>
                  <span className="emperor-action-cost">1 点</span>
                </div>
                <p className="emperor-action-desc">
                  寒心 -14 · 民心 +8 · 威望 -6 · 刚愎 -5，留安抚士民之史录
                </p>
                {penitenceUnneeded && (
                  <div className="emperor-action-hint">当前寒心低且民心足，暂无需罪己</div>
                )}
                <button
                  id="btn-emperor-penitence"
                  type="button"
                  className="btn btn-sm emperor-action-btn"
                  disabled={game.actionPoints < 1}
                  title={
                    penitenceUnneeded
                      ? '当前朝野寒心 < 15 且民心 ≥ 75，暂无需下罪己诏（仍可强行颁诏降刚愎）'
                      : '耗 1 政令点颁下《罪己诏》，大幅缓和朝野寒心并安抚天下民心'
                  }
                  onClick={() =>
                    executeImperialDecree(
                      '颁下《罪己诏》',
                      1,
                      [
                        { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
                        { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
                        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
                        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -5 },
                        {
                          type: 'RECORD_GRUDGE',
                          kind: 'heroic_save',
                          involvedIds: ['donglin', 'pragmatists'],
                          summary:
                            '陛下亲颁《罪己诏》引咎自责、宽恤天下，朝野寒心大减，百官士民渐生归附之意。',
                          weight: 6,
                        },
                      ],
                      '帝御乾清宫亲颁《罪己诏》，引咎自责、诏恤天下，朝野寒心顿减。',
                      'decree',
                    )
                  }
                >
                  {penitenceUnneeded ? '无需罪己（仍可颁诏）' : '颁诏安民 (1点)'}
                </button>
              </div>

              {/* 2. 祭太庙振纲纪 */}
              <div className="emperor-action-card">
                <div className="emperor-action-head">
                  <span className="emperor-action-title">
                    <Flame size={13} />
                    祭太庙振纲纪
                  </span>
                  <span className="emperor-action-cost">12万 · 1点</span>
                </div>
                <p className="emperor-action-desc">
                  太仓 -12万 · 威望 +7 · 勤政 +4 · 东林/勋贵满意各 +4
                </p>
                {game.fiscal.taicang < 12 && (
                  <div className="emperor-action-hint warn">
                    太仓仅余 {Math.round(game.fiscal.taicang)} 万两，不足 12 万
                  </div>
                )}
                <button
                  id="btn-emperor-temple"
                  type="button"
                  className="btn btn-sm btn-gold emperor-action-btn"
                  disabled={game.actionPoints < 1 || game.fiscal.taicang < 12}
                  title="耗太仓 12 万两与 1 政令点亲祭太庙告慰列祖，提振威望与朝堂纲纪"
                  onClick={() =>
                    executeImperialDecree(
                      '亲祭太庙振纲纪',
                      1,
                      [
                        {
                          type: 'ALLOCATE_SILVER',
                          treasury: 'taicang',
                          direction: 'spend',
                          tier: 'tiny',
                          reason: '亲祭太庙仪典用度',
                        },
                        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
                        { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 4 },
                        {
                          type: 'FACTION_SHIFT',
                          faction: 'donglin',
                          stat: 'satisfaction',
                          sign: 1,
                          tier: 'tiny',
                        },
                        {
                          type: 'FACTION_SHIFT',
                          faction: 'nobles',
                          stat: 'satisfaction',
                          sign: 1,
                          tier: 'tiny',
                        },
                      ],
                      '帝亲诣太庙行大祭之礼，告慰太祖成祖在天之灵，朝堂纲纪为之一振。',
                      'decree',
                    )
                  }
                >
                  亲祭太庙 (12万)
                </button>
              </div>

              {/* 3. 关外秘议常驻开关 */}
              <div className={`emperor-action-card ${game.secretPeaceActive ? 'is-active' : ''}`}>
                <div className="emperor-action-head">
                  <span className="emperor-action-title">
                    <Handshake size={13} />
                    关外秘议开关
                  </span>
                  <span
                    className={`emperor-status-pill ${game.secretPeaceActive ? 'active' : 'standby'}`}
                  >
                    {game.secretPeaceActive ? '款议进行中' : '未启秘议'}
                  </span>
                </div>
                <p className="emperor-action-desc">
                  状态：<strong>{game.secretPeaceActive ? '秘使正在关外款议' : '誓不与建奴两立'}</strong>
                  （进度 {game.peaceProgress}%）
                </p>
                <button
                  id="btn-emperor-secret-peace"
                  type="button"
                  className={`btn btn-sm emperor-action-btn ${game.secretPeaceActive ? 'btn-vermilion' : ''}`}
                  disabled={game.actionPoints < 1}
                  title={
                    game.secretPeaceActive
                      ? '耗 1 政令点召回关外密使，终止秘密议和（若进度≥25将令实干派与经办臣工寒心）'
                      : '耗 1 政令点密遣使臣赴关外试探停战款议（议和+16、清压-6、威望-6，并记入君臣旧账）'
                  }
                  onClick={() => {
                    const nextActive = !game.secretPeaceActive
                    executeImperialDecree(
                      nextActive ? '密遣关外款议' : '断绝关外秘议',
                      1,
                      [{ type: 'POLICY_TOGGLE', policy: 'secret_peace', value: nextActive }],
                      nextActive
                        ? '帝密诏兵部暗遣秘使出关与后金试探款议，欲缓北患以专力剿贼。'
                        : '帝下密旨召回关外使臣，断绝秘密和议，重申誓不与建奴两立。',
                      'decree',
                    )
                  }}
                >
                  {game.secretPeaceActive ? '断绝秘议 (1点)' : '密遣款议 (1点)'}
                </button>
              </div>

              {/* 4. 深宫休沐调养 */}
              <div className="emperor-action-card">
                <div className="emperor-action-head">
                  <span className="emperor-action-title">
                    <HeartPulse size={13} />
                    深宫休沐调养
                  </span>
                  <span className="emperor-action-cost">1 点</span>
                </div>
                <p className="emperor-action-desc">
                  龙体 +10 · 猜忌 -6 · 刚愎 -4 · 勤政 -3，戒除焦劳杀心
                </p>
                <button
                  id="btn-emperor-recuperate"
                  type="button"
                  className="btn btn-sm emperor-action-btn"
                  disabled={game.actionPoints < 1}
                  title="耗 1 政令点暂歇乾清宫案牍之劳，调养龙体并平抑猜忌与刚愎"
                  onClick={() =>
                    executeImperialDecree(
                      '深宫休沐调养',
                      1,
                      [
                        { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
                        { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -6 },
                        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -4 },
                        { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -3 },
                      ],
                      '帝稍罢宵衣案牍，深宫休沐静养，龙体渐复，圣心猜忌刚愎亦为之一舒。',
                      'decree',
                    )
                  }
                >
                  休沐调养 (1点)
                </button>
              </div>
            </div>
          </div>

          {/* Upgraded 5-Route Ending & Secret Path Progress Board */}
          <div className="ending-routes-board">
            <div className="section-subhead emperor-section-head">
              <span>终局与秘径路线进度看板</span>
              <button
                id="btn-toggle-route-checks"
                type="button"
                className="route-board-toggle"
                onClick={() => setShowRouteChecks((v) => !v)}
              >
                {showRouteChecks ? (
                  <>
                    <ChevronUp size={12} />
                    收起核对
                  </>
                ) : (
                  <>
                    <ChevronDown size={12} />
                    展开条件核对
                  </>
                )}
              </button>
            </div>

            <div className="ending-routes-grid">
              {endingRoutes.map((route) => {
                const metCount = route.checks.filter((c) => c.met).length
                const allMet = metCount === route.checks.length
                const isExpanded = expandedRouteId === route.id
                return (
                  <div
                    key={route.id}
                    className={`route-pill ending-route-card ${allMet ? 'is-ready' : ''} ${isExpanded ? 'is-expanded' : ''}`}
                  >
                    <button
                      type="button"
                      className="route-card-trigger"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedRouteId((curr) => (curr === route.id ? null : route.id))
                      }
                    >
                      <div className="route-pill-top">
                        <span className="route-pill-label">
                          {route.title}
                          <span className={`route-met-count ${allMet ? 'all-met' : ''}`}>
                            {metCount}/{route.checks.length}
                          </span>
                        </span>
                        <span className="route-pill-val">{route.badgeText}</span>
                      </div>
                      <div className="stat-bar-track">
                        <div
                          className={`stat-bar-fill ${route.fillClass}`}
                          style={{ width: `${Math.min(100, Math.max(0, route.progressPct))}%` }}
                        />
                      </div>
                    </button>

                    {showRouteChecks && (
                      <div className="route-check-chips">
                        {route.checks.map((chk) => (
                          <span
                            key={chk.id}
                            className={`route-check-chip ${chk.met ? 'met' : 'unmet'}`}
                            title={`${chk.label}（当前 ${chk.progressText}）`}
                          >
                            {chk.met && <Check size={10} strokeWidth={3} />}
                            <span>{chk.label}</span>
                            {!chk.met && <em className="route-check-val">{chk.progressText}</em>}
                          </span>
                        ))}
                      </div>
                    )}

                    {isExpanded && <div className="route-trigger-note">{route.triggerNote}</div>}
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Sub-Tabs: Gazette / Chronicle / AI Long-Term Court Memory / Empire Trend Chart */}
        <section className="hud-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="drawer-tabs drawer-tabs-4" role="tablist">
            <button
              id="tab-emperor-gazette"
              type="button"
              role="tab"
              aria-selected={tab === 'gazette'}
              className={`drawer-tab ${tab === 'gazette' ? 'active' : ''}`}
              onClick={() => setTab('gazette')}
            >
              <Newspaper size={13} />
              京报舆情
            </button>
            <button
              id="tab-emperor-chronicle"
              type="button"
              role="tab"
              aria-selected={tab === 'chronicle'}
              className={`drawer-tab ${tab === 'chronicle' ? 'active' : ''}`}
              onClick={() => setTab('chronicle')}
            >
              <ScrollText size={13} />
              起居注 ({game.chronicle.length})
            </button>
            <button
              id="tab-emperor-memories"
              type="button"
              role="tab"
              aria-selected={tab === 'memories'}
              className={`drawer-tab ${tab === 'memories' ? 'active' : ''}`}
              onClick={() => setTab('memories')}
            >
              <Brain size={13} />
              君臣旧账 ({memories.length})
            </button>
            <button
              id="tab-emperor-trends"
              type="button"
              role="tab"
              aria-selected={tab === 'trends'}
              className={`drawer-tab ${tab === 'trends' ? 'active' : ''}`}
              onClick={() => setTab('trends')}
            >
              <TrendingUp size={13} />
              国运曲线
            </button>
          </div>

          <div className={`emperor-tab-pane ${tab === 'trends' ? 'emperor-tab-pane-trends' : ''}`}>
            {tab === 'gazette' && (
              <div>
                {game.gazette.map((g, i) => (
                  <div key={i} className="gazette-card">
                    <div className="gazette-source">【{g.source}】</div>
                    <p className="gazette-text">{g.text}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'chronicle' && (
              <div className="chronicle-mini-list">
                {game.chronicle.slice(0, 20).map((c) => (
                  <div key={c.id} className="chronicle-mini-item">
                    <strong>[{c.dateLabel}]</strong> {c.text}
                  </div>
                ))}
              </div>
            )}

            {tab === 'memories' && (
              <div>
                {memories.length === 0 ? (
                  <div className="memory-empty-state">
                    尚无刻骨君臣旧账。若此后诛杀重臣、抄家清洗、强推变法或秘密议和，群臣皆会铭记并当庭翻旧账。
                  </div>
                ) : (
                  <div className="memory-list">
                    {memories.slice(0, 12).map((mem) => (
                      <div key={mem.id} className={`memory-card ${mem.weight >= 8 ? 'weight-high' : ''}`}>
                        <div className="memory-card-head">
                          <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.67rem', padding: '1px 5px' }}>
                            {MEMORY_KIND_LABELS[mem.kind] ?? '朝堂旧闻'}
                          </span>
                          <span style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                            [{mem.dateLabel}] · 权重 {mem.weight}/10
                          </span>
                        </div>
                        <p className="memory-card-summary">{mem.summary}</p>
                        {mem.involvedIds.length > 0 && (
                          <div className="memory-actors-row">
                            {mem.involvedIds.map((aid, idx) => (
                              <span key={`${mem.id}-${idx}`} className="memory-actor-tag">
                                {resolveActorName(aid)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'trends' && <EmpireTrendChart history={game.turnHistory ?? []} />}
          </div>
        </section>
      </div>
    </GameWindow>
  )
}
