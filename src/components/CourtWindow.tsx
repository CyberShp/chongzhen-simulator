import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Gauge,
  Landmark,
  MessageSquareQuote,
} from 'lucide-react'
import { useState } from 'react'
import { getActiveRivalConflicts } from '../engine/actions'
import { OFFICE_LABELS } from '../engine/dateUtils'
import type { FactionId, OfficeId } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'
import { MinisterPortrait } from './MinisterPortrait'

export function CourtWindow() {
  const [expandedOffice, setExpandedOffice] = useState<OfficeId | null>('grand_secretary')
  const [summonTopic, setSummonTopic] = useState('筹措边饷与平定流寇')
  const [selectedSummonIds, setSelectedSummonIds] = useState<string[]>([])

  const game = useGameStore((s) => s.game)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)
  const summonCustomAudience = useGameStore((s) => s.summonCustomAudience)

  const officeIds = Object.keys(game.offices) as OfficeId[]
  const factionIds = Object.keys(game.factions) as FactionId[]
  const rivalConflicts = getActiveRivalConflicts(game)
  const efficiencyPct = Math.round((game.executionEfficiency ?? 0.85) * 100)
  const activeOfficeMinisterIds = new Set(
    officeIds.map((o) => game.offices[o]).filter((id): id is string => Boolean(id)),
  )
  const activeOfficeList = officeIds
    .map((o) => game.offices[o])
    .filter((id): id is string => Boolean(id && game.ministers[id]))

  const effectiveSummonIds =
    selectedSummonIds.filter((id) => activeOfficeList.includes(id)).length >= 2
      ? selectedSummonIds.filter((id) => activeOfficeList.includes(id)).slice(0, 4)
      : activeOfficeList.slice(0, 4)

  const candidates = Object.values(game.ministers).filter(
    (m) => (m.status === 'idle' || m.status === 'dismissed') && m.availableFromTurn <= game.turn,
  )

  const toggleSummonMinister = (id: string) => {
    const base = effectiveSummonIds
    if (base.includes(id)) {
      if (base.length <= 2) return
      setSelectedSummonIds(base.filter((x) => x !== id))
    } else {
      if (base.length >= 4) {
        setSelectedSummonIds([...base.slice(1), id])
      } else {
        setSelectedSummonIds([...base, id])
      }
    }
  }

  const handleSummonActiveCourt = () => {
    if (effectiveSummonIds.length === 0) return
    summonCustomAudience(summonTopic.trim() || '乾清宫国是廷议', effectiveSummonIds)
  }

  return (
    <GameWindow
      id="court"
      title="六部朝堂 · 派系与官署"
      subtitle={`政令通达 ${efficiencyPct}% · 候选名臣 ${candidates.length} 位 · 政敌内耗 ${rivalConflicts.length} 组`}
      icon={<Landmark size={16} />}
      badge={
        efficiencyPct < 72 ? (
          <span className="gw-pill crimson">阳奉阴违</span>
        ) : (
          <span className="gw-pill jade">政令畅通</span>
        )
      }
    >
      <div className="win-stack">
        {/* Top Row: Execution Efficiency + Custom Audience Summon */}
        <div className="court-top-grid">
          <div className={`efficiency-banner ${efficiencyPct < 72 ? 'danger' : ''}`}>
            <div className="efficiency-banner-head">
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}>
                <Gauge size={14} color={efficiencyPct < 72 ? '#ef6c5d' : '#5fd1a4'} />
                政令通达率
              </span>
              <strong style={{ color: efficiencyPct < 72 ? 'var(--vermilion)' : 'var(--jade)' }}>
                {efficiencyPct}%
              </strong>
            </div>
            <div className="stat-bar-track" style={{ margin: '6px 0' }}>
              <div
                className={`stat-bar-fill ${efficiencyPct >= 82 ? 'fill-jade' : efficiencyPct >= 72 ? 'fill-gold' : 'fill-vermilion'}`}
                style={{ width: `${Math.min(100, efficiencyPct)}%` }}
              />
            </div>
            {rivalConflicts.length > 0 ? (
              <div className="rival-conflict-alert">
                <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>同朝政敌内耗（-{Math.min(24, rivalConflicts.length * 6)}%）：</strong>
                  {rivalConflicts.map((pair) => `${pair.a.name} ⚔ ${pair.b.name}`).join('；')}
                </span>
              </div>
            ) : (
              <div className="rival-conflict-ok">六部督师同舟共济，无政敌同朝掣肘</div>
            )}
          </div>

          <div className="hud-card court-summon-card">
            <div className="section-subhead" style={{ marginBottom: '6px' }}>
              <span>乾清宫自由点名召对（选 2–4 人）</span>
              <span>1 政令点</span>
            </div>
            <div className="court-summon-roster">
              {activeOfficeList.map((id) => {
                const m = game.ministers[id]
                const picked = effectiveSummonIds.includes(id)
                return (
                  <button
                    key={id}
                    type="button"
                    className={`summon-chip ${picked ? 'picked' : ''}`}
                    onClick={() => toggleSummonMinister(id)}
                    title={`点击${picked ? '移出' : '加入'}廷议名单`}
                  >
                    {m.name}
                  </button>
                )
              })}
            </div>
            <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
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
                className="btn btn-sm btn-gold"
                disabled={game.actionPoints < 1 || effectiveSummonIds.length === 0}
                onClick={handleSummonActiveCourt}
              >
                <MessageSquareQuote size={13} />
                召对({effectiveSummonIds.length})
              </button>
            </div>
          </div>
        </div>

        {/* Four Factions Horizontal Strip */}
        <section className="hud-card">
          <div className="section-subhead">
            <span>朝堂四大派系制衡</span>
            <span>势力 / 满意度</span>
          </div>
          <div className="faction-grid-4">
            {factionIds.map((fId) => {
              const f = game.factions[fId]
              return (
                <div key={fId} className="faction-tile" title={f.description}>
                  <div className="faction-tile-head">
                    <strong>{f.shortName}</strong>
                    <span style={{ color: f.satisfaction < 30 ? 'var(--vermilion)' : 'var(--ink-secondary)' }}>
                      满 {f.satisfaction}
                    </span>
                  </div>
                  <div className="stat-bar-track">
                    <div
                      className={`stat-bar-fill ${fId === 'eunuch' ? 'fill-vermilion' : fId === 'donglin' ? 'fill-indigo' : fId === 'nobles' ? 'fill-gold' : 'fill-jade'}`}
                      style={{ width: `${f.influence}%` }}
                    />
                  </div>
                  <div className="faction-tile-foot">势力 {f.influence}</div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Six Pivotal Offices — 2-Column Steam Council Grid */}
        <section>
          <div className="section-subhead">
            <span>六大枢要官署（点击展阅生平与任免）</span>
            <span>余 {game.actionPoints} 政令点</span>
          </div>
          <div className="office-grid-2">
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
              const hasActiveClash = rivalItems.some((r) => activeOfficeMinisterIds.has(r.id))

              return (
                <article
                  key={officeId}
                  className={`office-card ${isOpen ? 'expanded' : ''} ${hasActiveClash ? 'clash' : ''}`}
                >
                  <div
                    className="office-card-head"
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedOffice(isOpen ? null : officeId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        setExpandedOffice(isOpen ? null : officeId)
                      }
                    }}
                  >
                    {minister ? (
                      <MinisterPortrait
                        ministerId={minister.id}
                        name={minister.name}
                        size="md"
                        status={minister.status}
                      />
                    ) : (
                      <div className="office-monogram" aria-hidden="true">
                        缺
                      </div>
                    )}
                    <div className="office-card-title-col">
                      <div className="office-card-top-line">
                        <span className="office-role-pill">{OFFICE_LABELS[officeId]}</span>
                        <span className="office-minister-name">
                          {minister ? minister.name : '【暂缺】'}
                        </span>
                      </div>
                      {minister ? (
                        <div className="office-mini-stats">
                          <span>
                            能 <b>{minister.ability}</b>
                          </span>
                          <span>
                            廉{' '}
                            <b style={{ color: minister.integrity < 35 ? 'var(--vermilion)' : undefined }}>
                              {minister.integrity}
                            </b>
                          </span>
                          <span>
                            忠 <b>{minister.loyalty}</b>
                          </span>
                        </div>
                      ) : (
                        <div className="office-mini-stats">亟待陛下简拔贤才补缺</div>
                      )}
                    </div>
                    <span className="office-chevron">
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                  </div>

                  {/* Quick inline rival clash pill even when collapsed */}
                  {hasActiveClash && !isOpen && (
                    <div className="office-clash-mini">
                      ⚔ 与同朝政敌内耗中
                    </div>
                  )}

                  {isOpen && (
                    <div className="office-expand-drawer">
                      {minister && (
                        <>
                          <div className="office-bio-text">{minister.bio}</div>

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
                            <div className="office-minister-quote">「{minister.historicalQuote}」</div>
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
                          <div className="office-btn-pair">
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
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </section>
      </div>
    </GameWindow>
  )
}
