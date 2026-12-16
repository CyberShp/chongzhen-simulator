import { clamp, formatImperialDate } from './dateUtils'
import type {
  ArmyId,
  ArmyState,
  Difficulty,
  GameState,
  RebelCampaignState,
  RebelNodeId,
  RegionId,
  Season,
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

  const army = state.armies[armyId]
  if (!army) {
    warnings.push('所指兵团不存在，无法下达调防圣旨')
    return { effectSummaries, warnings }
  }

  if (army.inTransitTo === destination) {
    warnings.push(`${army.shortName}已在驰援${REGION_LABELS[destination]}途中，无需重复催调`)
    return { effectSummaries, warnings }
  }

  if (!army.inTransitTo && army.region === destination) {
    warnings.push(`${army.shortName}本就驻防${REGION_LABELS[destination]}，无须移防`)
    return { effectSummaries, warnings }
  }

  const origin = army.region
  const wasRedirected = Boolean(army.inTransitTo)
  army.inTransitTo = destination
  army.transitTurnsLeft = 1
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
    warnings.push('辽东关宁主力调离在途，山海关外防务顿空，建奴随时可能大举压境！')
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
      events.push(`${army.name}万里驰援抵达${REGION_LABELS[destination]}，即刻接管战区防务！`)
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

    if (army.region === 'jingji' || army.region === 'liaodong') {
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

    if (army.inTransitTo && status === 'supplied') {
      status = 'strained'
    }

    army.supplyStatus = status
    if (status === 'cut') {
      army.morale = clamp(army.morale - 9, 0, 100)
      army.strength = clamp(army.strength - 6, 5, 100)
      events.push(`${army.name}漕粮断绝（断粮），士气战力暴跌！`)
    } else if (status === 'strained') {
      army.morale = clamp(army.morale - 4, 0, 100)
      army.strength = clamp(army.strength - 2, 5, 100)
    }
  }

  // 3. Evaluate real theater garrison power
  const liaodongPower = computeRegionGarrisonPower(state, 'liaodong')
  const centralPower = computeRegionGarrisonPower(state, 'central')
  const jingjiPower = computeRegionGarrisonPower(state, 'jingji')

  // 4. Liaodong & Qing / Jurchen front
  const liaodongCmdId = state.offices.liaodong_commander
  const liaodongCmdBonus =
    liaodongCmdId && state.ministers[liaodongCmdId]
      ? (state.ministers[liaodongCmdId].ability - 50) * 0.07
      : -2.5
  const westernDefBonus =
    state.westernTech * 0.035 + ((state.externalPowers?.macauGuns ?? 22) >= 55 ? 0.8 : 0)
  const koreaFlankBonus = ((state.externalPowers?.koreaPidao ?? 42) - 40) * 0.045
  const peaceOffset = state.secretPeaceActive ? -4 : 0
  const autumnSurge = season === 'autumn' ? 5 : 2

  if (liaodongPower < 20) {
    // Liaodong is undefended! Huge Qing surge and control collapse
    const emptySurge = Math.round(((season === 'autumn' ? 11 : 7) + peaceOffset) * diffMult)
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
      (autumnSurge + peaceOffset - liaodongCmdBonus - garrisonDefense) * diffMult,
    )
    state.qingPressure = clamp(state.qingPressure + qingDelta, 0, 100)
  }

  state.regions.liaodong.qingThreat = state.qingPressure

  const vulnerableForAutumnRaid =
    !state.secretPeaceActive &&
    ((season === 'autumn' && state.qingPressure >= 68 && liaodongPower < 58) ||
      (liaodongPower < 15 && state.qingPressure >= 58))

  if (vulnerableForAutumnRaid) {
    const jingjiShield = Math.min(0.45, jingjiPower * 0.005)
    const raidDamage = Math.max(
      4,
      Math.round((state.qingPressure - 50) * 0.36 * (1 - jingjiShield) * diffMult),
    )
    state.regions.jingji.control = clamp(state.regions.jingji.control - raidDamage, 0, 100)
    state.fiscal.taicang = Math.max(0, Math.round(state.fiscal.taicang - 18))
    state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
    events.push(`建奴破长城口入寇京畿！京郊惨遭劫掠，京畿掌控骤降 ${raidDamage} 点！`)
  } else if (state.qingPressure >= 75) {
    state.regions.liaodong.control = clamp(
      state.regions.liaodong.control - Math.round(5 * diffMult),
      0,
      100,
    )
  }

  // 5. Central China & 6-City Rebel Campaign
  const sanxiangAgitation = state.fiscal.sanxiangLevel * 2.2
  const famineConversion = Math.max(0, (state.regions.central.disaster - 38) * 0.14)
  const rebelCmdId = state.offices.rebel_commander
  const rebelCmdBonus =
    rebelCmdId && state.ministers[rebelCmdId]
      ? (state.ministers[rebelCmdId].ability - 50) * 0.06
      : -2

  const guanningInCentral =
    state.armies.guanning.region === 'central' &&
    !state.armies.guanning.inTransitTo &&
    state.armies.guanning.strength >= 40

  const centralGarrisonDrag = Number(clamp((centralPower - 36) * 0.09, -4.2, 6.5).toFixed(2))

  let rebelDelta = Math.round(
    (sanxiangAgitation + famineConversion - rebelCmdBonus - centralGarrisonDrag) * diffMult,
  )

  if (guanningInCentral) {
    rebelDelta -= 5
    state.regions.central.control = clamp(state.regions.central.control + 4, 0, 100)
    events.push('关宁铁骑跨区入援中原，铁甲横扫流寇主力，贼势大挫！')
  } else if (centralPower < 18) {
    rebelDelta += 4
    events.push('【中原防空】陕豫中原无主力官军坐镇，流寇借机焚掠州县、势头暴涨！')
  }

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
    routeStep = clamp(routeStep, -30, 42)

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

  // 7. V3.0 Secondary Rebel Front: Zhang Xianzhong in Huguang / Sichuan (flanks Nanjing & Canal)
  const nanjingPower = computeRegionGarrisonPower(state, 'nanjing')
  const curZhang = state.zhangXianzhongThreat ?? 12
  const zhangGrowth =
    state.turn >= 14
      ? Math.round(
          ((state.rebelStrength - 28) * 0.08 + state.fiscal.sanxiangLevel * 0.9 - nanjingPower * 0.045) *
            diffMult,
        )
      : 0
  state.zhangXianzhongThreat = clamp(curZhang + zhangGrowth, 0, 100)

  if (state.zhangXianzhongThreat >= 68) {
    state.regions.nanjing.control = clamp(state.regions.nanjing.control - 4, 0, 100)
    state.regions.central.control = clamp(state.regions.central.control - 2, 0, 100)
    events.push(
      `【张献忠扰江淮】八大王张献忠部流窜湖广襄阳，频袭长江上游与留都侧翼（势头 ${state.zhangXianzhongThreat}）！`,
    )
  }
}
