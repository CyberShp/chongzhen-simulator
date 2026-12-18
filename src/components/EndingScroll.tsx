import { Download, Image as ImageIcon, Loader2, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react'
import { capitalCollapse } from '../engine/endings'
import { scenarioDuration } from '../engine/scenarios'
import { historyForReport } from '../engine/turnResolver'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'
import { EmpireTrendChart } from './EmpireTrendChart'

export function EndingScroll() {
  const game = useGameStore((s) => s.game)
  const isStreamingBiography = useGameStore((s) => s.isStreamingBiography)
  const regenerateBiography = useGameStore((s) => s.regenerateBiography)
  const openScrollExport = useGameStore((s) => s.openScrollExport)
  const startNewGame = useGameStore((s) => s.startNewGame)
  const returnToTitle = useGameStore((s) => s.returnToTitle)

  if (!game.ending) return null
  const ending = game.ending
  const duration = scenarioDuration(game)
  const history = historyForReport(game)
  const fall = game.emperor.health > 0 && ending.id !== 'puppet_emperor' ? capitalCollapse(game) : null
  const siege = game.activeBattle?.id === 'beijing_siege' && game.activeBattle.resolved
    ? game.activeBattle.result
    : fall && game.battleReports?.find(r => r.turn === ending.triggeredTurn && r.battleId === 'beijing_siege')?.outcome
  const impact = siege?.effectSummaries.find(item => item.startsWith('京畿掌控 '))
  const reason = impact?.includes('仍在手中') && fall ? fall.reason : impact ?? fall?.reason
  const reportLabel = game.rebelCampaign.currentNode === 'beijing_gate' ? '广宁门战报' : '京畿近郊战报'

  const handleDownloadBiography = () => {
    const md = `# 《明史 · 毅宗本纪》—— ${ending.title}\n\n> 庙号谥号：${ending.templeName} | 止步：${ending.dateLabel}（推演 ${duration} 季）${game.ironman ? ' | 铁人模式' : ''}\n\n${game.aiBiography ?? ending.summary}\n`
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `mingshi-chongzhen-${ending.id}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="终局明史本纪">
      <div className="modal-window modal-window-wide">
        <div className="modal-header ending-head">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              大明终局 · {ending.title}
              {game.ironman && (
                <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                  <ShieldAlert size={11} style={{ marginRight: 3 }} />
                  铁人鉴证
                </span>
              )}
            </h2>
            <div style={{ fontSize: '0.78rem', color: 'var(--gold-bright)', marginTop: '3px' }}>
              庙号谥号：{ending.templeName} · 迄于 {ending.dateLabel}（推演 {duration} 季）
            </div>
          </div>
          <span className="seal-stamp seal-stamp-solid">{ending.subtitle}</span>
        </div>

        <div className="modal-body">
          <p style={{ margin: '0 0 12px 0', fontSize: '0.96rem', lineHeight: 1.75, color: 'var(--ink-secondary)' }}>
            {ending.summary}
          </p>

          {reason && (
            <p className="battle-stakes-line">
              <strong>{siege ? reportLabel : '失守缘由'}　</strong>
              {siege && `明军战力 ${siege.mingPower}，敌军 ${siege.enemyPower}。`}{reason}
            </p>
          )}

          {/* Final Stats Ribbon */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              gap: '8px',
              padding: '10px 12px',
              background: 'var(--bg-paper-soft)',
              border: '1px solid var(--border-paper)',
              borderRadius: '4px',
              fontSize: '0.78rem',
            }}
          >
            <div>
              太仓 / 内帑：<strong>{Math.round(game.fiscal.taicang)} / {Math.round(game.fiscal.neitang)} 万</strong>
            </div>
            <div>
              民心 / 威望：<strong>{game.peopleMorale} / {game.emperor.prestige}</strong>
            </div>
            <div>
              猜忌 / 寒心：<strong>{game.emperor.suspicion} / {game.chillingEffect}</strong>
            </div>
            <div>
              清压 / 寇势：<strong>{game.qingPressure} / {game.rebelStrength}</strong>
            </div>
            <div>
              史载诛臣：<strong>{game.executedMinisterNames.length} 人</strong>
            </div>
            <div>
              亲笔朱批：<strong>{game.customRescriptHistory.length} 则</strong>
            </div>
          </div>

          {game.customRescriptHistory.length > 0 && (
            <details className="ending-rescripts">
              <summary>御笔原文 · 展阅本局亲批</summary>
              {game.customRescriptHistory.map((entry, i) => (
                <p key={i}>
                  <b>{entry.dateLabel} · {entry.memorialTitle}</b><br />{entry.rescript}
                  {entry.receipt && <small>当时回执　{entry.receipt}</small>}
                </p>
              ))}
            </details>
          )}

          {/* 17-Year Empire Fortune Trajectory */}
          {history.length >= 2 && (
            <div className="ending-trend-wrap">
              <EmpireTrendChart history={history} compact />
            </div>
          )}

          {/* Streaming 《明史·毅宗本纪》 in Silk Brocade Mounting */}
          <div className="ending-scroll-mount">
            <div className="ending-scroll-box">
              {isStreamingBiography && !game.aiBiography && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--ink-muted)' }}>
                  <Loader2 size={16} className="spin" />
                  太史公正在展卷蘸墨，依据陛下生平事迹与亲笔朱批编撰《明史 · 毅宗本纪》……
                </div>
              )}
              {game.aiBiography || ending.historicalEpitaph}
              {isStreamingBiography && <span style={{ color: 'var(--vermilion)' }}> ▎</span>}
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              id="btn-regen-bio"
              type="button"
              className="btn btn-sm"
              disabled={isStreamingBiography}
              onClick={regenerateBiography}
            >
              <RefreshCw size={14} />
              重纂史传
            </button>
            <button
              id="btn-export-ending-png"
              type="button"
              className="btn btn-sm btn-gold"
              onClick={() => openScrollExport('ending')}
            >
              <ImageIcon size={14} />
              导出本纪长图 (PNG)
            </button>
            <button
              id="btn-download-bio"
              type="button"
              className="btn btn-sm"
              onClick={handleDownloadBiography}
            >
              <Download size={14} />
              导出 Markdown
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn" onClick={returnToTitle}>
              返回封面
            </button>
            <button
              id="btn-restart-reign"
              type="button"
              className="btn btn-vermilion"
              onClick={() => {
                useWindowStore.getState().resetLayout()
                startNewGame(
                  game.difficulty,
                  game.mandate,
                  Boolean(game.ironman),
                  game.scenarioId ?? 'tianqi_accession',
                )
              }}
            >
              <RotateCcw size={15} />
              重开本剧本
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
