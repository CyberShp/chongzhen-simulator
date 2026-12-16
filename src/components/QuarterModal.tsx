import { ScrollText, X } from 'lucide-react'
import { formatImperialDate, getClimateForTurn } from '../engine/dateUtils'
import { useGameStore } from '../store/gameStore'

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
            onClick={() => setShowQuarterModal(false)}
          >
            展阅新季奏折
          </button>
        </div>
      </div>
    </div>
  )
}

export function ChronicleModal() {
  const showChronicle = useGameStore((s) => s.showChronicle)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const game = useGameStore((s) => s.game)

  if (!showChronicle) return null

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="崇祯朝史官起居注">
      <div className="modal-window">
        <div className="modal-header">
          <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ScrollText size={17} />
            乾清宫史官起居注（共 {game.chronicle.length} 条）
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

        <div className="modal-body">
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
                <span className="seal-stamp" style={{ marginRight: '6px', padding: '0 4px', fontSize: '0.68rem' }}>
                  亲笔朱批
                </span>
              )}
              <span>{c.text}</span>
            </div>
          ))}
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
