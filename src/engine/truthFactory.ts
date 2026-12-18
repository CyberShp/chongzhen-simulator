import { getActiveRivalConflicts } from './actions'
import { REFORM_IDS } from './reforms'
import type {
  ArmyId,
  DistortionType,
  GameState,
  GroundTruthFact,
  Minister,
  ReformId,
  RegionId,
} from './types'


export interface TruthGenerationSeed {
  sender: Minister
  category: 'fiscal' | 'military' | 'disaster' | 'factional' | 'diplomacy' | 'reform'
  urgency: 'normal' | 'urgent' | 'crisis'
  groundTruth: GroundTruthFact
  reformId?: ReformId
  rivalPairIds?: [string, string]
  canalCrisis?: boolean
}

/**
 * Deterministic Truth-First factory:
 * Inspects real GameState — including high-resistance reforms, Grand Canal logistics crises,
 * active cabinet rival feuds, army supply/arrears, and 6-city rebel campaign — to pick a realistic
 * sender, crisis category, and whether the official lies.
 */
export function buildGroundTruthSeed(state: GameState, salt = 0): TruthGenerationSeed {
  const hash =
    (state.turn * 31 +
      salt * 17 +
      Math.round(state.fiscal.taicang) +
      state.emperor.suspicion +
      Math.round(state.grainCanalHealth ?? 70)) %
    100

  const incumbents = Object.values(state.offices)
    .map((id) => (id ? state.ministers[id] : null))
    .filter((m): m is Minister => Boolean(m && m.status === 'active' && m.availableFromTurn <= state.turn))
  // An unsigned docket keeps the turn playable even if every office is vacant.
  const pool: Minister[] = incumbents.length ? incumbents : [{
    id: 'court_registry', name: '通政司', faction: 'pragmatists', status: 'active',
    office: null, preferredOffices: [], availableFromTurn: 1, courtesyName: '',
    ability: 50, integrity: 100, loyalty: 50, personality: '', agenda: '', bio: '',
  }]

  // Inspect real-world V2.5 & classic pressures in GameState
  const worstDisasterRegion = (
    Object.values(state.regions) as Array<GameState['regions'][RegionId]>
  ).sort((a, b) => b.disaster - a.disaster)[0]

  const worstArrearsArmy = Object.values(state.armies).filter(a => a.strength > 0).sort((a, b) => {
    const supplyWeight = (s?: string) => (s === 'cut' ? 8 : s === 'strained' ? 4 : 0)
    return b.arrearsMonths + supplyWeight(b.supplyStatus) - (a.arrearsMonths + supplyWeight(a.supplyStatus))
  })[0]

  const tenseReforms = REFORM_IDS.map((id) => state.reforms?.[id])
    .filter((r): r is NonNullable<typeof r> =>
      Boolean(r && (r.status === 'stalled' || (r.status === 'pushing' && r.resistance >= 55))),
    )
    .sort((a, b) => b.resistance - a.resistance)
  const tenseReform = tenseReforms[0]

  const canalHealth = state.grainCanalHealth ?? 70
  const isCanalCrisis = canalHealth < 55
  const activeRivals = getActiveRivalConflicts(state).filter(({ a, b }) => incumbents.includes(a) && incumbents.includes(b))
  const efficiencyLow = (state.executionEfficiency ?? 0.85) < 0.72

  let category: TruthGenerationSeed['category'] = 'fiscal'
  let urgency: TruthGenerationSeed['urgency'] = 'normal'
  let focusMode: 'reform' | 'canal' | 'rivals' | 'standard' = 'standard'

  if (tenseReform && hash < 24) {
    category = 'reform'
    urgency = tenseReform.resistance >= 75 || tenseReform.status === 'stalled' ? 'crisis' : 'urgent'
    focusMode = 'reform'
  } else if (isCanalCrisis && hash >= 24 && hash < 44) {
    category = canalHealth < 40 ? 'disaster' : 'fiscal'
    urgency = canalHealth < 40 ? 'crisis' : 'urgent'
    focusMode = 'canal'
  } else if (activeRivals.length > 0 && hash >= 44 && hash < 60) {
    category = 'factional'
    urgency = efficiencyLow ? 'urgent' : 'normal'
    focusMode = 'rivals'
  } else if (
    worstArrearsArmy && (worstArrearsArmy.arrearsMonths >= 5 || worstArrearsArmy.supplyStatus === 'cut') &&
    hash < 76
  ) {
    category = 'military'
    urgency =
      worstArrearsArmy.arrearsMonths >= 8 || worstArrearsArmy.supplyStatus === 'cut'
        ? 'crisis'
        : 'urgent'
  } else if (worstDisasterRegion.disaster >= 55 && hash < 88) {
    category = 'disaster'
    urgency = worstDisasterRegion.disaster >= 78 ? 'crisis' : 'urgent'
  } else if (state.fiscal.taicang <= 30) {
    category = 'fiscal'
    urgency = 'urgent'
  } else {
    category = worstArrearsArmy && hash % 2 === 0 ? 'military' : 'fiscal'
  }

  // Pick a fitting sender & rival based on real political relationships
  const rivalPair = activeRivals.length > 0 ? activeRivals[hash % activeRivals.length] : undefined
  let sender: Minister
  let rival: Minister

  if (focusMode === 'rivals' && rivalPair) {
    sender = hash % 2 === 0 ? rivalPair.a : rivalPair.b
    rival = hash % 2 === 0 ? rivalPair.b : rivalPair.a
  } else if (focusMode === 'reform' && tenseReform) {
    sender =
      pool.find((m) => m.faction === tenseReform.opposingFaction) ??
      pool.find((m) => m.office === 'grand_secretary' || m.office === 'revenue') ??
      pool[hash % pool.length]
    rival =
      pool.find((m) => m.id !== sender.id && m.faction === 'pragmatists') ??
      pool.find((m) => m.id !== sender.id) ??
      sender
  } else {
    sender =
      pool.find((m) => {
        if (category === 'fiscal') return m.office === 'revenue' || m.office === 'grand_secretary'
        if (category === 'military') {
          return (
            m.office === 'war' ||
            m.office === 'liaodong_commander' ||
            m.office === 'rebel_commander'
          )
        }
        if (category === 'factional') return m.faction === 'donglin' || m.faction === 'eunuch'
        return true
      }) ?? pool[hash % pool.length]

    rival =
      pool.find((m) => m.id !== sender.id && sender.rivals?.includes(m.id)) ??
      pool.find((m) => m.id !== sender.id && m.faction !== sender.faction) ??
      pool.find((m) => m.id !== sender.id) ??
      sender
  }

  // Calculate dishonesty probability: low integrity + high stubbornness + high chillingEffect => MORE LIES!
  const lieScore =
    (100 - sender.integrity) * 0.6 +
    state.emperor.stubbornness * 0.25 +
    state.chillingEffect * 0.25 +
    (efficiencyLow ? 8 : 0)
  // Decouple the honesty roll from the low hash range used to select reforms.
  const willDistort = (hash * 37 + 11) % 100 < Math.min(84, Math.max(18, Math.round(lieScore)))

  let distortion: DistortionType = 'honest'
  if (willDistort && incumbents.length) {
    if (focusMode === 'rivals') distortion = 'partisan_slander'
    else if (focusMode === 'reform') {
      distortion = hash % 2 === 0 && rival.id !== sender.id ? 'partisan_slander' : 'embezzle_request'
    } else if (focusMode === 'canal') {
      distortion = category === 'disaster' ? 'underreport_disaster' : 'embezzle_request'
    } else if (category === 'disaster') distortion = 'underreport_disaster'
    else if (category === 'military') {
      distortion = hash % 2 === 0 ? 'inflate_victory' : 'embezzle_request'
    } else if (category === 'fiscal') distortion = 'embezzle_request'
    else distortion = 'partisan_slander'
  }

  let summary = ''
  let recommendedActionHint = ''
  const region: RegionId = focusMode === 'canal' ? 'jiangnan' : worstDisasterRegion.id
  const army = worstArrearsArmy?.id
  const subject = focusMode === 'canal' ? '大运河护漕'
    : focusMode === 'reform' ? `「${tenseReform?.name}」`
    : category === 'military' ? `${worstArrearsArmy.name}军需转运` : '户部转运'
  if (distortion === 'embezzle_request') {
    summary = `${sender.name}借${subject}虚报经费，请银55万两，其中22万两拟入私囊。`
    recommendedActionHint = '可核减经费，或密查后追究虚报之责'
  } else if (focusMode === 'reform' && tenseReform) {
    summary = `${subject}进度 ${tenseReform.progress}%，阻力 ${tenseReform.resistance}/100。`
    if (distortion === 'partisan_slander') summary += `${sender.name}借新法受阻构陷${rival.name}，所劾无据。`
    recommendedActionHint = distortion === 'partisan_slander' ? '核查弹劾依据' : '缓进可降低阻力，强推则可能加剧反弹'
  } else if (focusMode === 'canal') {
    summary = `大运河漕运仅余 ${Math.round(canalHealth)}/100。` + (distortion === 'honest' ? '' : '奏称通畅，实系瞒报。')
    recommendedActionHint = '加固江南沿河城防可兼顾护漕'
  } else if (focusMode === 'rivals') {
    summary = `${sender.name}与${rival.name}素有嫌隙，政令通达率 ${Math.round(state.executionEfficiency * 100)}%。`
    if (distortion === 'partisan_slander') summary += '此番弹劾并无实据。'
    recommendedActionHint = '慎断门户是非，勿轻信一面之词'
  } else if (category === 'disaster') {
    summary = `${worstDisasterRegion.name}灾情 ${worstDisasterRegion.disaster}/100。` + (distortion === 'honest' ? '' : '地方瞒灾并侵吞赈粮。')
    recommendedActionHint = '太仓拨银赈济可缓解灾情'
  } else if (category === 'military') {
    summary = describeArmy(state, army)
    if (distortion === 'inflate_victory') summary += '所报斩首两千三百余系杀良冒功。'
    recommendedActionHint = distortion === 'honest' ? '拨饷可提振士气' : '先核实军功，再议赏银'
  } else {
    summary = `具奏时太仓实存 ${state.fiscal.taicang} 万两。`
    recommendedActionHint = '可酌情劝捐或以内帑补贴太仓'
  }

  return {
    sender,
    category,
    urgency,
    reformId: focusMode === 'reform' ? tenseReform?.id : undefined,
    rivalPairIds: focusMode === 'rivals' && rivalPair ? [rivalPair.a.id, rivalPair.b.id] : undefined,
    canalCrisis: focusMode === 'canal' ? true : undefined,
    groundTruth: {
      distortion,
      summary,
      region: category === 'disaster' || focusMode === 'canal' ? region : undefined,
      army: category === 'military' ? army : undefined,
      involvedMinisterId: distortion === 'partisan_slander' ? rival.id : incumbents.length ? sender.id : undefined,
      severity: urgency === 'crisis' ? 'large' : urgency === 'urgent' ? 'medium' : 'small',
      recommendedActionHint,
    },
  }
}

export function describeArmy(state: GameState, id: ArmyId): string {
  const army = state.armies[id]
  if (!army.strength) return `${army.name}已无战力，待整编，停发季饷，旧欠 ${army.arrearsMonths} 月。`
  const location = army.inTransitTo
    ? `正向${state.regions[army.inTransitTo].name}行军`
    : `驻防${state.regions[army.region].name}`
  const supply = army.supplyStatus === 'cut' ? '补给断绝'
    : army.supplyStatus === 'strained' ? '补给吃紧' : army.supplyStatus === 'supplied' ? '补给正常' : '补给待核'
  const pay = army.arrearsMonths ? `欠饷 ${army.arrearsMonths} 月` : '饷银已清'
  return `${army.name}${location}，${supply}，${pay}，士气 ${army.morale}/100。`
}
