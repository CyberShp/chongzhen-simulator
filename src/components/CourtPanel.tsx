import { ChevronDown, ChevronRight, Coins, MessageSquareQuote, Newspaper, Users } from 'lucide-react'
import { useState } from 'react'
import { OFFICE_LABELS } from '../engine/dateUtils'
import { estimateQuarterlyFinance } from '../engine/turnResolver'
import type { FactionId, OfficeId } from '../engine/types'
import { useGameStore } from '../store/gameStore'

type DrawerTab = 'court' | 'fiscal' | 'gazette'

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
          {/* TAB 1: COURT FACTIONS & CLEAN EXPANDABLE OFFICE PLAQUES */}
          {tab === 'court' && (
            <div>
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
                              <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                                {minister.bio}
                              </div>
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

          {/* TAB 2: MING FOUR-COLUMN ACCOUNTING LEDGER & POLICIES */}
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
                    <strong>东南开海征商税</strong>
                    <span>{game.fiscal.maritimeTradeOpen ? '已开海（每季稳收番银）' : '弛禁增收蓄水师，东林微辞'}</span>
                  </div>
                  <button
                    id="btn-policy-maritime"
                    type="button"
                    className="btn btn-sm"
                    disabled={game.actionPoints < 1}
                    onClick={() =>
                      executeImperialDecree(
                        game.fiscal.maritimeTradeOpen ? '重申海禁' : '诏开海禁',
                        1,
                        [
                          {
                            type: 'POLICY_TOGGLE',
                            policy: 'maritime_trade',
                            value: !game.fiscal.maritimeTradeOpen,
                          },
                        ],
                        game.fiscal.maritimeTradeOpen
                          ? '帝复申祖宗海禁。'
                          : '帝力排清议，开东南海禁征商税。',
                        'fiscal',
                      )
                    }
                  >
                    {game.fiscal.maritimeTradeOpen ? '停开' : '开海 (1点)'}
                  </button>
                </div>

                <div className="policy-item">
                  <div className="policy-item-info">
                    <strong>江南商税与清丈</strong>
                    <span>{game.fiscal.commercialTaxActive ? '已推行（重创既得利益）' : '每季大增银两，东林勋贵暴怒'}</span>
                  </div>
                  <button
                    id="btn-policy-commercial"
                    type="button"
                    className="btn btn-sm"
                    disabled={game.actionPoints < 1}
                    onClick={() =>
                      executeImperialDecree(
                        game.fiscal.commercialTaxActive ? '暂缓商税' : '推行江南商税',
                        1,
                        [
                          {
                            type: 'POLICY_TOGGLE',
                            policy: 'commercial_tax',
                            value: !game.fiscal.commercialTaxActive,
                          },
                        ],
                        game.fiscal.commercialTaxActive
                          ? '帝暂缓江南商税以抚士林。'
                          : '帝敕征江南商税，向士绅财阀开刀。',
                        'fiscal',
                      )
                    }
                  >
                    {game.fiscal.commercialTaxActive ? '暂缓' : '开征 (1点)'}
                  </button>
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
