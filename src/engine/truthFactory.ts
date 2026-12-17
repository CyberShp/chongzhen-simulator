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
import { REBEL_NODE_LABELS } from './warfare'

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

  // Gather active office holders first, fallback to any active/idle minister
  const incumbents = Object.values(state.offices)
    .map((id) => (id ? state.ministers[id] : null))
    .filter((m): m is Minister => Boolean(m && m.status === 'active'))

  const pool =
    incumbents.length > 0
      ? incumbents
      : Object.values(state.ministers).filter((m) => m.status === 'active' || m.status === 'idle')

  // Inspect real-world V2.5 & classic pressures in GameState
  const worstDisasterRegion = (
    Object.values(state.regions) as Array<GameState['regions'][RegionId]>
  ).sort((a, b) => b.disaster - a.disaster)[0]

  const worstArrearsArmy = (
    Object.values(state.armies) as Array<GameState['armies'][ArmyId]>
  ).sort((a, b) => {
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
  const activeRivals = getActiveRivalConflicts(state)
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
  } else if ((activeRivals.length > 0 || efficiencyLow) && hash >= 44 && hash < 60) {
    category = 'factional'
    urgency = efficiencyLow ? 'urgent' : 'normal'
    focusMode = 'rivals'
  } else if (
    (worstArrearsArmy.arrearsMonths >= 5 || worstArrearsArmy.supplyStatus === 'cut') &&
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
    category = hash % 2 === 0 ? 'military' : 'fiscal'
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
      Object.values(state.ministers).find(
        (m) => m.id !== sender.id && (m.status === 'active' || m.status === 'idle'),
      ) ??
      sender
  }

  // Calculate dishonesty probability: low integrity + high stubbornness + high chillingEffect => MORE LIES!
  const lieScore =
    (100 - sender.integrity) * 0.6 +
    state.emperor.stubbornness * 0.25 +
    state.chillingEffect * 0.25 +
    (efficiencyLow ? 8 : 0)
  const willDistort = hash < Math.min(84, Math.max(18, Math.round(lieScore)))

  let distortion: DistortionType = 'honest'
  if (willDistort) {
    if (focusMode === 'rivals') distortion = 'partisan_slander'
    else if (focusMode === 'reform') {
      distortion = hash % 2 === 0 ? 'partisan_slander' : 'embezzle_request'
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
  const region: RegionId =
    focusMode === 'canal'
      ? state.regions.jiangnan.control < state.regions.central.control
        ? 'jiangnan'
        : 'central'
      : worstDisasterRegion.id
  const army: ArmyId = worstArrearsArmy.id
  const rebelNodeLabel = state.rebelCampaign
    ? REBEL_NODE_LABELS[state.rebelCampaign.currentNode]
    : '陕豫中原'

  if (focusMode === 'reform' && tenseReform) {
    const opFactionName = state.factions[tenseReform.opposingFaction].shortName
    if (distortion === 'honest') {
      summary = `「${tenseReform.name}」变法进度 ${tenseReform.progress}%，阻力已攀升至 ${tenseReform.resistance}/100（${tenseReform.status === 'stalled' ? '业已停滞' : '濒临反扑'}）。${sender.name}实言相告：${opFactionName}正暗中串联阻挠，非妥协疏通即须铁腕破局。`
      recommendedActionHint = '阻力高危时宜先妥协降阻或分批推进，避免引发罢市哭庙致变法停摆'
    } else if (distortion === 'partisan_slander') {
      summary = `${sender.name}以「${tenseReform.name}」民怨沸腾为由狠劾主推实干官员${rival.name}，实则系${opFactionName}蓄意造势瘫痪变法（当前阻力 ${tenseReform.resistance}），借党争保本派既得利益。`
      recommendedActionHint = '密查揭穿其借端阻挠变法之图谋，力挺新法可稳住推进节奏'
    } else {
      summary = `${sender.name}假借推行「${tenseReform.name}」为名索要巨额疏通经费，实则阳奉阴违、打算一面克扣银两一面暗中拖延新法进度。`
      recommendedActionHint = '核减虚报经费或密查抄没蠹官，方免新法沦为官吏分肥借口'
    }
  } else if (focusMode === 'canal') {
    if (distortion === 'honest') {
      summary = `江南大运河漕运命脉已跌至 ${Math.round(canalHealth)}/100！河道淤塞兼之沿线流寇灾荒扰攘，若再不疏浚护漕，京畿必闹饥荒、北疆诸军势将断粮！`
      recommendedActionHint = '急拨治河护漕经费并安抚江南中原，方能保住京师粮道与秋赋'
    } else if (distortion === 'underreport_disaster') {
      summary = `大运河多段实已断航淤塞（漕运命脉仅余 ${Math.round(canalHealth)}/100），沿河漕船遭劫、京师米价暗涨，然地方漕运官吏畏罪谎报“河道通畅”，且私吞修堤银两。`
      recommendedActionHint = '密查揭穿漕运谎报、严办蠹吏并急行护漕，可立止京畿粮荒'
    } else {
      summary = `${sender.name}以抢修大运河漕运（现仅 ${Math.round(canalHealth)}/100）为名狮子大开口虚报治河专款，其中近半拟作河道衙门与门生分肥。`
      recommendedActionHint = '密查核价挤干水分并派清官督办护漕，既省太仓又救漕运'
    }
  } else if (focusMode === 'rivals' && rivalPair) {
    const effPct = Math.round((state.executionEfficiency ?? 0.85) * 100)
    if (distortion === 'partisan_slander') {
      summary = `${sender.name}与${rival.name}同列要津却素为死敌，互相扯皮推诿已致朝堂政令通达率跌至 ${effPct}%！此番弹劾实乃趁机倾轧政敌、借刀杀人。`
      recommendedActionHint = '密查斥责门户倾轧，或调整内阁人事避开政敌同朝内耗，可立升政令通达率'
    } else {
      summary = `因朝堂政敌内耗与寒心积重，当前政令通达率仅余 ${effPct}%，内外有司阳奉阴违；${sender.name}趁机据实陈情（亦暗夹排挤${rival.name}之心）。`
      recommendedActionHint = '化解政敌同朝僵局、安抚低落派系，方能恢复政令畅通'
    }
  } else {
    switch (distortion) {
      case 'honest':
        if (category === 'disaster') {
          summary = `${worstDisasterRegion.name}确有严重灾荒（灾情 ${worstDisasterRegion.disaster}），上奏人据实泣请赈济，无虚报。`
          recommendedActionHint = '拨款赈灾可有效压制灾情与流寇蔓延'
        } else if (category === 'military') {
          const supplyNote =
            worstArrearsArmy.supplyStatus === 'cut'
              ? '且漕粮断绝陷入断粮险境'
              : worstArrearsArmy.supplyStatus === 'strained'
                ? '且前线补给吃紧'
                : ''
          summary = `${worstArrearsArmy.name}实欠饷 ${worstArrearsArmy.arrearsMonths} 个月${supplyNote}，加之流寇锋芒已逼至${rebelNodeLabel}，军心浮动属实，亟需补饷安抚。`
          recommendedActionHint = '及时补饷、保漕运或跨区调兵驰援可防冬春兵变'
        } else {
          summary = `国库收支确然吃紧（太仓仅存 ${Math.round(state.fiscal.taicang)} 万两），所陈利弊大抵属实。`
          recommendedActionHint = '宜开源节流或稳步推进财税变法'
        }
        break

      case 'underreport_disaster':
        summary = `${worstDisasterRegion.name}实已饿殍枕藉（真实灾情 ${worstDisasterRegion.disaster}），然地方官畏罪粉饰太平、将重灾轻报为“微旱无碍”，且私吞前番赈粮。`
        recommendedActionHint = '密查揭穿后严办瞒报官吏并直接放粮，可大振民心'
        break

      case 'inflate_victory':
        summary = `${worstArrearsArmy.name}所报“大捷斩首千余”多系杀良冒功、虚报战果；前线流寇实已进逼${rebelNodeLabel}，官军损兵折将，只为骗赏逃罪。`
        recommendedActionHint = '若轻信封赏将助长军纪败坏；密查严核方能整饬军风'
        break

      case 'embezzle_request':
        summary = `${sender.name}以紧急军饷/河工为名请拨巨款，实则其中四成拟作各部“冰敬炭敬”与中饱私囊，真实缺口远小于奏报。`
        recommendedActionHint = '减半核拨并令厂卫暗查，或直接抄没贪墨银两充实内帑'
        break

      case 'partisan_slander':
        summary = `${sender.name}表面痛陈${rival.name}失职误国，实乃党同伐异、借机倾轧政敌；${rival.name}虽有小疵，然尚属办事实干之臣。`
        recommendedActionHint = '若听信谗言下狱忠臣，将致朝野寒心暴涨；密查后驳回弹劾反可稳住朝局'
        break
    }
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
      region,
      army,
      involvedMinisterId: distortion === 'partisan_slander' ? rival.id : sender.id,
      severity: urgency === 'crisis' ? 'large' : urgency === 'urgent' ? 'medium' : 'small',
      recommendedActionHint,
    },
  }
}
