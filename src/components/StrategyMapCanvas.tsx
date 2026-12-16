import { Flame, Layers, LocateFixed, Shield, Swords, ZoomIn, ZoomOut } from 'lucide-react'
import { useRef, useState } from 'react'
import { soundEngine } from '../audio/soundEngine'
import type { ArmyId, RebelNodeId, RegionId } from '../engine/types'
import { REBEL_NODE_LABELS, REBEL_ROUTE_ORDER } from '../engine/warfare'
import { useGameStore } from '../store/gameStore'
import { useWindowStore } from '../store/windowStore'

type MapLayerMode = 'politics' | 'disaster' | 'logistics' | 'warfare'

const MAP_LAYER_MODES: ReadonlyArray<{ id: MapLayerMode; label: string }> = [
  { id: 'politics', label: '政区掌控' },
  { id: 'disaster', label: '小冰河灾情' },
  { id: 'logistics', label: '漕运财赋' },
  { id: 'warfare', label: '双线烽烟' },
]

const REGION_POINTS: Record<
  RegionId,
  { xPct: number; yPct: number; x: number; y: number; title: string; sub: string }
> = {
  liaodong: { xPct: 70.5, yPct: 16.5, x: 1128, y: 148, title: '山海关 · 辽东', sub: '关宁边防' },
  jingji: { xPct: 57.5, yPct: 24.5, x: 920, y: 220, title: '顺天府 · 京师', sub: '大明皇都' },
  central: { xPct: 45.5, yPct: 42.5, x: 728, y: 382, title: '陕豫中原', sub: '秦豫重镇' },
  nanjing: { xPct: 61.5, yPct: 55.5, x: 984, y: 500, title: '应天府 · 南京', sub: '南都留守' },
  jiangnan: { xPct: 68.5, yPct: 61.5, x: 1096, y: 554, title: '苏松 · 江南', sub: '天下财赋' },
}

const REBEL_POINTS: Record<RebelNodeId, { x: number; y: number }> = {
  shaanbei: { x: 565, y: 274 },
  shanxi: { x: 730, y: 256 },
  henan: { x: 838, y: 386 },
  luoyang: { x: 732, y: 406 },
  xian: { x: 585, y: 416 },
  beijing_gate: { x: 896, y: 232 },
}

const ARMY_OFFSETS: Record<ArmyId, { dx: number; dy: number }> = {
  guanning: { dx: 6.2, dy: 5.5 },
  qinjun: { dx: -7.5, dy: 6.2 },
  jingying: { dx: -6.8, dy: -4.2 },
  militia: { dx: -6.5, dy: 5.5 },
}

export function StrategyMapCanvas() {
  const game = useGameStore((s) => s.game)
  const selectedRegionId = useGameStore((s) => s.selectedRegionId)
  const selectRegion = useGameStore((s) => s.selectRegion)
  const openWindow = useWindowStore((s) => s.openWindow)

  const [layerMode, setLayerMode] = useState<MapLayerMode>('politics')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  )

  const canalHealth = game.grainCanalHealth ?? 80
  const canalColor = canalHealth >= 60 ? '#4fc3b5' : canalHealth >= 45 ? '#e0a94d' : '#df4b3e'
  const zhangThreat = game.zhangXianzhongThreat ?? 12
  const zhengFleet = game.externalPowers?.zhengFleet ?? 26
  const koreaPidao = game.externalPowers?.koreaPidao ?? 42

  const currentRebelIdx = REBEL_ROUTE_ORDER.indexOf(game.rebelCampaign.currentNode)
  const regionIds = Object.keys(REGION_POINTS) as RegionId[]
  const armyIds = Object.keys(game.armies) as ArmyId[]

  const isWinterSnow = game.season === 'winter' || game.climateSeverity >= 4
  const isSevereDrought = game.season === 'summer' && game.regions.central.disaster >= 55
  const isWarBlaze =
    game.qingPressure >= 72 ||
    game.rebelStrength >= 72 ||
    game.rebelCampaign.currentNode === 'beijing_gate'

  const clampZoom = (next: number) => Math.max(0.88, Math.min(1.65, Number(next.toFixed(2))))
  const clampPan = (nx: number, ny: number, z: number) => {
    const maxPanX = Math.max(40, (z - 0.85) * 420)
    const maxPanY = Math.max(30, (z - 0.85) * 260)
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, Math.round(nx))),
      y: Math.max(-maxPanY, Math.min(maxPanY, Math.round(ny))),
    }
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaY < 0 ? 0.1 : -0.1
    setZoom((cur) => {
      const next = clampZoom(cur + delta)
      setPan((p) => clampPan(p.x, p.y, next))
      return next
    })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom))
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore if capture already released
    }
  }

  const resetCamera = () => {
    soundEngine.play('paper')
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const handleSelectRegion = (regionId: RegionId) => {
    soundEngine.play('paper')
    selectRegion(regionId)
    openWindow('military')
  }

  return (
    <div
      className={`strategy-map-canvas layer-${layerMode}`}
      aria-label="大明大战略实时舆图"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <div
        className="map-stage"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <div className="map-backdrop-img" aria-hidden="true" />
        <div className="map-atmosphere-vignette" aria-hidden="true" />
        {isWinterSnow && (
          <div
            className={`map-weather-snow ${game.climateSeverity >= 4 ? 'heavy' : ''}`}
            aria-hidden="true"
          />
        )}
        {isSevereDrought && <div className="map-weather-drought" aria-hidden="true" />}
        {isWarBlaze && <div className="map-weather-embers" aria-hidden="true" />}

        {/* Vector Tactical Overlays */}
        <svg
          className="map-vector-layer"
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <filter id="glowRed" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glowGold" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Disaster Heatmap Layer */}
          {layerMode === 'disaster' &&
            regionIds.map((rId) => {
              const pt = REGION_POINTS[rId]
              const d = game.regions[rId].disaster
              const radius = 58 + d * 1.15
              const fill =
                d >= 60
                  ? 'rgba(224, 62, 46, 0.42)'
                  : d >= 35
                    ? 'rgba(224, 154, 58, 0.34)'
                    : 'rgba(92, 186, 152, 0.2)'
              return (
                <g key={`heat-${rId}`}>
                  <circle cx={pt.x} cy={pt.y} r={radius} fill={fill} filter="url(#glowRed)" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={radius * 0.52}
                    fill="none"
                    stroke="rgba(255, 212, 160, 0.36)"
                    strokeDasharray="6 6"
                  />
                </g>
              )
            })}

          {/* Grand Canal Waterway (江南 -> 南京 -> 淮扬 -> 京师) */}
          <path
            d="M 1096 554 Q 1038 532 984 500 Q 1005 395 992 332 Q 970 272 920 220"
            fill="none"
            stroke={canalColor}
            strokeWidth={layerMode === 'logistics' ? 7 : 4.5}
            strokeDasharray="10 6"
            opacity={layerMode === 'logistics' ? 0.96 : 0.72}
            className="map-animated-flow"
          />

          {/* Southeast Maritime Trade & Zheng Fleet Sea Lane (苏松 -> 福建/东宁 -> 澳门) */}
          {(layerMode === 'logistics' || game.fiscal.maritimeTradeOpen || zhengFleet >= 40) && (
            <g opacity={layerMode === 'logistics' ? 0.92 : 0.6} filter="url(#glowGold)">
              <path
                d="M 1096 554 Q 1168 640 1135 742 Q 1068 802 978 824"
                fill="none"
                stroke="#63d1c4"
                strokeWidth={layerMode === 'logistics' ? 4.5 : 3}
                strokeDasharray="8 6"
                className="map-animated-flow"
              />
              <circle cx="1142" cy="726" r="5" fill="#7ce5d8" />
              <text
                x="1156"
                y="730"
                fontSize="12"
                fontWeight="700"
                fill="#b8f5ec"
                stroke="#140f0c"
                strokeWidth="3.2"
                paintOrder="stroke"
              >
                郑氏海师 ({zhengFleet})
              </text>
            </g>
          )}

          {/* Korea / Pidao flank traction indicator */}
          {(layerMode === 'warfare' || koreaPidao >= 35) && (
            <g opacity={layerMode === 'warfare' ? 0.92 : 0.58}>
              <path
                d="M 1278 242 Q 1218 205 1168 164"
                fill="none"
                stroke="#7ec8e3"
                strokeWidth="2.8"
                strokeDasharray="6 5"
              />
              <circle cx="1278" cy="242" r="5" fill="#7ec8e3" />
              <text
                x="1286"
                y="246"
                fontSize="11.5"
                fontWeight="600"
                fill="#c2eaf7"
                stroke="#140f0c"
                strokeWidth="3"
                paintOrder="stroke"
              >
                皮岛朝鲜 ({koreaPidao})
              </text>
            </g>
          )}

          {/* Imperial Post Roads */}
          <g fill="none" stroke="rgba(218, 184, 118, 0.34)" strokeWidth="2" strokeDasharray="6 6">
            <path d="M 1128 148 Q 1030 185 920 220" />
            <path d="M 920 220 Q 825 300 728 382" />
            <path d="M 728 382 Q 860 448 984 500" />
          </g>

          {/* Manchurian / Qing Threat Vector */}
          {game.qingPressure >= 25 && (
            <g opacity={Math.min(0.95, 0.35 + game.qingPressure / 110)} filter="url(#glowRed)">
              <path
                d="M 1320 70 Q 1230 112 1146 142"
                fill="none"
                stroke="#e0483a"
                strokeWidth={layerMode === 'warfare' ? 6.2 : 4.5}
                strokeDasharray="12 6"
                className="map-animated-flow-fast"
              />
              <polygon points="1136,145 1154,132 1152,150" fill="#e0483a" />
            </g>
          )}

          {/* Zhang Xianzhong Southern Rebel Ember (湖广/襄阳游击线) */}
          {(zhangThreat >= 22 || layerMode === 'warfare') && (
            <g filter="url(#glowRed)" opacity={Math.min(0.95, 0.35 + zhangThreat / 100)}>
              <path
                d="M 665 560 Q 795 545 942 512"
                fill="none"
                stroke="#f08a3c"
                strokeWidth="3"
                strokeDasharray="7 6"
                className="map-animated-flow"
              />
              <circle cx="665" cy="560" r="6" fill="#ff9447" stroke="#1b1410" strokeWidth="1.5" />
              <text
                x="665"
                y="580"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="#ffc694"
                stroke="#140f0c"
                strokeWidth="3.2"
                paintOrder="stroke"
              >
                张献忠湖广 ({zhangThreat})
              </text>
            </g>
          )}

          {/* 6-City Rebel Advance Trail */}
          {REBEL_ROUTE_ORDER.map((nodeId, idx) => {
            if (idx === 0) return null
            const prev = REBEL_POINTS[REBEL_ROUTE_ORDER[idx - 1]]
            const cur = REBEL_POINTS[nodeId]
            const active = idx <= currentRebelIdx
            return (
              <line
                key={nodeId}
                x1={prev.x}
                y1={prev.y}
                x2={cur.x}
                y2={cur.y}
                stroke={active ? '#e65a3c' : 'rgba(220, 145, 90, 0.25)'}
                strokeWidth={active ? (layerMode === 'warfare' ? 4.4 : 3.2) : 1.6}
                strokeDasharray={active ? '8 5' : '4 6'}
                opacity={active ? 0.92 : 0.45}
              />
            )
          })}

          {/* Rebel Node Ember Dots */}
          {REBEL_ROUTE_ORDER.map((nodeId, idx) => {
            const pt = REBEL_POINTS[nodeId]
            const isFallen = game.rebelCampaign.nodesFallen.includes(nodeId)
            const isCurrent = game.rebelCampaign.currentNode === nodeId
            return (
              <g key={nodeId}>
                {isCurrent && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="16"
                    fill="rgba(224, 72, 58, 0.24)"
                    stroke="#f06b4f"
                    strokeWidth="2"
                    className="map-pulse-ring"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isCurrent ? 6.5 : isFallen ? 5 : 3.5}
                  fill={isCurrent ? '#ff6947' : isFallen ? '#b83227' : 'rgba(224, 174, 108, 0.55)'}
                  stroke="#1c1410"
                  strokeWidth="1.5"
                />
                {idx < 5 && (
                  <text
                    x={pt.x}
                    y={pt.y - 11}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="600"
                    fill={isCurrent ? '#ffb49e' : isFallen ? '#e58e7a' : 'rgba(232, 212, 178, 0.65)'}
                    stroke="#140f0c"
                    strokeWidth="3.5"
                    paintOrder="stroke"
                  >
                    {REBEL_NODE_LABELS[nodeId].slice(0, 2)}
                  </text>
                )}
              </g>
            )
          })}

          {/* Animated Marching Army Redeployment Arcs */}
          {armyIds.map((aId) => {
            const army = game.armies[aId]
            if (!army.inTransitTo) return null
            const from = REGION_POINTS[army.region]
            const to = REGION_POINTS[army.inTransitTo]
            const mx = (from.x + to.x) / 2
            const my = (from.y + to.y) / 2 - 48
            return (
              <g key={`transit-${aId}`} filter="url(#glowGold)">
                <path
                  d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`}
                  fill="none"
                  stroke="#f0c25b"
                  strokeWidth="4"
                  strokeDasharray="10 6"
                  className="map-animated-flow-fast"
                />
                <circle cx={mx} cy={my + 20} r="7" fill="#f0c25b" stroke="#1b1410" strokeWidth="2" />
              </g>
            )
          })}
        </svg>

        {/* Interactive Sculpted City Banners on the Map */}
        <div className="map-pins-layer">
          {regionIds.map((rId) => {
            const pt = REGION_POINTS[rId]
            const r = game.regions[rId]
            const isSelected = selectedRegionId === rId
            const primaryNum =
              layerMode === 'disaster'
                ? r.disaster
                : layerMode === 'logistics'
                  ? r.taxBase
                  : r.control
            const statusTone =
              layerMode === 'disaster'
                ? r.disaster >= 60
                  ? 'critical'
                  : r.disaster >= 35
                    ? 'strained'
                    : 'stable'
                : r.control >= 65
                  ? 'stable'
                  : r.control >= 38
                    ? 'strained'
                    : 'critical'

            return (
              <button
                key={rId}
                id={`map-node-${rId}`}
                type="button"
                className={`map-city-pin tone-${statusTone} ${isSelected ? 'selected' : ''}`}
                style={{ left: `${pt.xPct}%`, top: `${pt.yPct}%` }}
                onClick={() => handleSelectRegion(rId)}
                title={`${r.name} · 掌控 ${r.control} · 灾情 ${r.disaster} · 秋赋 ${r.taxBase} 万 · 点击打开兵部军机窗口`}
              >
                <div className="map-city-crest">
                  <span className="map-city-ctrl">{primaryNum}</span>
                </div>
                <div className="map-city-info">
                  <div className="map-city-name">{pt.title}</div>
                  <div className="map-city-sub">
                    <span>
                      {layerMode === 'logistics'
                        ? `秋赋 ${r.taxBase}万`
                        : layerMode === 'disaster'
                          ? `灾情 ${r.disaster}`
                          : pt.sub}
                    </span>
                    {r.disaster >= 45 && layerMode !== 'disaster' && (
                      <span className="map-city-fire">
                        <Flame size={10} /> 灾{r.disaster}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            )
          })}

          {/* Interactive Army Military Banner Tokens */}
          {armyIds.map((aId) => {
            const army = game.armies[aId]
            const basePt = REGION_POINTS[army.region]
            const offset = ARMY_OFFSETS[aId]
            const inTransit = Boolean(army.inTransitTo)
            const destPt = army.inTransitTo ? REGION_POINTS[army.inTransitTo] : null
            const leftPct = destPt ? (basePt.xPct + destPt.xPct) / 2 - 2.4 : basePt.xPct + offset.dx
            const topPct = destPt ? (basePt.yPct + destPt.yPct) / 2 - 5.2 : basePt.yPct + offset.dy

            return (
              <button
                key={aId}
                id={`map-army-${aId}`}
                type="button"
                className={`map-army-token ${inTransit ? 'in-transit' : ''} ${army.arrearsMonths >= 6 ? 'arrears-danger' : ''}`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                onClick={() => handleSelectRegion(army.inTransitTo ?? army.region)}
                title={`${army.name} · 战力 ${army.strength} · 欠饷 ${army.arrearsMonths} 月`}
              >
                {inTransit ? <Swords size={12} /> : <Shield size={12} />}
                <span className="map-army-name">{army.shortName}</span>
                <span className="map-army-str">{inTransit ? '行军' : army.strength}</span>
                {army.arrearsMonths >= 5 && !inTransit && (
                  <span className="map-army-arrears">欠{army.arrearsMonths}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Floating Strategic Threat Legend in Top-Right Map Corner */}
      <div className="map-threat-legend">
        <div className="map-legend-row">
          <span className="legend-dot red" />
          <span>
            李自成主锋：<strong>{REBEL_NODE_LABELS[game.rebelCampaign.currentNode]}</strong> (
            {game.rebelCampaign.nodeProgress}%)
          </span>
        </div>
        <div className="map-legend-row">
          <span className="legend-dot gold" />
          <span>
            张献忠湖广：<strong>{zhangThreat}/100</strong>
          </span>
        </div>
        <div className="map-legend-row">
          <span className="legend-dot teal" />
          <span>
            大运河漕运：<strong>{canalHealth}/100</strong>
          </span>
        </div>
      </div>

      {/* Bottom-Center Map Layer Filter & Zoom Bar */}
      <div className="map-toolbar-dock" role="toolbar" aria-label="舆图图层与视角缩放">
        <div className="map-layer-pills">
          <Layers size={13} color="#d8af63" style={{ marginRight: 2 }} />
          {MAP_LAYER_MODES.map((m) => (
            <button
              key={m.id}
              id={`btn-map-layer-${m.id}`}
              type="button"
              className={`map-layer-btn ${layerMode === m.id ? 'active' : ''}`}
              onClick={() => {
                soundEngine.play('paper')
                setLayerMode(m.id)
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="map-zoom-controls">
          <button
            type="button"
            className="map-zoom-btn"
            aria-label="缩小舆图"
            title="缩小舆图"
            onClick={() => setZoom((z) => clampZoom(z - 0.15))}
          >
            <ZoomOut size={13} />
          </button>
          <span className="map-zoom-readout">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="map-zoom-btn"
            aria-label="放大舆图"
            title="放大舆图"
            onClick={() => setZoom((z) => clampZoom(z + 0.15))}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="map-zoom-btn"
            aria-label="重置视角"
            title="复位舆图视角"
            onClick={resetCamera}
          >
            <LocateFixed size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
