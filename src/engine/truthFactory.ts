import type {
  ArmyId,
  DistortionType,
  GameState,
  GroundTruthFact,
  Minister,
  RegionId,
} from './types'

export interface TruthGenerationSeed {
  sender: Minister
  category: 'fiscal' | 'military' | 'disaster' | 'factional' | 'diplomacy'
  urgency: 'normal' | 'urgent' | 'crisis'
  groundTruth: GroundTruthFact
}

/**
 * Deterministic Truth-First factory:
 * Inspects real GameState to pick a realistic sender, crisis category, and whether the official
 * lies (based on their integrity, Emperor's stubbornness, and court chillingEffect).
 */
export function buildGroundTruthSeed(state: GameState, salt = 0): TruthGenerationSeed {
  const hash = (state.turn * 31 + salt * 17 + Math.round(state.fiscal.taicang) + state.emperor.suspicion) % 100

  // Gather active office holders first, fallback to any active minister
  const incumbents = Object.values(state.offices)
    .map((id) => (id ? state.ministers[id] : null))
    .filter((m): m is Minister => Boolean(m && m.status === 'active'))

  const pool =
    incumbents.length > 0
      ? incumbents
      : Object.values(state.ministers).filter((m) => m.status === 'active' || m.status === 'idle')

  // Identify most pressing real-world crisis in GameState
  const worstDisasterRegion = (Object.values(state.regions) as Array<GameState['regions'][RegionId]>).sort(
    (a, b) => b.disaster - a.disaster,
  )[0]
  const worstArrearsArmy = (Object.values(state.armies) as Array<GameState['armies'][ArmyId]>).sort(
    (a, b) => b.arrearsMonths - a.arrearsMonths,
  )[0]

  let category: TruthGenerationSeed['category'] = 'fiscal'
  let urgency: TruthGenerationSeed['urgency'] = 'normal'

  if (worstArrearsArmy.arrearsMonths >= 5 && hash < 40) {
    category = 'military'
    urgency = worstArrearsArmy.arrearsMonths >= 8 ? 'crisis' : 'urgent'
  } else if (worstDisasterRegion.disaster >= 55 && hash < 65) {
    category = 'disaster'
    urgency = worstDisasterRegion.disaster >= 78 ? 'crisis' : 'urgent'
  } else if (state.fiscal.taicang <= 30 && hash < 80) {
    category = 'fiscal'
    urgency = 'urgent'
  } else if (hash >= 80) {
    category = 'factional'
    urgency = 'normal'
  } else {
    category = hash % 2 === 0 ? 'military' : 'fiscal'
  }

  // Pick a fitting sender
  const sender =
    pool.find((m) => {
      if (category === 'fiscal') return m.office === 'revenue' || m.office === 'grand_secretary'
      if (category === 'military') return m.office === 'war' || m.office === 'liaodong_commander' || m.office === 'rebel_commander'
      if (category === 'factional') return m.faction === 'donglin' || m.faction === 'eunuch'
      return true
    }) ?? pool[hash % pool.length]

  // Calculate dishonesty probability: low integrity + high emperor stubbornness + high chillingEffect => MORE LIES!
  const lieScore =
    (100 - sender.integrity) * 0.6 +
    state.emperor.stubbornness * 0.25 +
    state.chillingEffect * 0.25
  const willDistort = hash < Math.min(82, Math.max(18, Math.round(lieScore)))

  let distortion: DistortionType = 'honest'
  if (willDistort) {
    if (category === 'disaster') distortion = 'underreport_disaster'
    else if (category === 'military') distortion = hash % 2 === 0 ? 'inflate_victory' : 'embezzle_request'
    else if (category === 'fiscal') distortion = 'embezzle_request'
    else distortion = 'partisan_slander'
  }

  // Pick a rival minister if partisan slander
  const rival = pool.find((m) => m.id !== sender.id && m.faction !== sender.faction) ?? pool[0]

  let summary = ''
  let recommendedActionHint = ''
  let region: RegionId | undefined = worstDisasterRegion.id
  let army: ArmyId | undefined = worstArrearsArmy.id

  switch (distortion) {
    case 'honest':
      if (category === 'disaster') {
        summary = `${worstDisasterRegion.name}确有严重灾荒（灾情 ${worstDisasterRegion.disaster}），上奏人据实泣请赈济，无虚报。`
        recommendedActionHint = '拨款赈灾可有效压制灾情与流寇蔓延'
      } else if (category === 'military') {
        summary = `${worstArrearsArmy.name}实欠饷 ${worstArrearsArmy.arrearsMonths} 个月，军心浮动属实，亟需补饷安抚。`
        recommendedActionHint = '及时补饷或发内帑救急可防冬春兵变'
      } else {
        summary = `国库收支确然吃紧（太仓仅存 ${Math.round(state.fiscal.taicang)} 万两），所陈利弊大抵属实。`
        recommendedActionHint = '宜开源节流或斟酌税政改革'
      }
      break

    case 'underreport_disaster':
      summary = `${worstDisasterRegion.name}实已饿殍枕藉（真实灾情 ${worstDisasterRegion.disaster}），然地方官畏罪粉饰太平、将重灾轻报为“微旱无碍”，且私吞前番赈粮。`
      recommendedActionHint = '密查揭穿后严办瞒报官吏并直接放粮，可大振民心'
      break

    case 'inflate_victory':
      summary = `${worstArrearsArmy.name}所报“大捷斩首千余”多系杀良冒功、虚报战果；前线实则损兵折将，只为骗赏逃罪。`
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

  return {
    sender,
    category,
    urgency,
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
