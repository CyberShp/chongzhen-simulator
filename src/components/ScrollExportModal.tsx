import {
  ClipboardCopy,
  Download,
  FileText,
  Image as ImageIcon,
  ScrollText,
  Swords,
  Trophy,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useGameStore, type ScrollExportKind } from '../store/gameStore'
import {
  buildExportMarkdown,
  buildShareSummaryText,
  downloadCanvasAsPng,
  downloadTextFile,
  estimateScrollMetrics,
  renderScrollToCanvas,
  type ScrollExportOptions,
} from '../utils/exportRenderer'

export function ScrollExportModal() {
  const showScrollExport = useGameStore((s) => s.showScrollExport)
  const scrollExportKind = useGameStore((s) => s.scrollExportKind)
  const scrollExportBattleId = useGameStore((s) => s.scrollExportBattleId)
  const closeScrollExport = useGameStore((s) => s.closeScrollExport)
  const openScrollExport = useGameStore((s) => s.openScrollExport)
  const game = useGameStore((s) => s.game)
  const pushToast = useGameStore((s) => s.pushToast)

  const [maxEntries, setMaxEntries] = useState(18)
  const [includeRescripts, setIncludeRescripts] = useState(true)
  const [includeMemories, setIncludeMemories] = useState(false)
  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(scrollExportBattleId)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    setSelectedBattleId(scrollExportBattleId)
  }, [scrollExportBattleId])

  const battleReports = game.battleReports ?? []
  const effectiveBattleId = selectedBattleId ?? battleReports[0]?.id ?? null

  const exportOptions: ScrollExportOptions = {
    kind: scrollExportKind,
    maxChronicleEntries: maxEntries,
    includeCustomRescripts: includeRescripts,
    includeMemories,
    includeChains: true,
    battleReportId: effectiveBattleId,
  }

  const metrics = estimateScrollMetrics(game, exportOptions)

  useEffect(() => {
    if (!showScrollExport || !canvasRef.current) return
    renderScrollToCanvas(canvasRef.current, game, exportOptions)
  })

  if (!showScrollExport) return null

  const handleDownloadPng = () => {
    if (!canvasRef.current) return
    renderScrollToCanvas(canvasRef.current, game, exportOptions)
    const slug =
      scrollExportKind === 'battle'
        ? `chongzhen-battle-t${game.turn}.png`
        : scrollExportKind === 'ending'
          ? `chongzhen-ending-${game.ending?.id ?? 'reign'}.png`
          : scrollExportKind === 'reign_report'
            ? `chongzhen-report-t${game.turn}.png`
            : `chongzhen-chronicle-t${game.turn}.png`
    downloadCanvasAsPng(canvasRef.current, slug)
    pushToast('success', `已导出高清 2x 长图：${slug}`)
  }

  const handleDownloadMd = () => {
    const md = buildExportMarkdown(game, exportOptions)
    const slug =
      scrollExportKind === 'battle'
        ? `chongzhen-battle-t${game.turn}.md`
        : `chongzhen-${scrollExportKind}-t${game.turn}.md`
    downloadTextFile(md, slug)
    pushToast('success', `已导出 Markdown 史册：${slug}`)
  }

  const handleCopySummary = async () => {
    const text = buildShareSummaryText(game, exportOptions)
    try {
      await navigator.clipboard.writeText(text)
      pushToast('success', '已复制战报摘要文本至剪贴板')
    } catch {
      pushToast('info', text)
    }
  }

  const switchKind = (kind: ScrollExportKind) => {
    openScrollExport(kind, effectiveBattleId)
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="大明起居注长图与战报导出">
      <div className="modal-window modal-window-wide" style={{ maxWidth: '900px' }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ImageIcon size={18} />
              大明太史院 · 起居注长图与战报导出
            </h2>
            <div style={{ fontSize: '0.75rem', color: 'var(--gold-bright)', marginTop: '2px' }}>
              本地 2x Retina 高清锦绫画布渲染（{metrics.pixelWidth} × {metrics.pixelHeight} px）· 零外网依赖
            </div>
          </div>
          <button
            id="btn-close-scroll-export"
            type="button"
            className="btn btn-ghost-dark"
            onClick={closeScrollExport}
            aria-label="关闭导出预览"
          >
            <X size={16} />
          </button>
        </div>

        <div className="codex-tabs codex-tabs-4" role="tablist" aria-label="选择导出长图类型">
          <button
            id="tab-export-chronicle"
            type="button"
            role="tab"
            aria-selected={scrollExportKind === 'chronicle'}
            className={`codex-tab ${scrollExportKind === 'chronicle' ? 'active' : ''}`}
            onClick={() => switchKind('chronicle')}
          >
            <ScrollText size={14} />
            起居注长卷
          </button>
          <button
            id="tab-export-reign"
            type="button"
            role="tab"
            aria-selected={scrollExportKind === 'reign_report'}
            className={`codex-tab ${scrollExportKind === 'reign_report' ? 'active' : ''}`}
            onClick={() => switchKind('reign_report')}
          >
            <FileText size={14} />
            朝局综合战报
          </button>
          <button
            id="tab-export-battle"
            type="button"
            role="tab"
            aria-selected={scrollExportKind === 'battle'}
            className={`codex-tab ${scrollExportKind === 'battle' ? 'active' : ''}`}
            onClick={() => switchKind('battle')}
          >
            <Swords size={14} />
            兵部决战战报（{battleReports.length}）
          </button>
          <button
            id="tab-export-ending"
            type="button"
            role="tab"
            aria-selected={scrollExportKind === 'ending'}
            className={`codex-tab ${scrollExportKind === 'ending' ? 'active' : ''}`}
            disabled={!game.ending}
            onClick={() => switchKind('ending')}
          >
            <Trophy size={14} />
            终局本纪长卷
          </button>
        </div>

        <div className="modal-body">
          {/* Options Strip */}
          <div className="export-controls-strip">
            {scrollExportKind === 'chronicle' && (
              <>
                <label className="export-inline-opt">
                  <span>收录条数：</span>
                  <select
                    className="mini-select"
                    value={maxEntries}
                    onChange={(e) => setMaxEntries(Number(e.target.value))}
                  >
                    <option value={12}>精选 12 则</option>
                    <option value={18}>标准 18 则</option>
                    <option value={32}>详录 32 则</option>
                    <option value={50}>全卷 50 则</option>
                  </select>
                </label>
                <label className="export-inline-opt">
                  <input
                    type="checkbox"
                    checked={includeRescripts}
                    onChange={(e) => setIncludeRescripts(e.target.checked)}
                  />
                  含亲笔朱批
                </label>
                <label className="export-inline-opt">
                  <input
                    type="checkbox"
                    checked={includeMemories}
                    onChange={(e) => setIncludeMemories(e.target.checked)}
                  />
                  含君臣旧账
                </label>
              </>
            )}

            {scrollExportKind === 'battle' && battleReports.length > 0 && (
              <label className="export-inline-opt">
                <span>选择会战战报：</span>
                <select
                  className="mini-select"
                  value={effectiveBattleId ?? ''}
                  onChange={(e) => setSelectedBattleId(e.target.value)}
                >
                  {battleReports.map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.dateLabel}] {r.title}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {scrollExportKind === 'reign_report' && (
              <span style={{ color: 'var(--ink-secondary)' }}>
                暗金竖版海报：汇总核心国势、五大变法、流寇战线、重大决战战绩与连环事件链脉络
              </span>
            )}

            {scrollExportKind === 'ending' && (
              <span style={{ color: 'var(--ink-secondary)' }}>
                终局锦绫珍藏长卷：完整收录终局庙号谥号、铁人鉴证印记与《明史 · 毅宗本纪》全篇
              </span>
            )}

            {scrollExportKind === 'battle' && battleReports.length === 0 && (
              <span style={{ color: 'var(--ink-muted)' }}>
                本局尚未爆发五大标志性决战，可于兵部军机窗口或边防危急时发起会战
              </span>
            )}

            <span style={{ marginLeft: 'auto', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
              尺寸：{metrics.pixelWidth} × {metrics.pixelHeight} px
            </span>
          </div>

          {/* Live Scroll Preview Stage */}
          <div className="scroll-export-preview-stage">
            <canvas
              ref={canvasRef}
              className="scroll-export-canvas"
              aria-label="高清长图实时预览"
            />
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              id="btn-export-copy-text"
              type="button"
              className="btn btn-sm btn-ebony"
              onClick={handleCopySummary}
            >
              <ClipboardCopy size={14} />
              复制战报摘要
            </button>
            <button
              id="btn-export-markdown"
              type="button"
              className="btn btn-sm btn-gold"
              onClick={handleDownloadMd}
            >
              <FileText size={14} />
              导出 Markdown 史册
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-sm" onClick={closeScrollExport}>
              合卷
            </button>
            <button
              id="btn-export-download-png"
              type="button"
              className="btn btn-vermilion"
              onClick={handleDownloadPng}
            >
              <Download size={15} />
              下载高清 PNG 长图
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
