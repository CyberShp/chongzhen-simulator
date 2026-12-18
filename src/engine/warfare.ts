import { clamp, formatImperialDate } from './dateUtils'
import type {
  ArmyId,
  ArmyState,
  ChuangRivalStatus,
  DaxiRivalStatus,
  Difficulty,
  FatedRivalsState,
  GameState,
  QingRivalStatus,
  RebelCampaignState,
  RebelNodeId,
  RegionId,
  Season,
  WhitelistedAction,
} from './types'

export const REBEL_ROUTE_ORDER = [
  'shaanbei',
  'shanxi',
  'henan',
  'luoyang',
  'xian',
  'beijing_gate',
] as const

export const REBEL_NODE_LABELS: Record<RebelNodeId, string> = {
  shaanbei: '陕北延安',
  shanxi: '山西汾太',
  henan: '河南中原',
  luoyang: '洛阳福藩',
  xian: '西安关中',
  beijing_gate: '京师城下',
}

export const REBEL_NODE_DESCRIPTIONS: Record<RebelNodeId, string> = {
  shaanbei: '饥民初起之源，边镇逃兵与旱灾流民在此聚啸。',
  shanxi: '表里山河之枢，失守则贼势可直逼宣大与中原。',
  henan: '九州腹心粮道，一旦糜烂将动摇大运河漕运北段。',
  luoyang: '福王朱常洵封藩所在，囤积百万银粮，失守则贼势暴涨！',
  xian: '关中形胜古都，李自成克此则建号「大顺」，天下大震！',
  beijing_gate: '京师危如累卵！贼军直逼广宁门，京畿掌控每季猛跌！',
}

export const REGION_LABELS: Record<RegionId, string> = {
  liaodong: '辽东',
  jingji: '京畿',
  central: '陕豫中原',
  jiangnan: '江南',
  nanjing: '南京留都',
}

export const CHUANG_STATUS_LABELS: Record<ChuangRivalStatus, string> = {
  active: '流窜征战',
  hiding: '遁入商洛蛰伏',
  resurgent: '死灰复炽',
  routed: '暂受遏制',
}

export const DAXI_STATUS_LABELS: Record<DaxiRivalStatus, string> = {
  active: '江淮湖广流击',
  feigned_truce: '谷城诈降受抚',
  mutinied: '撕约复叛',
  routed: '退避川鄂',
}

export const QING_STATUS_LABELS: Record<QingRivalStatus, string> = {
  frontal: '正面压境辽西',
  flanking_mongol: '抚蒙绕道叩塞',
  regrouping: '收兵盛京整训',
  succession_crisis: '大汗暴崩争位',
}

export function getRebelNodeIndex(node: RebelNodeId): number {
  return REBEL_ROUTE_ORDER.indexOf(node)
}

export function createInitialRebelCampaign(difficulty: Difficulty): RebelCampaignState {
  const isHell = difficulty === 'hell'
  return {
    currentNode: 'shaanbei',
    nodeProgress: isHell ? 28 : 15,
    nodesFallen: [],
    momentum: isHell ? 30 : 20,
  }
}

export function createInitialRivals(turn = 1): FatedRivalsState {
  return {
    chuangLeader: turn >= 34 ? '李自成' : '高迎祥',
    chuangStatus: 'active',
    chuangDormantTurns: 0,
    daxiLeader: '张献忠',
    daxiStatus: 'active',
    daxiTruceTurns: 0,
    qingLeader: turn >= 62 ? '多尔衮' : '皇太极',
    qingStatus: turn >= 62 ? 'succession_crisis' : 'frontal',
  }
}

/**
 * Computes structural peasant-rebellion soil (0-100):
 * Even when armies smash active rebel bands ("火苗"), unresolved famine in Shaanxi/Henan,
 * heavy Sanxiang surtaxes, administrative paralysis ("政令难达陕西"), and corruption
 * keep the rebellion soil fertile for inevitable resurgence.
 */
export function computeRebelSoil(state: GameState): number {
  const disasterFactor = Math.max(0, state.regions.central.disaster - 18) * 0.56
  const sanxiangFactor = state.fiscal.sanxiangLevel * 12
  const efficiency = state.executionEfficiency ?? 0.85
  const adminBreakdown = Math.max(0, (0.86 - efficiency) * 68)
  const corruptionDrag = Math.max(0, (state.fiscal.corruptionRate - 0.16) * 52)
  const moraleDrag = Math.max(0, (56 - state.peopleMorale) * 0.42)
  const controlDrag = Math.max(0, (70 - state.regions.central.control) * 0.22)

  let flagMod = 0
  if (state.flags.shaanxi_saved_early) flagMod -= 6
  if (state.flags.li_zicheng_unemployed) flagMod += 6
  if (state.fiscal.westernFirearmsActive) flagMod -= 5

  return clamp(
    Math.round(
      disasterFactor +
        sanxiangFactor +
        adminBreakdown +
        corruptionDrag +
        moraleDrag +
        controlDrag +
        flagMod,
    ),
    0,
    100,
  )
}

/**
 * Returns all armies actively stationed (and NOT currently in transit) in a region.
 */
export function getStationedArmies(state: GameState, regionId: RegionId): ArmyState[] {
  return (Object.values(state.armies) as ArmyState[]).filter(
    (army) => army.region === regionId && !army.inTransitTo,
  )
}

/**
 * Computes effective combat garrison power currently defending a region.
 * Armies currently in transit contribute ZERO garrison power to either origin or destination.
 */
export function computeRegionGarrisonPower(state: GameState, regionId: RegionId): number {
  const stationed = getStationedArmies(state, regionId)
  let total = 0
  for (const army of stationed) {
    const moraleFactor = 0.55 + army.morale * 0.0045
    const supplyFactor =
      army.supplyStatus === 'cut' ? 0.65 : army.supplyStatus === 'strained' ? 0.85 : 1.0
    const arrearsPenalty = army.arrearsMonths >= 8 ? 0.8 : army.arrearsMonths >= 5 ? 0.92 : 1.0
    total += army.strength * moraleFactor * supplyFactor * arrearsPenalty
  }
  return Math.round(total)
}

export function operationRegion(action: Extract<WhitelistedAction, { type: 'MILITARY_OPERATION' }>) {
  if (action.target === 'qing') return 'liaodong'
  return action.stance === 'defend' && action.theater === 'jingji' ? 'jingji' : 'central'
}

export function getMilitaryBlockReason(state: GameState, action: WhitelistedAction): string | null {
  if (action.type === 'MILITARY_OPERATION' && action.stance !== 'pacify') {
    const region = operationRegion(action)
    if (!computeRegionGarrisonPower(state, region)) {
      return `${REGION_LABELS[region]}无可用驻军，无法${action.stance === 'attack' ? '进攻' : '固守'}。请先调兵抵达或整训当地军团。`
    }
  }
  if (action.type === 'DELIVER_GUANNING_DONATION' && state.armies.guanning.strength <= 0) {
    return '关宁军已散，无人具领边饷，请另议处置。'
  }
  if (action.type === 'DRILL_ARMY' || action.type === 'FUND_ARMY' || action.type === 'REDEPLOY_ARMY') {
    const army = state.armies[action.army]
    if (!army) return '所指兵团不存在'
    if (action.type === 'DRILL_ARMY' && army.inTransitTo) return `${army.shortName}行军在途，抵达后方可整训`
    if (action.type === 'REDEPLOY_ARMY') {
      if (army.strength <= 0) return `${army.shortName}已无战力，重整后方可调防`
      if (army.inTransitTo === action.destination) return `${army.shortName}已在驰援途中，无需重复催调`
      if (!army.inTransitTo && army.region === action.destination) return `${army.shortName}已驻防当地，无须移防`
    }
  }
  return null
}

// Validate consecutive orders in dispatch order. A unit sent away in the
// first clause cannot defend the vacated post in the second.
export function militaryOrdersBlocked(state: GameState, actions: readonly WhitelistedAction[]) {
  let live = state
  for (const a of actions) {
    const reason = getMilitaryBlockReason(live, a)
    if (reason) return reason
    if (a.type === 'REDEPLOY_ARMY') {
      live = { ...live, armies: { ...live.armies, [a.army]: { ...live.armies[a.army], inTransitTo: a.destination } } }
    }
  }
  return ''
}

// Allocate a single battle's total losses by strength, rounding cumulative shares
// so an additional participating army never multiplies the casualty budget.
export function applyCombatLosses(armies: ArmyState[], losses: number, moraleDelta = 0): string {
  const total = armies.reduce((sum, army) => sum + army.strength, 0)
  if (!total) return ''
  let cumulative = 0
  let allocated = 0
  const report = armies.map((army) => {
    cumulative += army.strength
    const due = Math.round(Math.min(losses, total) * cumulative / total)
    const loss = due - allocated
    allocated = due
    army.strength -= loss
    army.morale = clamp(army.morale + moraleDelta, 0, 100)
    return `${army.shortName}战力 -${loss}`
  })
  return `参战军团：${report.join('、')}`
}

/**
 * Computes structural Grand Canal logistics health (0-100) from Jiangnan, Nanjing, Central control,
 * regional disasters, rebel disruption along the canal corridor, and maritime grain relief.
 */
export function computeGrainCanalHealth(state: GameState): number {
  const { jiangnan, nanjing, central, jingji } = state.regions
  const controlBase =
    jiangnan.control * 0.42 +
    nanjing.control * 0.28 +
    central.control * 0.22 +
    jingji.control * 0.08

  const disasterDrag =
    central.disaster * 0.14 + jiangnan.disaster * 0.12 + nanjing.disaster * 0.08

  const rebelCorridorDrag = Math.max(0, (central.rebelPresence - 30) * 0.18)
  const zhangDrag = Math.max(0, ((state.zhangXianzhongThreat ?? 12) - 42) * 0.12)
  const fallenHenanDrag = state.rebelCampaign?.nodesFallen.includes('henan') ? 5 : 0
  const zhengFleetRelief = (state.externalPowers?.zhengFleet ?? 26) >= 60 ? 5 : 0
  const maritimeRelief = (state.fiscal.maritimeTradeOpen ? 7 : 0) + zhengFleetRelief

  return clamp(
    Math.round(
      controlBase - disasterDrag - rebelCorridorDrag - zhangDrag - fallenHenanDrag + maritimeRelief,
    ),
    0,
    100,
  )
}

/**
 * Issues a cross-region redeployment order ("拆东墙补西墙").
 * Redeployment takes 1 full quarter in transit (inTransitTo + transitTurnsLeft: 1).
 * While in transit, the origin region loses this army's defense completely.
 */
export function redeployArmy(
  state: GameState,
  armyId: ArmyId,
  destination: RegionId,
): { effectSummaries: string[]; warnings: string[] } {
  const effectSummaries: string[] = []
  const warnings: string[] = []

  const reason = getMilitaryBlockReason(state, { type: 'REDEPLOY_ARMY', army: armyId, destination })
  if (reason) return { effectSummaries, warnings: [reason] }
  const army = state.armies[armyId]
  const origin = army.region
  const wasRedirected = Boolean(army.inTransitTo)
  army.inTransitTo = destination
  army.transitTurnsLeft = 1
  if (army.supplyStatus !== 'cut') army.supplyStatus = 'strained'
  army.morale = clamp(army.morale - (wasRedirected ? 5 : 3), 0, 100)
  state.flags.army_redeployed = true

  effectSummaries.push(
    wasRedirected
      ? `急诏${army.name}中途改道驰援${REGION_LABELS[destination]}（行军需 1 季，士气微损）`
      : `敕令${army.name}自${REGION_LABELS[origin]}拔营驰援${REGION_LABELS[destination]}（行军 1 季在途，次季抵达）`,
  )

  // Check if origin theater is now dangerously exposed
  const remainingOriginPower = computeRegionGarrisonPower(state, origin)
  if (origin === 'liaodong' && remainingOriginPower < 25) {
    warnings.push(`辽东${army.id === 'guanning' ? '关宁' : army.shortName}主力调离在途，山海关外防务薄弱，建奴随时可能大举压境！`)
  } else if (origin === 'jingji' && remainingOriginPower < 25) {
    warnings.push('京畿守军抽调外援，京师近郊防务薄弱，须防贼寇或建奴乘虚直逼！')
  } else if (origin === 'central' && remainingOriginPower < 25) {
    warnings.push('陕豫中原官军抽离，流寇势必乘虚加速东进！')
  }

  return { effectSummaries, warnings }
}

/**
 * Pushes back the 6-city rebel campaign (called when military operations win in central China).
 * Returns a short narrative milestone string if a fallen node is liberated, or null otherwise.
 */
export function pushBackRebelCampaign(state: GameState, amount: number): string | null {
  const campaign = state.rebelCampaign
  if (!campaign || amount <= 0) return null

  campaign.nodeProgress -= Math.round(amount)
  campaign.momentum = clamp(campaign.momentum - Math.round(amount * 0.35), 0, 100)

  if (campaign.nodeProgress < 0) {
    const idx = getRebelNodeIndex(campaign.currentNode)
    if (idx > 0) {
      const prevNode = REBEL_ROUTE_ORDER[idx - 1]
      campaign.currentNode = prevNode
      campaign.nodesFallen = campaign.nodesFallen.filter((n) => n !== prevNode)
      campaign.nodeProgress = 50
      return `官军乘胜追击，击退流寇主锋，收复${REBEL_NODE_LABELS[prevNode]}！`
    }
    campaign.nodeProgress = 0
  }

  return null
}

function recordWarfareMemory(
  state: GameState,
  involvedIds: string[],
  summary: string,
  weight: number,
): void {
  state.courtMemories = [
    {
      id: `mem_war_${state.turn}_${Math.random().toString(36).slice(2, 6)}`,
      turn: state.turn,
      dateLabel: formatImperialDate(state.turn),
      kind: 'broken_promise' as const,
      involvedIds,
      summary,
      weight: clamp(Math.round(weight), 1, 10),
    },
    ...state.courtMemories,
  ].slice(0, 60)
}

/**
 * Resolves quarterly two-front theater warfare, cross-region redeployment arrivals,
 * Grand Canal grain supply logistics, and the 6-city rebel campaign progression.
 */
export function resolveWarfareAndLogistics(
  state: GameState,
  diffMult: number,
  season: Season,
  events: string[],
): void {
  // 1. Resolve in-transit army arrivals
  for (const armyId of Object.keys(state.armies) as ArmyId[]) {
    const army = state.armies[armyId]
    if (!army.inTransitTo) continue

    const nextTurns = (army.transitTurnsLeft ?? 1) - 1
    if (nextTurns <= 0) {
      const destination = army.inTransitTo
      army.region = destination
      army.inTransitTo = null
      army.transitTurnsLeft = 0
      events.push(army.strength > 0
        ? `${army.name}万里驰援抵达${REGION_LABELS[destination]}，即刻接管战区防务！`
        : `${army.name}残部抵达${REGION_LABELS[destination]}，待整编，暂无力接防。`)
    } else {
      army.transitTurnsLeft = nextTurns
    }
  }

  // 2. Update Grand Canal health & army supply status
  const canalTarget = computeGrainCanalHealth(state)
  state.grainCanalHealth = clamp(
    Math.round(state.grainCanalHealth * 0.55 + canalTarget * 0.45),
    0,
    100,
  )

  if (state.grainCanalHealth < 45) {
    const severe = state.grainCanalHealth < 25
    state.regions.jingji.disaster = clamp(
      state.regions.jingji.disaster + (severe ? 8 : 5),
      0,
      100,
    )
    state.peopleMorale = clamp(state.peopleMorale - (severe ? 5 : 3), 0, 100)
    events.push(
      severe
        ? `【漕运断绝】江南漕运命脉跌至 ${state.grainCanalHealth}！京畿大闹饥荒、秋赋腰斩，京辽诸军断粮哗然！`
        : `【漕运告急】大运河漕运命脉降至 ${state.grainCanalHealth}，京畿粮价飞涨、秋赋转运缩水，北方诸军补给吃紧！`,
    )
  }

  for (const armyId of Object.keys(state.armies) as ArmyId[]) {
    const army = state.armies[armyId]
    let status: 'supplied' | 'strained' | 'cut' = 'supplied'

    if (army.inTransitTo) {
      status = army.supplyStatus === 'cut' ? 'cut' : 'strained'
    } else if (army.region === 'jingji' || army.region === 'liaodong') {
      if (state.grainCanalHealth < 25) {
        status = 'cut'
      } else if (state.grainCanalHealth < 45 || army.arrearsMonths >= 9) {
        status = 'strained'
      }
    } else if (army.region === 'central') {
      if (state.regions.central.disaster >= 85 && state.grainCanalHealth < 35) {
        status = 'cut'
      } else if (state.regions.central.disaster >= 72 || state.grainCanalHealth < 30) {
        status = 'strained'
      }
    } else {
      // Jiangnan / Nanjing granary base
      if (state.regions[army.region].control < 30) {
        status = 'strained'
      }
    }

    army.supplyStatus = status
    if (army.strength <= 0) continue
    if (status === 'cut') {
      army.morale = clamp(army.morale - 9, 0, 100)
      army.strength = Math.max(0, army.strength - 6)
      events.push(`${army.name}漕粮断绝（断粮），士气战力暴跌！`)
    } else if (status === 'strained') {
      army.morale = clamp(army.morale - 4, 0, 100)
      army.strength = Math.max(0, army.strength - 2)
    }
    if (!army.strength) events.push(`${army.name}补给不继，余部溃散，待整编后再发季饷。`)
  }

  // 3. Evaluate real theater garrison power
  const liaodongPower = computeRegionGarrisonPower(state, 'liaodong')
  const centralPower = computeRegionGarrisonPower(state, 'central')
  const jingjiPower = computeRegionGarrisonPower(state, 'jingji')

  // Ensure V5.0 fated rivals & rebellion soil state exist
  if (!state.rivals) {
    state.rivals = createInitialRivals(state.turn)
  }
  const rivals = state.rivals
  const soilTarget = computeRebelSoil(state)
  state.rebelSoil = clamp(
    Math.round((state.rebelSoil ?? soilTarget) * 0.55 + soilTarget * 0.45),
    0,
    100,
  )

  // 4. Liaodong & Qing / Jurchen front (with historical flag effects & Hong Taiji flanking adaptation)
  const liaodongCmdId = state.offices.liaodong_commander
  const liaodongCmdBonus =
    liaodongCmdId && state.ministers[liaodongCmdId]
      ? (state.ministers[liaodongCmdId].ability - 50) * 0.07
      : -2.5
  const westernDefBonus =
    state.westernTech * 0.035 +
    ((state.externalPowers?.macauGuns ?? 22) >= 55 ? 0.8 : 0) +
    (state.flags.tiangong_foundry_built ? 1.1 : 0) +
    (state.flags.four_cities_recovered ? 0.6 : 0)
  const koreaFlankBonus =
    ((state.externalPowers?.koreaPidao ?? 42) - 40) * 0.045 +
    (state.flags.dongjiang_stabilized ? 0.8 : 0)
  const cannonFlagMod = state.flags.qing_got_red_cannons
    ? 1.5
    : state.flags.wuqiao_cannons_saved
      ? -1.0
      : 0

  // Hong Taiji -> Dorgon succession window around Turn 62
  if (state.turn >= 62 && rivals.qingLeader === '皇太极') {
    rivals.qingLeader = '多尔衮'
    rivals.qingStatus = 'succession_crisis'
  } else if (state.turn >= 65 && rivals.qingStatus === 'succession_crisis') {
    rivals.qingStatus = 'flanking_mongol'
  }

  // Frontal stalemate forces Hong Taiji to adapt via Mongol bypass flanking rather than dying
  if (
    rivals.qingStatus === 'frontal' &&
    liaodongPower >= 66 &&
    state.qingPressure >= 40 &&
    state.turn >= 10 &&
    state.turn < 62
  ) {
    rivals.qingStatus = 'flanking_mongol'
    events.push(
      '【八旗变阵】关宁坚城难撼，皇太极收锋不与硬拼，转行抚蒙绕道之策，伺机从喜峰、宣大边墙入塞放血！',
    )
  }

  const successionOffset = rivals.qingStatus === 'succession_crisis' ? -2.5 : 0
  const peaceOffset = state.secretPeaceActive ? -4 : 0
  const autumnSurge = season === 'autumn' ? 5 : 2

  if (liaodongPower < 20) {
    // Liaodong is undefended! Huge Qing surge and control collapse
    const emptySurge = Math.round(((season === 'autumn' ? 11 : 7) + peaceOffset + cannonFlagMod) * diffMult)
    state.qingPressure = clamp(state.qingPressure + Math.max(2, emptySurge), 0, 100)
    state.regions.liaodong.control = clamp(
      state.regions.liaodong.control - Math.round(9 * diffMult),
      0,
      100,
    )
    events.push('【辽东空虚】关外无大军驻守，建奴铁骑趁虚猛攻关宁堡垒，后金压力与辽东失控暴涨！')
  } else {
    const garrisonDefense = (liaodongPower - 52) * 0.075 + westernDefBonus + koreaFlankBonus
    const qingDelta = Math.round(
      (autumnSurge + peaceOffset + cannonFlagMod + successionOffset - liaodongCmdBonus - garrisonDefense) *
        diffMult,
    )
    const nextQing = clamp(state.qingPressure + qingDelta, 0, 100)
    // Secret peace truce holds Qing at a standoff floor (~22) rather than destroying the Qing army
    state.qingPressure =
      state.secretPeaceActive && qingDelta < 0 && state.qingPressure >= 22
        ? Math.max(22, nextQing)
        : nextQing
  }

  state.regions.liaodong.qingThreat = state.qingPressure

  const flankingRaidTrigger =
    rivals.qingStatus === 'flanking_mongol' &&
    season === 'autumn' &&
    state.qingPressure >= 60 &&
    jingjiPower < 52

  const vulnerableForAutumnRaid =
    !state.secretPeaceActive &&
    ((season === 'autumn' && state.qingPressure >= 68 && liaodongPower < 58) ||
      (liaodongPower < 15 && state.qingPressure >= 58) ||
      flankingRaidTrigger)

  if (vulnerableForAutumnRaid) {
    const jingjiShield = Math.min(0.45, jingjiPower * 0.005)
    const cannonRaidExtra = state.flags.qing_got_red_cannons
      ? 4
      : state.flags.wuqiao_cannons_saved
        ? -2
        : 0
    const raidDamage = Math.max(
      4,
      Math.round(
        ((state.qingPressure - 50) * 0.36 + cannonRaidExtra) * (1 - jingjiShield) * diffMult,
      ),
    )
    state.regions.jingji.control = clamp(state.regions.jingji.control - raidDamage, 0, 100)
    const stolen = Math.min(18, state.fiscal.taicang)
    state.fiscal.taicang -= stolen
    state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
    events.push(
      (flankingRaidTrigger
        ? `${rivals.qingLeader}避开关宁正面、绕道蒙古破宣大喜峰边墙入塞劫掠！京畿掌控骤降 ${raidDamage} 点！`
        : `建奴破长城口入寇京畿！京郊惨遭劫掠，京畿掌控骤降 ${raidDamage} 点！`) +
        (stolen ? `太仓失银 ${stolen} 万两。` : ''),
    )
  } else if (state.qingPressure >= 75) {
    state.regions.liaodong.control = clamp(
      state.regions.liaodong.control - Math.round(5 * diffMult),
      0,
      100,
    )
  }

  // 5. Central China & 6-City Rebel Campaign (Spark vs Rebellion Soil + Chuang Resilience)
  // Leader succession: Gao Yingxiang -> Li Zicheng (historical 黑水峪 / defeat triggers sharper successor)
  if (
    rivals.chuangLeader === '高迎祥' &&
    (state.turn >= 34 || (state.turn >= 24 && state.rebelStrength <= 22))
  ) {
    rivals.chuangLeader = '李自成'
    events.push(
      '【闯王易帜】高迎祥折损退败，部将李自成收拢陕豫流众接掌「闯王」大旗，贼营纪律与韧性骤增！',
    )
  }

  const sanxiangAgitation = state.fiscal.sanxiangLevel * 2.2
  const famineConversion = Math.max(0, (state.regions.central.disaster - 38) * 0.14)
  // Administrative paralysis ("政令难达陕西") & fertile rebellion soil feed organic resurgence
  const soilFeed =
    state.rebelSoil >= 50
      ? (state.rebelSoil - 46) * 0.11
      : state.rebelSoil <= 24
        ? -2.2
        : 0
  const rebelCmdId = state.offices.rebel_commander
  const rebelCmdBonus =
    centralPower === 0 ? 0 : rebelCmdId && state.ministers[rebelCmdId]
      ? (state.ministers[rebelCmdId].ability - 50) * 0.06
      : -2

  const guanningInCentral = getStationedArmies(state, 'central').some(
    (army) => army.id === 'guanning' && army.strength >= 40,
  )

  const centralGarrisonDrag = Number(clamp((centralPower - 36) * 0.09, -4.2, 6.5).toFixed(2))
  const foundryRebelBonus = state.flags.tiangong_foundry_built ? 0.8 : 0

  let rebelDelta = Math.round(
    (sanxiangAgitation +
      famineConversion +
      soilFeed -
      rebelCmdBonus -
      centralGarrisonDrag -
      foundryRebelBonus) *
      diffMult,
  )

  if (guanningInCentral) {
    rebelDelta -= 5
    state.regions.central.control = clamp(state.regions.central.control + 4, 0, 100)
    events.push('关宁铁骑跨区入援中原，铁甲横扫流寇主力，贼势大挫！')
  } else if (centralPower < 18) {
    rebelDelta += 4
    events.push('【中原防空】陕豫中原无主力官军坐镇，流寇借机焚掠州县、势头暴涨！')
  }

  // Fated rival resilience: Chuang camp hides in Shangluo mountains instead of permanently vanishing
  if (rivals.chuangStatus === 'hiding') {
    rivals.chuangDormantTurns += 1
    const canResurge =
      rivals.chuangDormantTurns >= 2 &&
      (state.rebelSoil >= 54 ||
        (state.rebelSoil >= 40 &&
          (centralPower < 28 ||
            state.climateSeverity >= 4 ||
            (state.executionEfficiency ?? 0.85) < 0.72)))
    if (canResurge) {
      rivals.chuangStatus = 'resurgent'
      rivals.chuangDormantTurns = 0
      const surge = clamp(Math.round(12 + (state.rebelSoil - 36) * 0.35), 12, 26)
      state.rebelStrength = clamp(Math.max(26, state.rebelStrength + surge), 0, 100)
      state.regions.central.rebelPresence = clamp(
        state.regions.central.rebelPresence + Math.round(surge * 0.8),
        0,
        100,
      )
      events.push(
        `【商洛复炽】陕豫灾荒未消、三饷与政令梗阻逼民从贼（造反土壤 ${state.rebelSoil}）！遁伏山林的${rivals.chuangLeader}揭竿再起，饥民响应如潮，流寇声势暴涨 +${surge}！`,
      )
    } else {
      // Quietly simmer while hiding
      state.rebelStrength = clamp(state.rebelStrength + Math.min(2, Math.max(-2, rebelDelta)), 0, 100)
      if (state.rebelSoil < 25 && state.rebelStrength <= 10 && centralPower >= 35) {
        rivals.chuangStatus = 'routed'
      }
    }
  } else {
    state.rebelStrength = clamp(state.rebelStrength + rebelDelta, 0, 100)
    if (rebelDelta > 0) {
      state.regions.central.rebelPresence = clamp(
        state.regions.central.rebelPresence + rebelDelta,
        0,
        100,
      )
    } else {
      state.regions.central.rebelPresence = clamp(
        state.regions.central.rebelPresence + Math.round(rebelDelta * 0.7),
        0,
        100,
      )
    }

    // Military defeat drives Chuang into Shangluo hiding rather than instant permanent death
    if (
      state.turn >= 12 &&
      state.rebelStrength <= 16 &&
      state.rebelSoil >= 34 &&
      (rivals.chuangStatus === 'active' || rivals.chuangStatus === 'resurgent')
    ) {
      rivals.chuangStatus = 'hiding'
      rivals.chuangDormantTurns = 0
      events.push(
        `【遁入商洛】官军虽暂挫贼锋，然${rivals.chuangLeader}率残部遁入商洛深山蛰伏——陕豫造反土壤仍达 ${state.rebelSoil}，若不减赋施仁、疏通政令，他日必将死灰复燃！`,
      )
    } else if (state.rebelStrength >= 34 && rivals.chuangStatus === 'routed') {
      rivals.chuangStatus = 'active'
    }
  }

  // 6. Advance or repel the 6-city rebel route
  const campaign = state.rebelCampaign
  const fallenMomentumBonus = campaign.nodesFallen.length * 4
  campaign.momentum = clamp(
    Math.round(campaign.momentum * 0.4 + (state.rebelStrength + fallenMomentumBonus) * 0.6),
    0,
    100,
  )

  if (campaign.currentNode === 'beijing_gate') {
    const defendersStrong = jingjiPower >= 78 && state.rebelStrength <= 56
    if (defendersStrong) {
      const pushed = pushBackRebelCampaign(state, 28)
      events.push(pushed ?? '京畿重兵背城血战，重创城下流寇锋芒！')
    } else {
      const gateLoss = Math.max(
        5,
        Math.round(((campaign.momentum + state.rebelStrength) * 0.13 - jingjiPower * 0.1) * diffMult),
      )
      state.regions.jingji.control = clamp(state.regions.jingji.control - gateLoss, 0, 100)
      campaign.nodeProgress = clamp(campaign.nodeProgress + Math.round(gateLoss * 1.45), 0, 100)
      events.push(
        `【流寇逼京】大顺流寇直抵京师城下猛攻城防！京畿掌控骤降 ${gateLoss} 点（余 ${state.regions.jingji.control}）！`,
      )
    }
  } else {
    const pushFactor =
      (state.rebelStrength - 26) * 0.62 + Math.max(0, state.regions.central.disaster - 45) * 0.25
    const defenseFactor = centralPower * 0.28 + Math.max(0, rebelCmdBonus) * 3
    let routeStep = Math.round((pushFactor - defenseFactor) * diffMult)
    if (guanningInCentral) {
      routeStep -= 14
    }
    routeStep = clamp(routeStep, centralPower ? -30 : 0, 42)

    campaign.nodeProgress += routeStep

    if (campaign.nodeProgress >= 100) {
      const fallen = campaign.currentNode
      if (!campaign.nodesFallen.includes(fallen)) {
        campaign.nodesFallen.push(fallen)
      }

      switch (fallen) {
        case 'shaanbei':
          state.regions.central.control = clamp(state.regions.central.control - 5, 0, 100)
          events.push('【陕北失守】流寇尽据延安陕北，贼锋东渡黄河直指山西！')
          break
        case 'shanxi':
          state.regions.central.control = clamp(state.regions.central.control - 6, 0, 100)
          state.regions.jingji.control = clamp(state.regions.jingji.control - 4, 0, 100)
          events.push('【山西告陷】汾太诸府相继失守，流寇南下直扑河南中原！')
          break
        case 'henan':
          state.regions.central.control = clamp(state.regions.central.control - 7, 0, 100)
          state.grainCanalHealth = clamp(state.grainCanalHealth - 6, 0, 100)
          events.push('【河南糜烂】中原郡县望风瓦解，流寇合围洛阳福藩，漕运北段震动！')
          break
        case 'luoyang':
          state.rebelStrength = clamp(state.rebelStrength + 12, 0, 100)
          campaign.momentum = clamp(campaign.momentum + 16, 0, 100)
          state.regions.central.control = clamp(state.regions.central.control - 10, 0, 100)
          state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
          events.push(
            '【洛阳陷落·福藩遭劫】流寇破洛阳、夺福王百万积银资财散赈饥民！百万流民云集响应，贼势暴涨！',
          )
          recordWarfareMemory(
            state,
            ['nobles', 'pragmatists'],
            '洛阳失守、福王资财尽落李自成之手，朝野震骇宗藩吝财误国。',
            8,
          )
          break
        case 'xian':
          state.rebelStrength = clamp(state.rebelStrength + 10, 0, 100)
          campaign.momentum = clamp(campaign.momentum + 14, 0, 100)
          state.regions.central.control = clamp(state.regions.central.control - 10, 0, 100)
          state.regions.jingji.control = clamp(state.regions.jingji.control - 8, 0, 100)
          state.emperor.prestige = clamp(state.emperor.prestige - 10, 0, 100)
          events.push(
            '【西安沦陷·大顺建号】李自成克关中西安、建国号「大顺」，挥师渡河直逼京师城下！',
          )
          recordWarfareMemory(
            state,
            ['donglin', 'pragmatists'],
            '西安陷落、李自成称王建号「大顺」，百官惊慌失措、私议逃散。',
            9,
          )
          break
      }

      const nextIdx = Math.min(REBEL_ROUTE_ORDER.length - 1, getRebelNodeIndex(fallen) + 1)
      campaign.currentNode = REBEL_ROUTE_ORDER[nextIdx]
      campaign.nodeProgress = 12
    } else if (campaign.nodeProgress < 0) {
      const idx = getRebelNodeIndex(campaign.currentNode)
      if (idx > 0) {
        const prevNode = REBEL_ROUTE_ORDER[idx - 1]
        campaign.currentNode = prevNode
        campaign.nodesFallen = campaign.nodesFallen.filter((n) => n !== prevNode)
        campaign.nodeProgress = 55
        state.regions.central.control = clamp(state.regions.central.control + 6, 0, 100)
        events.push(`官军连战奏捷，击退流寇主锋，收复${REBEL_NODE_LABELS[prevNode]}防线！`)
      } else {
        campaign.nodeProgress = 0
      }
    }
  }

  // Regional control erosion when rebelStrength stays dangerously high
  if (state.rebelStrength >= 60) {
    const loss = Math.round((state.rebelStrength - 50) * 0.14 * diffMult)
    state.regions.central.control = clamp(state.regions.central.control - loss, 0, 100)
    if (state.rebelStrength >= 78 && campaign.currentNode !== 'beijing_gate') {
      state.regions.jingji.control = clamp(
        state.regions.jingji.control - Math.round(loss * 0.55),
        0,
        100,
      )
      events.push('流寇势如燎原，中原州县望风瓦解，京畿震动！')
    }
  }

  // 7. V3.0/V5.0 Secondary Rebel Front: Daxi Army (Zhang Xianzhong -> Li Dingguo) with Gucheng Feigned Truce
  const nanjingPower = computeRegionGarrisonPower(state, 'nanjing')
  const curZhang = state.zhangXianzhongThreat ?? 12

  if (state.turn >= 14) {
    if (rivals.daxiStatus === 'feigned_truce') {
      rivals.daxiTruceTurns += 1
      // Feigned surrender quietly drains local appeasement silver
      if (state.fiscal.taicang >= 4) {
        state.fiscal.taicang = Math.round(state.fiscal.taicang - 4)
        events.push(`谷城抚局，太仓另拨安插银 4 万两。`)
      }
      const betraysNow =
        rivals.daxiTruceTurns >= 3 &&
        (state.rebelSoil >= 44 || state.fiscal.corruptionRate >= 0.27 || nanjingPower < 18)
      if (betraysNow) {
        rivals.daxiStatus = 'mutinied'
        rivals.daxiTruceTurns = 0
        state.zhangXianzhongThreat = clamp(curZhang + 22, 28, 100)
        events.push(
          `【谷城复叛】阳奉受抚的${rivals.daxiLeader}见朝廷吏治贪腐、江淮空虚，骤然撕毁抚约突袭襄阳，大西军声势骤涨！`,
        )
      } else if (rivals.daxiTruceTurns >= 4 && state.rebelSoil < 30 && state.peopleMorale >= 58) {
        rivals.daxiStatus = 'routed'
        rivals.daxiTruceTurns = 0
        state.zhangXianzhongThreat = clamp(curZhang - 8, 0, 100)
        events.push('江淮仁政渐显、官军戒备森严，受抚大西余众无隙可乘，遂散归川鄂山野。')
      }
    } else {
      const zhangGrowth = Math.round(
        ((state.rebelStrength - 28) * 0.08 +
          state.fiscal.sanxiangLevel * 0.9 +
          Math.max(0, (state.rebelSoil - 45) * 0.06) -
          nanjingPower * 0.045) *
          diffMult,
      )
      const nextZhang = clamp(curZhang + zhangGrowth, 0, 100)
      state.zhangXianzhongThreat = nextZhang

      // When pressed down after Turn 32, Zhang Xianzhong feigns surrender at Gucheng instead of dying
      if (
        state.turn >= 32 &&
        curZhang >= 28 &&
        nextZhang < 26 &&
        state.rebelSoil >= 35 &&
        rivals.daxiStatus === 'active'
      ) {
        rivals.daxiStatus = 'feigned_truce'
        rivals.daxiTruceTurns = 0
        events.push(
          '【谷城诈降】八大王张献忠屡战受挫，遣使递表乞降受抚驻扎谷城！实则暗索粮饷、伺朝廷虚实待机再叛！',
        )
      }
    }
  }

  if ((state.zhangXianzhongThreat ?? 0) >= 68 && rivals.daxiStatus !== 'feigned_truce') {
    state.regions.nanjing.control = clamp(state.regions.nanjing.control - 4, 0, 100)
    state.regions.central.control = clamp(state.regions.central.control - 2, 0, 100)
    events.push(
      `【大西扰江淮】${rivals.daxiLeader}部流窜湖广襄阳，频袭长江上游与留都侧翼（势头 ${state.zhangXianzhongThreat}）！`,
    )
  }
}
