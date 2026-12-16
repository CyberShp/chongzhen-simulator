import { Compass, Eye, Shield, Swords, Wheat } from 'lucide-react'
import type { ArmyId, RegionId } from '../engine/types'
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

export function EmpireMap() {
  const game = useGameStore((s) => s.game)
  const selectedRegionId = useGameStore((s) => s.selectedRegionId)
  const selectRegion = useGameStore((s) => s.selectRegion)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)

  const region = game.regions[selectedRegionId]
  const localArmies = (Object.keys(game.armies) as ArmyId[])
    .map((id) => game.armies[id])
    .filter((a) => a.region === selectedRegionId)

  const getControlFill = (ctrl: number) => {
    if (ctrl >= 65) return '#285d4b'
    if (ctrl >= 40) return '#9c5b19'
    return '#9d2820'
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
            <rect x="2" y="2" width="276" height="234" rx="2" fill="url(#landGrad)" stroke="#b8a280" strokeWidth="1.2" />
            <rect x="6" y="6" width="268" height="226" rx="1" fill="none" stroke="rgba(157,40,32,0.22)" strokeWidth="0.8" />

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
              {/* Yan Mountains north of Beijing */}
              <path d="M 118 54 L 128 40 L 138 52 L 148 38 L 160 53 L 172 42 L 184 55" />
              <path d="M 125 53 L 132 45 L 139 53 M 145 53 L 152 44 L 160 53" opacity="0.6" />
              {/* Qinling / Loess ridges in Shaanxi-Henan */}
              <path d="M 22 138 L 34 122 L 46 136 L 58 120 L 70 138" />
              <path d="M 32 106 L 44 92 L 56 105 L 68 95 L 78 106" />
              {/* Distant Liaodong hills */}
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

            {/* Curved Imperial Courier Roads (官驿大道) */}
            <g fill="none" stroke="#8e7454" strokeWidth="1.1" strokeDasharray="3 2.5" opacity="0.78">
              <path d="M 234 44 Q 204 68 168 84" />
              <path d="M 168 84 Q 124 102 88 128" />
              <path d="M 168 84 Q 178 128 184 168" />
              <path d="M 184 168 Q 208 184 230 198" />
              <path d="M 88 128 Q 134 156 184 168" />
            </g>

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
              <text x="11" y="10" textAnchor="middle" fontSize="7" fill="#9d2820" fontFamily="var(--font-serif)" fontWeight="700">
                职方
              </text>
              <text x="11" y="19" textAnchor="middle" fontSize="7" fill="#9d2820" fontFamily="var(--font-serif)" fontWeight="700">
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

          {/* Local Armies (clean hairline strip instead of nested card) */}
          {localArmies.map((army) => (
            <div key={army.id} className="army-strip">
              <div className="army-title-row">
                <span>驻军 · {army.name}</span>
                <span
                  className={`seal-stamp ${army.arrearsMonths >= 6 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                >
                  欠饷 {army.arrearsMonths} 月
                </span>
              </div>
              <div className="army-meta-grid">
                <span>战力 {army.strength}</span>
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
            </div>
          ))}
        </div>
      </section>

      {/* Emperor Psychology & Hidden Strategic Routes */}
      <section className="paper-panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <Eye size={15} />
            帝王心境
          </h2>
          <span className={`seal-stamp ${game.chillingEffect >= 55 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}>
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
