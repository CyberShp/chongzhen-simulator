import { AlertTriangle, Coins, Landmark, Scale, ScrollText } from 'lucide-react'
import { useState } from 'react'
import { SOUTHERN_PREP_COST } from '../engine/actions'
import { formatImperialDate } from '../engine/dateUtils'
import {
  countEnactedReforms,
  evaluateReformSponsor,
  getEnactedReformLedger,
  REFORM_IDS,
  previewReformFunding,
  REFORM_INTERESTS,
} from '../engine/reforms'
import { estimateQuarterlyFinance } from '../engine/turnResolver'
import type { ActionTier, ReformState } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'
import { SiegeBrief } from './SiegeBrief'
import { transferOrder, transferAmount, MIN_DISBURSEMENT } from '../engine/siegeForecast'

type SelectableReformTier = Extract<ActionTier, 'small' | 'medium' | 'large'>

interface ReformTierOption {
  tier: SelectableReformTier
  label: string
  shortLabel: string
  pushSilver: number
  compromiseSilver: number
  intensityDesc: string
}

const REFORM_TIER_OPTIONS: readonly ReformTierOption[] = [
  {
    tier: 'small',
    label: '小步',
    shortLabel: '小步·8万',
    pushSilver: 8,
    compromiseSilver: 4,
    intensityDesc: '稳健试行、阻力较轻',
  },
  {
    tier: 'medium',
    label: '常规',
    shortLabel: '常规·14万',
    pushSilver: 14,
    compromiseSilver: 8,
    intensityDesc: '中道力行、稳中求进',
  },
  {
    tier: 'large',
    label: '倾力',
    shortLabel: '倾力·22万',
    pushSilver: 22,
    compromiseSilver: 12,
    intensityDesc: '重金强推、进度飞跃但阻力剧增',
  },
] as const

function getReformStatusBadge(status: ReformState['status']): { label: string; className: string } {
  switch (status) {
    case 'enacted':
      return { label: '已颁行', className: 'seal-stamp seal-stamp-jade' }
    case 'pushing':
      return { label: '推行中', className: 'seal-stamp seal-stamp-gold' }
    case 'stalled':
      return { label: '受阻停滞', className: 'seal-stamp seal-stamp-solid' }
    case 'aborted':
      return { label: '已暂缓', className: 'seal-stamp seal-stamp-muted' }
    case 'idle':
      return { label: '未启动', className: 'seal-stamp seal-stamp-muted' }
  }
}

export function ReformsWindow() {
  const [selectedTier, setSelectedTier] = useState<SelectableReformTier>('medium')

  const game = useGameStore((s) => s.game)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)

  const forecast = estimateQuarterlyFinance(game)
  const enactedCount = countEnactedReforms(game)
  const canalHealth = game.grainCanalHealth ?? 70
  const activeTier =
    REFORM_TIER_OPTIONS.find((opt) => opt.tier === selectedTier) ?? REFORM_TIER_OPTIONS[1]
  const activeCrisisCount = REFORM_IDS.filter(
    (id) => game.reforms?.[id]?.status !== 'enacted' && Boolean(game.reforms?.[id]?.pendingCrisis),
  ).length

  return (
    <GameWindow
      id="reforms"
      title="户部变法 · 四柱与新政"
      subtitle={`已颁行 ${enactedCount}/${REFORM_IDS.length} 项中兴变法 · 预估盈亏 ${forecast.net >= 0 ? `+${forecast.net}` : forecast.net} 万两${activeCrisisCount > 0 ? ` · ${activeCrisisCount} 项变法危机待决` : ''}`}
      icon={<Scale size={16} />}
      badge={
        <span className={`gw-pill ${game.fiscal.taicang <= 25 ? 'crimson' : 'gold'}`}>
          太仓 {Math.round(game.fiscal.taicang)} 万
        </span>
      }
    >
      <div className="reforms-window-grid">
        {/* Left Column: Ming Four-Column Accounting & Emergency Fiscal Levers */}
        <div className="reforms-left-col">
          <div className="finance-forecast-box">
            <div className="finance-box-title">
              <Coins size={14} color="#e0b868" />
              太仓银库 · 本季四柱预估
            </div>
            <div className="finance-line">
              <span>新收实入（扣漏银 {forecast.leak} 万）</span>
              <strong style={{ color: 'var(--jade)' }}>+{forecast.income} 万</strong>
            </div>
            <div className="finance-line">
              <span>军政应支{forecast.payroll.repaid > 0 ? `（含补欠 ${forecast.payroll.repaid} 万）` : ''}</span>
              <strong style={{ color: 'var(--vermilion)' }}>-{forecast.expense} 万</strong>
            </div>
            {forecast.shortfall > 0 && (
              <div className="finance-line">
                <span>太仓可支 {forecast.paid} 万</span>
                <strong style={{ color: 'var(--vermilion)' }}>缺 {forecast.shortfall} 万</strong>
              </div>
            )}
            {forecast.payroll.rows.some(row => row.newMonths || row.repaid) && (
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                {forecast.payroll.rows.filter(row => row.newMonths || row.repaid).map(row =>
                  row.repaid ? `${row.name}补 ${row.repaid} 万` : `${row.name}新欠 ${row.due - row.paid} 万`
                ).join(' · ')}
              </div>
            )}
            <div
              className="finance-line"
              style={{ paddingTop: '6px', borderTop: '1px dashed var(--border-paper)' }}
            >
              <span>收支盈亏预估</span>
              <strong style={{ color: forecast.net >= 0 ? 'var(--jade)' : 'var(--vermilion)' }}>
                {forecast.net >= 0 ? `+${forecast.net}` : forecast.net} 万
              </strong>
            </div>
            <div className="finance-line" style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
              <span>私库内帑现存</span>
              <strong>{Math.round(game.fiscal.neitang)} 万两</strong>
            </div>
            {game.fiscal.paperMoneyInflation > 0 && (
              <div className="finance-line" style={{ color: 'var(--ochre)' }}>
                <span>宝钞通胀反噬</span>
                <strong>{game.fiscal.paperMoneyInflation}%</strong>
              </div>
            )}
          </div>

          <div className="section-subhead">
            <span>度支与救急御旨</span>
            <span>余 {game.actionPoints} 点</span>
          </div>

          <div className="policy-btn-list">
            <div className="policy-item">
              <div className="policy-item-info">
                <strong>发内帑贴补太仓</strong>
                <span>{game.fiscal.neitang < MIN_DISBURSEMENT ? '内帑不足 10 万两' : `私库拨 ${transferAmount(game)} 万两救公库并增威望`}</span>
              </div>
              <button
                id="btn-policy-neitang"
                type="button"
                className="btn btn-sm btn-vermilion"
                disabled={game.actionPoints < 1 || game.fiscal.neitang < MIN_DISBURSEMENT}
                onClick={() =>
                  executeImperialDecree(
                    '发内帑贴补太仓',
                    1,
                    [transferOrder],
                    '帝发内帑私蓄贴补太仓，朝野动容。',
                    'fiscal',
                  )
                }
              >
                拨银 (1点)
              </button>
            </div>
            <SiegeBrief game={game} />

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>三饷加派（第 {game.fiscal.sanxiangLevel} / 3 级）</strong>
                <span>加饷救燃眉但逼反饥民</span>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  id="btn-sanxiang-down"
                  type="button"
                  className="btn btn-sm"
                  disabled={game.actionPoints < 1 || game.fiscal.sanxiangLevel <= 0}
                  onClick={() =>
                    executeImperialDecree(
                      '减免三饷',
                      1,
                      [{ type: 'ADJUST_SANXIANG', delta: -1 }],
                      '帝体恤苍生，敕减三饷加派一级。',
                      'fiscal',
                    )
                  }
                >
                  减
                </button>
                <button
                  id="btn-sanxiang-up"
                  type="button"
                  className="btn btn-sm"
                  disabled={game.actionPoints < 1 || game.fiscal.sanxiangLevel >= 3}
                  onClick={() =>
                    executeImperialDecree(
                      '加派三饷',
                      1,
                      [{ type: 'ADJUST_SANXIANG', delta: 1 }],
                      '边费急迫，帝忍痛再加三饷一级。',
                      'fiscal',
                    )
                  }
                >
                  加
                </button>
              </div>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>暗筹南京留都后路</strong>
                <span>筹备 {game.southernPrep}%（≥70 可南迁）· 需太仓 {SOUTHERN_PREP_COST} 万两</span>
                {game.fiscal.taicang < SOUTHERN_PREP_COST && (
                  <span>{game.fiscal.taicang <= 0 ? '太仓无银，暂缓整备' : `仅可拨 ${Math.round(game.fiscal.taicang)} 万两，筹备减缓`}</span>
                )}
              </div>
              <button
                id="btn-policy-southern"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.southernPrep >= 100 || game.fiscal.taicang <= 0}
                onClick={() =>
                  executeImperialDecree(
                    '暗筹南京留都',
                    1,
                    [{ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true }],
                    '帝密敕南京兵部暗蓄漕船粮秣以备不虞。',
                    'decree',
                  )
                }
              >
                整备 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>颁行大明宝钞应急</strong>
                <span>立得 60 万两折银，引发通胀</span>
              </div>
              <button
                id="btn-policy-papermoney"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.fiscal.paperMoneyInflation >= 80}
                onClick={() =>
                  executeImperialDecree(
                    '印行大明宝钞',
                    1,
                    [{ type: 'POLICY_TOGGLE', policy: 'issue_paper_money', value: true }],
                    '太仓无计，帝强颁大明宝钞应急，物价旋涨。',
                    'fiscal',
                  )
                }
              >
                印钞 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>疏浚大运河漕运</strong>
                <span>当前 {canalHealth}/100（12 万两，+14）</span>
              </div>
              <button
                id="btn-policy-canal"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.fiscal.taicang < 12 || canalHealth >= 100}
                onClick={() =>
                  executeImperialDecree(
                    '疏浚江南漕运',
                    1,
                    [
                      {
                        type: 'ALLOCATE_SILVER',
                        treasury: 'taicang',
                        direction: 'spend',
                        tier: 'tiny',
                        reason: '疏浚大运河漕道',
                      },
                      { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
                    ],
                    '帝敕河道总督拨银十二万两急浚大运河淤道，以保北运漕粮。',
                    'fiscal',
                  )
                }
              >
                疏浚 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>宣太医调养龙体</strong>
                <span>龙体 +10，微降猜忌与过劳</span>
              </div>
              <button
                id="btn-policy-rest"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1}
                onClick={() =>
                  executeImperialDecree(
                    '宣太医调养龙体',
                    1,
                    [
                      { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
                      { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
                      { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
                    ],
                    '帝稍节宵衣之劳，宣太医诊脉调息，圣心微舒。',
                    'decree',
                  )
                }
              >
                调养 (1点)
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Five Multi-Stage Imperial Reforms Tug-of-War */}
        <div className="reforms-right-col">
          <div className="section-subhead reform-section-header">
            <span>
              五项中兴变法拉锯（{enactedCount}/{REFORM_IDS.length}）
            </span>
            <div className="reform-tier-switcher" role="group" aria-label="变法推进力度">
              {REFORM_TIER_OPTIONS.map((opt) => {
                const isSelected = selectedTier === opt.tier
                return (
                  <button
                    key={opt.tier}
                    id={`btn-reform-tier-${opt.tier}`}
                    type="button"
                    className={`reform-tier-btn ${isSelected ? 'active' : ''}`}
                    aria-pressed={isSelected}
                    title={`${opt.label}推进（${opt.intensityDesc}）：强推约 ${opt.pushSilver} 万，缓进妥协约 ${opt.compromiseSilver} 万`}
                    onClick={() => setSelectedTier(opt.tier)}
                  >
                    {opt.shortLabel}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="reforms-list">
            {REFORM_IDS.map((reformId) => {
              const reform = game.reforms?.[reformId]
              if (!reform) return null
              const statusBadge = getReformStatusBadge(reform.status)
              const isEnacted = reform.status === 'enacted'
              const pendingCrisis = !isEnacted ? (reform.pendingCrisis ?? null) : null
              const highResistance = !isEnacted && (reform.resistance >= 65 || Boolean(pendingCrisis))
              const opposingFaction = game.factions[reform.opposingFaction]
              const opposingName = opposingFaction?.shortName ?? '反对派'
              const sponsor = evaluateReformSponsor(game, reform.id)
              const enactedLedger = isEnacted ? getEnactedReformLedger(game, reform.id) : null

              const neitang = Math.round(game.fiscal.neitang)
              const canAffordAuditEscort = game.fiscal.neitang >= 8
              const push = previewReformFunding(game, reform.id, 'push', selectedTier)
              const compromise = previewReformFunding(game, reform.id, 'compromise', selectedTier)
              const concede = previewReformFunding(game, reform.id, 'concede')
              const consolidateDisabled = game.actionPoints < 1 || reform.resistance <= 5

              return (
                <div
                  key={reform.id}
                  id={`reform-card-${reform.id}`}
                  className={`reform-row ${isEnacted ? 'enacted' : highResistance ? 'high-risk' : ''}${pendingCrisis ? ' has-crisis' : ''}`}
                >
                  <div className="reform-row-head">
                    <div>
                      <strong className="reform-name">{reform.name}</strong>
                      <span className="reform-meta-sub">
                        掣肘：{opposingName} ·{' '}
                        {isEnacted ? '成法行世（免推行费）' : `季耗 ${reform.quarterlyCost} 万`}
                      </span>
                    </div>
                    <span
                      className={statusBadge.className}
                      style={{ fontSize: '0.67rem', padding: '1px 6px' }}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <div className="reform-desc">{reform.description}</div>

                  {/* Sponsor Minister & Office Synergy Strip */}
                  <div
                    className="reform-sponsor-row"
                    title={`主理官署：${sponsor.officeLabel}（${sponsor.ministerName}）· 推进倍率 ×${sponsor.speedMultiplier.toFixed(2)}，阻力修正 ${sponsor.resistanceDelta > 0 ? `+${sponsor.resistanceDelta}` : sponsor.resistanceDelta}。于【六部朝堂】任免相应官署大臣可改变协同效率。`}
                  >
                    <span className="reform-sponsor-main">
                      <Landmark size={12} style={{ flexShrink: 0 }} />
                      <span>主理：{sponsor.officeLabel}</span>
                      <strong>{sponsor.ministerName}</strong>
                    </span>
                    <span className={`reform-sponsor-badge tone-${sponsor.tone}`}>
                      {sponsor.bonusLabel}
                    </span>
                  </div>

                  {isEnacted ? (
                    <>
                      <div className="reform-enacted-ledger">
                        <ScrollText size={13} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <span>{enactedLedger}</span>
                      </div>

                      <div className="reform-enacted-actions">
                        <button
                          id={`btn-reform-consolidate-${reform.id}`}
                          type="button"
                          className="btn btn-sm btn-gold"
                          disabled={consolidateDisabled}
                          title={
                            reform.resistance <= 5
                              ? '残余阻力已降至 5 以下，成法稳固无虞'
                              : `巩固成例（1 政令点）：重申御旨进一步消减残余阻力 -10（当前余阻 ${reform.resistance}）`
                          }
                          onClick={() =>
                            executeImperialDecree(
                              `巩固「${reform.shortName}」成例`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'push',
                                  tier: 'tiny',
                                },
                              ],
                              `帝重申「${reform.name}」成例，严饬内外衙门一体恪遵，残余阻力大减。`,
                              'reform',
                            )
                          }
                        >
                          巩固成例{reform.resistance <= 5 ? '（已固）' : ' (1点)'}
                        </button>

                        <button
                          id={`btn-reform-repeal-${reform.id}`}
                          type="button"
                          className="btn-link-ink btn-link-crimson"
                          disabled={game.actionPoints < 1}
                          title={`紧急暂罢（1 政令点）：危局时权宜暂罢成法，立即安抚${opposingName}满意 +12、降阻 -30（威望 -6），保留 50% 进度以待东山再起`}
                          onClick={() =>
                            executeImperialDecree(
                              `紧急暂罢「${reform.shortName}」`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'suspend',
                                  tier: 'medium',
                                },
                              ],
                              `因时局危迫，帝权宜敕令暂罢「${reform.name}」以安抚${opposingName}，保留半数规制以待东山再起。`,
                              'reform',
                            )
                          }
                        >
                          紧急暂罢 (1点)
                        </button>

                        <span
                          className="reform-enacted-res"
                          title="成法后残余阻力每季自动递减，亦可通过「巩固成例」主动消弭"
                        >
                          残余阻力 {reform.resistance}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="reform-dual-bars">
                        <div className="reform-meters">
                          <div className="reform-meter-meta">
                            <span>变法进度</span>
                            <strong style={{ color: 'var(--jade)' }}>{reform.progress}%</strong>
                          </div>
                          <div className="stat-bar-track">
                            <div
                              className="stat-bar-fill fill-jade"
                              style={{ width: `${reform.progress}%` }}
                            />
                          </div>
                        </div>

                        <div className="reform-meters">
                          <div className="reform-meter-meta">
                            <span>派系阻力</span>
                            <strong
                              style={{
                                color: highResistance ? 'var(--vermilion)' : 'var(--ochre)',
                              }}
                            >
                              {reform.resistance}
                              {highResistance ? ' · 高危' : ''}
                            </strong>
                          </div>
                          <div className="stat-bar-track">
                            <div
                              className={`stat-bar-fill ${highResistance ? 'fill-vermilion' : 'fill-ochre'}`}
                              style={{ width: `${reform.resistance}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {pendingCrisis && (
                        <div
                          id={`reform-crisis-${reform.id}`}
                          className="reform-crisis-box"
                          role="alert"
                        >
                          <div className="reform-crisis-head">
                            <span className="reform-crisis-title">
                              <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                              <strong>{pendingCrisis.title}</strong>
                            </span>
                            <span className="reform-crisis-turn">
                              {formatImperialDate(pendingCrisis.triggeredTurn)} · 危机待决
                            </span>
                          </div>
                          <div className="reform-crisis-summary">{pendingCrisis.summary}</div>
                          <div className="reform-crisis-actions">
                            <button
                              id={`btn-reform-crisis-crackdown-${reform.id}`}
                              type="button"
                              className="btn btn-sm btn-vermilion reform-crisis-btn"
                              disabled={game.actionPoints < 1}
                              title="严办阻挠（1 政令点）：破除停滞，进 +12%、阻 -14、威望 +3，但反对派满意 -10、朝堂寒心 +6"
                              onClick={() =>
                                executeImperialDecree(
                                  `严办「${reform.shortName}」阻挠`,
                                  1,
                                  [
                                    {
                                      type: 'RESOLVE_REFORM_CRISIS',
                                      reform: reform.id,
                                      mode: 'crackdown',
                                    },
                                  ],
                                  `帝震怒严办「${reform.name}」阻挠之徒，法司拿问首恶，变法强行续推。`,
                                  'reform',
                                )
                              }
                            >
                              <span className="reform-crisis-btn-label">严办阻挠 (1点)</span>
                              <span className="reform-crisis-btn-meta">
                                进+12% 阻-14 · 寒心+6 威望+3
                              </span>
                            </button>

                            <button
                              id={`btn-reform-crisis-concede-${reform.id}`}
                              type="button"
                              className="btn btn-sm reform-crisis-btn"
                              disabled={game.actionPoints < 1 || !concede.paid}
                              title={concede.summary}
                              onClick={() =>
                                executeImperialDecree(
                                  `让利疏通「${reform.shortName}」`,
                                  1,
                                  [
                                    {
                                      type: 'RESOLVE_REFORM_CRISIS',
                                      reform: reform.id,
                                      mode: 'concede',
                                    },
                                  ],
                                  `帝拨太仓银${concede.paid}万两让利安抚${opposingName}，以解「${reform.name}」受阻风波。`,
                                  'reform',
                                )
                              }
                            >
                              <span className="reform-crisis-btn-label">让利疏通 (1点)</span>
                              <span className="reform-crisis-btn-meta">
                                实拨 {concede.paid} 万 · 应拨 {concede.cost} 万
                              </span>
                            </button>

                            <button
                              id={`btn-reform-crisis-escort-${reform.id}`}
                              type="button"
                              className="btn btn-sm btn-gold reform-crisis-btn"
                              disabled={game.actionPoints < 1 || !canAffordAuditEscort}
                              title={
                                canAffordAuditEscort
                                  ? '厂卫督办（1 政令点）：拨内帑 8 万两遣缇骑督办，进 +14%、阻 -18，但猜忌 +5、宦官势力 +4、东林满意 -6'
                                  : `内帑不足 8 万两（现存 ${neitang} 万），无法启用厂卫督办`
                              }
                              onClick={() =>
                                executeImperialDecree(
                                  `厂卫督办「${reform.shortName}」`,
                                  1,
                                  [
                                    {
                                      type: 'RESOLVE_REFORM_CRISIS',
                                      reform: reform.id,
                                      mode: 'audit_escort',
                                    },
                                  ],
                                  `帝自内帑拨银八万两遣厂卫督办「${reform.name}」，强破官场掣肘。`,
                                  'reform',
                                )
                              }
                            >
                              <span className="reform-crisis-btn-label">厂卫督办 (1点)</span>
                              <span className="reform-crisis-btn-meta">
                                {canAffordAuditEscort
                                  ? '内帑8万 进+14% · 阻-18 猜忌+5'
                                  : `内帑不足8万（现${neitang}万）`}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="reform-desc">
                        <div>利害 · {REFORM_INTERESTS[reform.id].loss}。反对派满意低于 35 时强推阻力加重。</div>
                        <div>强推 · {push.summary}</div>
                        <div>妥协 · {compromise.summary}</div>
                        {pendingCrisis && <div>让利 · {concede.summary}</div>}
                      </div>
                      <div className="reform-actions">
                        <button
                          id={`btn-reform-push-${reform.id}`}
                          type="button"
                          className="btn btn-sm btn-vermilion"
                          disabled={game.actionPoints < 1 || !push.paid}
                          title={push.summary}
                          onClick={() =>
                            executeImperialDecree(
                              `${activeTier.label}强推「${reform.shortName}」`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'push',
                                  tier: selectedTier,
                                },
                              ],
                              `帝力排众议，以「${activeTier.label}」力度下旨强推「${reform.name}」变法。`,
                              'reform',
                            )
                          }
                        >
                          强推·{activeTier.label} {push.paid}万 (1点)
                        </button>

                        <button
                          id={`btn-reform-compromise-${reform.id}`}
                          type="button"
                          className="btn btn-sm"
                          disabled={game.actionPoints < 1 || !compromise.paid}
                          title={compromise.summary}
                          onClick={() =>
                            executeImperialDecree(
                              `${activeTier.label}妥协疏通「${reform.shortName}」`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'compromise',
                                  tier: selectedTier,
                                },
                              ],
                              `帝以「${activeTier.label}」尺度略作让步疏通${opposingName}，缓进「${reform.name}」以消弭阻力。`,
                              'reform',
                            )
                          }
                        >
                          缓进妥协 {compromise.paid}万 (1点)
                        </button>

                        <button
                          id={`btn-reform-suspend-${reform.id}`}
                          type="button"
                          className="btn-link-ink"
                          disabled={
                            (reform.status === 'idle' && reform.progress === 0) ||
                            reform.status === 'aborted'
                          }
                          title="暂缓变法：不耗政令点，立即大幅降阻 -30 并安抚反对派（进度略退 -10%，清危机）"
                          onClick={() =>
                            executeImperialDecree(
                              `暂缓「${reform.shortName}」`,
                              0,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'suspend',
                                  tier: 'small',
                                },
                              ],
                              `恐激变生乱，帝敕令暂缓「${reform.name}」改制。`,
                              'reform',
                            )
                          }
                        >
                          暂缓
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </GameWindow>
  )
}
