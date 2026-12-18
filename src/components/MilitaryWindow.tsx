import {
  Anchor,
  ArrowRight,
  Coins,
  Compass,
  Flame,
  Landmark,
  Navigation,
  Shield,
  Swords,
  UserPlus,
  Users,
  Waves,
  Wheat,
} from 'lucide-react'
import { useState } from 'react'
import { getMilitaryCosts } from '../engine/actions'
import { arrearsTotal, quarterlyWages } from '../engine/payroll'
import { gatesOrder, MIN_DISBURSEMENT as MIN_PARTIAL_PAYMENT } from '../engine/siegeForecast'
import { getEligibleBattleTemplates } from '../engine/battles'
import type { ArmyId, ArmyState, RebelNodeId, RegionId } from '../engine/types'
import {
  computeRegionGarrisonPower,
  getMilitaryBlockReason,
  getStationedArmies,
  REBEL_NODE_DESCRIPTIONS,
  REBEL_NODE_LABELS,
  REBEL_ROUTE_ORDER,
  REGION_LABELS,
} from '../engine/warfare'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'
import { SiegeBrief } from './SiegeBrief'

const COSTS = getMilitaryCosts('small')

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

  const treasury = Math.round(game.fiscal.taicang)
  const cannotFund = game.actionPoints < 1 || treasury < MIN_PARTIAL_PAYMENT
  const costLabel = (cost: number) =>
    treasury >= MIN_PARTIAL_PAYMENT && treasury < cost ? `实拨${treasury}/${cost}万` : `${cost}万`
  const fundingHint = (cost: number, purpose: string) => {
    if (treasury < MIN_PARTIAL_PAYMENT) {
      return `太仓仅余 ${treasury} 万两，至少需 ${MIN_PARTIAL_PAYMENT} 万两方可拨付`
    }
    const payment = treasury < cost
      ? `应拨 ${cost} 万两，实拨 ${treasury} 万两，成效可能折减`
      : `太仓支出 ${cost} 万两`
    return `${purpose}（耗 1 政令点，${payment}）`
  }

  const region = game.regions[selectedRegionId]
  const allArmies = (Object.keys(game.armies) as ArmyId[]).map((id) => game.armies[id])
  const localArmies = getStationedArmies(game, selectedRegionId)
  const departing = allArmies.filter((a) => a.region === selectedRegionId && a.inTransitTo)
  const defenseBlock = getMilitaryBlockReason(game, { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' })
  const attackBlock = getMilitaryBlockReason(game, { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' })
  const blocked = selectedRegionId === 'liaodong' ? defenseBlock : selectedRegionId === 'central' ? attackBlock : null
  const inboundArmies = allArmies.filter((a) => a.inTransitTo === selectedRegionId)
  const canalHealth = game.grainCanalHealth ?? 70
  const zhangThreat = game.zhangXianzhongThreat ?? 12
  const extPowers = game.externalPowers ?? { koreaPidao: 42, zhengFleet: 26, macauGuns: 22 }
  const [availableBattle] = getEligibleBattleTemplates(game, selectedRegionId)
  const battleBlocked = availableBattle && !computeRegionGarrisonPower(game, availableBattle.theater)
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
                驻军 {localArmies.filter(a => a.strength > 0).length} 支 · 战力 {computeRegionGarrisonPower(game, selectedRegionId)} · 在途调入 {inboundArmies.length} 支 · 调出 {departing.length} 支
              </div>
            </div>
            <span className="seal-stamp seal-stamp-gold">秋赋基数 {region.taxBase} 万</span>
          </div>

          {blocked && <div className="empty-garrison-note">{blocked}</div>}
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
              disabled={cannotFund}
              title={fundingHint(COSTS.relief, '开仓放粮，缓解灾情')}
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
              急赈 (1点·{costLabel(COSTS.relief)})
            </button>

            {selectedRegionId === 'liaodong' && (
              <>
                <button
                  id="btn-region-defend-qing"
                  type="button"
                  className="btn btn-sm btn-gold"
                  disabled={game.actionPoints < 1 || Boolean(blocked)}
                  title={blocked ?? undefined}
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
                <button
                  id="btn-region-fortify-liaodong"
                  type="button"
                  className="btn btn-sm"
                  disabled={cannotFund}
                  title={fundingHint(COSTS.fortify, '修筑宁锦关防，辽东掌控最多 +10、后金压力最多 -5')}
                  onClick={() =>
                    executeImperialDecree(
                      '辽东筑垒固边',
                      1,
                      [{ type: 'FORTIFY_REGION', region: 'liaodong', tier: 'small' }],
                      '帝敕辽东督师拨银修筑宁锦关隘墩台，深沟高垒以御后金铁骑。',
                      'military',
                    )
                  }
                >
                  <Landmark size={13} />
                  筑垒固边 ({costLabel(COSTS.fortify)})
                </button>
              </>
            )}

            {selectedRegionId === 'jingji' && (
              <button
                id="btn-region-fortify-jingji"
                type="button"
                className="btn btn-sm btn-gold"
                disabled={cannotFund}
                title={fundingHint(COSTS.fortify, '加固九门城防，京畿掌控最多 +10、驻军士气最多 +6，缓京师贼锋')}
                onClick={() =>
                  executeImperialDecree(
                    '加固京师九门城防',
                    1,
                    [gatesOrder],
                    '帝敕兵部与京营总督拨银修缮京师九门城垣火炮。',
                    'military',
                  )
                }
              >
                <Landmark size={13} />
                加固九门城防 (1点·{costLabel(COSTS.fortify)})
              </button>
            )}

            {selectedRegionId === 'central' && (
              <>
                <button
                  id="btn-region-attack-rebels"
                  type="button"
                  className="btn btn-sm btn-vermilion"
                  disabled={game.actionPoints < 1 || Boolean(blocked)}
                  title={blocked ?? undefined}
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
                <button
                  id="btn-region-pacify-rebels"
                  type="button"
                  className="btn btn-sm"
                  disabled={game.actionPoints < 1}
                  title={
                    region.disaster < 55
                      ? `耗 1 政令点招抚中原流民（当前灾荒 ${region.disaster}<55，可降流寇声势并增民心 +6）`
                      : `警告：当前中原灾荒 ${region.disaster}≥55，饥荒未解时招抚恐致流寇借机坐大复叛！`
                  }
                  onClick={() =>
                    executeImperialDecree(
                      '中原招抚流民',
                      1,
                      [{ type: 'MILITARY_OPERATION', target: 'rebels', stance: 'pacify', tier: 'small' }],
                      '帝敕中原督抚广布恩诏，招抚饥民流寇归农安业。',
                      'military',
                    )
                  }
                >
                  <Users size={13} />
                  {region.disaster < 55 ? '招抚流民 (1点)' : '招抚流民 (灾重慎)'}
                </button>
                <button
                  id="btn-region-fortify-central"
                  type="button"
                  className="btn btn-sm btn-gold"
                  disabled={cannotFund}
                  title={fundingHint(COSTS.fortify, '坚壁清野，陕豫掌控最多 +10、流寇势头最多 -4')}
                  onClick={() =>
                    executeImperialDecree(
                      '中原坚壁清野',
                      1,
                      [{ type: 'FORTIFY_REGION', region: 'central', tier: 'small' }],
                      '帝敕陕豫郡县修筑堡寨、坚壁清野，断绝流寇粮草补给。',
                      'military',
                    )
                  }
                >
                  <Landmark size={13} />
                  坚壁清野 ({costLabel(COSTS.fortify)})
                </button>
              </>
            )}

            {selectedRegionId === 'nanjing' && (
              <button
                id="btn-region-fortify-nanjing"
                type="button"
                className="btn btn-sm btn-gold"
                disabled={cannotFund}
                title={fundingHint(COSTS.fortify, '整备留都江防，南京掌控最多 +10、南迁筹备最多 +8%')}
                onClick={() =>
                  executeImperialDecree(
                    '整备留都江防',
                    1,
                    [{ type: 'FORTIFY_REGION', region: 'nanjing', tier: 'small' }],
                    '帝敕南京兵部整备长江防务、修缮留都城垣水寨，以固陪都根本。',
                    'military',
                  )
                }
              >
                <Landmark size={13} />
                整备留都江防 ({costLabel(COSTS.fortify)})
              </button>
            )}

            {selectedRegionId === 'jiangnan' && (
              <button
                id="btn-region-fortify-jiangnan"
                type="button"
                className="btn btn-sm btn-gold"
                disabled={cannotFund}
                title={fundingHint(COSTS.fortify, '护卫漕道，江南掌控最多 +10、大运河漕运最多 +8')}
                onClick={() =>
                  executeImperialDecree(
                    '江南护漕清乡',
                    1,
                    [{ type: 'FORTIFY_REGION', region: 'jiangnan', tier: 'small' }],
                    '帝敕应天抚按整饬团练、护卫大运河漕船并清查地方盗匪。',
                    'military',
                  )
                }
              >
                <Waves size={13} />
                护漕清乡 ({costLabel(COSTS.fortify)})
              </button>
            )}
          </div>
        </section>

        {selectedRegionId === 'jingji' && <SiegeBrief game={game} />}

        {/* Stationed Armies & Cross-Region Redeployment */}
        <section className="hud-card">
          <div className="section-subhead">
            <span>本区主力军团与跨区调防</span>
            <span>余 {game.actionPoints} 政令点</span>
          </div>

          {[...localArmies, ...departing].map((army) => {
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
                      {army.strength > 0 ? '补给' + supply.label : '待整编'}
                    </span>
                    <span
                      className={`seal-stamp ${army.strength > 0 && army.arrearsMonths >= 6 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                      style={{ fontSize: '0.67rem', padding: '1px 6px' }}
                    >
                      欠饷 {army.arrearsMonths} 月 · {arrearsTotal(army)} 万
                    </span>
                  </div>
                </div>

                {army.inTransitTo && (
                  <div className="army-transit-banner">
                    <Navigation size={12} />
                    <span>
                      {army.shortName}在途 → <strong>{REGION_LABELS[army.inTransitTo]}</strong>（余{' '}
                      {army.transitTurnsLeft ?? 1} 季抵达，两地均不计入驻防）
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
                    <strong>{quarterlyWages(army)}万</strong>
                  </div>
                </div>

                <div className="army-action-pair">
                  <button
                    id={`btn-fund-${army.id}`}
                    type="button"
                    className="btn btn-sm btn-vermilion"
                    disabled={cannotFund}
                    title={fundingHint(COSTS.fund, '补发欠饷，提振士气与忠诚')}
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
                    <Coins size={12} />
                    紧急补饷 ({costLabel(COSTS.fund)})
                  </button>
                  <button
                    id={`btn-drill-${army.id}`}
                    type="button"
                    className="btn btn-sm btn-gold"
                    disabled={cannotFund || Boolean(army.inTransitTo) || army.strength >= 98}
                    title={
                      army.inTransitTo ? '行军在途，抵达后方可整训' : army.strength >= 98
                        ? `${army.shortName}战力已达 ${army.strength}/100，兵员已满编`
                        : fundingHint(COSTS.drill, '整训募兵，恢复战力与士气（西学≥45 增效）')
                    }
                    onClick={() =>
                      executeImperialDecree(
                        `整训募兵${army.shortName}`,
                        1,
                        [{ type: 'DRILL_ARMY', army: army.id, tier: 'small' }],
                        `帝敕兵部拨银${Math.min(treasury, COSTS.drill)}万两整训扩募${army.name}，补足兵员军械。`,
                        'military',
                      )
                    }
                  >
                    <UserPlus size={12} />
                    {army.inTransitTo ? '在途不可整训' : army.strength >= 98 ? '已满编' : `整训募兵 (${costLabel(COSTS.drill)})`}
                  </button>
                </div>

                <div className="army-redeploy-block">
                  <div className="army-redeploy-row">
                    <select
                      id={`select-redeploy-${army.id}`}
                      aria-label={`选择${army.name}调防目标战区`}
                      className="mini-select"
                      value={chosenDest}
                      disabled={army.strength <= 0 || game.actionPoints < 1 || validTargets.length === 0}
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
                      disabled={army.strength <= 0 || game.actionPoints < 1 || validTargets.length === 0}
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
                      {army.inTransitTo ? '改道' : '调防'} (1点)
                    </button>
                  </div>
                  <div className="army-redeploy-hint">
                    {army.strength <= 0 ? '待整编，暂停季饷并保留旧欠。整训或补饷恢复战力后方可调防。'
                      : '跨区行军耗时 1 季，在途不计入两地驻军，抵达后按新驻地补给'}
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
                    {a.shortName}（{a.inTransitTo ? `在途 → ${REGION_LABELS[a.inTransitTo]}` : REGION_LABELS[a.region]} · 战{a.strength}）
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
                  ⚔ {battleBlocked ? '无驻军，须先增援' : '可发起决战'}（{REGION_LABELS[availableBattle.theater]}）：{availableBattle.title}
                </strong>
                <span>{availableBattle.subtitle}</span>
              </div>
              <button
                id="btn-launch-eligible-battle"
                type="button"
                className="btn btn-sm btn-vermilion"
                disabled={game.actionPoints < 1 || battleBlocked}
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
              <div className="ext-milestone-row">
                <span className={`ext-milestone-chip danger ${zhangThreat >= 45 ? 'reached' : ''}`}>
                  {zhangThreat >= 45 ? '⚠ ' : ''}≥45 扰乱漕运
                </span>
                <span className={`ext-milestone-chip danger ${zhangThreat >= 70 ? 'reached' : ''}`}>
                  {zhangThreat >= 70 ? '⚠ ' : ''}≥70 劫掠湖广江防
                </span>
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
              <div className="ext-milestone-row">
                <span
                  className={`ext-milestone-chip ${extPowers.koreaPidao >= 50 ? 'reached' : ''}`}
                >
                  {extPowers.koreaPidao >= 50 ? '✓ ' : ''}≥50 稳牵后金侧翼
                </span>
                <span className="ext-milestone-chip info">
                  辽东决战加成 +{Math.round(extPowers.koreaPidao * 0.12)}
                </span>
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
              <div className="ext-milestone-row">
                <span
                  className={`ext-milestone-chip ${extPowers.zhengFleet >= 60 ? 'reached' : ''}`}
                >
                  {extPowers.zhengFleet >= 60 ? '✓ ' : ''}≥60 护漕 +5
                </span>
                <span
                  className={`ext-milestone-chip ${extPowers.zhengFleet >= 65 ? 'reached' : ''}`}
                >
                  {extPowers.zhengFleet >= 65 ? '✓ ' : ''}≥65 解锁东宁水师退路
                </span>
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
              <div className="ext-milestone-row">
                <span
                  className={`ext-milestone-chip ${extPowers.macauGuns >= 55 ? 'reached' : ''}`}
                >
                  {extPowers.macauGuns >= 55 ? '✓ ' : ''}≥55 强化辽东防线
                </span>
                <span className="ext-milestone-chip info">每次购炮推升西学科技</span>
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
