import {
  ArrowRight,
  Compass,
  Eye,
  Navigation,
  Shield,
  Swords,
  Waves,
  Wheat,
} from 'lucide-react'
import { useState } from 'react'
import type { ArmyId, ArmyState, RebelNodeId, RegionId } from '../engine/types'
import {
  REBEL_NODE_DESCRIPTIONS,
  REBEL_NODE_LABELS,
  REBEL_ROUTE_ORDER,
  REGION_LABELS,
} from '../engine/warfare'
import { useGameStore } from '../store/gameStore'

const REGION_NODES: Array<{
  id: RegionId
  x: number
  y: number
  label: string
}> = [
  { id: 'liaodong', x: 234, y: 44, label: '辽东' },
  { id: 'jingji', x: 168, y: 84, label: '京畿' },
  { id: 'central', x: 88, y: 128, label: '陕豫中原' },
  { id: 'nanjing', x: 184, y: 168, label: '南京' },
  { id: 'jiangnan', x: 230, y: 198, label: '江南' },
]

const REGION_NODE_COORDS: Record<RegionId, { x: number; y: number }> = {
  liaodong: { x: 234, y: 44 },
  jingji: { x: 168, y: 84 },
  central: { x: 88, y: 128 },
  nanjing: { x: 184, y: 168 },
  jiangnan: { x: 230, y: 198 },
}

const ALL_REGIONS: readonly RegionId[] = [
  'liaodong',
  'jingji',
  'central',
  'jiangnan',
  'nanjing',
] as const

const REBEL_SHORT_LABELS: Record<RebelNodeId, string> = {
  shaanbei: '陕北',
  shanxi: '山西',
  henan: '河南',
  luoyang: '洛阳',
  xian: '西安',
  beijing_gate: '京师',
}

function getSupplyBadge(status: ArmyState['supplyStatus']): { label: string; className: string } {
  if (status === 'cut') {
    return { label: '断绝', className: 'seal-stamp seal-stamp-solid' }
  }
  if (status === 'strained') {
    return { label: '吃紧', className: 'seal-stamp seal-stamp-gold' }
  }
  return { label: '充足', className: 'seal-stamp seal-stamp-jade' }
}

export function EmpireMap() {
  const game = useGameStore((s) => s.game)
  const selectedRegionId = useGameStore((s) => s.selectedRegionId)
  const selectRegion = useGameStore((s) => s.selectRegion)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)

  const [redeployTargets, setRedeployTargets] = useState<Partial<Record<ArmyId, RegionId>>>({})

  const region = game.regions[selectedRegionId]
  const allArmies = (Object.keys(game.armies) as ArmyId[]).map((id) => game.armies[id])
  const localArmies = allArmies.filter((a) => a.region === selectedRegionId)
  const inboundArmies = allArmies.filter((a) => a.inTransitTo === selectedRegionId)
  const inTransitArmies = allArmies.filter((a) => Boolean(a.inTransitTo))

  const canalHealth = game.grainCanalHealth ?? 70
  const campaign = game.rebelCampaign ?? {
    currentNode: 'shaanbei' as RebelNodeId,
    nodeProgress: 15,
    nodesFallen: [] as RebelNodeId[],
    momentum: game.rebelStrength,
  }

  const getControlFill = (ctrl: number) => {
    if (ctrl >= 65) return '#285d4b'
    if (ctrl >= 40) return '#9c5b19'
    return '#9d2820'
  }

  const getSelectedDestination = (army: ArmyState): RegionId => {
    const validOptions = ALL_REGIONS.filter(
      (rId) => rId !== army.region && rId !== army.inTransitTo,
    )
    const chosen = redeployTargets[army.id]
    if (chosen && validOptions.includes(chosen)) return chosen
    return validOptions[0] ?? 'jingji'
  }

  return (
    <aside className="left-column">
      {/* Antique Ming Cartography Scroll */}
      <section className="paper-panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Compass size={15} />
            大明职方舆图
          </h2>
          <span className="seal-stamp seal-stamp-muted">点击战区</span>
        </div>

        <div className="map-svg-wrap">
          <svg
            viewBox="0 0 280 238"
            width="100%"
            role="img"
            aria-label="大明五大战略节点雕版舆图"
            style={{ display: 'block' }}
          >
            <defs>
              <linearGradient id="seaGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#d7dfd4" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#c5d1c6" stopOpacity="0.8" />
              </linearGradient>
              <linearGradient id="landGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f3e9d4" />
                <stop offset="100%" stopColor="#e8dac0" />
              </linearGradient>
            </defs>

            {/* Aged Silk Map Base & Double Frame */}
            <rect
              x="2"
              y="2"
              width="276"
              height="234"
              rx="2"
              fill="url(#landGrad)"
              stroke="#b8a280"
              strokeWidth="1.2"
            />
            <rect
              x="6"
              y="6"
              width="268"
              height="226"
              rx="1"
              fill="none"
              stroke="rgba(157,40,32,0.22)"
              strokeWidth="0.8"
            />

            {/* Bohai & East China Sea Coastline + Traditional Wave Arcs */}
            <path
              d="M 252 16 Q 262 54 236 78 Q 218 92 244 114 Q 262 138 254 170 Q 268 198 242 232 L 274 232 L 274 6 L 252 6 Z"
              fill="url(#seaGrad)"
            />
            <path
              d="M 254 128 q 5 -3 10 0 M 256 144 q 5 -3 10 0 M 252 184 q 5 -3 10 0 M 255 206 q 5 -3 10 0"
              fill="none"
              stroke="#7e948e"
              strokeWidth="0.9"
              opacity="0.65"
            />
            <text
              x="261"
              y="160"
              fontSize="7.5"
              fill="#5d7570"
              fontFamily="var(--font-ui)"
              writingMode="tb"
            >
              东溟海
            </text>

            {/* Traditional Chinese Ink Mountain Peaks (燕山 / 秦岭 / 太行) */}
            <g fill="none" stroke="#8b755a" strokeWidth="1" opacity="0.55">
              <path d="M 118 54 L 128 40 L 138 52 L 148 38 L 160 53 L 172 42 L 184 55" />
              <path d="M 125 53 L 132 45 L 139 53 M 145 53 L 152 44 L 160 53" opacity="0.6" />
              <path d="M 22 138 L 34 122 L 46 136 L 58 120 L 70 138" />
              <path d="M 32 106 L 44 92 L 56 105 L 68 95 L 78 106" />
              <path d="M 206 32 L 216 20 L 226 30 L 236 22 L 245 31" />
            </g>

            {/* Great Wall (万里长城) */}
            <path
              d="M 24 76 Q 82 64 146 72 Q 186 78 216 66"
              fill="none"
              stroke="#6e4d30"
              strokeWidth="2.1"
              strokeDasharray="6 3"
            />
            <text x="96" y="63" fontSize="8" fill="#684d35" fontFamily="var(--font-ui)" fontWeight="500">
              九边长城
            </text>

            {/* Yellow River (黄河) */}
            <path
              d="M 16 112 Q 66 96 102 122 Q 146 138 228 126"
              fill="none"
              stroke="#a8874e"
              strokeWidth="1.9"
              opacity="0.72"
            />

            {/* Yangtze River (长江) */}
            <path
              d="M 18 190 Q 100 176 160 175 Q 208 170 254 182"
              fill="none"
              stroke="#5c7e83"
              strokeWidth="2.2"
              opacity="0.68"
            />
            <text x="114" y="187" fontSize="7.5" fill="#47666b" fontFamily="var(--font-ui)" opacity="0.9">
              长江天险
            </text>

            {/* Grand Canal Lifeline (京杭大运河漕道) */}
            <path
              d="M 230 198 Q 204 176 196 144 Q 188 112 168 84"
              fill="none"
              stroke={canalHealth < 45 ? '#9d2820' : '#3a7a80'}
              strokeWidth={canalHealth < 45 ? 2.2 : 1.8}
              strokeDasharray={canalHealth < 45 ? '4 2.5' : 'none'}
              opacity="0.82"
            />
            <text
              x="202"
              y="138"
              fontSize="7"
              fill={canalHealth < 45 ? '#9d2820' : '#2d6368'}
              fontFamily="var(--font-ui)"
              fontWeight="600"
            >
              漕运
            </text>

            {/* Curved Imperial Courier Roads (官驿大道) */}
            <g fill="none" stroke="#8e7454" strokeWidth="1.1" strokeDasharray="3 2.5" opacity="0.78">
              <path d="M 234 44 Q 204 68 168 84" />
              <path d="M 168 84 Q 124 102 88 128" />
              <path d="M 168 84 Q 178 128 184 168" />
              <path d="M 184 168 Q 208 184 230 198" />
              <path d="M 88 128 Q 134 156 184 168" />
            </g>

            {/* Active Cross-Region Redeployment Vectors */}
            {inTransitArmies.map((army) => {
              if (!army.inTransitTo) return null
              const from = REGION_NODE_COORDS[army.region]
              const to = REGION_NODE_COORDS[army.inTransitTo]
              const midX = (from.x + to.x) / 2
              const midY = (from.y + to.y) / 2 - 12
              return (
                <g key={`transit-${army.id}`} opacity="0.92">
                  <path
                    d={`M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`}
                    fill="none"
                    stroke="#a67c37"
                    strokeWidth="2.1"
                    strokeDasharray="4 2"
                  />
                  <circle cx={midX} cy={midY + 4} r="3.2" fill="#9d2820" stroke="#faf4e6" strokeWidth="1" />
                </g>
              )
            })}

            {/* Dynamic Threat Indicators */}
            {game.qingPressure >= 40 && (
              <g opacity={Math.min(1, game.qingPressure / 85)}>
                <path d="M 262 16 L 246 33" stroke="#9d2820" strokeWidth="2.2" />
                <polygon points="244,35 251,33 246,28" fill="#9d2820" />
                <text
                  x="190"
                  y="18"
                  fontSize="8.2"
                  fill="#9d2820"
                  fontFamily="var(--font-ui)"
                  fontWeight="700"
                  stroke="#f3e9d4"
                  strokeWidth="2.5"
                  paintOrder="stroke"
                >
                  后金威压 {game.qingPressure}
                </text>
              </g>
            )}
            {game.rebelStrength >= 20 && (
              <g opacity={Math.min(1, game.rebelStrength / 80)}>
                <text
                  x="18"
                  y="165"
                  fontSize="8.2"
                  fill="#9d2820"
                  fontFamily="var(--font-ui)"
                  fontWeight="700"
                  stroke="#f3e9d4"
                  strokeWidth="2.5"
                  paintOrder="stroke"
                >
                  流寇势头 {game.rebelStrength}
                </text>
              </g>
            )}

            {/* Antique Cartographer Red Seal in bottom-left */}
            <g transform="translate(15, 200)" opacity="0.78">
              <rect x="0" y="0" width="22" height="22" rx="1.5" fill="none" stroke="#9d2820" strokeWidth="1.2" />
              <text
                x="11"
                y="10"
                textAnchor="middle"
                fontSize="7"
                fill="#9d2820"
                fontFamily="var(--font-serif)"
                fontWeight="700"
              >
                职方
              </text>
              <text
                x="11"
                y="19"
                textAnchor="middle"
                fontSize="7"
                fill="#9d2820"
                fontFamily="var(--font-serif)"
                fontWeight="700"
              >
                舆图
              </text>
            </g>

            {/* Interactive Strategic Region Nodes */}
            {REGION_NODES.map((node) => {
              const r = game.regions[node.id]
              const isSelected = selectedRegionId === node.id
              const fill = getControlFill(r.control)
              return (
                <g
                  key={node.id}
                  id={`map-node-${node.id}`}
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  onClick={() => selectRegion(node.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') selectRegion(node.id)
                  }}
                >
                  {isSelected && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="16.5"
                      fill="rgba(157,40,32,0.08)"
                      stroke="#9d2820"
                      strokeWidth="1.6"
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isSelected ? 11.5 : 10}
                    fill={fill}
                    stroke="#fbf5e8"
                    strokeWidth="2"
                  />
                  <text
                    x={node.x}
                    y={node.y + 3}
                    textAnchor="middle"
                    fontSize="8"
                    fontFamily="var(--font-ui)"
                    fontWeight="700"
                    fill="#fffaf0"
                  >
                    {r.control}
                  </text>
                  <text
                    x={node.x}
                    y={node.y + 25}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="var(--font-ui)"
                    fontWeight={isSelected ? '700' : '600'}
                    fill={isSelected ? '#9d2820' : '#201915'}
                    stroke="#efe4cf"
                    strokeWidth="3.2"
                    paintOrder="stroke"
                  >
                    {node.label}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>

        {/* 6-City Rebel Campaign Route Strip & Grand Canal Lifeline Strip */}
        <div className="map-telemetry-strips">
          {/* Rebel Route Tracker */}
          <div className="rebel-route-box" aria-label="流寇六城流窜路线">
            <div className="rebel-route-head">
              <span>流寇流窜路线</span>
              <span
                style={{
                  color:
                    campaign.currentNode === 'beijing_gate' || campaign.currentNode === 'xian'
                      ? 'var(--vermilion)'
                      : 'var(--ink-secondary)',
                  fontWeight: 700,
                }}
              >
                主锋：{REBEL_NODE_LABELS[campaign.currentNode]} ({campaign.nodeProgress}%)
              </span>
            </div>
            <div className="rebel-route-track">
              {REBEL_ROUTE_ORDER.map((nodeId, idx) => {
                const isFallen = campaign.nodesFallen.includes(nodeId)
                const isCurrent = campaign.currentNode === nodeId
                return (
                  <div key={nodeId} className="rebel-route-step">
                    <span
                      className={`rebel-node-pill ${isCurrent ? 'current' : isFallen ? 'fallen' : ''}`}
                      title={`${REBEL_NODE_LABELS[nodeId]}：${REBEL_NODE_DESCRIPTIONS[nodeId]}`}
                    >
                      {REBEL_SHORT_LABELS[nodeId]}
                    </span>
                    {idx < REBEL_ROUTE_ORDER.length - 1 && (
                      <ArrowRight size={9} className="rebel-route-arrow" />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Grand Canal Lifeline Strip */}
          <div className={`canal-strip ${canalHealth < 45 ? 'danger' : ''}`}>
            <div className="canal-strip-top">
              <span className="canal-strip-label">
                <Waves size={13} color={canalHealth < 45 ? '#9d2820' : '#285d4b'} />
                江南漕运命脉
                <strong style={{ color: canalHealth < 45 ? 'var(--vermilion)' : 'var(--jade)' }}>
                  {canalHealth}/100
                </strong>
                {canalHealth < 25 ? (
                  <span className="seal-stamp seal-stamp-solid" style={{ padding: '0 4px', fontSize: '0.65rem' }}>
                    断绝
                  </span>
                ) : canalHealth < 45 ? (
                  <span className="seal-stamp" style={{ padding: '0 4px', fontSize: '0.65rem' }}>
                    告急
                  </span>
                ) : null}
              </span>
              <button
                id="btn-dredge-canal-quick"
                type="button"
                className="btn btn-sm"
                style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                disabled={game.actionPoints < 1 || game.fiscal.taicang < 12 || canalHealth >= 100}
                title="耗 1 政令点与太仓 12 万两疏浚运河淤道，漕运命脉 +14"
                onClick={() =>
                  executeImperialDecree(
                    '疏浚江南漕运',
                    1,
                    [
                      {
                        type: 'ALLOCATE_SILVER',
                        treasury: 'taicang',
                        direction: 'spend',
                        tier: 'tiny',
                        reason: '疏浚大运河漕道',
                      },
                      { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
                    ],
                    '帝敕河道总督拨银十二万两急浚大运河淤道，以保北运漕粮。',
                    'fiscal',
                  )
                }
              >
                疏浚 (1点·12万)
              </button>
            </div>
            <div className="stat-bar-track">
              <div
                className={`stat-bar-fill ${canalHealth >= 60 ? 'fill-jade' : canalHealth >= 45 ? 'fill-ochre' : 'fill-vermilion'}`}
                style={{ width: `${canalHealth}%` }}
              />
            </div>
          </div>
        </div>

        {/* Selected Region & Garrison Strip */}
        <div className="region-detail-box">
          <div className="region-header-row">
            <span className="region-name">{region.name}</span>
            <span className="seal-stamp seal-stamp-gold">秋赋 {region.taxBase}万</span>
          </div>

          <div className="stat-bar-row">
            <div className="stat-bar-meta">
              <span>朝廷掌控度</span>
              <strong>{region.control} / 100</strong>
            </div>
            <div className="stat-bar-track">
              <div
                className={`stat-bar-fill ${region.control >= 60 ? 'fill-jade' : region.control >= 35 ? 'fill-ochre' : 'fill-vermilion'}`}
                style={{ width: `${region.control}%` }}
              />
            </div>
          </div>

          <div className="stat-bar-row">
            <div className="stat-bar-meta">
              <span>灾荒瘟疫烈度</span>
              <strong style={{ color: region.disaster >= 60 ? 'var(--vermilion)' : undefined }}>
                {region.disaster} / 100
              </strong>
            </div>
            <div className="stat-bar-track">
              <div
                className={`stat-bar-fill ${region.disaster >= 60 ? 'fill-vermilion' : 'fill-ochre'}`}
                style={{ width: `${region.disaster}%` }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              id="btn-region-relief"
              type="button"
              className="btn btn-sm"
              disabled={game.actionPoints < 1 || game.fiscal.taicang < 10}
              onClick={() =>
                executeImperialDecree(
                  `${region.shortName}放粮赈灾`,
                  1,
                  [{ type: 'RELIEF_DISASTER', region: region.id, tier: 'small' }],
                  `帝敕户部拨银急赈${region.name}灾民。`,
                  'fiscal',
                )
              }
            >
              <Wheat size={13} />
              急赈 (1点·20万)
            </button>

            {selectedRegionId === 'liaodong' && (
              <button
                id="btn-region-defend-qing"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1}
                onClick={() =>
                  executeImperialDecree(
                    '巩固关宁防线',
                    1,
                    [{ type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' }],
                    '帝严饬辽东诸将深沟高垒、凭大炮固守宁锦。',
                    'military',
                  )
                }
              >
                <Shield size={13} />
                稳守宁锦 (1点)
              </button>
            )}

            {selectedRegionId === 'central' && (
              <button
                id="btn-region-attack-rebels"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1}
                onClick={() =>
                  executeImperialDecree(
                    '中原进剿流寇',
                    1,
                    [{ type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' }],
                    '帝命五省剿匪官军进击中原流寇。',
                    'military',
                  )
                }
              >
                <Swords size={13} />
                督兵进剿 (1点)
              </button>
            )}
          </div>

          {/* Local Armies (clean hairline strip with supply, transit status & cross-region redeployment) */}
          {localArmies.map((army) => {
            const supply = getSupplyBadge(army.supplyStatus)
            const validTargets = ALL_REGIONS.filter(
              (rId) => rId !== army.region && rId !== army.inTransitTo,
            )
            const chosenDest = getSelectedDestination(army)

            return (
              <div key={army.id} className="army-strip">
                <div className="army-title-row">
                  <span>驻军 · {army.name}</span>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <span className={supply.className} style={{ fontSize: '0.67rem', padding: '1px 5px' }}>
                      补给{supply.label}
                    </span>
                    <span
                      className={`seal-stamp ${army.arrearsMonths >= 6 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                      style={{ fontSize: '0.67rem', padding: '1px 5px' }}
                    >
                      欠饷{army.arrearsMonths}月
                    </span>
                  </div>
                </div>

                {army.inTransitTo && (
                  <div className="army-transit-banner">
                    <Navigation size={12} />
                    <span>
                      调防在途 → <strong>{REGION_LABELS[army.inTransitTo]}</strong>（余{' '}
                      {army.transitTurnsLeft ?? 1} 季抵达，本区暂失防力）
                    </span>
                  </div>
                )}

                <div className="army-meta-grid army-meta-grid-4">
                  <span>战力 {army.strength}</span>
                  <span>士气 {army.morale}</span>
                  <span>忠诚 {army.loyalty}</span>
                  <span>季饷 {army.quarterlyCost}万</span>
                </div>

                <div>
                  <button
                    id={`btn-fund-${army.id}`}
                    type="button"
                    className="btn btn-sm btn-vermilion"
                    style={{ width: '100%' }}
                    disabled={game.actionPoints < 1 || game.fiscal.taicang < 10}
                    onClick={() =>
                      executeImperialDecree(
                        `补发${army.shortName}军饷`,
                        1,
                        [{ type: 'FUND_ARMY', army: army.id, tier: 'small' }],
                        `帝急拨太仓银补发${army.name}欠饷，以安军心。`,
                        'military',
                      )
                    }
                  >
                    太仓紧急补饷（耗 1 政令点 · 约 22 万两）
                  </button>
                </div>

                {/* Cross-Region Redeployment Controls */}
                <div className="army-redeploy-block">
                  <div className="army-redeploy-row">
                    <select
                      id={`select-redeploy-${army.id}`}
                      aria-label={`选择${army.name}调防目标战区`}
                      className="mini-select"
                      value={chosenDest}
                      disabled={game.actionPoints < 1 || validTargets.length === 0}
                      onChange={(e) =>
                        setRedeployTargets((prev) => ({
                          ...prev,
                          [army.id]: e.target.value as RegionId,
                        }))
                      }
                    >
                      {validTargets.map((rId) => (
                        <option key={rId} value={rId}>
                          驰援 {REGION_LABELS[rId]}
                        </option>
                      ))}
                    </select>
                    <button
                      id={`btn-redeploy-${army.id}`}
                      type="button"
                      className="btn btn-sm btn-ebony"
                      disabled={game.actionPoints < 1 || validTargets.length === 0}
                      onClick={() =>
                        executeImperialDecree(
                          `调防${army.shortName}赴${REGION_LABELS[chosenDest]}`,
                          1,
                          [{ type: 'REDEPLOY_ARMY', army: army.id, destination: chosenDest }],
                          `帝急诏${army.name}自${REGION_LABELS[army.region]}拔营驰援${REGION_LABELS[chosenDest]}。`,
                          'military',
                        )
                      }
                    >
                      <Navigation size={12} />
                      调防 (1点)
                    </button>
                  </div>
                  <div className="army-redeploy-hint">
                    调防耗时 1 季，原驻地防空（慎防建奴或流寇趁虚而入）
                  </div>
                </div>
              </div>
            )
          })}

          {/* Inbound Armies Currently En Route To This Region */}
          {inboundArmies.map((army) => {
            const supply = getSupplyBadge(army.supplyStatus)
            return (
              <div key={`inbound-${army.id}`} className="army-strip army-inbound-strip">
                <div className="army-title-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--ochre)' }}>
                    <Navigation size={13} />
                    驰援在途 · {army.name}
                  </span>
                  <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.67rem', padding: '1px 5px' }}>
                    余 {army.transitTurnsLeft ?? 1} 季抵达
                  </span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                  自 <strong>{REGION_LABELS[army.region]}</strong> 跨区驰援本区 · 战力 {army.strength}{' '}
                  · 补给{supply.label}
                </div>
              </div>
            )
          })}

          {localArmies.length === 0 && inboundArmies.length === 0 && (
            <div
              style={{
                paddingTop: '8px',
                borderTop: '1px dashed var(--border-paper)',
                fontSize: '0.74rem',
                color: 'var(--ink-muted)',
              }}
            >
              本区当前无主力兵团驻守或驰援在途，可点击他区节点跨区调兵。
            </div>
          )}
        </div>
      </section>

      {/* Emperor Psychology & Hidden Strategic Routes */}
      <section className="paper-panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Eye size={15} />
            帝王心境
          </h2>
          <span
            className={`seal-stamp ${game.chillingEffect >= 55 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
          >
            朝野寒心 {game.chillingEffect}
          </span>
        </div>

        <div className="panel-body traits-grid">
          <div className="stat-bar-row" title="勤政决定每季政令点；持续超过 82 会损耗龙体健康">
            <div className="stat-bar-meta">
              <span>
                勤政<span className="trait-caption">增行动点·过劳伤身</span>
              </span>
              <strong>{game.emperor.diligence}</strong>
            </div>
            <div className="stat-bar-track">
              <div className="stat-bar-fill fill-jade" style={{ width: `${game.emperor.diligence}%` }} />
            </div>
          </div>

          <div className="stat-bar-row" title="猜忌 ≥ 62 显现冲动杀招，≥ 75 锁定部分宽宥选项">
            <div className="stat-bar-meta">
              <span>
                猜忌<span className="trait-caption">过盛生冲动杀心</span>
              </span>
              <strong style={{ color: game.emperor.suspicion >= 62 ? 'var(--vermilion)' : undefined }}>
                {game.emperor.suspicion}
              </strong>
            </div>
            <div className="stat-bar-track">
              <div
                className={`stat-bar-fill ${game.emperor.suspicion >= 62 ? 'fill-vermilion' : 'fill-ochre'}`}
                style={{ width: `${game.emperor.suspicion}%` }}
              />
            </div>
          </div>

          <div className="stat-bar-row" title="刚愎越高，百官越倾向报喜不报忧、奏折掺水更重">
            <div className="stat-bar-meta">
              <span>
                刚愎<span className="trait-caption">越高奏折越掺水</span>
              </span>
              <strong>{game.emperor.stubbornness}</strong>
            </div>
            <div className="stat-bar-track">
              <div className="stat-bar-fill fill-ink" style={{ width: `${game.emperor.stubbornness}%` }} />
            </div>
          </div>

          <div className="stat-bar-row" title="威望是压制清议、推行商税与南迁议和的政治护城河">
            <div className="stat-bar-meta">
              <span>
                威望<span className="trait-caption">变法与诏令根基</span>
              </span>
              <strong>{game.emperor.prestige}</strong>
            </div>
            <div className="stat-bar-track">
              <div className="stat-bar-fill fill-gold" style={{ width: `${game.emperor.prestige}%` }} />
            </div>
          </div>

          {game.emperor.suspicion >= 62 && (
            <div className="suspicion-alert">
              圣心多疑警示：奏折已浮现冲动诛杀之念；若猜忌达 75，宽容选项将被圣心锁定。
            </div>
          )}

          <div className="route-progress-strip">
            <div className="route-pill">
              <span className="route-pill-label">西学维新</span>
              <span className="route-pill-val">{game.westernTech}%</span>
            </div>
            <div className="route-pill">
              <span className="route-pill-label">南迁留都</span>
              <span className="route-pill-val">{game.southernPrep}%</span>
            </div>
            <div className="route-pill">
              <span className="route-pill-label">关外秘和</span>
              <span className="route-pill-val">{game.peaceProgress}%</span>
            </div>
          </div>
        </div>
      </section>
    </aside>
  )
}
