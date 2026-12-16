import { cloneGameState, computeCorruptionRate } from './actions'
import { clamp, formatImperialDate, getClimateForTurn, turnToDate } from './dateUtils'
import { evaluateEndings } from './endings'
import type {
  ArmyId,
  GameState,
  GazetteItem,
  QuarterSummary,
  RegionId,
} from './types'

export function calculateActionPoints(diligence: number, health: number): number {
  let ap = 2
  if (diligence >= 50) ap = 3
  if (diligence >= 82) ap = 4
  if (health <= 30) ap = Math.max(1, ap - 1)
  return ap
}

export function estimateQuarterlyFinance(state: GameState): {
  income: number
  expense: number
  leak: number
  net: number
} {
  const { season } = turnToDate(state.turn)
  const corruption = computeCorruptionRate(state)

  // Regional agricultural tax: main collection in Autumn, minor installment in Spring/Summer/Winter
  const seasonTaxMult =
    season === 'autumn' ? 1.0 : season === 'spring' ? 0.34 : season === 'summer' ? 0.25 : 0.22

  let rawTax = 0
  for (const rId of Object.keys(state.regions) as RegionId[]) {
    const r = state.regions[rId]
    const controlFactor = r.control / 100
    const disasterFactor = Math.max(0.2, 1 - r.disaster / 135)
    rawTax += r.taxBase * seasonTaxMult * controlFactor * disasterFactor
  }

  // Sanxiang surtax (辽/剿/练饷)
  const sanxiangYield =
    state.fiscal.sanxiangLevel * 22 * (state.regions.jiangnan.control / 100) * (season === 'autumn' ? 1.2 : 0.85)
  // Maritime trade & commercial tax
  const maritimeYield = state.fiscal.maritimeTradeOpen ? 24 * (state.regions.jiangnan.control / 100) : 0
  const commercialYield = state.fiscal.commercialTaxActive ? 30 * (state.regions.jiangnan.control / 100) : 0

  // Revenue minister ability modifies collection efficiency
  const revId = state.offices.revenue
  const revAbility = revId && state.ministers[revId] ? state.ministers[revId].ability : 50
  const adminFactor = 0.82 + (revAbility / 100) * 0.36

  const grossIncome = (rawTax + sanxiangYield + maritimeYield + commercialYield) * adminFactor
  const inflationDrag = 1 - state.fiscal.paperMoneyInflation * 0.003
  const leak = Math.round(grossIncome * corruption)
  const income = Math.max(8, Math.round(grossIncome * inflationDrag - leak))

  // Quarterly expenses: armies + court administration + winter coat allowance
  let armyExpense = 0
  for (const aId of Object.keys(state.armies) as ArmyId[]) {
    armyExpense += state.armies[aId].quarterlyCost
  }
  const winterExtra = season === 'winter' ? 18 : 0
  const westernCost = state.fiscal.westernFirearmsActive ? 10 : 0
  const baseAdmin = 22
  const expense = Math.round(armyExpense + baseAdmin + winterExtra + westernCost)

  return {
    income,
    expense,
    leak,
    net: income - expense,
  }
}

export function buildFallbackGazette(state: GameState, events: string[]): GazetteItem[] {
  const items: GazetteItem[] = []

  if (state.fiscal.sanxiangLevel >= 2) {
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

  if (state.chillingEffect >= 55) {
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

  const maxArrears = Math.max(
    state.armies.guanning.arrearsMonths,
    state.armies.qinjun.arrearsMonths,
  )
  if (maxArrears >= 6) {
    items.push({
      source: '九边军谣',
      text: `边卒夜歌：“欠饷已逾${maxArrears}月寒，手里长枪换酒难；莫怪健儿心不定，谁家妻小不呼餐？”`,
    })
  } else if (events.length > 0) {
    items.push({
      source: '九边军谣',
      text: `塘报传遍九边：${events[0].slice(0, 38)}`,
    })
  } else {
    items.push({
      source: '九边军谣',
      text: '关宁营中军饷尚可按季支发，士卒磨刀擦炮，士气未散。',
    })
  }

  return items
}

/**
 * Resolves the end of the current quarter and advances to turn + 1.
 */
export function resolveQuarter(baseState: GameState): GameState {
  const state = cloneGameState(baseState)
  const diffMult = state.difficulty === 'hell' ? 1.22 : 1.0
  const events: string[] = []
  const currentDateLabel = formatImperialDate(state.turn)
  const { season } = turnToDate(state.turn)
  const climate = getClimateForTurn(state.turn)

  // 1. Fiscal settlement
  const fin = estimateQuarterlyFinance(state)
  state.fiscal.lastQuarterIncome = fin.income
  state.fiscal.lastQuarterExpense = fin.expense
  state.fiscal.lastQuarterLeak = fin.leak
  state.fiscal.corruptionRate = computeCorruptionRate(state)

  // Neitang small natural income from imperial estates
  state.fiscal.neitang = Math.round(state.fiscal.neitang + (season === 'autumn' ? 12 : 4))

  const available = state.fiscal.taicang + fin.income
  if (available >= fin.expense) {
    state.fiscal.taicang = Math.round(available - fin.expense)
    // Partial pay trims arrears slightly if surplus exists
    for (const aId of Object.keys(state.armies) as ArmyId[]) {
      const army = state.armies[aId]
      if (army.arrearsMonths > 0 && state.fiscal.taicang >= 20) {
        army.arrearsMonths = Math.max(0, army.arrearsMonths - 1)
      }
    }
  } else {
    // Deficit! Taicang empties and armies accumulate arrears
    const shortfall = fin.expense - available
    state.fiscal.taicang = 0
    const arrearsInc = shortfall >= 45 ? 3 : 2
    for (const aId of Object.keys(state.armies) as ArmyId[]) {
      state.armies[aId].arrearsMonths = clamp(state.armies[aId].arrearsMonths + arrearsInc, 0, 18)
      state.armies[aId].morale = clamp(state.armies[aId].morale - (season === 'winter' ? 9 : 5), 0, 100)
    }
    events.push(`太仓告罄，本季短缺银 ${Math.round(shortfall)} 万两，诸军再增欠饷 ${arrearsInc} 个月！`)
  }

  // Inflation gradually cools if not printing, otherwise erodes morale
  if (state.fiscal.paperMoneyInflation > 0) {
    if (state.fiscal.paperMoneyInflation >= 35) {
      state.peopleMorale = clamp(state.peopleMorale - 3, 0, 100)
    }
    state.fiscal.paperMoneyInflation = clamp(state.fiscal.paperMoneyInflation - 3, 0, 100)
  }

  // 2. Little Ice Age disaster dynamics
  const disasterHit = Math.round((climate.severity - 1) * 3.5 * diffMult)
  if (season === 'summer' || season === 'winter') {
    state.regions.central.disaster = clamp(state.regions.central.disaster + disasterHit, 0, 100)
    state.regions.jingji.disaster = clamp(state.regions.jingji.disaster + Math.round(disasterHit * 0.65), 0, 100)
    state.regions.liaodong.disaster = clamp(state.regions.liaodong.disaster + Math.round(disasterHit * 0.5), 0, 100)
    if (climate.severity >= 4) {
      events.push(`小冰河严灾肆虐（${climate.label}），陕豫京畿灾荒加剧。`)
    }
  } else if (season === 'spring') {
    // Slight natural spring recovery if disaster isn't extreme
    state.regions.jiangnan.disaster = clamp(state.regions.jiangnan.disaster - 4, 0, 100)
    state.regions.nanjing.disaster = clamp(state.regions.nanjing.disaster - 4, 0, 100)
  }

  // 3. Sanxiang & Famine -> Rebel conversion
  const sanxiangAgitation = state.fiscal.sanxiangLevel * 2.2
  const famineConversion = Math.max(0, (state.regions.central.disaster - 38) * 0.14)
  const rebelCommanderId = state.offices.rebel_commander
  const rebelCmdBonus =
    rebelCommanderId && state.ministers[rebelCommanderId]
      ? (state.ministers[rebelCommanderId].ability - 50) * 0.06
      : -2

  const rebelDelta = Math.round((sanxiangAgitation + famineConversion - rebelCmdBonus - (state.armies.qinjun.strength > 65 ? 2 : 0)) * diffMult)
  if (rebelDelta > 0) {
    state.rebelStrength = clamp(state.rebelStrength + rebelDelta, 0, 100)
    state.regions.central.rebelPresence = clamp(state.regions.central.rebelPresence + rebelDelta, 0, 100)
  } else {
    state.rebelStrength = clamp(state.rebelStrength + rebelDelta, 0, 100)
  }

  if (state.rebelStrength >= 60) {
    const loss = Math.round((state.rebelStrength - 50) * 0.16 * diffMult)
    state.regions.central.control = clamp(state.regions.central.control - loss, 0, 100)
    if (state.rebelStrength >= 78) {
      state.regions.jingji.control = clamp(state.regions.jingji.control - Math.round(loss * 0.7), 0, 100)
      events.push('流寇势如燎原，中原州县望风瓦解，京畿震动！')
    }
  }

  // 4. Jurchen / Qing pressure & Autumn raids
  const liaodongCmdId = state.offices.liaodong_commander
  const liaodongCmdBonus =
    liaodongCmdId && state.ministers[liaodongCmdId]
      ? (state.ministers[liaodongCmdId].ability - 50) * 0.07
      : -2.5
  const peaceOffset = state.secretPeaceActive ? -4 : 0
  const autumnSurge = season === 'autumn' ? 5 : 2
  const qingDelta = Math.round((autumnSurge + peaceOffset - liaodongCmdBonus) * diffMult)
  state.qingPressure = clamp(state.qingPressure + qingDelta, 0, 100)
  state.regions.liaodong.qingThreat = state.qingPressure

  if (season === 'autumn' && state.qingPressure >= 68 && state.armies.guanning.strength < 65 && !state.secretPeaceActive) {
    // 破墙入寇!
    const raidDamage = Math.round((state.qingPressure - 55) * 0.35 * diffMult)
    state.regions.jingji.control = clamp(state.regions.jingji.control - raidDamage, 0, 100)
    state.fiscal.taicang = Math.max(0, Math.round(state.fiscal.taicang - 18))
    state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
    events.push(`建奴秋高马肥破长城口入寇京畿！京郊惨遭劫掠，控制度骤降 ${raidDamage} 点！`)
  } else if (state.qingPressure >= 75) {
    state.regions.liaodong.control = clamp(state.regions.liaodong.control - Math.round(5 * diffMult), 0, 100)
  }

  // 5. Army Mutiny / Defection checks (amplified in winter!)
  for (const aId of Object.keys(state.armies) as ArmyId[]) {
    const army = state.armies[aId]
    const winterRisk = season === 'winter' ? 2 : 1
    if (army.arrearsMonths >= 7) {
      army.loyalty = clamp(army.loyalty - 5 * winterRisk, 0, 100)
      army.strength = clamp(army.strength - 4 * winterRisk, 5, 100)
      if (army.arrearsMonths >= 10 || army.loyalty <= 25) {
        state.peopleMorale = clamp(state.peopleMorale - 6, 0, 100)
        state.emperor.prestige = clamp(state.emperor.prestige - 5, 0, 100)
        if (aId === 'guanning') {
          state.qingPressure = clamp(state.qingPressure + 8, 0, 100)
          events.push(`${army.name}欠饷已达 ${army.arrearsMonths} 月，前锋哗变降清，辽东告急！`)
        } else {
          state.rebelStrength = clamp(state.rebelStrength + 8, 0, 100)
          events.push(`${army.name}长期欠饷引发哗变，部分士卒倒戈投贼！`)
        }
        army.arrearsMonths = Math.max(4, army.arrearsMonths - 4)
      }
    }
  }

  // 6. Western firearms gradual progress
  if (state.fiscal.westernFirearmsActive) {
    state.westernTech = clamp(state.westernTech + 4, 0, 100)
    state.armies.guanning.strength = clamp(state.armies.guanning.strength + 2, 0, 100)
  }

  // 7. Secret peace leak check
  if (state.secretPeaceActive) {
    state.peaceProgress = clamp(state.peaceProgress + 7, 0, 100)
    if (state.factions.donglin.influence >= 60 && (state.turn * 13) % 5 === 0) {
      state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 12, 0, 100)
      events.push('关外秘密议和风声走漏，科道言官痛哭弹劾，清议沸腾！')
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

  // 9. Build quarter summary & fallback gazette
  const gazette = buildFallbackGazette(state, events)
  const summary: QuarterSummary = {
    turn: state.turn,
    dateLabel: currentDateLabel,
    climateLabel: climate.label,
    income: fin.income,
    expense: fin.expense,
    leak: fin.leak,
    events,
    gazette,
  }
  state.lastQuarterSummary = summary
  state.gazette = gazette

  // Record major settlement events in chronicle
  for (const ev of events) {
    const evCategory: 'fiscal' | 'military' = ev.includes('太仓') ? 'fiscal' : 'military'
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
  }

  return state
}
