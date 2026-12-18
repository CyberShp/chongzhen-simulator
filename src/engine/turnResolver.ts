import {
  appendCourtMemory,
  cloneGameState,
  computeCorruptionRate,
  computeExecutionEfficiency,
  getActiveAllySynergies,
  getActiveRivalConflicts,
} from './actions'
import { settleCourtPolitics } from './courtPolitics'
import { checkEligibleDecisiveBattle } from './battles'
import { clamp, formatImperialDate, getClimateForTurn, turnToDate } from './dateUtils'
import { evaluateEndings } from './endings'
import { tickMinisterLifecycle } from './ministerLifecycle'
import { planPayroll, settleArmyDebt } from './payroll'
import {
  getActiveReformQuarterlyCost,
  REFORM_IDS,
  tickReformsQuarterly,
} from './reforms'
import type {
  ArmyId,
  ChronicleEntry,
  FactionId,
  GameState,
  GazetteItem,
  QuarterSummary,
  RegionId,
  TurnSnapshot,
} from './types'
import { getStationedArmies, REBEL_NODE_LABELS, resolveWarfareAndLogistics } from './warfare'

export function buildTurnSnapshot(state: GameState): TurnSnapshot {
  return {
    turn: state.turn,
    dateLabel: formatImperialDate(state.turn),
    taicang: Math.round(state.fiscal.taicang),
    peopleMorale: Math.round(state.peopleMorale),
    qingPressure: Math.round(state.qingPressure),
    rebelStrength: Math.round(state.rebelStrength),
    rebelSoil: Math.round(state.rebelSoil ?? 30),
    chillingEffect: Math.round(state.chillingEffect),
    prestige: Math.round(state.emperor.prestige),
    grainCanalHealth: Math.round(state.grainCanalHealth ?? 70),
  }
}

// A decisive battle can end the game after the last quarterly accounts were closed.
// Use the actual final values in the biography without rewriting the quarter's report.
export function historyForReport(state: GameState): TurnSnapshot[] {
  const history = state.turnHistory ?? []
  if (!state.ending) return history
  return [...history.filter(s => s.turn < state.turn), buildTurnSnapshot(state)]
}

export function calculateActionPoints(diligence: number, health: number): number {
  let ap = 2
  if (diligence >= 50) ap = 3
  if (diligence >= 82) ap = 4
  if (health <= 30) ap = Math.max(1, ap - 1)
  return ap
}

export function estimateQuarterlyFinance(state: GameState) {
  const { season } = turnToDate(state.turn)
  const corruption = computeCorruptionRate(state)
  const efficiency = computeExecutionEfficiency(state)

  // Regional agricultural tax: main collection in Autumn, minor installment in Spring/Summer/Winter
  const seasonTaxMult =
    season === 'autumn' ? 1.0 : season === 'spring' ? 0.34 : season === 'summer' ? 0.25 : 0.22

  // Grand Canal health shrinks autumn & regional grain-tax remittance when clogged (< 45)
  const canalHealth = state.grainCanalHealth ?? 70
  const canalMult =
    canalHealth < 25 ? 0.62 : canalHealth < 45 ? 0.78 : canalHealth < 60 ? 0.92 : 1.0

  let rawTax = 0
  for (const rId of Object.keys(state.regions) as RegionId[]) {
    const r = state.regions[rId]
    const controlFactor = r.control / 100
    const disasterFactor = Math.max(0.2, 1 - r.disaster / 135)
    const regionCanalFactor =
      rId === 'jiangnan' || rId === 'nanjing' || rId === 'central' ? canalMult : 1.0
    rawTax += r.taxBase * seasonTaxMult * controlFactor * disasterFactor * regionCanalFactor
  }

  // Sanxiang surtax (辽/剿/练饷)
  const sanxiangYield =
    state.fiscal.sanxiangLevel *
    22 *
    (state.regions.jiangnan.control / 100) *
    (season === 'autumn' ? 1.2 : 0.85) *
    (canalHealth < 45 ? 0.85 : 1.0)

  // Maritime trade & commercial tax
  const maritimeYield = state.fiscal.maritimeTradeOpen
    ? 18 * (state.regions.jiangnan.control / 100)
    : 0
  const commercialYield = state.fiscal.commercialTaxActive
    ? 22 * (state.regions.jiangnan.control / 100)
    : 0

  // Revenue minister ability + execution efficiency modify tax collection
  const revId = state.offices.revenue
  const revAbility = revId && state.ministers[revId] ? state.ministers[revId].ability : 50
  const adminFactor = (0.82 + (revAbility / 100) * 0.36) * clamp(0.76 + efficiency * 0.26, 0.84, 1.05)

  const grossIncome = (rawTax + sanxiangYield + maritimeYield + commercialYield) * adminFactor
  const inflationDrag = 1 - state.fiscal.paperMoneyInflation * 0.003
  const leak = Math.round(grossIncome * corruption)
  const income = Math.max(8, Math.round(grossIncome * inflationDrag - leak))

  // Quarterly expenses: armies + court administration + winter coat allowance + active reforms - clan stipend cut savings
  const winterExtra = season === 'winter' ? 18 : 0
  const westernCost = state.fiscal.westernFirearmsActive ? 10 : 0
  const activeReformCost = state.reforms ? getActiveReformQuarterlyCost(state) : 0
  const clanStipendSaving = state.fiscal.clanStipendCutActive ? 12 : 0
  const baseAdmin = 22
  const overhead = baseAdmin + winterExtra + westernCost + activeReformCost - clanStipendSaving
  const available = Math.round(state.fiscal.taicang) + income
  const payroll = planPayroll(state, available - overhead)
  const expense = overhead + payroll.due + payroll.repaid
  const paid = Math.min(available, expense)

  return {
    income,
    expense,
    paid,
    shortfall: expense - paid,
    payroll,
    leak,
    net: income - expense,
  }
}

export function buildFallbackGazette(state: GameState, events: string[]): GazetteItem[] {
  const items: GazetteItem[] = []

  // 1. 京师茶坊 (Canal famine / Sanxiang / Morale)
  if ((state.grainCanalHealth ?? 70) < 45) {
    items.push({
      source: '京师茶坊',
      text: `粮店门前排起长龙：江南漕船断绝数旬，京师米价一日三涨，坊间叹言“运河一断、京城饿殍”。`,
    })
  } else if (state.fiscal.sanxiangLevel >= 2) {
    items.push({
      source: '京师茶坊',
      text: `茶客私语：三饷加至第${state.fiscal.sanxiangLevel}重，京城米价又涨三成，不知何日是个头。`,
    })
  } else if (state.peopleMorale >= 60) {
    items.push({
      source: '京师茶坊',
      text: '坊间传言圣上近来减赋赈灾，城南粥棚终于能舀出几粒米来。',
    })
  } else {
    items.push({
      source: '京师茶坊',
      text: '街市童谣传唱：“天子宵衣不肯眠，太仓老鼠饿成仙。”',
    })
  }

  // 2. 江南清议 (High-resistance reforms / Chilling effect / Commercial tax)
  const highResReform = state.reforms
    ? REFORM_IDS.map((id) => state.reforms[id]).find(
        (r) => r && (r.status === 'stalled' || (r.status === 'pushing' && r.resistance >= 65)),
      )
    : undefined

  if (highResReform) {
    items.push({
      source: '江南清议',
      text: `士林议论沸腾：「${highResReform.name}」触动盘根错节之利，各省缙绅联名递折抗议，地方官暗中敷衍塞责。`,
    })
  } else if (state.chillingEffect >= 55) {
    items.push({
      source: '江南清议',
      text: '士林私书相告：朝廷近日拿问频仍，入阁犹如登刀山，不如称病归乡保命。',
    })
  } else if (state.fiscal.commercialTaxActive) {
    items.push({
      source: '江南清议',
      text: '苏松缙绅联名痛斥商税“与民争利”，酒楼赋诗暗讽朝廷苛政。',
    })
  } else {
    items.push({
      source: '江南清议',
      text: '东南文社尚议北疆战事，纷纷叹息“若得良将重兵，建奴何足惧哉”。',
    })
  }

  // 3. 九边军谣 (Rebel city campaign / Supply cut / Arrears)
  const effective = Object.values(state.armies).filter(a => a.strength > 0)
  const maxArrears = Math.max(0, ...effective.map(army => army.arrearsMonths))
  const cutArmy = effective.find(a => a.supplyStatus === 'cut')
  if (state.rebelCampaign?.currentNode === 'beijing_gate') {
    items.push({
      source: '九边军谣',
      text: '塘报火急：大顺贼军已抵京师城下，边镇勤王烽火彻夜不熄，人心惶惶！',
    })
  } else if (cutArmy) {
    items.push({
      source: '九边军谣',
      text: `军中暗泣：${cutArmy.shortName}漕粮断绝、煮马革充饥，再无粮饷恐难御敌。`,
    })
  } else if (maxArrears >= 6) {
    items.push({
      source: '九边军谣',
      text: `边卒夜歌：“欠饷已达${maxArrears}月寒，手里长枪换酒难；莫怪健儿心不定，谁家妻小不呼餐？”`,
    })
  } else if (state.rebelCampaign && state.rebelCampaign.nodesFallen.length >= 2) {
    const nodeName = REBEL_NODE_LABELS[state.rebelCampaign.currentNode]
    items.push({
      source: '九边军谣',
      text: `流寇锋芒已逼近${nodeName}，九边将士私议“中原若失，天下粮饷从何而来”。`,
    })
  } else if (events.length > 0) {
    items.push({
      source: '九边军谣',
      text: `塘报传遍九边：${events[0].slice(0, 38)}`,
    })
  } else {
    items.push({
      source: '九边军谣',
      text: effective.length ? '各镇正核对饷册，等候户部下季拨付。' : '各镇主力皆已溃散，兵部正候旨重整。',
    })
  }

  // 4. 宫禁密闻 (Rival sabotage / Court memories)
  if ((state.executionEfficiency ?? 0.85) < 0.72) {
    items.push({
      source: '宫禁密闻',
      text: `内阁与六部暗中较劲，圣旨出宫往往层层拖延打折（当前政令通达率仅 ${Math.round((state.executionEfficiency ?? 0.7) * 100)}%）。`,
    })
  } else if (state.courtMemories && state.courtMemories.length > 0) {
    items.push({
      source: '宫禁密闻',
      text: `朝臣私下犹窃议往事：「${state.courtMemories[0].summary.slice(0, 42)}」`,
    })
  }

  return items
}

/**
 * Resolves the end of the current quarter and advances to turn + 1.
 */
export function resolveQuarter(baseState: GameState): GameState {
  const state = cloneGameState(baseState)
  const diffMult = state.difficulty === 'hell' ? 1.14 : 1.0
  const events: string[] = []
  const currentDateLabel = formatImperialDate(state.turn)
  const { season } = turnToDate(state.turn)
  const climate = getClimateForTurn(state.turn)
  // Settle the same budget the player saw. End-of-quarter political changes
  // affect collection starting next quarter.
  const fin = estimateQuarterlyFinance(state)

  // 0. Refresh corruption & execution efficiency, warn on severe rival gridlock & ally clique expansion
  state.fiscal.corruptionRate = computeCorruptionRate(state)
  state.executionEfficiency = computeExecutionEfficiency(state)
  if (state.executionEfficiency < 0.72) {
    const rivalPairs = getActiveRivalConflicts(state)
    if (rivalPairs.length > 0) {
      const desc = rivalPairs
        .slice(0, 2)
        .map((p) => `${p.a.name}与${p.b.name}`)
        .join('、')
      events.push(
        `【朝堂内耗】${desc}同朝倾轧，政令通达率跌至 ${Math.round(state.executionEfficiency * 100)}%，内外有司阳奉阴违！`,
      )
    } else {
      events.push(
        `【政令壅塞】朝野寒心、派系离心，政令通达率仅余 ${Math.round(state.executionEfficiency * 100)}%，赈灾催饷屡遭敷衍！`,
      )
    }
  }

  const allyPairs = getActiveAllySynergies(state)
  if (allyPairs.length >= 2) {
    const factionCounts: Record<FactionId, number> = {
      donglin: 0,
      eunuch: 0,
      nobles: 0,
      pragmatists: 0,
    }
    for (const pair of allyPairs) {
      factionCounts[pair.a.faction] += 1
      factionCounts[pair.b.faction] += 1
    }
    const dominantFactionId = (Object.keys(factionCounts) as FactionId[]).sort((fa, fb) => {
      const diff = factionCounts[fb] - factionCounts[fa]
      if (diff !== 0) return diff
      return state.factions[fb].influence - state.factions[fa].influence
    })[0]
    if (dominantFactionId && factionCounts[dominantFactionId] > 0) {
      const dominantFaction = state.factions[dominantFactionId]
      dominantFaction.influence = clamp(dominantFaction.influence + 2, 0, 100)
      const warnKey = `ally_clique_warned_${dominantFactionId}`
      if (dominantFaction.influence >= 72 && !state.flags[warnKey]) {
        state.flags[warnKey] = true
        const dominantAllyNames = Array.from(
          new Set(
            allyPairs
              .flatMap((p) => [p.a, p.b])
              .filter((m) => m.faction === dominantFactionId)
              .map((m) => m.name),
          ),
        )
        const displayNames =
          dominantAllyNames.length > 0
            ? dominantAllyNames.slice(0, 3).join('、')
            : Array.from(new Set(allyPairs.flatMap((p) => [p.a.name, p.b.name])))
                .slice(0, 3)
                .join('、')
        events.push(
          `【同党坐大】${displayNames}等同党连袂在朝，虽一时增效，却助长${dominantFaction.shortName}势力升至 ${dominantFaction.influence}，朝堂渐生门户坐大之忧！`,
        )
      }
    }
  }

  // 1. Fiscal settlement
  state.fiscal.lastQuarterIncome = fin.income
  state.fiscal.lastQuarterExpense = fin.paid
  state.fiscal.lastQuarterLeak = fin.leak

  // Neitang small natural income from imperial estates
  state.fiscal.neitang = Math.round(state.fiscal.neitang + (season === 'autumn' ? 12 : 4))

  const afterBudget = Math.round(state.fiscal.taicang) + fin.income - fin.paid
  state.fiscal.taicang = afterBudget
  const payrollNotes: string[] = []
  for (const row of fin.payroll.rows) {
    const army = state.armies[row.id]
    settleArmyDebt(army, row.bills)
    if (row.repaid) payrollNotes.push(`${row.name}补 1 月 ${row.repaid} 万`)
    if (row.newMonths) {
      const unpaid = row.due - row.paid
      const penalty = Math.ceil((season === 'winter' ? 9 : 5) * unpaid / row.due)
      army.morale = clamp(army.morale - penalty, 0, 100)
      payrollNotes.push(`${row.name}新欠 ${row.newMonths} 月 ${unpaid} 万`)
    }
  }
  if (fin.shortfall) {
    const overheadGap = Math.max(0, fin.shortfall - fin.payroll.due)
    if (overheadGap) payrollNotes.push(`军政常费缺 ${overheadGap} 万`)
    events.push(`太仓告罄，本季短缺 ${fin.shortfall} 万两。${payrollNotes.join('、')}。`)
  } else if (fin.payroll.repaid) {
    events.push(`太仓另拨 ${fin.payroll.repaid} 万两清偿旧饷。${payrollNotes.join('、')}。`)
  }

  // Inflation gradually cools if not printing, otherwise erodes morale
  if (state.fiscal.paperMoneyInflation > 0) {
    if (state.fiscal.paperMoneyInflation >= 35) {
      state.peopleMorale = clamp(state.peopleMorale - 3, 0, 100)
    }
    state.fiscal.paperMoneyInflation = clamp(state.fiscal.paperMoneyInflation - 3, 0, 100)
  }

  // 2. Little Ice Age disaster dynamics (Western agricultural/sweet-potato reform cushions severity!)
  const agriMitigation = state.fiscal.westernFirearmsActive ? 0.75 : 1.0
  const disasterHit = Math.round((climate.severity - 1) * 3.5 * diffMult * agriMitigation)
  if (season === 'summer' || season === 'winter') {
    state.regions.central.disaster = clamp(state.regions.central.disaster + disasterHit, 0, 100)
    state.regions.jingji.disaster = clamp(
      state.regions.jingji.disaster + Math.round(disasterHit * 0.65),
      0,
      100,
    )
    state.regions.liaodong.disaster = clamp(
      state.regions.liaodong.disaster + Math.round(disasterHit * 0.5),
      0,
      100,
    )
    if (climate.severity >= 4) {
      state.regions.jiangnan.disaster = clamp(
        state.regions.jiangnan.disaster + Math.round(disasterHit * 0.45),
        0,
        100,
      )
      state.regions.nanjing.disaster = clamp(
        state.regions.nanjing.disaster + Math.round(disasterHit * 0.35),
        0,
        100,
      )
      events.push(`小冰河严灾肆虐（${climate.label}），陕豫京畿灾荒加剧，连江南亦见旱蝗之象。`)
    }
  } else if (season === 'spring') {
    // Slight natural spring recovery if disaster isn't extreme
    state.regions.jiangnan.disaster = clamp(state.regions.jiangnan.disaster - 4, 0, 100)
    state.regions.nanjing.disaster = clamp(state.regions.nanjing.disaster - 4, 0, 100)
  }

  // 3. Multi-stage Imperial Reforms quarterly resolution
  if (state.reforms) {
    tickReformsQuarterly(state, events)
  }

  // 4. Two-Front Warfare, Cross-Region Redeployment, Grand Canal & 6-City Rebel Campaign
  resolveWarfareAndLogistics(state, diffMult, season, events)

  // 5. Army Mutiny / Defection checks (amplified in winter & when supply is cut!)
  for (const aId of Object.keys(state.armies) as ArmyId[]) {
    const army = state.armies[aId]
    if (army.strength <= 0) continue
    const winterRisk = season === 'winter' ? 2 : 1
    const supplyRisk = army.supplyStatus === 'cut' ? 2 : 0
    if (army.arrearsMonths >= 7 || army.supplyStatus === 'cut') {
      army.loyalty = clamp(army.loyalty - (5 * winterRisk + supplyRisk * 2), 0, 100)
      army.strength = Math.max(0, army.strength - (4 * winterRisk + supplyRisk))
      if (army.strength <= 0) {
        events.push(`${army.name}粮饷不继，余部溃散，待整编后再发季饷。`)
      } else if (!army.mutinyActive && (army.arrearsMonths >= 10 || army.loyalty <= 25)) {
        army.mutinyActive = true
        state.peopleMorale = clamp(state.peopleMorale - 6, 0, 100)
        state.emperor.prestige = clamp(state.emperor.prestige - 5, 0, 100)
        const cause = army.supplyStatus === 'cut' ? '断粮' : `欠饷 ${army.arrearsMonths} 月`
        if (army.inTransitTo) {
          events.push(`${army.name}行军途中${cause}，部分士卒逃散！`)
        } else if (army.region === 'liaodong') {
          state.qingPressure = clamp(state.qingPressure + 8, 0, 100)
          state.regions.liaodong.qingThreat = state.qingPressure
          events.push(`${army.name}${cause}，前锋哗变降清，辽东告急！`)
        } else {
          state.rebelStrength = clamp(state.rebelStrength + 8, 0, 100)
          events.push(`${army.name}${cause}引发哗变，部分士卒倒戈投贼！`)
        }
      }
    } else if (army.mutinyActive) {
      army.mutinyActive = false
      events.push(`${army.name}补给已通，积欠降至 ${army.arrearsMonths} 月，军心暂定。`)
    }
  }

  // 6. Western firearms gradual progress (passive drift soft-caps at 70, or 76 with masters/Macau line;
  // reaching 84+/88+ for 西学维新 requires active Western tech choices & investments!)
  if (state.fiscal.westernFirearmsActive) {
    const activeIds = Object.values(state.offices)
    const hasWesternMaster =
      activeIds.includes('xu_guangqi') || activeIds.includes('song_yingxing')
    const hasMacauLine = (state.externalPowers?.macauGuns ?? 0) >= 55
    const passiveCap = hasWesternMaster || hasMacauLine ? 76 : 70
    const techGain = hasWesternMaster || hasMacauLine ? 2 : 1
    if (state.westernTech < passiveCap) {
      state.westernTech = Math.min(passiveCap, state.westernTech + techGain)
    }
    for (const army of getStationedArmies(state, 'liaodong')) {
      if (army.strength <= 0) continue
      army.strength = clamp(army.strength + 2, 0, 100)
    }
  }

  // 7. Secret peace leak check (state-seeded so players cannot simply toggle off before multiples of 5)
  if (state.secretPeaceActive) {
    state.peaceProgress = clamp(state.peaceProgress + 7, 0, 100)
    const leakSeed =
      (state.turn * 37 +
        state.factions.donglin.influence * 11 +
        state.peaceProgress * 7 +
        state.emperor.suspicion * 3) %
      100
    const leakThreshold = clamp(
      Math.round((state.factions.donglin.influence - 48) * 0.75 + (state.chillingEffect >= 55 ? 6 : 0)),
      0,
      42,
    )
    if (state.factions.donglin.influence >= 58 && leakSeed < leakThreshold) {
      state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 12, 0, 100)
      events.push('关外秘密议和风声走漏，科道言官痛哭弹劾，清议沸腾！')
      const leakInvolved: string[] = ['donglin']
      if (state.offices.war) leakInvolved.push(state.offices.war)
      appendCourtMemory(state, {
        kind: 'secret_peace',
        involvedIds: leakInvolved,
        summary: '关外秘密议和风声外泄，科道言官群起痛斥卖国，君臣彼此猜忌日深。',
        weight: 8,
      })
    }
  }

  // 8. Emperor health & people morale drift
  if (state.emperor.diligence >= 82) {
    state.emperor.health = clamp(state.emperor.health - 4, 0, 100)
    if (state.emperor.health <= 35) {
      events.push('陛下日夜焦劳批折，太医诊脉言龙体亏虚，宜稍节劳！')
    }
  } else if (state.emperor.diligence <= 50) {
    state.emperor.health = clamp(state.emperor.health + 2, 0, 100)
  }

  if (state.fiscal.sanxiangLevel >= 2) {
    state.peopleMorale = clamp(state.peopleMorale - state.fiscal.sanxiangLevel, 0, 100)
  }
  if (state.regions.central.disaster >= 70) {
    state.peopleMorale = clamp(state.peopleMorale - 3, 0, 100)
  }

  // High chillingEffect slowly erodes active minister loyalty
  if (state.chillingEffect >= 65) {
    for (const officeId of Object.keys(state.offices) as Array<keyof typeof state.offices>) {
      const mid = state.offices[officeId]
      if (mid && state.ministers[mid]) {
        state.ministers[mid].loyalty = clamp(state.ministers[mid].loyalty - 3, 0, 100)
      }
    }
  }

  // 8b. V3.0 Living minister lifecycle (defections, resignations, saboteurs, elder statesmen)
  tickMinisterLifecycle(state, events)
  settleCourtPolitics(state, events)

  // Recompute derived rates after settlement mutations
  state.fiscal.corruptionRate = computeCorruptionRate(state)
  state.executionEfficiency = computeExecutionEfficiency(state)

  // 9. Build quarter summary & fallback gazette
  const gazette = buildFallbackGazette(state, events)
  const summary: QuarterSummary = {
    turn: state.turn,
    dateLabel: currentDateLabel,
    climateLabel: climate.label,
    income: fin.income,
    expense: fin.paid,
    shortfall: fin.shortfall,
    repaid: fin.payroll.repaid,
    incidentNet: state.fiscal.taicang - afterBudget,
    leak: fin.leak,
    events,
    gazette,
  }
  state.lastQuarterSummary = summary
  state.gazette = gazette

  // Record major settlement events in chronicle
  for (const ev of events) {
    const evCategory: ChronicleEntry['category'] =
      ev.includes('变法') || ev.includes('罢市') || ev.includes('哭庙')
        ? 'reform'
        : ev.includes('太仓') || ev.includes('漕运')
          ? 'fiscal'
          : ev.includes('抗疏') || ev.includes('会核') || ev.includes('同党坐大') ||
              ev.includes('才俊候补') ||
              ev.includes('挂印') ||
              ev.includes('老臣') ||
              ev.includes('厂卫暗报')
            ? 'personnel'
            : 'military'
    state.chronicle = [
      {
        id: `qev_${state.turn}_${Math.random().toString(36).slice(2, 7)}`,
        turn: state.turn,
        dateLabel: currentDateLabel,
        category: evCategory,
        text: ev,
      },
      ...state.chronicle,
    ].slice(0, 160)
  }

  // 10. Advance to next turn
  state.turn += 1
  const nextDate = turnToDate(state.turn)
  state.year = nextDate.year
  state.season = nextDate.season
  state.climateSeverity = getClimateForTurn(state.turn).severity
  state.maxActionPoints = calculateActionPoints(state.emperor.diligence, state.emperor.health)
  state.actionPoints = state.maxActionPoints

  // Record quarterly trend snapshot for reign trajectory charts & scroll exports
  const nextSnap = buildTurnSnapshot(state)
  const prevHistory = Array.isArray(state.turnHistory) ? state.turnHistory : []
  const filteredHistory = prevHistory.filter((s) => s.turn !== nextSnap.turn)
  state.turnHistory = [...filteredHistory, nextSnap].slice(-80)

  // Unlock newly available historical ministers
  for (const minister of Object.values(state.ministers)) {
    if (minister.status === 'idle' && minister.availableFromTurn === state.turn) {
      state.chronicle = [
        {
          id: `join_${minister.id}_${state.turn}`,
          turn: state.turn,
          dateLabel: formatImperialDate(state.turn),
          category: 'personnel' as const,
          text: `${minister.name}（字${minister.courtesyName}）已入朝候缺，可资任用。`,
        },
        ...state.chronicle,
      ].slice(0, 160)
    }
  }

  // 11. Evaluate endings
  const ending = evaluateEndings(state)
  if (ending) {
    state.ending = ending
  } else {
    // 12. V3.0 Trigger eligible iconic decisive battle if frontier crisis hits threshold
    const battle = checkEligibleDecisiveBattle(state)
    if (battle) {
      state.activeBattle = battle
    }
  }

  return state
}
