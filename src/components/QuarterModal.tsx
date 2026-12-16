import { Brain, ScrollText, X } from 'lucide-react'
import { useState } from 'react'
import { formatImperialDate, getClimateForTurn } from '../engine/dateUtils'
import type { FactionId, MemoryRecord } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'

const MEMORY_KIND_META: Record<
  MemoryRecord['kind'],
  { label: string; badgeClass: string }
> = {
  execution: { label: '诛杀重臣', badgeClass: 'seal-stamp seal-stamp-solid' },
  scapegoat: { label: '代罪顶缸', badgeClass: 'seal-stamp' },
  broken_promise: { label: '圣言失信', badgeClass: 'seal-stamp' },
  factional_purge: { label: '党争清洗', badgeClass: 'seal-stamp' },
  secret_peace: { label: '关外秘议', badgeClass: 'seal-stamp seal-stamp-gold' },
  reform_clash: { label: '变法冲突', badgeClass: 'seal-stamp seal-stamp-gold' },
  custom_rescript: { label: '亲笔朱批', badgeClass: 'seal-stamp seal-stamp-gold' },
  heroic_save: { label: '起复殊恩', badgeClass: 'seal-stamp seal-stamp-jade' },
}

export function QuarterModal() {
  const showQuarterModal = useGameStore((s) => s.showQuarterModal)
  const setShowQuarterModal = useGameStore((s) => s.setShowQuarterModal)
  const game = useGameStore((s) => s.game)

  if (!showQuarterModal || !game.lastQuarterSummary) return null
  const q = game.lastQuarterSummary
  const newClimate = getClimateForTurn(game.turn)

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="季度户部结算与京报">
      <div className="modal-window" style={{ maxWidth: '640px' }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{q.dateLabel} · 季度度支与军情总汇</h2>
            <div style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', marginTop: '2px' }}>
              已步入 {formatImperialDate(game.turn)} · 新季天象：{newClimate.label}
            </div>
          </div>
          <button
            id="btn-close-quarter-modal"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowQuarterModal(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="finance-forecast-box">
            <div className="finance-line">
              <span>本季实入太仓（官吏中饱漏银 {q.leak} 万两）</span>
              <strong style={{ color: 'var(--jade)' }}>+{q.income} 万两</strong>
            </div>
            <div className="finance-line">
              <span>本季军饷及朝廷总支出</span>
              <strong style={{ color: 'var(--vermilion)' }}>-{q.expense} 万两</strong>
            </div>
            <div
              className="finance-line"
              style={{ paddingTop: '5px', borderTop: '1px dashed var(--border-paper)' }}
            >
              <span>结算后太仓 / 内帑余额</span>
              <strong>
                {Math.round(game.fiscal.taicang)} 万 / {Math.round(game.fiscal.neitang)} 万
              </strong>
            </div>
          </div>

          {q.events.length > 0 && (
            <div style={{ marginBottom: '14px' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--vermilion)', marginBottom: '6px' }}>
                急报与异动
              </div>
              {q.events.map((ev, i) => (
                <div
                  key={i}
                  style={{
                    padding: '8px 10px',
                    background: 'var(--vermilion-tint)',
                    borderLeft: '3px solid var(--vermilion)',
                    fontSize: '0.84rem',
                    marginBottom: '6px',
                    lineHeight: 1.55,
                  }}
                >
                  {ev}
                </div>
              ))}
            </div>
          )}

          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: '8px' }}>
              《京报》坊间与军中舆情
            </div>
            {q.gazette.map((g, i) => (
              <div key={i} className="gazette-card">
                <div className="gazette-source">【{g.source}】</div>
                <p className="gazette-text">{g.text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <button
            id="btn-confirm-quarter-modal"
            type="button"
            className="btn btn-vermilion"
            onClick={() => {
              setShowQuarterModal(false)
              useWindowStore.getState().openWindow('memorial')
            }}
          >
            展阅新季奏折
          </button>
        </div>
      </div>
    </div>
  )
}

export function ChronicleModal() {
  const [activeTab, setActiveTab] = useState<'chronicle' | 'memories'>('chronicle')
  const showChronicle = useGameStore((s) => s.showChronicle)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const game = useGameStore((s) => s.game)

  if (!showChronicle) return null

  const memories = game.courtMemories ?? []

  const resolveActorName = (id: string): string => {
    if (game.ministers[id]) return game.ministers[id].name
    const faction = game.factions[id as FactionId]
    if (faction) return faction.shortName
    return id
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="崇祯朝史官起居注与君臣旧账">
      <div className="modal-window">
        <div className="modal-header">
          <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ScrollText size={17} />
            乾清宫史官起居注与君臣旧账
          </h2>
          <button
            id="btn-close-chronicle"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowChronicle(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="codex-tabs codex-tabs-2" role="tablist" aria-label="起居注与旧账切换">
          <button
            id="tab-chronicle-entries"
            type="button"
            role="tab"
            aria-selected={activeTab === 'chronicle'}
            className={`codex-tab ${activeTab === 'chronicle' ? 'active' : ''}`}
            onClick={() => setActiveTab('chronicle')}
          >
            <ScrollText size={14} />
            史官起居注（{game.chronicle.length}）
          </button>
          <button
            id="tab-chronicle-memories"
            type="button"
            role="tab"
            aria-selected={activeTab === 'memories'}
            className={`codex-tab ${activeTab === 'memories' ? 'active' : ''}`}
            onClick={() => setActiveTab('memories')}
          >
            <Brain size={14} />
            君臣旧账 · AI 长期记忆（{memories.length}）
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'chronicle' && (
            <div>
              {game.chronicle.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: '9px 12px',
                    borderBottom: '1px dotted var(--border-paper)',
                    fontSize: '0.86rem',
                    lineHeight: 1.68,
                  }}
                >
                  <strong style={{ color: 'var(--vermilion)', marginRight: '8px' }}>[{c.dateLabel}]</strong>
                  {c.isCustomRescript && (
                    <span
                      className="seal-stamp"
                      style={{ marginRight: '6px', padding: '0 4px', fontSize: '0.68rem' }}
                    >
                      亲笔朱批
                    </span>
                  )}
                  <span>{c.text}</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'memories' && (
            <div>
              <div className="memory-intro-note">
                以下条目已铭刻于朝堂记忆档案：每逢<strong>平台召对</strong>、<strong>AI 朱批裁断</strong>与
                <strong>动态奏折</strong>，涉事重臣与派系均会检索这些杀臣、顶缸、毁约、秘和或变法旧账，据此翻旧账、试探或阴阳怪气。
              </div>

              {memories.length === 0 ? (
                <div className="memory-empty-state">
                  尚无深重君臣旧账。若此后诛杀重臣、抄家清洗、强推变法激变或暗中议和，朝堂上下皆将铭记在心、录于此册。
                </div>
              ) : (
                <div className="memory-list">
                  {memories.map((mem) => {
                    const meta = MEMORY_KIND_META[mem.kind] ?? {
                      label: '朝堂旧闻',
                      badgeClass: 'seal-stamp seal-stamp-muted',
                    }
                    const actors = mem.involvedIds.map(resolveActorName)
                    const isDeep = mem.weight >= 8
                    return (
                      <article
                        key={mem.id}
                        className={`memory-card ${isDeep ? 'weight-high' : ''}`}
                      >
                        <div className="memory-card-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                            <span className={meta.badgeClass} style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                              {meta.label}
                            </span>
                            <strong style={{ fontSize: '0.8rem', color: 'var(--vermilion)' }}>
                              [{mem.dateLabel}]
                            </strong>
                          </div>
                          <span
                            className={`seal-stamp ${isDeep ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                            style={{ fontSize: '0.68rem', padding: '1px 6px' }}
                            title="AI 长期记忆检索权重（1–10，越高越容易在廷议和奏折中被当面翻旧账）"
                          >
                            权重 {mem.weight}/10{isDeep ? ' · 刻骨' : ''}
                          </span>
                        </div>

                        <p className="memory-card-summary">{mem.summary}</p>

                        {actors.length > 0 && (
                          <div className="memory-actors-row">
                            <span className="memory-actors-label">涉事臣派：</span>
                            {actors.map((name, idx) => (
                              <span key={`${mem.id}-actor-${idx}`} className="memory-actor-tag">
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={() => setShowChronicle(false)}>
            合卷
          </button>
        </div>
      </div>
    </div>
  )
}
