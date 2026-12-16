import {
  Anchor,
  ArrowRight,
  Compass,
  Flame,
  Navigation,
  Shield,
  Swords,
  Waves,
  Wheat,
} from 'lucide-react'
import { useState } from 'react'
import { BATTLE_TEMPLATES } from '../engine/battles'
import type { ArmyId, ArmyState, RebelNodeId, RegionId } from '../engine/types'
import {
  REBEL_NODE_DESCRIPTIONS,
  REBEL_NODE_LABELS,
  REBEL_ROUTE_ORDER,
  REGION_LABELS,
} from '../engine/warfare'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'

const ALL_REGIONS: readonly RegionId[] = [
  'liaodong',
  'jingji',
  'central',
  'nanjing',
  'jiangnan',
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

export function MilitaryWindow() {
  const game = useGameStore((s) => s.game)
  const selectedRegionId = useGameStore((s) => s.selectedRegionId)
  const selectRegion = useGameStore((s) => s.selectRegion)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)
  const triggerDecisiveBattle = useGameStore((s) => s.triggerDecisiveBattle)

  const [redeployTargets, setRedeployTargets] = useState<Partial<Record<ArmyId, RegionId>>>({})

  const region = game.regions[selectedRegionId]
  const allArmies = (Object.keys(game.armies) as ArmyId[]).map((id) => game.armies[id])
  const localArmies = allArmies.filter((a) => a.region === selectedRegionId)
  const inboundArmies = allArmies.filter((a) => a.inTransitTo === selectedRegionId)
  const canalHealth = game.grainCanalHealth ?? 70
  const zhangThreat = game.zhangXianzhongThreat ?? 12
  const extPowers = game.externalPowers ?? { koreaPidao: 42, zhengFleet: 26, macauGuns: 22 }
  const resolvedBattles = new Set(game.resolvedBattleIds ?? [])
  const availableBattle =
    BATTLE_TEMPLATES.find(
      (b) => !resolvedBattles.has(b.id) && b.theater === selectedRegionId && b.triggerCondition(game),
    ) ?? BATTLE_TEMPLATES.find((b) => !resolvedBattles.has(b.id) && b.triggerCondition(game))
  const campaign = game.rebelCampaign ?? {
    currentNode: 'shaanbei' as RebelNodeId,
    nodeProgress: 15,
    nodesFallen: [] as RebelNodeId[],
    momentum: game.rebelStrength,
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
    <GameWindow
      id="military"
      title="兵部军机 · 战区与调防"
      subtitle={`当前战区：${region.name} · 漕运 ${canalHealth}/100`}
      icon={<Swords size={16} />}
      badge={
        <span className={`gw-pill ${game.qingPressure >= 72 || game.rebelStrength >= 72 ? 'crimson' : 'gold'}`}>
          清 {game.qingPressure} / 寇 {game.rebelStrength}
        </span>
      }
    >
      <div className="win-stack">
        {/* 5-Region Quick Tactical Switcher */}
        <div className="region-switcher-bar" role="tablist" aria-label="大明五大战略区">
          {ALL_REGIONS.map((rId) => {
            const r = game.regions[rId]
            const isSelected = rId === selectedRegionId
            const hasAlert = r.control < 40 || r.disaster >= 55
            return (
              <button
                key={rId}
                id={`military-tab-${rId}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`region-switch-pill ${isSelected ? 'active' : ''} ${hasAlert ? 'alert' : ''}`}
                onClick={() => selectRegion(rId)}
              >
                <span>{r.shortName}</span>
                <strong>{r.control}</strong>
              </button>
            )
          })}
        </div>

        {/* Selected Region Tactical Telemetry */}
        <section className="hud-card">
          <div className="region-header-row">
            <div>
              <div className="region-name">{region.name}</div>
              <div className="hud-subcaption">
                驻军 {localArmies.length} 支 · 驰援在途 {inboundArmies.length} 支
              </div>
            </div>
            <span className="seal-stamp seal-stamp-gold">秋赋基数 {region.taxBase} 万</span>
          </div>

          <div className="stat-bar-row">
            <div className="stat-bar-meta">
              <span>朝廷掌控度</span>
              <strong style={{ color: region.control < 40 ? 'var(--vermilion)' : 'var(--jade)' }}>
                {region.control} / 100
              </strong>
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
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Flame size={12} color={region.disaster >= 55 ? '#ef6c5d' : '#d5a858'} />
                灾荒瘟疫烈度
              </span>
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

          <div className="action-btn-row">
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
                className="btn btn-sm btn-gold"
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
                className="btn btn-sm btn-vermilion"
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
        </section>

        {/* Stationed Armies & Cross-Region Redeployment */}
        <section className="hud-card">
          <div className="section-subhead">
            <span>本区主力军团与跨区调防</span>
            <span>余 {game.actionPoints} 政令点</span>
          </div>

          {localArmies.map((army) => {
            const supply = getSupplyBadge(army.supplyStatus)
            const validTargets = ALL_REGIONS.filter(
              (rId) => rId !== army.region && rId !== army.inTransitTo,
            )
            const chosenDest = getSelectedDestination(army)

            return (
              <div key={army.id} className="army-strip">
                <div className="army-title-row">
                  <span className="army-name-label">{army.name}</span>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <span className={supply.className} style={{ fontSize: '0.67rem', padding: '1px 6px' }}>
                      补给{supply.label}
                    </span>
                    <span
                      className={`seal-stamp ${army.arrearsMonths >= 6 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                      style={{ fontSize: '0.67rem', padding: '1px 6px' }}
                    >
                      欠饷 {army.arrearsMonths} 月
                    </span>
                  </div>
                </div>

                {army.inTransitTo && (
                  <div className="army-transit-banner">
                    <Navigation size={12} />
                    <span>
                      调防在途 → <strong>{REGION_LABELS[army.inTransitTo]}</strong>（余{' '}
                      {army.transitTurnsLeft ?? 1} 季抵达，原驻地暂失防力）
                    </span>
                  </div>
                )}

                <div className="army-meta-grid army-meta-grid-4">
                  <div>
                    <span>战力</span>
                    <strong>{army.strength}</strong>
                  </div>
                  <div>
                    <span>士气</span>
                    <strong>{army.morale}</strong>
                  </div>
                  <div>
                    <span>忠诚</span>
                    <strong>{army.loyalty}</strong>
                  </div>
                  <div>
                    <span>季饷</span>
                    <strong>{army.quarterlyCost}万</strong>
                  </div>
                </div>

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
                      className="btn btn-sm btn-gold"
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
                    跨区行军耗时 1 季，原驻地防空（慎防建奴或流寇趁虚而入）
                  </div>
                </div>
              </div>
            )
          })}

          {inboundArmies.map((army) => {
            const supply = getSupplyBadge(army.supplyStatus)
            return (
              <div key={`inbound-${army.id}`} className="army-strip army-inbound-strip">
                <div className="army-title-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--gold-bright)' }}>
                    <Navigation size={13} />
                    驰援在途 · {army.name}
                  </span>
                  <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.67rem', padding: '1px 5px' }}>
                    余 {army.transitTurnsLeft ?? 1} 季抵达
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                  自 <strong>{REGION_LABELS[army.region]}</strong> 拔营驰援 · 战力 {army.strength} · 补给
                  {supply.label}
                </div>
              </div>
            )
          })}

          {localArmies.length === 0 && inboundArmies.length === 0 && (
            <div className="empty-garrison-note">
              <p>本区当前无主力兵团驻守或驰援在途。点击以下兵团快速跳转对应战区调兵：</p>
              <div className="quick-army-jumps">
                {allArmies.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => selectRegion(a.region)}
                  >
                    {a.shortName}（{REGION_LABELS[a.region]} · 战{a.strength}）
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 6-City Rebel Campaign Route & Grand Canal Lifeline */}
        <section className="hud-card">
          <div className="rebel-route-box" aria-label="流寇六城流窜路线">
            <div className="rebel-route-head">
              <span>流寇六城流窜路线</span>
              <span
                style={{
                  color:
                    campaign.currentNode === 'beijing_gate' || campaign.currentNode === 'xian'
                      ? 'var(--vermilion)'
                      : 'var(--gold-bright)',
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
                      <ArrowRight size={10} className="rebel-route-arrow" />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div className={`canal-strip ${canalHealth < 45 ? 'danger' : ''}`}>
            <div className="canal-strip-top">
              <span className="canal-strip-label">
                <Waves size={14} color={canalHealth < 45 ? '#ef6c5d' : '#57c4b4'} />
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
                style={{ padding: '3px 9px', fontSize: '0.73rem' }}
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

          {/* V3.0 Eligible Decisive Battle Quick-Launch */}
          {availableBattle && (
            <div className="battle-alert-card">
              <div className="battle-alert-copy">
                <strong>
                  ⚔ 可发起决战（{REGION_LABELS[availableBattle.theater]}）：{availableBattle.title}
                </strong>
                <span>{availableBattle.subtitle}</span>
              </div>
              <button
                id="btn-launch-eligible-battle"
                type="button"
                className="btn btn-sm btn-vermilion"
                disabled={game.actionPoints < 1}
                onClick={() => triggerDecisiveBattle(availableBattle.id)}
              >
                <Swords size={12} />
                点将决战 (1点)
              </button>
            </div>
          )}
        </section>

        {/* V3.0 Secondary Rebel Front (Zhang Xianzhong) & External Geopolitics */}
        <section className="hud-card">
          <div className="section-subhead">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Compass size={13} color="#e5bc69" />
              湖广双寇与三大外缘势力博弈
            </span>
            <span>余 {game.actionPoints} 政令点</span>
          </div>

          {/* Zhang Xianzhong Huguang/Sichuan Front */}
          <div className="ext-power-row">
            <div className="ext-power-info">
              <div className="ext-power-title">
                <span>张献忠 · 湖广四川游击势头</span>
                <strong style={{ color: zhangThreat >= 60 ? 'var(--vermilion)' : 'var(--gold-bright)' }}>
                  {zhangThreat}/100
                </strong>
              </div>
              <div className="stat-bar-track">
                <div
                  className={`stat-bar-fill ${zhangThreat >= 60 ? 'fill-vermilion' : 'fill-ochre'}`}
                  style={{ width: `${zhangThreat}%` }}
                />
              </div>
            </div>
            <button
              id="btn-suppress-zhang"
              type="button"
              className="btn btn-sm"
              disabled={game.actionPoints < 1 || zhangThreat <= 0}
              title="耗 1 政令点督湖广江防围剿张献忠（势头 -16）"
              onClick={() =>
                executeImperialDecree(
                  '江淮合剿张献忠',
                  1,
                  [{ type: 'ADJUST_ZHANG_THREAT', delta: -16 }],
                  '帝敕湖广与留都兵马合剿张献忠部，江淮防线暂安。',
                  'military',
                )
              }
            >
              围剿 (1点)
            </button>
          </div>

          {/* Korea / Pidao Flank */}
          <div className="ext-power-row">
            <div className="ext-power-info">
              <div className="ext-power-title">
                <span>皮岛东江 · 朝鲜牵制力</span>
                <strong style={{ color: 'var(--jade)' }}>{extPowers.koreaPidao}/100</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-jade" style={{ width: `${extPowers.koreaPidao}%` }} />
              </div>
            </div>
            <button
              id="btn-support-pidao"
              type="button"
              className="btn btn-sm"
              disabled={game.actionPoints < 1 || game.fiscal.taicang < 12 || extPowers.koreaPidao >= 100}
              title="耗 1 点与太仓 12 万两接济皮岛与朝鲜牵制后金后方（+16）"
              onClick={() =>
                executeImperialDecree(
                  '海运接济皮岛朝鲜',
                  1,
                  [
                    { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
                    { type: 'ADJUST_EXTERNAL_POWER', target: 'koreaPidao', delta: 16 },
                  ],
                  '帝命登莱水师海运粮械接济皮岛与朝鲜，以牵制关外后金侧翼。',
                  'military',
                )
              }
            >
              接济 (12万)
            </button>
          </div>

          {/* Zheng Zhilong Maritime Fleet */}
          <div className="ext-power-row">
            <div className="ext-power-info">
              <div className="ext-power-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Anchor size={11} color="#66d1c6" />
                  东南郑芝龙海师羁縻
                </span>
                <strong style={{ color: '#66d1c6' }}>{extPowers.zhengFleet}/100</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-jade" style={{ width: `${extPowers.zhengFleet}%` }} />
              </div>
            </div>
            <button
              id="btn-engage-zheng"
              type="button"
              className="btn btn-sm"
              disabled={game.actionPoints < 1 || extPowers.zhengFleet >= 100}
              title="耗 1 政令点敕封抚赏郑氏船队（羁縻 +16，≥60 缓解漕运，≥65 解锁东宁水师伏笔）"
              onClick={() =>
                executeImperialDecree(
                  '敕抚东南郑氏海师',
                  1,
                  [
                    { type: 'ADJUST_EXTERNAL_POWER', target: 'zhengFleet', delta: 16 },
                    { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'tiny' },
                  ],
                  '帝赐敕书抚赏郑芝龙海师，令其护航东南商道、拱卫海疆。',
                  'decree',
                )
              }
            >
              招抚 (1点)
            </button>
          </div>

          {/* Macau Portuguese Red-Barbarian Cannons */}
          <div className="ext-power-row" style={{ marginBottom: 0 }}>
            <div className="ext-power-info">
              <div className="ext-power-title">
                <span>澳门葡商 · 红夷炮合作</span>
                <strong style={{ color: 'var(--gold-bright)' }}>{extPowers.macauGuns}/100</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-gold" style={{ width: `${extPowers.macauGuns}%` }} />
              </div>
            </div>
            <button
              id="btn-buy-macau-guns"
              type="button"
              className="btn btn-sm"
              disabled={game.actionPoints < 1 || game.fiscal.taicang < 12 || extPowers.macauGuns >= 100}
              title="耗 1 点与太仓 12 万两向澳门购红夷火炮与西学教官（合作 +16、同步推升西学科技）"
              onClick={() =>
                executeImperialDecree(
                  '澳门采办红夷火炮',
                  1,
                  [
                    { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
                    { type: 'ADJUST_EXTERNAL_POWER', target: 'macauGuns', delta: 16 },
                  ],
                  '帝敕两广采办澳门红夷巨炮与火药秘方，装备关宁与京营炮队。',
                  'military',
                )
              }
            >
              购炮 (12万)
            </button>
          </div>
        </section>
      </div>
    </GameWindow>
  )
}
