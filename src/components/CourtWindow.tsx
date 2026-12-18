import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Flame,
  Gauge,
  Handshake,
  Landmark,
  Lock,
  MessageSquareQuote,
  ShieldAlert,
  Skull,
} from 'lucide-react'
import { useState } from 'react'
import { getActiveAllySynergies, getActiveRivalConflicts } from '../engine/actions'
import { OFFICE_LABELS } from '../engine/dateUtils'
import type { FactionId, OfficeId } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { JointReview } from './JointReview'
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
  const allySynergies = getActiveAllySynergies(game)
  const allyBonusPct = Math.min(9, allySynergies.length * 3)
  const efficiencyPct = Math.round((game.executionEfficiency ?? 0.85) * 100)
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

  const imprisonedMinisters = Object.values(game.ministers).filter(
    (m) => m.status === 'imprisoned',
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
      subtitle={`政令通达 ${efficiencyPct}% · 候选名臣 ${candidates.length} 位 · 协同 ${allySynergies.length} / 政敌 ${rivalConflicts.length}${imprisonedMinisters.length > 0 ? ` · 诏狱 ${imprisonedMinisters.length} 人` : ''}`}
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
              <div className="rival-conflict-ok">无政敌掣肘，会办者暂息纷争</div>
            )}
            {allySynergies.length > 0 && (
              <div className="ally-synergy-alert">
                <Handshake size={12} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>同党与会办协同（+{allyBonusPct}%）：</strong>
                  {allySynergies.map((pair) => `${pair.a.name} ✦ ${pair.b.name}`).join('；')}
                  {allySynergies.length >= 2 && (
                    <span className="ally-synergy-warn">
                      （注意：同党多人在朝将逐季助长本派势力）
                    </span>
                  )}
                </span>
              </div>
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

        <JointReview />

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
              const hasActiveClash = rivalConflicts.some(({a, b}) => a === minister || b === minister)
              const hasActiveSynergy = allySynergies.some(({a, b}) => a === minister || b === minister)
              const hasEvidence = Boolean(minister && game.flags[`saboteur_exposed_${minister.id}`])

              const sortedCandidates = [...candidates].sort((a, b) => {
                const aPref = a.preferredOffices.includes(officeId) ? 0 : 1
                const bPref = b.preferredOffices.includes(officeId) ? 0 : 1
                if (aPref !== bPref) return aPref - bPref
                return b.ability - a.ability
              })

              return (
                <article
                  key={officeId}
                  className={`office-card ${isOpen ? 'expanded' : ''} ${hasActiveClash ? 'clash' : ''} ${hasEvidence ? 'has-evidence' : ''}`}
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

                  {/* Quick inline status strip (Eastern Depot evidence visible in both collapsed & expanded states) */}
                  {(hasEvidence || (!isOpen && (hasActiveClash || hasActiveSynergy))) && (
                    <div className="office-card-badges">
                      {hasEvidence && (
                        <span
                          className="office-evidence-badge"
                          title="东厂已握其阳奉阴违贪墨铁证：抄家/罢免寒心大减、追赃 +25% 且增威望"
                        >
                          <ShieldAlert size={11} />
                          东厂铁证
                        </span>
                      )}
                      {hasEvidence && isOpen && (
                        <span className="office-evidence-note">
                          已握阳奉阴违贪墨铁证：抄家/罢免寒心大减、追赃 +25% 且增威望
                        </span>
                      )}
                      {!isOpen && hasActiveClash && (
                        <span className="office-clash-tag">⚔ 与同朝政敌内耗中</span>
                      )}
                      {!isOpen && hasActiveSynergy && (
                        <span className="office-synergy-tag">✦ 同朝协同</span>
                      )}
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
                                      const inOffice = rivalConflicts.some(({a, b}) => (a === minister && b === r) || (b === minister && a === r))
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
                                    {allyItems.map((a) => {
                                      const inOffice = allySynergies.some(pair => (pair.a === minister && pair.b === a) || (pair.b === minister && pair.a === a))
                                      return (
                                        <span
                                          key={a.id}
                                          className={`codex-rel-tag ally ${inOffice ? 'active-synergy' : ''}`}
                                          title={
                                            inOffice
                                              ? `${a.name}当前同朝在任，正在提供同党协同（政令通达 +3%）`
                                              : undefined
                                          }
                                        >
                                          {a.name}
                                          {inOffice ? '·同朝' : ''}
                                        </span>
                                      )
                                    })}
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
                          disabled={game.actionPoints < 1 || sortedCandidates.length === 0}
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
                          {sortedCandidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.preferredOffices.includes(officeId) ? '★ ' : ''}
                              {c.name}（能{c.ability}/廉{c.integrity}）
                            </option>
                          ))}
                        </select>

                        {minister && (
                          <div className="office-btn-pair office-discipline-chain">
                            <button
                              type="button"
                              className="btn-link-ink btn-link-jade"
                              disabled={game.actionPoints < 1}
                              title="御墨慰勉：忠诚 +14 · 派系满意 +6 · 寒心 -5（消耗 1 政令点）"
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
                              className="btn-link-ink btn-link-amber"
                              disabled={game.actionPoints < 1}
                              title="严旨切责：忠诚 -8 · 威望 +2 · 寒心 +4（留任戴罪，消耗 1 政令点）"
                              onClick={() =>
                                executeImperialDecree(
                                  `切责${minister.name}`,
                                  1,
                                  [{ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure: 'reprimand' }],
                                  `帝降严旨切责${minister.name}，着其戴罪立功。`,
                                  'personnel',
                                )
                              }
                            >
                              切责
                            </button>
                            <button
                              type="button"
                              className={`btn-link-ink ${hasEvidence ? 'btn-link-evidence-soft' : 'btn-link-ochre'}`}
                              disabled={game.actionPoints < 1}
                              title={
                                hasEvidence
                                  ? '凭东厂铁证免职转入候补：寒心仅 +2 · 派系满意 -4 · 威望 +2（消耗 1 政令点）'
                                  : '温和去职转入候补：忠诚 -18 · 派系满意 -10 · 寒心 +9（消耗 1 政令点）'
                              }
                              onClick={() =>
                                executeImperialDecree(
                                  hasEvidence ? `铁证免职${minister.name}` : `罢免${minister.name}`,
                                  1,
                                  [{ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure: 'dismiss' }],
                                  hasEvidence
                                    ? `帝凭东厂铁证罢免${minister.name}官职，以儆效尤。`
                                    : `帝令${minister.name}致仕罢免，暂归闲散候用。`,
                                  'personnel',
                                )
                              }
                            >
                              {hasEvidence ? '铁证免职' : '致仕罢免'}
                            </button>
                            <button
                              type="button"
                              className={`btn-link-ink ${hasEvidence ? 'btn-link-evidence-hot' : 'btn-link-crimson'}`}
                              disabled={game.actionPoints < 1}
                              title={
                                hasEvidence
                                  ? '凭东厂铁证籍没家产入内帑并下诏狱：寒心仅 +4 · 追赃 +25% · 威望 +3（消耗 1 政令点）'
                                  : '拿问下狱并抄没其贪墨私产入内帑：派系满意 -18 · 寒心 +14（消耗 1 政令点）'
                              }
                              onClick={() =>
                                executeImperialDecree(
                                  hasEvidence ? `铁证抄没${minister.name}` : `抄没${minister.name}`,
                                  1,
                                  [{ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure: 'confiscate' }],
                                  hasEvidence
                                    ? `帝凭东厂铁证诏锦衣卫拿问${minister.name}并籍其家产入内帑。`
                                    : `帝诏锦衣卫拿问${minister.name}并籍其家产入内帑。`,
                                  'personnel',
                                )
                              }
                            >
                              {hasEvidence && <Flame size={11} />}
                              {hasEvidence ? '铁证抄没' : '抄家下狱'}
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

        {/* Jinyiwei Imperial Prison Roster (锦衣卫诏狱名录) */}
        {imprisonedMinisters.length > 0 && (
          <section className="prison-roster-section">
            <div className="section-subhead prison-roster-head">
              <span className="prison-roster-title">
                <Lock size={13} />
                诏狱在押旧臣（{imprisonedMinisters.length} 人）
              </span>
              <span className="prison-roster-hint">锦衣卫北镇抚司 · 均耗 1 政令点</span>
            </div>

            <div className="prison-roster-grid">
              {imprisonedMinisters.map((prisoner) => {
                const factionInfo = game.factions[prisoner.faction]
                const hasPrisonerEvidence = Boolean(game.flags[`saboteur_exposed_${prisoner.id}`])
                const sortedOffices = [...officeIds].sort((a, b) => {
                  const aPref = prisoner.preferredOffices.includes(a) ? 0 : 1
                  const bPref = prisoner.preferredOffices.includes(b) ? 0 : 1
                  return aPref - bPref
                })

                return (
                  <article key={prisoner.id} className="prison-card">
                    <div className="prison-card-main">
                      <MinisterPortrait
                        ministerId={prisoner.id}
                        name={prisoner.name}
                        size="sm"
                        status={prisoner.status}
                      />
                      <div className="prison-card-info">
                        <div className="prison-card-top">
                          <span className="prison-minister-name">{prisoner.name}</span>
                          <span className={`prison-faction-pill faction-${prisoner.faction}`}>
                            {factionInfo?.shortName ?? prisoner.faction}
                          </span>
                          {hasPrisonerEvidence && (
                            <span
                              className="office-evidence-badge"
                              title="东厂已握其贪墨铁证：诏狱处斩寒心减半（+10）且威望 +6"
                            >
                              <ShieldAlert size={10} />
                              东厂铁证
                            </span>
                          )}
                        </div>
                        <div className="office-mini-stats prison-mini-stats">
                          <span>
                            能 <b>{prisoner.ability}</b>
                          </span>
                          <span>
                            廉{' '}
                            <b style={{ color: prisoner.integrity < 35 ? 'var(--vermilion)' : undefined }}>
                              {prisoner.integrity}
                            </b>
                          </span>
                          <span>
                            忠 <b>{prisoner.loyalty}</b>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="prison-card-actions">
                      <button
                        type="button"
                        className="btn-link-ink btn-link-jade"
                        disabled={game.actionPoints < 1}
                        title="平反释出诏狱、转入闲散候补：忠诚 +18 · 派系满意 +8 · 寒心 -7（消耗 1 政令点）"
                        onClick={() =>
                          executeImperialDecree(
                            `平反释狱${prisoner.name}`,
                            1,
                            [{ type: 'DISCIPLINE_MINISTER', ministerId: prisoner.id, measure: 'pardon' }],
                            `帝诏平反${prisoner.name}、释出锦衣卫诏狱，准其戴罪候用。`,
                            'personnel',
                          )
                        }
                      >
                        平反释狱
                      </button>

                      <select
                        aria-label={`破格起复${prisoner.name}至官署`}
                        className="mini-select prison-reappoint-select"
                        value=""
                        disabled={game.actionPoints < 1}
                        title="直接自诏狱破格起复授官：忠诚 +8 · 派系满意 +6 · 载入救臣记忆（消耗 1 政令点）"
                        onChange={(e) => {
                          const targetOffice = e.target.value as OfficeId | ''
                          if (!targetOffice) return
                          executeImperialDecree(
                            `破格起复${prisoner.name}`,
                            1,
                            [{ type: 'APPOINT_MINISTER', ministerId: prisoner.id, office: targetOffice }],
                            `帝破格诏释诏狱旧臣${prisoner.name}，即授${OFFICE_LABELS[targetOffice]}。`,
                            'personnel',
                          )
                        }}
                      >
                        <option value="">破格起复至…</option>
                        {sortedOffices.map((oId) => {
                          const isPref = prisoner.preferredOffices.includes(oId)
                          const currentId = game.offices[oId]
                          const currentHolder = currentId ? game.ministers[currentId]?.name : null
                          return (
                            <option key={oId} value={oId}>
                              {isPref ? '★ ' : ''}
                              {OFFICE_LABELS[oId]}
                              {isPref ? '（适任）' : ''}
                              {currentHolder ? ` · 替${currentHolder}` : ' · 空缺'}
                            </option>
                          )
                        })}
                      </select>

                      <button
                        type="button"
                        className="btn-link-ink btn-link-execute"
                        disabled={game.actionPoints < 1}
                        title={
                          hasPrisonerEvidence
                            ? `⚠ 不可逆处斩警告（凭东厂铁证）：永久处决${prisoner.name}，派系满意 -22 · 势力 -10 · 寒心 +10 · 猜忌 +10 · 威望 +6（消耗 1 政令点）`
                            : `⚠ 不可逆处斩警告：永久处决${prisoner.name}，满朝噤若寒蝉！派系满意 -22 · 势力 -10 · 寒心 +22 · 猜忌 +10 · 威望 +4（消耗 1 政令点）`
                        }
                        onClick={() =>
                          executeImperialDecree(
                            `诏狱处斩${prisoner.name}`,
                            1,
                            [{ type: 'DISCIPLINE_MINISTER', ministerId: prisoner.id, measure: 'execute' }],
                            `帝降朱批敕令于锦衣卫诏狱处斩${prisoner.name}，以正国法。`,
                            'personnel',
                          )
                        }
                      >
                        <Skull size={11} />
                        诏狱处斩
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="prison-execute-warning">
              <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>
                朱批警示：「诏狱处斩」将永久诛杀在押旧臣并载入史册，大幅推高朝野寒心与猜忌、重创原派系满意，请陛下三思。
              </span>
            </div>
          </section>
        )}
      </div>
    </GameWindow>
  )
}
