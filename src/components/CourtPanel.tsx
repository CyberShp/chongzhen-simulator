import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Coins,
  Gauge,
  MessageSquareQuote,
  Newspaper,
  Scale,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { getActiveRivalConflicts } from '../engine/actions'
import { OFFICE_LABELS } from '../engine/dateUtils'
import { countEnactedReforms, REFORM_IDS } from '../engine/reforms'
import { estimateQuarterlyFinance } from '../engine/turnResolver'
import type { FactionId, OfficeId, ReformId, ReformState } from '../engine/types'
import { useGameStore } from '../store/gameStore'

type DrawerTab = 'court' | 'fiscal' | 'gazette'

const REFORM_ENACTED_BENEFITS: Record<ReformId, string> = {
  maritime_trade: '永久生效：市舶关税每季稳入太仓，助推西学与漕运',
  commercial_tax: '永久生效：江南士绅商税每季巨额入库，缓解三饷压力',
  western_firearms: '永久生效：红夷炮局与甘薯农政常设，战力抗灾双升',
  clan_stipend_cut: '永久生效：宗室自食其力，每季为国库常省 16 万两',
  jingying_overhaul: '永久生效：京营战力大振、季饷降至 11 万两',
}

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

export function CourtPanel() {
  const [tab, setTab] = useState<DrawerTab>('court')
  const [expandedOffice, setExpandedOffice] = useState<OfficeId | null>('grand_secretary')
  const [summonTopic, setSummonTopic] = useState('筹措边饷与平定流寇')

  const game = useGameStore((s) => s.game)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)
  const summonCustomAudience = useGameStore((s) => s.summonCustomAudience)

  const forecast = estimateQuarterlyFinance(game)
  const officeIds = Object.keys(game.offices) as OfficeId[]
  const factionIds = Object.keys(game.factions) as FactionId[]
  const rivalConflicts = getActiveRivalConflicts(game)
  const efficiencyPct = Math.round((game.executionEfficiency ?? 0.85) * 100)
  const activeOfficeMinisterIds = new Set(
    officeIds.map((o) => game.offices[o]).filter((id): id is string => Boolean(id)),
  )
  const enactedCount = countEnactedReforms(game)
  const canalHealth = game.grainCanalHealth ?? 70

  const candidates = Object.values(game.ministers).filter(
    (m) => (m.status === 'idle' || m.status === 'dismissed') && m.availableFromTurn <= game.turn,
  )

  const handleSummonActiveCourt = () => {
    const activeIds = officeIds
      .map((o) => game.offices[o])
      .filter((id): id is string => Boolean(id))
      .slice(0, 4)
    if (activeIds.length === 0) return
    summonCustomAudience(summonTopic.trim() || '乾清宫国是廷议', activeIds)
  }

  return (
    <aside className="right-column">
      <section className="paper-panel">
        <div className="drawer-tabs" role="tablist">
          <button
            id="tab-drawer-court"
            type="button"
            role="tab"
            aria-selected={tab === 'court'}
            className={`drawer-tab ${tab === 'court' ? 'active' : ''}`}
            onClick={() => setTab('court')}
          >
            <Users size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            朝堂人事
          </button>
          <button
            id="tab-drawer-fiscal"
            type="button"
            role="tab"
            aria-selected={tab === 'fiscal'}
            className={`drawer-tab ${tab === 'fiscal' ? 'active' : ''}`}
            onClick={() => setTab('fiscal')}
          >
            <Coins size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            户部国策
          </button>
          <button
            id="tab-drawer-gazette"
            type="button"
            role="tab"
            aria-selected={tab === 'gazette'}
            className={`drawer-tab ${tab === 'gazette' ? 'active' : ''}`}
            onClick={() => setTab('gazette')}
          >
            <Newspaper size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            京报舆情
          </button>
        </div>

        <div className="panel-body">
          {/* TAB 1: COURT FACTIONS, EFFICIENCY, RIVAL CONFLICTS & EXPANDABLE OFFICE PLAQUES */}
          {tab === 'court' && (
            <div>
              {/* Execution Efficiency & Active Rival Conflicts Strip */}
              <div className={`efficiency-banner ${efficiencyPct < 72 ? 'danger' : ''}`}>
                <div className="efficiency-banner-head">
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}>
                    <Gauge size={14} color={efficiencyPct < 72 ? '#9d2820' : '#285d4b'} />
                    政令通达率
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <strong style={{ color: efficiencyPct < 72 ? 'var(--vermilion)' : 'var(--jade)' }}>
                      {efficiencyPct}%
                    </strong>
                    {efficiencyPct < 72 ? (
                      <span className="seal-stamp seal-stamp-solid" style={{ fontSize: '0.66rem', padding: '0 5px' }}>
                        阳奉阴违
                      </span>
                    ) : (
                      <span className="seal-stamp seal-stamp-jade" style={{ fontSize: '0.66rem', padding: '0 5px' }}>
                        畅通
                      </span>
                    )}
                  </div>
                </div>
                <div className="stat-bar-track" style={{ margin: '5px 0 6px' }}>
                  <div
                    className={`stat-bar-fill ${efficiencyPct >= 82 ? 'fill-jade' : efficiencyPct >= 72 ? 'fill-gold' : 'fill-vermilion'}`}
                    style={{ width: `${Math.min(100, efficiencyPct)}%` }}
                  />
                </div>
                {rivalConflicts.length > 0 ? (
                  <div className="rival-conflict-alert">
                    <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>
                      <strong>在任政敌内耗（-{Math.min(24, rivalConflicts.length * 6)}%）：</strong>
                      {rivalConflicts.map((pair) => `${pair.a.name} ⚔ ${pair.b.name}`).join('；')}
                    </span>
                  </div>
                ) : (
                  <div className="rival-conflict-ok">在任六部督师无政敌同朝掣肘</div>
                )}
              </div>

              <div style={{ marginBottom: '12px' }}>
                <div className="section-subhead">
                  <span>乾清宫主动召对</span>
                  <span>1 政令点</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="input-summon-topic"
                    type="text"
                    className="form-input"
                    style={{ flex: 1, padding: '6px 9px', fontSize: '0.8rem' }}
                    value={summonTopic}
                    onChange={(e) => setSummonTopic(e.target.value)}
                    placeholder="输入廷议议题…"
                  />
                  <button
                    id="btn-summon-audience"
                    type="button"
                    className="btn btn-sm btn-ebony"
                    disabled={game.actionPoints < 1}
                    onClick={handleSummonActiveCourt}
                  >
                    <MessageSquareQuote size={13} />
                    召对
                  </button>
                </div>
              </div>

              {/* Four Factions */}
              <div className="faction-list">
                <div className="section-subhead">
                  <span>四大派系</span>
                  <span>势力 / 满意度</span>
                </div>
                {factionIds.map((fId) => {
                  const f = game.factions[fId]
                  return (
                    <div key={fId} className="faction-row" title={f.description}>
                      <div className="stat-bar-meta">
                        <strong>{f.shortName}</strong>
                        <span>
                          {f.influence} /{' '}
                          <strong style={{ color: f.satisfaction < 30 ? 'var(--vermilion)' : undefined }}>
                            {f.satisfaction}
                          </strong>
                        </span>
                      </div>
                      <div className="stat-bar-track">
                        <div
                          className={`stat-bar-fill ${fId === 'eunuch' ? 'fill-vermilion' : fId === 'donglin' ? 'fill-ink' : fId === 'nobles' ? 'fill-gold' : 'fill-jade'}`}
                          style={{ width: `${f.influence}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Six Pivotal Offices — Streamlined Expandable Plaques */}
              <div>
                <div className="section-subhead">
                  <span>六大枢要官署</span>
                  <span>点击任免 / 处分</span>
                </div>
                <div className="office-list">
                  {officeIds.map((officeId) => {
                    const mid = game.offices[officeId]
                    const minister = mid ? game.ministers[mid] : null
                    const isOpen = expandedOffice === officeId

                    const rivalItems = (minister?.rivals ?? [])
                      .map((id) => game.ministers[id])
                      .filter((m): m is NonNullable<typeof m> => Boolean(m))
                    const allyItems = (minister?.allies ?? [])
                      .map((id) => game.ministers[id])
                      .filter((m): m is NonNullable<typeof m> => Boolean(m))

                    return (
                      <div key={officeId} className="office-row">
                        <div
                          className="office-row-head"
                          role="button"
                          tabIndex={0}
                          onClick={() => setExpandedOffice(isOpen ? null : officeId)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              setExpandedOffice(isOpen ? null : officeId)
                            }
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {isOpen ? (
                              <ChevronDown size={13} color="#78695c" />
                            ) : (
                              <ChevronRight size={13} color="#78695c" />
                            )}
                            <span className="office-role-pill">{OFFICE_LABELS[officeId]}</span>
                            <span className="office-minister-name">
                              {minister ? minister.name : '【暂缺】'}
                            </span>
                          </div>
                          {minister && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                              能{minister.ability} · 廉{minister.integrity} · 忠{minister.loyalty}
                            </span>
                          )}
                        </div>

                        {isOpen && (
                          <div className="office-expand-drawer">
                            {minister && (
                              <>
                                <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                                  {minister.bio}
                                </div>

                                {(rivalItems.length > 0 || allyItems.length > 0) && (
                                  <div className="office-relations-box">
                                    {rivalItems.length > 0 && (
                                      <div className="office-rel-line">
                                        <span className="codex-rel-label rival">政敌</span>
                                        <div className="office-rel-tags">
                                          {rivalItems.map((r) => {
                                            const inOffice = activeOfficeMinisterIds.has(r.id)
                                            return (
                                              <span
                                                key={r.id}
                                                className={`codex-rel-tag rival ${inOffice ? 'active-clash' : ''}`}
                                                title={inOffice ? `${r.name}当前同朝在任，正在引发内耗！` : undefined}
                                              >
                                                {r.name}
                                                {inOffice ? '·在任' : ''}
                                              </span>
                                            )
                                          })}
                                        </div>
                                      </div>
                                    )}
                                    {allyItems.length > 0 && (
                                      <div className="office-rel-line">
                                        <span className="codex-rel-label ally">同党</span>
                                        <div className="office-rel-tags">
                                          {allyItems.map((a) => (
                                            <span key={a.id} className="codex-rel-tag ally">
                                              {a.name}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {minister.historicalQuote && (
                                  <div className="office-minister-quote">
                                    「{minister.historicalQuote}」
                                  </div>
                                )}
                              </>
                            )}
                            <div className="office-controls">
                              <select
                                aria-label={`任免${OFFICE_LABELS[officeId]}`}
                                className="mini-select"
                                value=""
                                disabled={game.actionPoints < 1 || candidates.length === 0}
                                onChange={(e) => {
                                  const newId = e.target.value
                                  if (!newId) return
                                  const cand = game.ministers[newId]
                                  executeImperialDecree(
                                    `任免${OFFICE_LABELS[officeId]}`,
                                    1,
                                    [{ type: 'APPOINT_MINISTER', ministerId: newId, office: officeId }],
                                    `帝授${cand.name}为${OFFICE_LABELS[officeId]}。`,
                                    'personnel',
                                  )
                                }}
                              >
                                <option value="">换将 / 补缺 (1点)</option>
                                {candidates.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}（能{c.ability}/廉{c.integrity}）
                                  </option>
                                ))}
                              </select>

                              {minister && (
                                <>
                                  <button
                                    type="button"
                                    className="btn-link-ink"
                                    disabled={game.actionPoints < 1}
                                    onClick={() =>
                                      executeImperialDecree(
                                        `褒奖${minister.name}`,
                                        1,
                                        [{ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure: 'praise' }],
                                        `帝赐御墨褒奖${minister.name}，以安臣心。`,
                                        'personnel',
                                      )
                                    }
                                  >
                                    慰勉
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-link-ink btn-link-crimson"
                                    disabled={game.actionPoints < 1}
                                    title="拿问下狱并抄没其贪墨私产入内帑（大幅增寒心值）"
                                    onClick={() =>
                                      executeImperialDecree(
                                        `抄没${minister.name}`,
                                        1,
                                        [{ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure: 'confiscate' }],
                                        `帝诏锦衣卫拿问${minister.name}并籍其家产入内帑。`,
                                        'personnel',
                                      )
                                    }
                                  >
                                    抄家下狱
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MING FOUR-COLUMN ACCOUNTING LEDGER, 5 REFORMS & IMPERIAL DECREES */}
          {tab === 'fiscal' && (
            <div>
              <div className="finance-forecast-box">
                <div style={{ fontWeight: 700, color: 'var(--bg-ebony)', letterSpacing: '0.06em' }}>
                  太仓银库 · 本季四柱预估
                </div>
                <div className="finance-line">
                  <span>新收实入（扣贪腐漏银 {forecast.leak} 万）</span>
                  <strong style={{ color: 'var(--jade)' }}>+{forecast.income} 万</strong>
                </div>
                <div className="finance-line">
                  <span>开除军政总支出</span>
                  <strong style={{ color: 'var(--vermilion)' }}>-{forecast.expense} 万</strong>
                </div>
                <div
                  className="finance-line"
                  style={{ paddingTop: '5px', borderTop: '1px dashed var(--border-paper)' }}
                >
                  <span>实在盈亏预估</span>
                  <strong style={{ color: forecast.net >= 0 ? 'var(--jade)' : 'var(--vermilion)' }}>
                    {forecast.net >= 0 ? `+${forecast.net}` : forecast.net} 万
                  </strong>
                </div>
                {game.fiscal.paperMoneyInflation > 0 && (
                  <div className="finance-line" style={{ color: 'var(--ochre)' }}>
                    <span>宝钞通胀反噬</span>
                    <strong>{game.fiscal.paperMoneyInflation}%</strong>
                  </div>
                )}
              </div>

              {/* Five Multi-Stage Imperial Reforms Tug-of-War */}
              <div className="reforms-section">
                <div className="section-subhead">
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Scale size={13} color="#9d2820" />
                    五项中兴变法拉锯
                  </span>
                  <span>
                    已颁行 {enactedCount}/{REFORM_IDS.length}
                  </span>
                </div>

                <div className="reforms-list">
                  {REFORM_IDS.map((reformId) => {
                    const reform = game.reforms?.[reformId]
                    if (!reform) return null
                    const statusBadge = getReformStatusBadge(reform.status)
                    const isEnacted = reform.status === 'enacted'
                    const highResistance = !isEnacted && reform.resistance >= 65
                    const opposingName = game.factions[reform.opposingFaction]?.shortName ?? '反对派'

                    return (
                      <div
                        key={reform.id}
                        id={`reform-card-${reform.id}`}
                        className={`reform-row ${isEnacted ? 'enacted' : highResistance ? 'high-risk' : ''}`}
                      >
                        <div className="reform-row-head">
                          <div>
                            <strong className="reform-name">{reform.name}</strong>
                            <span className="reform-meta-sub">
                              掣肘：{opposingName} · 季耗 {reform.quarterlyCost}万
                            </span>
                          </div>
                          <span className={statusBadge.className} style={{ fontSize: '0.67rem', padding: '1px 6px' }}>
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="reform-desc">{reform.description}</div>

                        {isEnacted ? (
                          <div className="reform-enacted-note">
                            {REFORM_ENACTED_BENEFITS[reform.id]}
                          </div>
                        ) : (
                          <>
                            <div className="reform-meters">
                              <div className="reform-meter-meta">
                                <span>进度 {reform.progress}%</span>
                                <span
                                  style={{
                                    color: highResistance ? 'var(--vermilion)' : 'var(--ink-secondary)',
                                    fontWeight: highResistance ? 700 : 500,
                                  }}
                                >
                                  阻力 {reform.resistance}
                                  {highResistance ? '（高危反噬）' : ''}
                                </span>
                              </div>
                              <div className="stat-bar-track">
                                <div
                                  className="stat-bar-fill fill-jade"
                                  style={{ width: `${reform.progress}%` }}
                                />
                              </div>
                            </div>

                            <div className="reform-actions">
                              <button
                                id={`btn-reform-push-${reform.id}`}
                                type="button"
                                className="btn btn-sm btn-vermilion"
                                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                                disabled={game.actionPoints < 1}
                                title="强推硬闯：进度大增，耗太仓约 14 万两，但反对派阻力激增"
                                onClick={() =>
                                  executeImperialDecree(
                                    `强推「${reform.shortName}」`,
                                    1,
                                    [
                                      {
                                        type: 'ADVANCE_REFORM',
                                        reform: reform.id,
                                        stance: 'push',
                                        tier: 'medium',
                                      },
                                    ],
                                    `帝力排众议，下旨强推「${reform.name}」变法。`,
                                    'reform',
                                  )
                                }
                              >
                                强推 (1点)
                              </button>

                              <button
                                id={`btn-reform-compromise-${reform.id}`}
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                                disabled={game.actionPoints < 1}
                                title="缓进妥协：大幅化解朝野阻力并小幅推进进度"
                                onClick={() =>
                                  executeImperialDecree(
                                    `妥协疏通「${reform.shortName}」`,
                                    1,
                                    [
                                      {
                                        type: 'ADVANCE_REFORM',
                                        reform: reform.id,
                                        stance: 'compromise',
                                        tier: 'medium',
                                      },
                                    ],
                                    `帝略作让步疏通${opposingName}，缓进「${reform.name}」以消弭阻力。`,
                                    'reform',
                                  )
                                }
                              >
                                缓进妥协 (1点)
                              </button>

                              <button
                                id={`btn-reform-suspend-${reform.id}`}
                                type="button"
                                className="btn-link-ink"
                                disabled={
                                  (reform.status === 'idle' && reform.progress === 0) ||
                                  reform.status === 'aborted'
                                }
                                title="暂缓变法：不耗政令点，立即大幅降阻并安抚反对派（进度略退）"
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

              <div className="section-subhead" style={{ marginTop: '14px' }}>
                <span>常设度支与救急御旨</span>
              </div>

              <div className="policy-btn-list">
                <div className="policy-item">
                  <div className="policy-item-info">
                    <strong>发内帑贴补太仓</strong>
                    <span>私库拨 55 万两救公库并增威望</span>
                  </div>
                  <button
                    id="btn-policy-neitang"
                    type="button"
                    className="btn btn-sm btn-vermilion"
                    disabled={game.actionPoints < 1 || game.fiscal.neitang < 10}
                    onClick={() =>
                      executeImperialDecree(
                        '发内帑贴补太仓',
                        1,
                        [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }],
                        '帝发内帑私蓄贴补太仓，朝野动容。',
                        'fiscal',
                      )
                    }
                  >
                    拨银 (1点)
                  </button>
                </div>

                <div className="policy-item">
                  <div className="policy-item-info">
                    <strong>三饷加派（第 {game.fiscal.sanxiangLevel} / 3 级）</strong>
                    <span>加饷救燃眉但逼反饥民，减饷缓民怨</span>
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
                    <span>当前筹备 {game.southernPrep}%（≥70 可南迁续命）</span>
                  </div>
                  <button
                    id="btn-policy-southern"
                    type="button"
                    className="btn btn-sm"
                    disabled={game.actionPoints < 1 || game.southernPrep >= 100}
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
                    <span>立得 60 万两折银，然引发通胀</span>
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
                    <strong>疏浚江南大运河漕运</strong>
                    <span>
                      当前命脉 {canalHealth}/100（拨太仓 12 万两，漕运 +14）
                    </span>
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
                    <span>恢复龙体 +10，微降猜忌与过劳</span>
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
          )}

          {/* TAB 3: WOODBLOCK GAZETTE BROADSHEET */}
          {tab === 'gazette' && (
            <div>
              <div className="section-subhead">
                <span>本季《京报》舆情</span>
                <span>朝野坊间清议</span>
              </div>
              {game.gazette.map((g, i) => (
                <div key={i} className="gazette-card">
                  <div className="gazette-source">【{g.source}】</div>
                  <p className="gazette-text">{g.text}</p>
                </div>
              ))}

              <div
                style={{
                  marginTop: '14px',
                  paddingTop: '12px',
                  borderTop: '1px dashed var(--border-paper)',
                }}
              >
                <div className="section-subhead">
                  <span>近期起居注摘录</span>
                </div>
                {game.chronicle.slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    style={{
                      fontSize: '0.76rem',
                      lineHeight: 1.6,
                      color: 'var(--ink-secondary)',
                      marginBottom: '6px',
                    }}
                  >
                    <strong style={{ color: 'var(--vermilion)' }}>[{c.dateLabel}]</strong> {c.text}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </aside>
  )
}
