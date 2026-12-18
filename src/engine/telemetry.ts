import {
  computeCorruptionRate,
  computeExecutionEfficiency,
  getActiveAllySynergies,
  getActiveRivalConflicts,
} from './actions'
import { clamp, turnToDate } from './dateUtils'
import { PAYROLL_RESERVE } from './payroll'
import { getActiveReformQuarterlyCost } from './reforms'
import { calculateActionPoints, estimateQuarterlyFinance } from './turnResolver'
import type { GameState, OfficeId, RegionId } from './types'
import {
  CHUANG_STATUS_LABELS,
  computeGrainCanalHealth,
  computeRebelSoil,
  computeRegionGarrisonPower,
  DAXI_STATUS_LABELS,
  QING_STATUS_LABELS,
  REBEL_NODE_LABELS,
} from './warfare'

export interface BreakdownLine {
  label: string
  value: string
  tone: 'positive' | 'negative' | 'neutral'
}

export interface TelemetryBreakdown {
  title: string
  headline: string
  lines: BreakdownLine[]
  tip: string
}

function fmtSigned(val: number, suffix = ''): string {
  const rounded = Math.round(val)
  if (rounded > 0) return `+${rounded}${suffix}`
  return `${rounded}${suffix}`
}

function fmtSignedPct(ratio: number): string {
  const pct = Math.round(ratio * 1000) / 10
  if (pct > 0) return `+${pct.toFixed(1)}%`
  return `${pct.toFixed(1)}%`
}

/**
 * Exact Paradox-style quarterly fiscal breakdown matching turnResolver.estimateQuarterlyFinance().
 */
export function buildFinanceBreakdown(state: GameState): TelemetryBreakdown {
  const { season } = turnToDate(state.turn)
  const fin = estimateQuarterlyFinance(state)
  const corruption = computeCorruptionRate(state)
  const efficiency = computeExecutionEfficiency(state)

  const seasonLabel =
    season === 'autumn'
      ? '秋赋正季 ×100%'
      : season === 'spring'
        ? '春季小征 ×34%'
        : season === 'summer'
          ? '夏季小征 ×25%'
          : '冬季小征 ×22%'
  const seasonTaxMult =
    season === 'autumn' ? 1.0 : season === 'spring' ? 0.34 : season === 'summer' ? 0.25 : 0.22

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

  const sanxiangYield =
    state.fiscal.sanxiangLevel *
    22 *
    (state.regions.jiangnan.control / 100) *
    (season === 'autumn' ? 1.2 : 0.85) *
    (canalHealth < 45 ? 0.85 : 1.0)
  const maritimeYield = state.fiscal.maritimeTradeOpen
    ? 18 * (state.regions.jiangnan.control / 100)
    : 0
  const commercialYield = state.fiscal.commercialTaxActive
    ? 22 * (state.regions.jiangnan.control / 100)
    : 0

  const revId = state.offices.revenue
  const revMinister = revId ? state.ministers[revId] : undefined
  const revAbility = revMinister ? revMinister.ability : 50
  const adminFactor = (0.82 + (revAbility / 100) * 0.36) * clamp(0.76 + efficiency * 0.26, 0.84, 1.05)

  const winterExtra = season === 'winter' ? 18 : 0
  const westernCost = state.fiscal.westernFirearmsActive ? 10 : 0
  const activeReformCost = state.reforms ? getActiveReformQuarterlyCost(state) : 0
  const clanStipendSaving = state.fiscal.clanStipendCutActive ? 12 : 0

  const lines: BreakdownLine[] = [
    {
      label: `九州田赋（${seasonLabel}）`,
      value: `+${Math.round(rawTax)} 万`,
      tone: 'positive',
    },
  ]

  if (sanxiangYield > 0) {
    lines.push({
      label: `三饷加派（第 ${state.fiscal.sanxiangLevel} 重）`,
      value: `+${Math.round(sanxiangYield)} 万`,
      tone: 'neutral',
    })
  }
  if (maritimeYield > 0) {
    lines.push({
      label: '东南市舶关税',
      value: `+${Math.round(maritimeYield)} 万`,
      tone: 'positive',
    })
  }
  if (commercialYield > 0) {
    lines.push({
      label: '江南商税岁入',
      value: `+${Math.round(commercialYield)} 万`,
      tone: 'positive',
    })
  }

  lines.push({
    label: `户部徴收系数（${revMinister ? revMinister.name : '缺'}·能${revAbility} / 政令${Math.round(efficiency * 100)}%）`,
    value: `×${adminFactor.toFixed(2)}`,
    tone: adminFactor >= 1 ? 'positive' : 'negative',
  })

  lines.push({
    label: `官场贪腐漏银（${Math.round(corruption * 100)}%）`,
    value: `-${fin.leak} 万`,
    tone: corruption >= 0.3 ? 'negative' : 'neutral',
  })

  if (state.fiscal.paperMoneyInflation > 0) {
    lines.push({
      label: `宝钞通胀折损（通胀 ${state.fiscal.paperMoneyInflation}%）`,
      value: `-${(state.fiscal.paperMoneyInflation * 0.3).toFixed(1)}%`,
      tone: 'negative',
    })
  }

  lines.push({
    label: '现役军季饷 + 朝廷常费（22 万）',
    value: `-${fin.payroll.due + 22} 万`,
    tone: 'negative',
  })
  if (fin.payroll.repaid) {
    const recipients = fin.payroll.rows.filter(row => row.repaid).map(row => row.name).join('、')
    lines.push({ label: `清旧饷（${recipients}）`, value: `-${fin.payroll.repaid} 万`, tone: 'neutral' })
  }

  if (winterExtra > 0) {
    lines.push({ label: '冬季军士棉衣炭火补贴', value: `-${winterExtra} 万`, tone: 'negative' })
  }
  if (westernCost > 0) {
    lines.push({ label: '西洋火器局常设经费', value: `-${westernCost} 万`, tone: 'neutral' })
  }
  if (activeReformCost > 0) {
    lines.push({ label: '推行中变法季度经费', value: `-${activeReformCost} 万`, tone: 'neutral' })
  }
  if (clanStipendSaving > 0) {
    lines.push({ label: '裁减宗室禄米节流', value: `+${clanStipendSaving} 万`, tone: 'positive' })
  }
  if (fin.shortfall) {
    lines.push({ label: `太仓不足，实支 ${fin.paid} 万`, value: `缺 ${fin.shortfall} 万`, tone: 'negative' })
  }

  return {
    title: '太仓四柱 · 本季财政拆解',
    headline: `实入 +${fin.income} 万 / 应支 -${fin.expense} 万（净 ${fmtSigned(fin.net, ' 万')}）`,
    lines,
    tip:
      fin.shortfall
        ? '常费先支，现役军逐月轮发，久欠者优先。未发足的月份只记所欠差额。可先拨内帑救急。'
        : `本季应支已含自动补饷。付清当季军政费后留仓 ${PAYROLL_RESERVE} 万，余银按久欠优先，每军至多补一个月。`,
  }
}

/**
 * Exact corruption leakage breakdown matching actions.computeCorruptionRate().
 */
export function buildCorruptionBreakdown(state: GameState): TelemetryBreakdown {
  const rate = computeCorruptionRate(state)
  const activeOfficeIds = Object.keys(state.offices) as OfficeId[]
  let totalIntegrity = 0
  let count = 0
  for (const officeId of activeOfficeIds) {
    const mid = state.offices[officeId]
    if (mid && state.ministers[mid]) {
      totalIntegrity += state.ministers[mid].integrity
      count++
    }
  }
  const avgIntegrity = count > 0 ? totalIntegrity / count : 45
  const integrityOffset = -avgIntegrity * 0.0038
  const eunuchFactor = (state.factions.eunuch.influence - 40) * 0.0015
  const ironDeterrence = state.emperor.prestige >= 68 && state.chillingEffect >= 50
  const chillFactor = ironDeterrence ? -0.05 : state.chillingEffect * 0.0011

  return {
    title: '官场贪腐漏银率拆解',
    headline: `当前漏银 ${Math.round(rate * 100)}%（范围 6%–52%）`,
    lines: [
      { label: '晚明官场基准损耗', value: '42.0%', tone: 'neutral' },
      {
        label: `六部在任大臣平均廉洁（${Math.round(avgIntegrity)}）`,
        value: fmtSignedPct(integrityOffset),
        tone: avgIntegrity >= 60 ? 'positive' : 'negative',
      },
      {
        label: `厂卫阉党势力（${state.factions.eunuch.influence}）`,
        value: fmtSignedPct(eunuchFactor),
        tone: eunuchFactor <= 0 ? 'positive' : 'negative',
      },
      ironDeterrence
        ? {
            label: '铁腕震慑生效（威望≥68 且 寒心≥50）',
            value: '-5.0%',
            tone: 'positive',
          }
        : {
            label: `朝野寒心摆烂（${state.chillingEffect}）`,
            value: fmtSignedPct(chillFactor),
            tone: chillFactor > 0.04 ? 'negative' : 'neutral',
          },
    ],
    tip: '起用毕自严、孙传庭、徐光启、王承恩等高廉洁重臣，或剪除贪腐阉党，可直接压低每季漏银。',
  }
}

/**
 * Exact decree execution efficiency breakdown matching actions.computeExecutionEfficiency().
 */
export function buildEfficiencyBreakdown(state: GameState): TelemetryBreakdown {
  const eff = computeExecutionEfficiency(state)
  const gsId = state.offices.grand_secretary
  const gs = gsId ? state.ministers[gsId] : undefined
  const satisfactions = Object.values(state.factions).map((f) => ({
    name: f.shortName,
    val: f.satisfaction,
  }))
  const lowestFaction = satisfactions.reduce(
    (min, cur) => (cur.val < min.val ? cur : min),
    satisfactions[0] ?? { name: '朝堂', val: 50 },
  )
  const rivalPairs = getActiveRivalConflicts(state)

  const lines: BreakdownLine[] = [{ label: '朝堂政令基准通达率', value: '91.0%', tone: 'neutral' }]

  if (!gs || gs.status !== 'active') {
    lines.push({ label: '内阁首辅悬缺无人统摄', value: '-12.0%', tone: 'negative' })
  } else {
    const gsMod = (gs.loyalty - 60) * 0.0018 + (gs.ability - 60) * 0.0018
    lines.push({
      label: `首辅 ${gs.name}（能${gs.ability}/忠${gs.loyalty}）`,
      value: fmtSignedPct(gsMod),
      tone: gsMod >= 0 ? 'positive' : 'negative',
    })
  }

  if (lowestFaction.val < 40) {
    lines.push({
      label: `${lowestFaction.name}不满掣肘（满意 ${lowestFaction.val}）`,
      value: fmtSignedPct(-(40 - lowestFaction.val) * 0.0048),
      tone: 'negative',
    })
  } else if (lowestFaction.val >= 62) {
    lines.push({ label: '四派满意度均 ≥ 62（政通人和）', value: '+4.0%', tone: 'positive' })
  } else {
    lines.push({
      label: `最低派系满意：${lowestFaction.name}（${lowestFaction.val}）`,
      value: '0.0%',
      tone: 'neutral',
    })
  }

  if (state.chillingEffect > 35) {
    const mult = state.emperor.prestige >= 70 ? 0.0024 : 0.0032
    lines.push({
      label: `朝野寒心消极怠工（${state.chillingEffect}）`,
      value: fmtSignedPct(-(state.chillingEffect - 35) * mult),
      tone: 'negative',
    })
  } else if (state.chillingEffect <= 20) {
    lines.push({ label: '百官安心任事（寒心 ≤ 20）', value: '+4.0%', tone: 'positive' })
  }

  if (rivalPairs.length > 0) {
    const pen = -Math.min(0.24, rivalPairs.length * 0.06)
    const pairText = rivalPairs
      .slice(0, 2)
      .map((p) => `${p.a.name}⚔${p.b.name}`)
      .join('、')
    lines.push({
      label: `同朝政敌内耗（${pairText}）`,
      value: fmtSignedPct(pen),
      tone: 'negative',
    })
  }

  const allyPairs = getActiveAllySynergies(state)
  if (allyPairs.length > 0) {
    const bonus = Math.min(0.09, allyPairs.length * 0.03)
    const pairText = allyPairs
      .slice(0, 2)
      .map((p) => `${p.a.name}🤝${p.b.name}`)
      .join('、')
    lines.push({
      label: `同朝同党协同（${pairText}${allyPairs.length >= 2 ? '·慎防坐大' : ''}）`,
      value: fmtSignedPct(bonus),
      tone: 'positive',
    })
  }

  return {
    title: '政令通达率拆解',
    headline: `当前 ${Math.round(eff * 100)}%（低于 72% 将触发阳奉阴违折损）`,
    lines,
    tip:
      eff < 0.72
        ? '当前已跌破 72% 警戒线！催饷、赈灾与变法成效均会被地方官暗中打折，请速调开同朝政敌或安抚不满派系。'
        : '通达率健康，圣旨下达地方与变法推进均可全额或超额见效。',
  }
}

/**
 * Exact Grand Canal health breakdown matching warfare.computeGrainCanalHealth().
 */
export function buildCanalBreakdown(state: GameState): TelemetryBreakdown {
  const cur = state.grainCanalHealth ?? 70
  const target = computeGrainCanalHealth(state)
  const { jiangnan, nanjing, central, jingji } = state.regions

  const controlBase = Math.round(
    jiangnan.control * 0.42 +
      nanjing.control * 0.28 +
      central.control * 0.22 +
      jingji.control * 0.08,
  )
  const disasterDrag = Math.round(
    central.disaster * 0.14 + jiangnan.disaster * 0.12 + nanjing.disaster * 0.08,
  )
  const rebelCorridorDrag = Math.round(Math.max(0, (central.rebelPresence - 30) * 0.18))
  const fallenHenan = state.rebelCampaign?.nodesFallen.includes('henan') ? 5 : 0
  const maritimeRelief = state.fiscal.maritimeTradeOpen ? 7 : 0

  const lines: BreakdownLine[] = [
    {
      label: `沿线掌控加权（江南${jiangnan.control}/南京${nanjing.control}/中原${central.control}）`,
      value: `+${controlBase}`,
      tone: 'positive',
    },
    { label: '中原与江南灾荒淤塞拖累', value: `-${disasterDrag}`, tone: disasterDrag >= 12 ? 'negative' : 'neutral' },
  ]

  if (rebelCorridorDrag > 0) {
    lines.push({ label: '中原流寇劫掠漕道', value: `-${rebelCorridorDrag}`, tone: 'negative' })
  }
  if (fallenHenan > 0) {
    lines.push({ label: '河南失守截断运河北段', value: `-${fallenHenan}`, tone: 'negative' })
  }
  if (maritimeRelief > 0) {
    lines.push({ label: '东南海运海贸分流补给', value: `+${maritimeRelief}`, tone: 'positive' })
  }

  return {
    title: '大运河漕运命脉拆解',
    headline: `当前 ${cur}/100（结构稳态趋向 ${target}）`,
    lines,
    tip:
      cur < 25
        ? '【危急】漕运 < 25：秋赋折损 38%，京畿大饥，京营与关宁军进入「断粮」暴跌状态！请速疏浚或救中原。'
        : cur < 45
          ? '【告急】漕运 < 45：秋赋折损 22%，京畿灾情加剧且北方诸军补给「吃紧」。'
          : '漕运畅通（≥45）。维持江南/南京掌控、开通海贸或适时疏浚可保北疆粮道无虞。',
  }
}

/**
 * Dual-front military & rebel route breakdown matching warfare.resolveWarfareAndLogistics().
 */
export function buildWarfareBreakdown(state: GameState): TelemetryBreakdown {
  const { season } = turnToDate(state.turn)
  const liaodongPower = computeRegionGarrisonPower(state, 'liaodong')
  const centralPower = computeRegionGarrisonPower(state, 'central')
  const jingjiPower = computeRegionGarrisonPower(state, 'jingji')

  const liaodongCmd = state.offices.liaodong_commander
    ? state.ministers[state.offices.liaodong_commander]
    : undefined
  const rebelCmd = state.offices.rebel_commander
    ? state.ministers[state.offices.rebel_commander]
    : undefined

  const nodeLabel = state.rebelCampaign
    ? `${REBEL_NODE_LABELS[state.rebelCampaign.currentNode]} (${state.rebelCampaign.nodeProgress}%)`
    : '陕北'

  const rebelSoil = state.rebelSoil ?? computeRebelSoil(state)
  const rivals = state.rivals
  const chuangNote = rivals
    ? `${rivals.chuangLeader}（${CHUANG_STATUS_LABELS[rivals.chuangStatus]}）`
    : '闯营流窜'
  const qingNote = rivals
    ? `${rivals.qingLeader}（${QING_STATUS_LABELS[rivals.qingStatus]}）`
    : '皇太极压境'
  const daxiNote = rivals
    ? `${rivals.daxiLeader}（${DAXI_STATUS_LABELS[rivals.daxiStatus]}）`
    : '张献忠流击'

  const lines: BreakdownLine[] = [
    {
      label: `辽东实驻战力（督师：${liaodongCmd ? `${liaodongCmd.name}·能${liaodongCmd.ability}` : '悬缺'}）`,
      value: `${liaodongPower} 点`,
      tone: liaodongPower >= 52 ? 'positive' : 'negative',
    },
    {
      label: `中原实驻战力（督师：${rebelCmd ? `${rebelCmd.name}·能${rebelCmd.ability}` : '悬缺'}）`,
      value: `${centralPower} 点`,
      tone: centralPower >= 38 ? 'positive' : 'negative',
    },
    {
      label: '京畿卫戍实驻战力',
      value: `${jingjiPower} 点`,
      tone: jingjiPower >= 35 ? 'neutral' : 'negative',
    },
    {
      label: `北疆敌酋态势（${season === 'autumn' ? '秋高马肥+5' : '常态+2'} / 西学+${(state.westernTech * 0.035).toFixed(1)}）`,
      value: state.secretPeaceActive ? `${qingNote} · 秘和` : qingNote,
      tone: state.secretPeaceActive ? 'positive' : 'neutral',
    },
    {
      label: `中原闯营与造反土壤（灾荒/三饷/政令不通）`,
      value: `土壤 ${rebelSoil} · ${chuangNote}`,
      tone: rebelSoil >= 50 ? 'negative' : rebelSoil <= 28 ? 'positive' : 'neutral',
    },
    {
      label: `流寇主锋节点 / 大西军态势`,
      value: `${nodeLabel} · ${daxiNote}`,
      tone: state.rebelStrength >= 60 ? 'negative' : 'neutral',
    },
  ]

  return {
    title: '双线战局与天命枭雄态势拆解',
    headline: `后金 ${state.qingPressure} / 流寇 ${state.rebelStrength}（造反土壤 ${rebelSoil}）`,
    lines,
    tip: '军事胜仗仅挫贼锋「火苗」：若造反土壤 ≥ 40（灾荒、三饷或政令不通陕西），蛰伏商洛的闯王与谷城诈降的张献忠随时会死灰复燃！',
  }
}

/**
 * Emperor psyche, AP threshold, and health drain breakdown matching turnResolver.ts & MemorialDesk.tsx.
 */
export function buildEmperorBreakdown(state: GameState): TelemetryBreakdown {
  const { diligence, suspicion, stubbornness, prestige, health } = state.emperor
  const expectedAp = calculateActionPoints(diligence, health)

  const lines: BreakdownLine[] = [
    {
      label: `勤政 ${diligence} → 政令行动点`,
      value: `${expectedAp} 点/季`,
      tone: expectedAp >= 3 ? 'positive' : 'negative',
    },
    {
      label: `龙体健康 ${health}/100`,
      value:
        diligence >= 82
          ? '过劳 -4/季'
          : diligence <= 50
            ? '休养 +2/季'
            : '平稳',
      tone: health <= 35 || diligence >= 82 ? 'negative' : 'positive',
    },
    {
      label: `猜忌 ${suspicion}（≥62 现杀招 / ≥75 锁宽宥）`,
      value: suspicion >= 75 ? '已锁定宽容' : suspicion >= 62 ? '警戒' : '清明',
      tone: suspicion >= 62 ? 'negative' : 'positive',
    },
    {
      label: `刚愎 ${stubbornness}（越高百官奏折越掺水）`,
      value: stubbornness >= 60 ? '报喜不报忧' : '尚纳谏言',
      tone: stubbornness >= 60 ? 'negative' : 'neutral',
    },
    {
      label: `天子威望 ${prestige} / 朝野寒心 ${state.chillingEffect}`,
      value: state.chillingEffect >= 65 ? '臣忠每季-3' : '可控',
      tone: state.chillingEffect >= 65 ? 'negative' : 'neutral',
    },
  ]

  return {
    title: '圣躬心境与政令点公式',
    headline: `每季 ${expectedAp} 政令点 · 龙体 ${health} · 威望 ${prestige}`,
    lines,
    tip: '勤政 ≥ 82 可得 4 政令点但每季损耗 4 点龙体；龙体 ≤ 30 行动点减 1，归零则焦劳崩逝。',
  }
}

export interface ChoiceDirectionTag {
  key: string
  label: string
  symbol: '▲' | '▼' | '⇄'
  tone: 'good' | 'bad' | 'neutral'
}

/**
 * Translates structured memorial choice actions into vague directional tags ("模糊方向")
 * such as "太仓 ▼" / "民心 ▲" / "寒心 ▲" without revealing exact hidden numbers.
 */
export function summarizeChoiceDirectionTags(
  actions: readonly import('./types').WhitelistedAction[],
): ChoiceDirectionTag[] {
  const map = new Map<string, ChoiceDirectionTag>()
  const put = (
    key: string,
    label: string,
    symbol: ChoiceDirectionTag['symbol'],
    tone: ChoiceDirectionTag['tone'],
  ) => {
    if (!map.has(key)) {
      map.set(key, { key, label, symbol, tone })
    }
  }

  const factionLabels: Record<import('./types').FactionId, string> = {
    donglin: '东林',
    eunuch: '厂卫',
    nobles: '勋贵',
    pragmatists: '实干',
  }

  for (const a of actions) {
    switch (a.type) {
      case 'ALLOCATE_SILVER':
        put(
          a.treasury,
          a.treasury === 'taicang' ? '太仓' : '内帑',
          a.direction === 'collect' ? '▲' : '▼',
          a.direction === 'collect' ? 'good' : 'bad',
        )
        break
      case 'TRANSFER_NEITANG_TO_TAICANG':
        put('neitang', '内帑', '▼', 'bad')
        put('taicang', '太仓', '▲', 'good')
        break
      case 'ADJUST_SANXIANG':
        put('sanxiang', '三饷', a.delta > 0 ? '▲' : '▼', a.delta > 0 ? 'bad' : 'good')
        break
      case 'RELIEF_DISASTER':
        put('taicang', '太仓', '▼', 'bad')
        put('disaster', '灾情', '▼', 'good')
        put('peopleMorale', '民心', '▲', 'good')
        break
      case 'DELIVER_GUANNING_DONATION':
        put('army', '军心', '▲', 'good')
        break
      case 'SETTLE_STORY_FUNDS':
        if (a.purpose === 'kitchen') put('disaster', '灾情', '▼', 'good')
        else if (a.purpose === 'four_cities' || a.purpose === 'macau_guns') put('taicang', '太仓', '▼', 'bad')
        else put('taicang', '太仓', '▲', 'good')
        break
      case 'FUND_ARMY':
        put('taicang', '太仓', '▼', 'bad')
        put('army', '军心', '▲', 'good')
        break
      case 'DRILL_ARMY':
        put('taicang', '太仓', '▼', 'bad')
        put('army', '军力', '▲', 'good')
        break
      case 'FORTIFY_REGION':
        put('taicang', '太仓', '▼', 'bad')
        put('control', '城防', '▲', 'good')
        break
      case 'REDEPLOY_ARMY':
        put('redeploy', '调兵', '⇄', 'neutral')
        break
      case 'MILITARY_OPERATION':
        put(
          a.target === 'qing' ? 'qingPressure' : 'rebelStrength',
          a.target === 'qing' ? '清压' : '寇势',
          '▼',
          'good',
        )
        break
      case 'ADVANCE_REFORM':
        put(
          'reform',
          '变法',
          a.stance === 'suspend' ? '▼' : '▲',
          a.stance === 'suspend' ? 'neutral' : 'good',
        )
        if (a.stance === 'push') {
          put('resistance', '阻力', '▲', 'bad')
        }
        break
      case 'POLICY_TOGGLE':
        if (a.policy === 'secret_peace') {
          put('peace', '秘和', a.value ? '▲' : '▼', 'neutral')
        } else if (a.policy === 'southern_prep') {
          put('south', '南迁', a.value ? '▲' : '▼', 'neutral')
        } else if (a.policy === 'issue_paper_money') {
          put('taicang', '太仓', '▲', 'good')
          put('inflation', '通胀', '▲', 'bad')
        } else {
          put('reform', '新政', a.value ? '▲' : '▼', a.value ? 'good' : 'neutral')
        }
        break
      case 'FACTION_SHIFT':
        put(
          `fac_${a.faction}`,
          factionLabels[a.faction],
          a.sign > 0 ? '▲' : '▼',
          a.sign > 0 ? 'good' : 'bad',
        )
        break
      case 'DISCIPLINE_MINISTER':
        if (a.measure === 'execute' || a.measure === 'imprison' || a.measure === 'dismiss') {
          put('chillingEffect', '寒心', '▲', 'bad')
        } else if (a.measure === 'confiscate') {
          if (a.purpose === 'zhou_estate') put('taicang', '太仓', '▲', 'good')
          else put('neitang', '内帑', '▲', 'good')
          put('chillingEffect', '寒心', '▲', 'bad')
        } else if (a.measure === 'praise' || a.measure === 'pardon') {
          put('chillingEffect', '寒心', '▼', 'good')
        }
        break
      case 'LAUNCH_SECRET_AUDIT':
        put('suspicion', '猜忌', '▲', 'bad')
        break
      case 'ADJUST_GLOBAL': {
        const meta: Record<
          typeof a.stat,
          { label: string; goodWhenUp: boolean }
        > = {
          peopleMorale: { label: '民心', goodWhenUp: true },
          chillingEffect: { label: '寒心', goodWhenUp: false },
          qingPressure: { label: '清压', goodWhenUp: false },
          rebelStrength: { label: '寇势', goodWhenUp: false },
          westernTech: { label: '西学', goodWhenUp: true },
          southernPrep: { label: '南迁', goodWhenUp: true },
          peaceProgress: { label: '和议', goodWhenUp: true },
          grainCanalHealth: { label: '漕运', goodWhenUp: true },
        }
        const m = meta[a.stat]
        const isGood = (a.sign > 0) === m.goodWhenUp
        put(a.stat, m.label, a.sign > 0 ? '▲' : '▼', isGood ? 'good' : 'bad')
        break
      }
      case 'EMPEROR_TRAIT': {
        if (a.delta === 0) break
        const traitMeta: Record<
          typeof a.trait,
          { label: string; goodWhenUp: boolean }
        > = {
          diligence: { label: '勤政', goodWhenUp: true },
          suspicion: { label: '猜忌', goodWhenUp: false },
          stubbornness: { label: '刚愎', goodWhenUp: false },
          prestige: { label: '威望', goodWhenUp: true },
          health: { label: '龙体', goodWhenUp: true },
        }
        const m = traitMeta[a.trait]
        const isGood = (a.delta > 0) === m.goodWhenUp
        put(a.trait, m.label, a.delta > 0 ? '▲' : '▼', isGood ? 'good' : 'bad')
        break
      }
      case 'ADJUST_EXTERNAL_POWER': {
        const extLabels = {
          koreaPidao: '皮岛',
          zhengFleet: '海师',
          macauGuns: '红夷炮',
        } as const
        put(a.target, extLabels[a.target], a.delta >= 0 ? '▲' : '▼', a.delta >= 0 ? 'good' : 'bad')
        break
      }
      case 'ADJUST_ZHANG_THREAT':
        put('zhang', '大西', a.delta > 0 ? '▲' : '▼', a.delta > 0 ? 'bad' : 'good')
        break
      default:
        break
    }
  }

  return Array.from(map.values()).slice(0, 5)
}
