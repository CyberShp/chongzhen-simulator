import { useId, useMemo, useState } from 'react'
import type { TurnSnapshot } from '../engine/types'

export type TrendSeriesKey =
  | 'taicang'
  | 'peopleMorale'
  | 'qingPressure'
  | 'rebelStrength'
  | 'chillingEffect'

interface TrendSeriesConfig {
  key: TrendSeriesKey
  label: string
  shortLabel: string
  color: string
  unit: string
  goodDirection: 'up' | 'down'
}

const TREND_SERIES: readonly TrendSeriesConfig[] = [
  {
    key: 'taicang',
    label: '太仓银',
    shortLabel: '太仓',
    color: '#ecc66b',
    unit: '万',
    goodDirection: 'up',
  },
  {
    key: 'peopleMorale',
    label: '天下民心',
    shortLabel: '民心',
    color: '#52d19e',
    unit: '',
    goodDirection: 'up',
  },
  {
    key: 'qingPressure',
    label: '后金压力',
    shortLabel: '后金',
    color: '#ee5d52',
    unit: '',
    goodDirection: 'down',
  },
  {
    key: 'rebelStrength',
    label: '流寇声势',
    shortLabel: '流寇',
    color: '#f39642',
    unit: '',
    goodDirection: 'down',
  },
  {
    key: 'chillingEffect',
    label: '朝野寒心',
    shortLabel: '寒心',
    color: '#9f84eb',
    unit: '',
    goodDirection: 'down',
  },
] as const

function clampNum(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function formatMetricValue(series: TrendSeriesConfig, snapshot: TurnSnapshot): string {
  const val = Math.round(snapshot[series.key])
  return series.key === 'taicang' ? `${val}万两` : `${val}`
}

function formatCompactValue(series: TrendSeriesConfig, snapshot: TurnSnapshot): string {
  const val = Math.round(snapshot[series.key])
  return series.key === 'taicang' ? `${val}万` : `${val}`
}

function normalizeValue(
  key: TrendSeriesKey,
  snapshot: TurnSnapshot,
  taicangScaleMax: number,
): number {
  if (key === 'taicang') {
    return clampNum((Math.max(0, snapshot.taicang) / taicangScaleMax) * 100, 0, 100)
  }
  return clampNum(snapshot[key], 0, 100)
}

interface LabelItem {
  key: TrendSeriesKey
  color: string
  text: string
  idealY: number
  y: number
}

function resolveLabelPositions(
  items: Omit<LabelItem, 'y'>[],
  minY: number,
  maxY: number,
  minGap: number,
): LabelItem[] {
  if (items.length === 0) return []
  const sorted = [...items]
    .sort((a, b) => a.idealY - b.idealY)
    .map((item) => ({ ...item, y: clampNum(item.idealY, minY, maxY) }))

  // Forward pass: push overlapping labels downward
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].y - sorted[i - 1].y < minGap) {
      sorted[i].y = sorted[i - 1].y + minGap
    }
  }

  // Backward pass: clamp within maxY and push upward if needed
  if (sorted[sorted.length - 1].y > maxY) {
    sorted[sorted.length - 1].y = maxY
    for (let i = sorted.length - 2; i >= 0; i -= 1) {
      if (sorted[i + 1].y - sorted[i].y < minGap) {
        sorted[i].y = sorted[i + 1].y - minGap
      }
    }
  }

  // Final guard against crossing minY
  for (let i = 0; i < sorted.length; i += 1) {
    sorted[i].y = clampNum(sorted[i].y, minY, maxY)
  }

  return sorted
}

export function EmpireTrendChart({
  history,
  compact = false,
}: {
  history: TurnSnapshot[]
  compact?: boolean
}) {
  const reactUid = useId()
  const taicangGradId = `trend-taicang-grad-${reactUid.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [visibleMap, setVisibleMap] = useState<Record<TrendSeriesKey, boolean>>({
    taicang: true,
    peopleMorale: true,
    qingPressure: true,
    rebelStrength: true,
    chillingEffect: true,
  })
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const safeHistory = useMemo(() => (Array.isArray(history) ? history : []), [history])

  const taicangScaleMax = useMemo(() => {
    const maxVal = safeHistory.reduce((acc, snap) => Math.max(acc, Math.max(0, snap.taicang)), 0)
    return Math.max(120, Math.round(maxVal))
  }, [safeHistory])

  const toggleSeries = (key: TrendSeriesKey) => {
    setVisibleMap((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const activeSeries = useMemo(
    () => TREND_SERIES.filter((s) => visibleMap[s.key]),
    [visibleMap],
  )

  // SVG coordinate system
  const svgW = 560
  const svgH = compact ? 186 : 226
  const padLeft = 36
  const padRight = 54
  const padTop = compact ? 14 : 18
  const padBottom = compact ? 26 : 30
  const plotW = svgW - padLeft - padRight
  const plotH = svgH - padTop - padBottom

  const toY = (normVal: number) => padTop + plotH - (clampNum(normVal, 0, 100) / 100) * plotH
  const toX = (idx: number, total: number) => {
    if (total <= 1) return padLeft + plotW * 0.16
    return padLeft + (idx / (total - 1)) * plotW
  }

  const gridTicks = [0, 25, 50, 75, 100]
  const latestSnap = safeHistory.length > 0 ? safeHistory[safeHistory.length - 1] : null
  const firstSnap = safeHistory.length > 0 ? safeHistory[0] : null
  const inspectedIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < safeHistory.length
      ? hoveredIdx
      : safeHistory.length > 0
        ? safeHistory.length - 1
        : null
  const inspectedSnap = inspectedIdx !== null ? safeHistory[inspectedIdx] : null

  // Compute series paths & end labels for >= 2 turns
  const plottedSeries = useMemo(() => {
    if (safeHistory.length < 2) return []
    return activeSeries.map((series) => {
      const points = safeHistory.map((snap, idx) => {
        const norm = normalizeValue(series.key, snap, taicangScaleMax)
        const px = padLeft + (idx / (safeHistory.length - 1)) * plotW
        const py = padTop + plotH - (clampNum(norm, 0, 100) / 100) * plotH
        return {
          x: px,
          y: py,
          raw: Math.round(snap[series.key]),
          norm,
        }
      })
      const pathD = points
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ')
      const areaD =
        series.key === 'taicang'
          ? `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
          : null
      return { series, points, pathD, areaD }
    })
  }, [activeSeries, padLeft, padTop, plotH, plotW, safeHistory, taicangScaleMax])

  const endLabels = useMemo(() => {
    if (safeHistory.length < 2 || !latestSnap) return []
    const rawItems = plottedSeries.map(({ series, points }) => {
      const lastPt = points[points.length - 1]
      return {
        key: series.key,
        color: series.color,
        text: formatCompactValue(series, latestSnap),
        idealY: lastPt.y,
      }
    })
    return resolveLabelPositions(rawItems, padTop + 7, padTop + plotH - 4, compact ? 12 : 13)
  }, [compact, latestSnap, padTop, plotH, plottedSeries, safeHistory.length])

  const baselineLabels = useMemo(() => {
    if (safeHistory.length !== 1 || !firstSnap) return []
    const rawItems = activeSeries.map((series) => {
      const norm = normalizeValue(series.key, firstSnap, taicangScaleMax)
      const py = padTop + plotH - (clampNum(norm, 0, 100) / 100) * plotH
      return {
        key: series.key,
        color: series.color,
        text: `${series.shortLabel} ${formatCompactValue(series, firstSnap)}`,
        idealY: py,
      }
    })
    return resolveLabelPositions(rawItems, padTop + 8, padTop + plotH - 4, 14)
  }, [activeSeries, firstSnap, padTop, plotH, safeHistory.length, taicangScaleMax])

  const midIdx = safeHistory.length >= 3 ? Math.floor((safeHistory.length - 1) / 2) : null

  return (
    <div className={`empire-trend-chart ${compact ? 'compact' : ''}`}>
      {/* Header & Interactive Readout */}
      <div className="trend-chart-header">
        <div className="trend-chart-title-group">
          <span className="trend-chart-title">崇祯朝国运兴衰曲线</span>
          <span className="trend-chart-subtitle">
            {safeHistory.length >= 2
              ? `共录 ${safeHistory.length} 季 · 太仓标尺 0–${taicangScaleMax}万两`
              : '首季基线建档 · 随季演进自动绘卷'}
          </span>
        </div>
        {inspectedSnap && (
          <div className="trend-inspect-pill">
            <span className="trend-inspect-date">
              {hoveredIdx !== null ? '检视' : '最新'} · {inspectedSnap.dateLabel}（第{inspectedSnap.turn}季）
            </span>
          </div>
        )}
      </div>

      {/* Interactive Toggle Legend & Live Values */}
      <div className="trend-legend-bar" role="group" aria-label="国运曲线图例筛选">
        {TREND_SERIES.map((series) => {
          const isOn = visibleMap[series.key]
          const currVal = inspectedSnap ? Math.round(inspectedSnap[series.key]) : null
          const baseVal = firstSnap ? Math.round(firstSnap[series.key]) : null
          const delta =
            currVal !== null && baseVal !== null && safeHistory.length >= 2
              ? currVal - baseVal
              : null
          const deltaText =
            delta !== null && delta !== 0 ? `${delta > 0 ? '+' : ''}${delta}` : null

          return (
            <button
              key={series.key}
              id={compact ? `btn-ending-trend-toggle-${series.key}` : `btn-trend-toggle-${series.key}`}
              type="button"
              aria-pressed={isOn}
              className={`trend-legend-btn ${isOn ? 'active' : 'muted'}`}
              onClick={() => toggleSeries(series.key)}
              title={`点击${isOn ? '隐藏' : '显示'}${series.label}曲线${
                series.key === 'taicang' ? `（按 0–${taicangScaleMax} 万两归一化）` : '（0–100）'
              }`}
            >
              <span
                className="trend-legend-swatch"
                style={{ backgroundColor: isOn ? series.color : 'rgba(147, 133, 112, 0.45)' }}
                aria-hidden="true"
              />
              <span className="trend-legend-label">{series.label}</span>
              {inspectedSnap && (
                <strong
                  className="trend-legend-value"
                  style={{ color: isOn ? series.color : undefined }}
                >
                  {formatCompactValue(series, inspectedSnap)}
                </strong>
              )}
              {deltaText && !compact && (
                <span className="trend-legend-delta">{deltaText}</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Hover Tooltip Bar (shows exact multi-series values for hovered turn) */}
      {safeHistory.length >= 2 && hoveredIdx !== null && inspectedSnap && (
        <div className="trend-tooltip-strip" role="status" aria-live="polite">
          <span className="trend-tooltip-turn">
            {inspectedSnap.dateLabel}（第 {inspectedSnap.turn} 季）
          </span>
          <div className="trend-tooltip-values">
            {activeSeries.map((series) => (
              <span key={series.key} className="trend-tooltip-item">
                <i style={{ backgroundColor: series.color }} aria-hidden="true" />
                {series.shortLabel}{' '}
                <strong style={{ color: series.color }}>
                  {formatMetricValue(series, inspectedSnap)}
                </strong>
              </span>
            ))}
            <span className="trend-tooltip-item trend-tooltip-extra">
              漕运 <strong>{Math.round(inspectedSnap.grainCanalHealth)}</strong> · 威望{' '}
              <strong>{Math.round(inspectedSnap.prestige)}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Pure Vector SVG Chart Surface */}
      <div className="trend-svg-frame">
        <svg
          className="trend-svg-canvas"
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label="崇祯朝国运兴衰折线图"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={taicangGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ecc66b" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#ecc66b" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle plot backdrop */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            rx={3}
            fill="rgba(12, 9, 7, 0.52)"
            stroke="rgba(200, 154, 75, 0.16)"
            strokeWidth={1}
          />

          {/* Horizontal dashed grid lines & left 0-100 axis */}
          {gridTicks.map((tick) => {
            const y = toY(tick)
            const isMajor = tick === 0 || tick === 50 || tick === 100
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + plotW}
                  y2={y}
                  stroke={isMajor ? 'rgba(200, 154, 75, 0.22)' : 'rgba(200, 154, 75, 0.1)'}
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                />
                {isMajor && (
                  <text
                    x={padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="rgba(203, 189, 166, 0.72)"
                    fontSize={9.5}
                  >
                    {tick}
                  </text>
                )}
              </g>
            )
          })}

          {safeHistory.length < 2 ? (
            /* Single-season baseline state */
            <g>
              {firstSnap && (
                <>
                  <line
                    x1={toX(0, 1)}
                    y1={padTop}
                    x2={toX(0, 1)}
                    y2={padTop + plotH}
                    stroke="rgba(230, 191, 114, 0.32)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  {activeSeries.map((series) => {
                    const norm = normalizeValue(series.key, firstSnap, taicangScaleMax)
                    const cx = toX(0, 1)
                    const cy = toY(norm)
                    return (
                      <g key={series.key}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={4.2}
                          fill={series.color}
                          stroke="#14100d"
                          strokeWidth={1.5}
                        />
                      </g>
                    )
                  })}
                  {baselineLabels.map((lbl) => (
                    <text
                      key={lbl.key}
                      x={toX(0, 1) + 10}
                      y={lbl.y + 3}
                      textAnchor="start"
                      fill={lbl.color}
                      fontSize={9.8}
                      fontWeight={600}
                    >
                      {lbl.text}
                    </text>
                  ))}
                  <text
                    x={toX(0, 1)}
                    y={padTop + plotH + 17}
                    textAnchor="middle"
                    fill="rgba(230, 191, 114, 0.86)"
                    fontSize={10}
                  >
                    {firstSnap.dateLabel}（基线）
                  </text>
                </>
              )}

              {/* Graceful prompt banner inside plot right region */}
              <rect
                x={padLeft + plotW * 0.36}
                y={padTop + plotH * 0.34}
                width={plotW * 0.6}
                height={compact ? 42 : 48}
                rx={4}
                fill="rgba(26, 20, 15, 0.88)"
                stroke="rgba(200, 154, 75, 0.32)"
                strokeDasharray="4 3"
              />
              <text
                x={padLeft + plotW * 0.66}
                y={padTop + plotH * 0.34 + (compact ? 25 : 28)}
                textAnchor="middle"
                fill="#e6bf72"
                fontSize={11}
                fontWeight={600}
              >
                待过数季即可绘出崇祯朝国运兴衰长卷
              </text>
            </g>
          ) : (
            /* Multi-season trajectory chart (>= 2 turns) */
            <g>
              {/* Midpoint vertical guide */}
              {midIdx !== null && (
                <line
                  x1={toX(midIdx, safeHistory.length)}
                  y1={padTop}
                  x2={toX(midIdx, safeHistory.length)}
                  y2={padTop + plotH}
                  stroke="rgba(200, 154, 75, 0.14)"
                  strokeWidth={1}
                  strokeDasharray="2 4"
                />
              )}

              {/* Empty active series guard */}
              {activeSeries.length === 0 && (
                <text
                  x={padLeft + plotW / 2}
                  y={padTop + plotH / 2}
                  textAnchor="middle"
                  fill="rgba(203, 189, 166, 0.72)"
                  fontSize={11.5}
                >
                  请点击上方图例开启至少一条国运曲线
                </text>
              )}

              {/* Subtle area fill under Taicang silver curve */}
              {plottedSeries.map(({ series, areaD }) =>
                areaD ? (
                  <path key={`${series.key}-area`} d={areaD} fill={`url(#${taicangGradId})`} />
                ) : null,
              )}

              {/* Main trajectories */}
              {plottedSeries.map(({ series, pathD }) => (
                <path
                  key={series.key}
                  d={pathD}
                  fill="none"
                  stroke={series.color}
                  strokeWidth={series.key === 'taicang' ? 2.2 : 1.95}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Hovered crosshair line & inspection nodes */}
              {hoveredIdx !== null && (
                <g>
                  <line
                    x1={toX(hoveredIdx, safeHistory.length)}
                    y1={padTop}
                    x2={toX(hoveredIdx, safeHistory.length)}
                    y2={padTop + plotH}
                    stroke="rgba(245, 226, 184, 0.52)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  {plottedSeries.map(({ series, points }) => {
                    const pt = points[hoveredIdx]
                    if (!pt) return null
                    return (
                      <circle
                        key={`hover-${series.key}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2}
                        fill={series.color}
                        stroke="#14100d"
                        strokeWidth={1.6}
                      />
                    )
                  })}
                </g>
              )}

              {/* Terminal live dots & non-overlapping real-value end badges */}
              {plottedSeries.map(({ series, points }) => {
                const lastPt = points[points.length - 1]
                return (
                  <g key={`end-${series.key}`}>
                    <circle
                      cx={lastPt.x}
                      cy={lastPt.y}
                      r={3.6}
                      fill={series.color}
                      stroke="#14100d"
                      strokeWidth={1.4}
                    />
                  </g>
                )
              })}

              {endLabels.map((lbl) => (
                <text
                  key={`lbl-${lbl.key}`}
                  x={padLeft + plotW + 7}
                  y={lbl.y + 3.2}
                  textAnchor="start"
                  fill={lbl.color}
                  fontSize={9.6}
                  fontWeight={700}
                >
                  {lbl.text}
                </text>
              ))}

              {/* Start / Midpoint / End imperial date labels */}
              <text
                x={padLeft}
                y={padTop + plotH + 17}
                textAnchor="start"
                fill="rgba(203, 189, 166, 0.82)"
                fontSize={9.8}
              >
                {safeHistory[0].dateLabel}
              </text>
              {midIdx !== null && (
                <text
                  x={toX(midIdx, safeHistory.length)}
                  y={padTop + plotH + 17}
                  textAnchor="middle"
                  fill="rgba(203, 189, 166, 0.68)"
                  fontSize={9.5}
                >
                  {safeHistory[midIdx].dateLabel}
                </text>
              )}
              <text
                x={padLeft + plotW}
                y={padTop + plotH + 17}
                textAnchor="end"
                fill="#e6bf72"
                fontSize={9.8}
                fontWeight={600}
              >
                {safeHistory[safeHistory.length - 1].dateLabel}
              </text>

              {/* Invisible interactive scrub columns for smooth hover inspection */}
              {safeHistory.map((snap, idx) => {
                const cx = toX(idx, safeHistory.length)
                const step = plotW / Math.max(1, safeHistory.length - 1)
                const colX = idx === 0 ? padLeft : cx - step / 2
                const colW =
                  idx === 0 || idx === safeHistory.length - 1 ? step / 2 : step
                return (
                  <rect
                    key={`hit-${snap.turn}-${idx}`}
                    x={Math.max(padLeft, colX)}
                    y={padTop}
                    width={Math.max(4, colW)}
                    height={plotH}
                    fill="transparent"
                    style={{ cursor: 'crosshair' }}
                    onMouseEnter={() => setHoveredIdx(idx)}
                  >
                    <title>
                      {`${snap.dateLabel}（第${snap.turn}季）｜太仓 ${Math.round(snap.taicang)}万两 · 民心 ${Math.round(snap.peopleMorale)} · 后金 ${Math.round(snap.qingPressure)} · 流寇 ${Math.round(snap.rebelStrength)} · 寒心 ${Math.round(snap.chillingEffect)}`}
                    </title>
                  </rect>
                )
              })}
            </g>
          )}
        </svg>
      </div>
    </div>
  )
}
