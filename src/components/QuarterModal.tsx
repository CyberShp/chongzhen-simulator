import { Brain, Image as ImageIcon, Link2, ScrollText, X } from 'lucide-react'
import { useState } from 'react'
import { formatImperialDate, getClimateForTurn } from '../engine/dateUtils'
import type { FactionId, MemoryRecord } from '../engine/types'
import {
  CHUANG_STATUS_LABELS,
  computeRebelSoil,
  DAXI_STATUS_LABELS,
  QING_STATUS_LABELS,
} from '../engine/warfare'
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
  const history = game.turnHistory ?? []
  const currSnap = history.length >= 1 ? history[history.length - 1] : null
  const prevSnap = history.length >= 2 ? history[history.length - 2] : null

  const deltaMetrics: Array<{
    label: string
    value: string
    delta: number
    goodWhenUp: boolean
  }> =
    currSnap && prevSnap
      ? [
          {
            label: '太仓银',
            value: `${currSnap.taicang}万`,
            delta: currSnap.taicang - prevSnap.taicang,
            goodWhenUp: true,
          },
          {
            label: '天下民心',
            value: `${currSnap.peopleMorale}`,
            delta: currSnap.peopleMorale - prevSnap.peopleMorale,
            goodWhenUp: true,
          },
          {
            label: '后金压力',
            value: `${currSnap.qingPressure}`,
            delta: currSnap.qingPressure - prevSnap.qingPressure,
            goodWhenUp: false,
          },
          {
            label: '流寇声势',
            value: `${currSnap.rebelStrength}`,
            delta: currSnap.rebelStrength - prevSnap.rebelStrength,
            goodWhenUp: false,
          },
          {
            label: '造反土壤',
            value: `${currSnap.rebelSoil ?? Math.round(game.rebelSoil ?? computeRebelSoil(game))}`,
            delta:
              (currSnap.rebelSoil ?? Math.round(game.rebelSoil ?? computeRebelSoil(game))) -
              (prevSnap.rebelSoil ?? currSnap.rebelSoil ?? Math.round(game.rebelSoil ?? 30)),
            goodWhenUp: false,
          },
          {
            label: '江南漕运',
            value: `${currSnap.grainCanalHealth}`,
            delta: currSnap.grainCanalHealth - prevSnap.grainCanalHealth,
            goodWhenUp: true,
          },
          {
            label: '天子威望',
            value: `${currSnap.prestige}`,
            delta: currSnap.prestige - prevSnap.prestige,
            goodWhenUp: true,
          },
          {
            label: '朝野寒心',
            value: `${currSnap.chillingEffect}`,
            delta: currSnap.chillingEffect - prevSnap.chillingEffect,
            goodWhenUp: false,
          },
        ]
      : []

  const rivals = game.rivals

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="季度户部结算与京报">
      <div className="modal-window" style={{ maxWidth: '660px' }}>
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
            aria-label="关闭季度结算弹窗"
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
              <span>军政实支{q.repaid ? `（含清偿旧饷 ${q.repaid} 万）` : ''}</span>
              <strong style={{ color: 'var(--vermilion)' }}>-{q.expense} 万两</strong>
            </div>
            {q.shortfall ? (
              <div className="finance-line">
                <span>应支未付（未计入实支）</span>
                <strong style={{ color: 'var(--vermilion)' }}>缺 {q.shortfall} 万两</strong>
              </div>
            ) : null}
            {q.incidentNet ? (
              <div className="finance-line">
                <span>季内军情及变法另计</span>
                <strong>{q.incidentNet > 0 ? '+' : ''}{q.incidentNet} 万两</strong>
              </div>
            ) : null}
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

          {deltaMetrics.length > 0 && (
            <div style={{ marginBottom: '12px' }}>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: 'var(--ink-secondary)',
                  marginBottom: '6px',
                }}
              >
                本季国势涨跌总览（较上季结算）
              </div>
              <div className="quarter-delta-grid">
                {deltaMetrics.map((m) => {
                  const isGood = m.delta === 0 ? null : (m.delta > 0) === m.goodWhenUp
                  const deltaClass =
                    isGood === null ? 'flat' : isGood ? 'good' : 'bad'
                  const arrow = m.delta > 0 ? `▲+${m.delta}` : m.delta < 0 ? `▼${m.delta}` : '—'
                  return (
                    <div key={m.label} className="quarter-delta-cell">
                      <span className="quarter-delta-label">{m.label}</span>
                      <div className="quarter-delta-valrow">
                        <strong>{m.value}</strong>
                        <span className={`quarter-delta-badge ${deltaClass}`}>{arrow}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {rivals && (
            <div className="quarter-rivals-strip">
              <span>
                <strong>北疆</strong>：{rivals.qingLeader}（{QING_STATUS_LABELS[rivals.qingStatus]}）
              </span>
              <span>
                <strong>闯营</strong>：{rivals.chuangLeader}（{CHUANG_STATUS_LABELS[rivals.chuangStatus]}）
              </span>
              <span>
                <strong>大西</strong>：{rivals.daxiLeader}（{DAXI_STATUS_LABELS[rivals.daxiStatus]}）
              </span>
            </div>
          )}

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
              if (!game.activeBattle) useWindowStore.getState().openWindow('memorial')
            }}
          >
            {game.activeBattle ? '前往军议' : '展阅新季奏折'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function ChronicleModal() {
  const [activeTab, setActiveTab] = useState<'chronicle' | 'memories' | 'chains'>('chronicle')
  const showChronicle = useGameStore((s) => s.showChronicle)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const openScrollExport = useGameStore((s) => s.openScrollExport)
  const game = useGameStore((s) => s.game)

  if (!showChronicle) return null

  const memories = game.courtMemories ?? []
  const chains = game.activeEventChains ?? []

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
            乾清宫史官起居注 · 旧账与事件链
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

        <div className="codex-tabs codex-tabs-3" role="tablist" aria-label="起居注、旧账与事件链切换">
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
            君臣旧账（{memories.length}）
          </button>
          <button
            id="tab-chronicle-chains"
            type="button"
            role="tab"
            aria-selected={activeTab === 'chains'}
            className={`codex-tab ${activeTab === 'chains' ? 'active' : ''}`}
            onClick={() => setActiveTab('chains')}
          >
            <Link2 size={14} />
            连环事件链（{chains.length}）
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
                以下条目已铭刻于朝堂记忆档案：每逢<strong>御前廷议自由辩论</strong>、<strong>AI 朱批裁断</strong>与
                <strong>动态奏折事件链</strong>，涉事重臣与派系均会检索这些杀臣、顶缸、毁约、秘和或变法旧账，据此翻旧账、试探或阴阳怪气。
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

          {activeTab === 'chains' && (
            <div>
              <div className="memory-intro-note">
                跨季连环事件链会根据你的每一次批红、东厂密查或手写朱批演化后续分支（共 3 回）；配置 AI Layer 3 后将由大模型续写定制剧情。
              </div>

              {chains.length === 0 ? (
                <div className="memory-empty-state">
                  当前尚未展开跨季连环事件链。随着朝局演进（第 3 季起），关外走私、大运河漕帮、江南罢市等连环大案将陆续浮现御案。
                </div>
              ) : (
                <div className="memory-list">
                  {chains.map((ch) => (
                    <article
                      key={ch.id}
                      className={`memory-card ${!ch.resolved ? 'weight-high' : ''}`}
                    >
                      <div className="memory-card-head">
                        <strong style={{ fontSize: '0.88rem', color: 'var(--gold-pale)' }}>
                          《{ch.title}》
                        </strong>
                        <span
                          className={`seal-stamp ${ch.resolved ? 'seal-stamp-jade' : 'seal-stamp-solid'}`}
                          style={{ fontSize: '0.68rem', padding: '1px 6px' }}
                        >
                          {ch.dismissed ? '奉旨撤案' : ch.resolved ? '三回定案' : `第 ${ch.currentStage}/${ch.maxStages} 回 · 张力 ${ch.tension}`}
                        </span>
                      </div>
                      {ch.lastReview && <p className="memory-card-summary">{ch.lastReview}</p>}
                      {ch.dismissed && <p className="memory-card-summary">{ch.resolutionOutcome}</p>}
                      {ch.history.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                          {ch.history.map((step) => (
                            <div key={step.stage}>
                              <strong style={{ color: 'var(--vermilion)' }}>
                                [{step.dateLabel} · 第 {step.stage} 回]
                              </strong>{' '}
                              {step.playerDecision} → {step.outcomeSummary}
                            </div>
                          ))}
                        </div>
                      ) : (
                        !ch.dismissed && !ch.lastReview && <p className="memory-card-summary">第一回奏折已在御案候批，静待陛下首断。</p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              id="btn-open-chronicle-export"
              type="button"
              className="btn btn-sm btn-vermilion"
              onClick={() => {
                setShowChronicle(false)
                openScrollExport('chronicle')
              }}
            >
              <ImageIcon size={14} />
              导出起居注长图 (PNG)
            </button>
            <button
              id="btn-open-reign-report-export"
              type="button"
              className="btn btn-sm btn-gold"
              onClick={() => {
                setShowChronicle(false)
                openScrollExport('reign_report')
              }}
            >
              <ImageIcon size={14} />
              导出朝局综合战报
            </button>
          </div>
          <button type="button" className="btn" onClick={() => setShowChronicle(false)}>
            合卷
          </button>
        </div>
      </div>
    </div>
  )
}
