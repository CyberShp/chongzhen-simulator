import { appendCourtMemory, cloneGameState } from './actions'
import { clamp, formatImperialDate } from './dateUtils'
import { capitalCollapse } from './endings'
import { canServe } from './personnel'
import type {
  ActiveBattle,
  BattleId,
  BattleOutcome,
  BattleTactic,
  GameState,
  Minister,
  RegionId,
} from './types'
import {
  applyCombatLosses,
  computeRegionGarrisonPower,
  getStationedArmies,
  pushBackRebelCampaign,
  REBEL_NODE_LABELS,
  REGION_LABELS,
} from './warfare'

export interface BattlePowerBreakdownItem {
  label: string
  value: number
  tone: 'positive' | 'negative' | 'neutral'
}

export interface BattlePowerPreview {
  mingPower: number
  enemyPower: number
  margin: number
  expectedTier: BattleOutcome['victoryTier']
  expectedLabel: string
  items: BattlePowerBreakdownItem[]
  warnings: string[]
  siegeImpact?: string
}

export interface BattleTemplate {
  id: BattleId
  title: string
  subtitle: string
  theater: RegionId
  enemyType: 'qing' | 'rebels'
  enemyName: string
  baseEnemyStrength: number
  briefing: string
  stakes: string
  preferredCommanders: string[]
  triggerCondition: (state: GameState) => boolean
}

export const BATTLE_TEMPLATES: readonly BattleTemplate[] = [
  {
    id: 'ningjin_defense',
    title: '宁锦防线大保卫战',
    subtitle: '凭坚城用大炮 · 辽东守军迎击八旗铁骑',
    theater: 'liaodong',
    enemyType: 'qing',
    enemyName: '后金八旗主力',
    baseEnemyStrength: 68,
    briefing:
      '关外女真铁骑大举南下直扑宁远、锦州坚城！城头红夷大炮蓄势待发，然边饷吃紧，此战将决定山海关外十年安危。',
    stakes: '胜则重挫后金锋芒（清压大降、辽东掌控回升）；败则守军损兵折将、建奴叩关！',
    preferredCommanders: ['yuan_chonghuan', 'sun_chengzong', 'zu_dashou', 'wu_sangui'],
    triggerCondition: (s) => s.turn >= 5 && s.qingPressure >= 60,
  },
  {
    id: 'songjin_clash',
    title: '松锦关外大决战',
    subtitle: '倾国精锐出关会战 · 决定大明与大清国运',
    theater: 'liaodong',
    enemyType: 'qing',
    enemyName: '皇太极亲统大清八旗',
    baseEnemyStrength: 86,
    briefing:
      '皇太极亲率满蒙汉八旗精锐合围锦州、松山！九边主力云集辽西走廊，粮道脆弱，此战堪称大明关外生死赌局。',
    stakes: '大捷可一战扭转辽东僵局（清压暴跌 22）；大败则辽东主力元气大伤、北疆危如累卵！',
    preferredCommanders: ['hong_chengchou', 'wu_sangui', 'lu_xiangsheng', 'sun_chengzong', 'zu_dashou'],
    triggerCondition: (s) => s.turn >= 26 && s.qingPressure >= 68,
  },
  {
    id: 'tongguan_ambush',
    title: '潼关南原伏击会战',
    subtitle: '官军决胜关中门户 · 剿灭闯贼精锐',
    theater: 'central',
    enemyType: 'rebels',
    enemyName: '李自成闯营精锐',
    baseEnemyStrength: 66,
    briefing:
      '李自成、罗汝才合股流窜陕豫交界，中原驻军扼守潼关险隘！若能以逸待劳一战围歼，可将流寇打回陕北山沟。',
    stakes: '胜则流寇元气大伤、防线后退；败则中原州县糜烂、贼锋直扑洛阳！',
    preferredCommanders: ['sun_chuanting', 'lu_xiangsheng', 'hong_chengchou', 'yang_sichang'],
    triggerCondition: (s) => s.turn >= 12 && s.rebelStrength >= 52,
  },
  {
    id: 'luoyang_relief',
    title: '洛阳福藩急援会战',
    subtitle: '抢救洛阳百万积银 · 决战豫西中州',
    theater: 'central',
    enemyType: 'rebels',
    enemyName: '闯王数十万饥民大军',
    baseEnemyStrength: 78,
    briefing:
      '李自成携河南大旱饥民围困洛阳！福王朱常洵府中囤积百万银粮，一旦城破散饷，中原流寇将滚雪球般彻底失控！',
    stakes: '胜则保住洛阳并收复防线、威望大振；败则福藩遭劫、流寇势头暴涨！',
    preferredCommanders: ['sun_chuanting', 'lu_xiangsheng', 'yang_sichang', 'hong_chengchou'],
    triggerCondition: (s) =>
      !s.rebelCampaign.nodesFallen.includes('luoyang') &&
      (s.rebelCampaign.currentNode === 'luoyang' || (s.turn >= 28 && s.rebelStrength >= 66)),
  },
  {
    id: 'beijing_siege',
    title: '京师广宁门背城死战',
    subtitle: '天子守国门 · 紫禁城下最后一战',
    theater: 'jingji',
    enemyType: 'rebels',
    enemyName: '大顺百万攻城大军',
    baseEnemyStrength: 90,
    briefing:
      '烽火已照亮广宁门与德胜门城楼！大顺军列阵京城之下，京畿守军与城头红夷炮已无退路，唯有一战定乾坤！',
    stakes: '败退将损失 10 点京畿掌控。掌控降至 12 即失守，攻城达 95% 时掌控须高于 35。',
    preferredCommanders: ['wu_sangui', 'sun_chuanting', 'li_guozhen', 'lu_xiangsheng', 'yuan_chonghuan'],
    triggerCondition: (s) =>
      s.rebelCampaign.currentNode === 'beijing_gate' || s.regions.jingji.control <= 42,
  },
] as const

export const TACTIC_METADATA: Record<
  BattleTactic,
  { label: string; subtitle: string; bonusDesc: string; riskDesc: string }
> = {
  fortify: {
    label: '坚壁清野 · 凭炮稳守',
    subtitle: '依城郭红夷炮消耗敌锋，极少伤亡',
    bonusDesc: '西学火器加成翻倍，己方军力损耗极低，绝不轻易崩盘',
    riskDesc: '难以一举全歼敌军，多为稳胜或僵持',
  },
  encircle: {
    label: '步步为营 · 合围断粮',
    subtitle: '借大运河/外援后勤稳步绞杀',
    bonusDesc: '主帅能力与补给充足时胜率最稳，兼顾收复失地',
    riskDesc: '若漕运断绝或监军掣肘，推进速度受阻',
  },
  blitz: {
    label: '孤注一掷 · 铁骑突击',
    subtitle: '亲兵精锐直捣中军，成败在此一举',
    bonusDesc: '高风险高回报：大捷可彻底重创敌军并暴涨天子威望',
    riskDesc: '若我军欠饷士气低或遇监军掣肘，极易大败损兵',
  },
}

const EXPECTED_TIER_LABELS: Record<BattleOutcome['victoryTier'], string> = {
  decisive_victory: '大捷预期',
  marginal_victory: '苦战可胜',
  stalemate: '鏖战相持',
  defeat: '败绩高危',
}

interface BattleCombatCalculation {
  commander: Minister | undefined
  commanderName: string
  directGarrison: number
  cmdBonus: number
  firearmsBonus: number
  koreaBonus: number
  canalSupplyMod: number
  eunuchFriction: number
  tacticMod: number
  blitzRisk: number
  historicalMod: number
  historicalModLabel: string | null
  enemyMod: number
  mingPower: number
  enemyPower: number
  margin: number
  victoryTier: BattleOutcome['victoryTier']
}

function computeBattleCombatPower(
  state: GameState,
  battle: ActiveBattle,
  options: {
    commanderId: string | null
    tactic: BattleTactic
    eunuchSupervised: boolean
  },
): BattleCombatCalculation {
  const candidate = options.commanderId && battle.candidateCommanderIds.includes(options.commanderId)
    ? state.ministers[options.commanderId]
    : undefined
  const commander = canServe(candidate, state.turn) ? candidate : undefined
  const commanderName = commander ? commander.name : '御前临时督阵诸将'

  // 1. Compute Ming combat power in theater
  const directGarrison = computeRegionGarrisonPower(state, battle.theater)
  const cmdAbility = commander ? commander.ability : 55
  const cmdLoyalty = commander ? commander.loyalty : 60
  const cmdBonus = Math.round((cmdAbility - 50) * 0.45 + (cmdLoyalty - 50) * 0.15)

  // Western firearms & Macau guns boost (amplified 1.65x under fortify!)
  const macauFactor = (state.externalPowers?.macauGuns ?? 20) * 0.12
  const firearmsBase = state.westernTech * 0.22 + macauFactor
  const firearmsBonus = Math.round(
    options.tactic === 'fortify' ? firearmsBase * 1.65 : firearmsBase,
  )

  // External geopolitical support
  const koreaBonus =
    battle.enemyType === 'qing' ? Math.round((state.externalPowers?.koreaPidao ?? 30) * 0.12) : 0
  const canalSupplyMod =
    (state.grainCanalHealth ?? 70) < 35 ? -10 : (state.grainCanalHealth ?? 70) < 50 ? -4 : 4

  // Eunuch supervisor trade-off: prevents betrayal & trims suspicion, but causes -11 command friction!
  const eunuchFriction = options.eunuchSupervised ? -11 : 0

  // Tactic deterministic modifier + slight campaign swing
  const tacticMod =
    options.tactic === 'fortify' ? 5 : options.tactic === 'encircle' ? 7 : 12
  const blitzRisk =
    options.tactic === 'blitz' && (options.eunuchSupervised || canalSupplyMod < 0) ? -14 : 0

  // V5.0 Historical causal flags impact battlefield parity
  let historicalMod = 0
  const histTags: string[] = []
  if (state.flags.tiangong_foundry_built) {
    historicalMod += 5
    histTags.push('天工炮局+5')
  }
  if (battle.enemyType === 'rebels' && state.flags.sun_chuanting_saved && commander?.id === 'sun_chuanting') {
    historicalMod += 5
    histTags.push('孙督师蓄锐+5')
  }
  let enemyMod = 0
  if (battle.enemyType === 'qing') {
    if (state.flags.wuqiao_cannons_saved) {
      enemyMod -= 5
      histTags.push('敌缺红夷炮')
    } else if (state.flags.qing_got_red_cannons) {
      enemyMod += 6
      histTags.push('敌携乌真重炮')
    }
  }
  const historicalModLabel = histTags.length > 0 ? histTags.join(' · ') : null

  const mingPower = directGarrison === 0 ? 0 : clamp(
    Math.round(
      directGarrison +
        cmdBonus +
        firearmsBonus +
        koreaBonus +
        canalSupplyMod +
        eunuchFriction +
        tacticMod +
        blitzRisk +
        historicalMod,
    ),
    18,
    160,
  )
  const enemyPower = clamp(battle.enemyStrength + enemyMod, 40, 125)
  const margin = mingPower - enemyPower

  let victoryTier: BattleOutcome['victoryTier']
  if (margin >= 16) {
    victoryTier = 'decisive_victory'
  } else if (margin >= 2) {
    victoryTier = 'marginal_victory'
  } else if (margin >= -12) {
    victoryTier = 'stalemate'
  } else {
    victoryTier = 'defeat'
  }

  return {
    commander,
    commanderName,
    directGarrison,
    cmdBonus,
    firearmsBonus,
    koreaBonus,
    canalSupplyMod,
    eunuchFriction,
    tacticMod,
    blitzRisk,
    historicalMod,
    historicalModLabel,
    enemyMod,
    mingPower,
    enemyPower,
    margin,
    victoryTier,
  }
}

/**
 * Pure pre-battle tactical sandbox preview whose numbers match resolveDecisiveBattle 100%.
 */
export function previewDecisiveBattle(
  state: GameState,
  battle: ActiveBattle,
  options: { commanderId: string | null; tactic: BattleTactic; eunuchSupervised: boolean },
): BattlePowerPreview {
  const calc = computeBattleCombatPower(state, battle, options)

  const stationedInTheater = getStationedArmies(state, battle.theater).filter((army) => army.strength > 0)
  const items: BattlePowerBreakdownItem[] = [
    {
      label: `本区驻军战力（${stationedInTheater.map((army) => army.shortName).join('、') || '无'}）`,
      value: calc.directGarrison,
      tone: calc.directGarrison > 0 ? 'positive' : 'negative',
    },
  ]

  items.push({
    label: `主将统御（${calc.commanderName}）`,
    value: calc.cmdBonus,
    tone: calc.cmdBonus > 0 ? 'positive' : calc.cmdBonus < 0 ? 'negative' : 'neutral',
  })

  items.push({
    label: options.tactic === 'fortify' ? '红夷火器与澳门炮（×1.65）' : '红夷火器与澳门炮',
    value: calc.firearmsBonus,
    tone: calc.firearmsBonus > 0 ? 'positive' : 'neutral',
  })

  if (battle.enemyType === 'qing') {
    items.push({
      label: '皮岛朝鲜牵制',
      value: calc.koreaBonus,
      tone: calc.koreaBonus > 0 ? 'positive' : 'neutral',
    })
  }

  items.push({
    label: '大运河补给修正',
    value: calc.canalSupplyMod,
    tone: calc.canalSupplyMod > 0 ? 'positive' : calc.canalSupplyMod < 0 ? 'negative' : 'neutral',
  })

  if (options.eunuchSupervised) {
    items.push({
      label: '太监监军掣肘',
      value: calc.eunuchFriction,
      tone: 'negative',
    })
  }

  const tacticLabel = TACTIC_METADATA[options.tactic].label
  items.push({
    label: `战法修正（${tacticLabel}）`,
    value: calc.tacticMod,
    tone: calc.tacticMod > 0 ? 'positive' : calc.tacticMod < 0 ? 'negative' : 'neutral',
  })

  if (calc.historicalMod !== 0 && calc.historicalModLabel) {
    items.push({
      label: `史实因果修正（${calc.historicalModLabel}）`,
      value: calc.historicalMod,
      tone: calc.historicalMod > 0 ? 'positive' : 'negative',
    })
  }

  if (calc.blitzRisk < 0) {
    items.push({
      label: '孤注突击补给/监军风险',
      value: calc.blitzRisk,
      tone: 'negative',
    })
  }

  const warnings: string[] = []
  const canalHealth = state.grainCanalHealth ?? 70

  if (calc.directGarrison === 0) {
    warnings.push(
      `${REGION_LABELS[battle.theater]}当前无主力兵团驻防（或正在调防途中），暂不能发起决战。`,
    )
  } else if (calc.directGarrison < 25) {
    warnings.push(
      `${REGION_LABELS[battle.theater]}驻军薄弱（有效战力仅 ${calc.directGarrison}），宜先整训募兵或调兵增援。`,
    )
  }

  if (canalHealth < 35) {
    warnings.push(`大运河漕运濒临断绝（${canalHealth}/100），前线断粮致使战力重挫（-10）！`)
  } else if (canalHealth < 50) {
    warnings.push(`大运河漕运吃紧（${canalHealth}/100），补给受阻（战力 -4）。`)
  } else if (stationedInTheater.some((a) => a.supplyStatus === 'cut')) {
    warnings.push('本区驻军补给断绝，单军有效战力折损 35%！')
  }

  if (stationedInTheater.some((a) => a.arrearsMonths >= 8)) {
    warnings.push('本区驻军欠饷已逾 8 月，军心浮动折损驻防战力，宜先补发军饷。')
  }

  if (calc.blitzRisk < 0) {
    if (options.eunuchSupervised && calc.canalSupplyMod < 0) {
      warnings.push('孤注突击同时遭遇太监监军掣肘与漕运补给不足，极易折兵崩盘（额外 -14）！')
    } else if (options.eunuchSupervised) {
      warnings.push('太监监军下强行孤注突击将触发掣肘惩罚（额外 -14），建议撤去监军或改用稳守！')
    } else {
      warnings.push('漕运补给不足下强行孤注突击将触发断粮溃散惩罚（额外 -14），建议改用稳守或合围！')
    }
  }

  if (!calc.commander) {
    warnings.push('未钦点挂帅名将，临时督阵难以发挥精锐战力。')
  }

  const siegeImpact = battle.id === 'beijing_siege' && calc.directGarrison > 0
    ? describeSiege(state, resolveDecisiveBattle(state, battle, options).state)
    : undefined
  return {
    siegeImpact,
    mingPower: calc.mingPower,
    enemyPower: calc.enemyPower,
    margin: calc.margin,
    expectedTier: calc.victoryTier,
    expectedLabel: EXPECTED_TIER_LABELS[calc.victoryTier],
    items,
    warnings,
  }
}

export function describeSiege(before: GameState, after: GameState) {
  const cause = capitalCollapse(after)
  const change = `京畿掌控 ${before.regions.jingji.control} → ${after.regions.jingji.control}`
  if (cause?.cause === 'jingji_fell') return change + '，掌控已降至 12 或以下，京师失守。'
  return cause ? change + '。' + cause.reason + '。' : change + '，京师仍在手中。'
}

function collectCandidateCommanders(state: GameState, tpl: BattleTemplate): string[] {
  const candidates: string[] = []
  const pushIfAlive = (id: string | null | undefined) => {
    if (!id || candidates.includes(id)) return
    const m = state.ministers[id]
    if (canServe(m, state.turn)) {
      candidates.push(id)
    }
  }

  // Sitting theater commander first
  if (tpl.enemyType === 'qing') {
    pushIfAlive(state.offices.liaodong_commander)
  } else {
    pushIfAlive(state.offices.rebel_commander)
  }
  pushIfAlive(state.offices.war)

  for (const pid of tpl.preferredCommanders) {
    pushIfAlive(pid)
  }

  // Fallback to any living pragmatist/noble with highest ability
  if (candidates.length < 2) {
    const others = Object.values(state.ministers)
      .filter(
        (m) =>
          canServe(m, state.turn) && !candidates.includes(m.id),
      )
      .sort((a, b) => b.ability - a.ability)
    for (const m of others.slice(0, 3)) {
      candidates.push(m.id)
    }
  }

  return candidates.slice(0, 4)
}

// Weak control can trigger the capital battle before the main rebel column arrives.
function battleAtCurrentFront(state: GameState, tpl: BattleTemplate): BattleTemplate {
  const node = state.rebelCampaign.currentNode
  if (tpl.id !== 'beijing_siege' || node === 'beijing_gate') return tpl
  return {
    ...tpl,
    title: '京畿近郊守备战',
    subtitle: '畿辅不靖 · 护卫京师粮道',
    enemyName: '畿辅游寇',
    briefing: `流寇主锋尚在${REBEL_NODE_LABELS[node]}。京畿掌控仅余 ${state.regions.jingji.control}，近郊游寇趁虚袭扰粮道，守军请命出击。`,
    stakes: '败退将损失 10 点京畿掌控。掌控降至 12 即失守。',
  }
}

export function buildActiveBattle(state: GameState, battleId: BattleId): ActiveBattle | null {
  const template = BATTLE_TEMPLATES.find((b) => b.id === battleId)
  if (!template) return null
  const tpl = battleAtCurrentFront(state, template)

  const candidates = collectCandidateCommanders(state, tpl)
  const pressureScale =
    tpl.enemyType === 'qing'
      ? Math.round((state.qingPressure - 50) * 0.35)
      : Math.round((state.rebelStrength - 50) * 0.35)
  const diffScale = state.difficulty === 'hell' ? 8 : 0
  const enemyStrength = clamp(tpl.baseEnemyStrength + pressureScale + diffScale, 45, 115)

  return {
    id: tpl.id,
    title: tpl.title,
    subtitle: tpl.subtitle,
    theater: tpl.theater,
    enemyType: tpl.enemyType,
    enemyName: tpl.enemyName,
    enemyStrength,
    briefing: tpl.briefing,
    stakes: tpl.stakes,
    candidateCommanderIds: candidates,
    defaultCommanderId: candidates[0] ?? null,
    canAssignEunuchSupervisor: true,
    resolved: false,
  }
}

// Keep empty theaters visible in the military window so the player can reinforce them.
export function getEligibleBattleTemplates(state: GameState, preferredRegion?: RegionId): BattleTemplate[] {
  if (state.ending || state.activeBattle) return []
  const resolved = new Set(state.resolvedBattleIds ?? [])
  const eligible = BATTLE_TEMPLATES.filter((tpl) => !resolved.has(tpl.id) && tpl.triggerCondition(state))
  const defendCapital = state.rebelCampaign.currentNode === 'beijing_gate' &&
    computeRegionGarrisonPower(state, 'jingji') > 0
  const priority = (tpl: BattleTemplate) => {
    if (tpl.id === 'beijing_siege' && defendCapital) return 2
    return tpl.theater === preferredRegion ? 1 : 0
  }
  return eligible.sort((a, b) => priority(b) - priority(a)).map(tpl => battleAtCurrentFront(state, tpl))
}

export function checkEligibleDecisiveBattle(state: GameState): ActiveBattle | null {
  const battle = getEligibleBattleTemplates(state).find((tpl) => computeRegionGarrisonPower(state, tpl.theater) > 0)
  return battle ? buildActiveBattle(state, battle.id) : null
}

/**
 * Resolves a 3-step decisive battle with transparent Ming military math:
 * Theater garrison + Commander ability/loyalty + Western firearms + Canal/External support
 * vs Enemy force + Tactic variance + Eunuch supervisor friction.
 */
export function resolveDecisiveBattle(
  baseState: GameState,
  battle: ActiveBattle,
  options: {
    commanderId: string | null
    tactic: BattleTactic
    eunuchSupervised: boolean
  },
): { state: GameState; outcome: BattleOutcome } {
  if (!computeRegionGarrisonPower(baseState, battle.theater)) {
    throw new Error(`${REGION_LABELS[battle.theater]}无可用驻军，无法决战`)
  }
  const state = cloneGameState(baseState)
  const {
    commander,
    commanderName,
    firearmsBonus,
    mingPower,
    enemyPower,
    victoryTier,
  } = computeBattleCombatPower(state, battle, options)

  // 2. Build vivid 3-phase battle report
  const phases: string[] = [
    `【前哨交锋】${commanderName}率部于${REGION_LABELS[battle.theater]}列阵迎战${battle.enemyName}（明军综合战力 ${mingPower} vs 敌军 ${enemyPower}）。${
      firearmsBonus >= 12 ? `红夷巨炮轰鸣震野，先挫敌军锐气（火器加成 +${firearmsBonus}）。` : '双方短兵相接，箭矢如蝗。'
    }`,
    options.eunuchSupervised
      ? `【中军掣肘】司礼监监军太监屡次越权催战、核扣赏银，${commanderName}行军布阵大受牵制（战力折损 -11）。`
      : `【中军决断】陛下未派内臣掣肘，${commanderName}依「${TACTIC_METADATA[options.tactic].label}」全权指挥，三军将士死战用命！`,
  ]

  const effectSummaries: string[] = []

  // Eunuch supervisor political side-effects
  if (options.eunuchSupervised) {
    state.emperor.suspicion = clamp(state.emperor.suspicion - 4, 0, 100)
    state.factions.eunuch.influence = clamp(state.factions.eunuch.influence + 5, 0, 100)
    state.factions.pragmatists.satisfaction = clamp(
      state.factions.pragmatists.satisfaction - 7,
      0,
      100,
    )
    effectSummaries.push('太监监军：猜忌 -4，阉党势力 +5，实干边军满意 -7')
  } else {
    state.emperor.suspicion = clamp(state.emperor.suspicion + 3, 0, 100)
    if (commander) {
      commander.loyalty = clamp(commander.loyalty + 5, 0, 100)
    }
    effectSummaries.push(commander ? `专任主帅：${commanderName}忠诚 +5，猜忌 +3` : '诸将临时督阵，猜忌 +3')
  }

  // Apply theater consequences by outcome tier
  const theaterArmies = getStationedArmies(state, battle.theater).filter((army) => army.strength > 0)
  const lossScale = options.tactic === 'fortify' ? 0.6 : options.tactic === 'blitz' ? 1.35 : 1.0

  if (victoryTier === 'decisive_victory') {
    state.emperor.prestige = clamp(state.emperor.prestige + 10, 0, 100)
    state.peopleMorale = clamp(state.peopleMorale + 8, 0, 100)
    state.regions[battle.theater].control = clamp(state.regions[battle.theater].control + 10, 0, 100)
    if (battle.enemyType === 'qing') {
      state.qingPressure = clamp(state.qingPressure - 20, 0, 100)
      if (state.rivals && state.turn < 62) {
        state.rivals.qingStatus = 'flanking_mongol'
      }
      phases.push(
        `【鸣金大捷】明军一举击溃${battle.enemyName}前锋，斩获旗鼓无算！然敌酋见坚城红夷难撼，仍收拢八旗主力退保盛京，暗图抚蒙绕道再寻大明虚隙！`,
      )
      effectSummaries.push('大捷！后金压力 -20、威望 +10、民心 +8（八旗收兵退保盛京、转图绕道）')
    } else {
      state.rebelStrength = clamp(state.rebelStrength - 20, 0, 100)
      const pushed = pushBackRebelCampaign(state, 48)
      const leaderName = state.rivals?.chuangLeader ?? '李自成'
      if (state.rivals && (state.rebelSoil ?? 40) >= 26) {
        state.rivals.chuangStatus = 'hiding'
        state.rivals.chuangDormantTurns = 0
      }
      phases.push(
        `【鸣金大捷】官军大破${battle.enemyName}，俘斩甚众！唯${leaderName}携十余亲信残骑突围遁入深山——若后续不施仁政减赋、疏通政令，陕豫流民随时仍可能死灰复燃！`,
      )
      effectSummaries.push(
        pushed
          ? `${pushed}（贼首遁山蛰伏，仍须仁政拔根）`
          : '大捷！流寇声势 -20、贼锋大幅受挫、威望 +10（贼首遁山待变）',
      )
    }
    effectSummaries.push(applyCombatLosses(theaterArmies, Math.round(3 * lossScale), 10))
    appendCourtMemory(state, {
      kind: 'heroic_save',
      involvedIds: [commander?.id ?? 'pragmatists', 'pragmatists'],
      summary: `${commanderName}于「${battle.title}」中力挽狂澜斩获大捷，朝野振奋、威震九边！`,
      weight: 9,
    })
  } else if (victoryTier === 'marginal_victory') {
    phases.push(`【苦战奏捷】将士血战终日，虽伤亡不轻，终将${battle.enemyName}击退数十里。`)
    state.emperor.prestige = clamp(state.emperor.prestige + 5, 0, 100)
    state.regions[battle.theater].control = clamp(state.regions[battle.theater].control + 5, 0, 100)
    if (battle.enemyType === 'qing') {
      state.qingPressure = clamp(state.qingPressure - 11, 0, 100)
      effectSummaries.push('小胜！后金压力 -11、战区掌控 +5、威望 +5')
    } else {
      state.rebelStrength = clamp(state.rebelStrength - 12, 0, 100)
      const pushed = pushBackRebelCampaign(state, 24)
      effectSummaries.push(pushed ?? '小胜！流寇声势 -12、战区掌控 +5、威望 +5')
    }
    effectSummaries.push(applyCombatLosses(theaterArmies, Math.round(6 * lossScale), 4))
  } else if (victoryTier === 'stalemate') {
    phases.push(`【鏖战相持】两军互有攻守，明军守住要冲未失寸土，然军械粮草损耗甚巨。`)
    const paid = Math.min(Math.round(state.fiscal.taicang), 10)
    state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)
    const expense = paid === 10 ? '耗太仓军费 10 万两' : `军费应支 10 万两，实支 ${paid} 万两`
    if (battle.enemyType === 'qing') {
      state.qingPressure = clamp(state.qingPressure - 3, 0, 100)
      effectSummaries.push(`相持，暂缓敌锋（清压 -3），${expense}`)
    } else {
      state.rebelStrength = clamp(state.rebelStrength - 4, 0, 100)
      effectSummaries.push(`相持，稳住阵脚（寇势 -4），${expense}`)
    }
    effectSummaries.push(applyCombatLosses(theaterArmies, Math.round(7 * lossScale), 0))
  } else {
    phases.push(
      `【战局失利】明军阵脚动摇、后援不继，遭${battle.enemyName}趁势反扑，防线告急！`,
    )
    state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
    state.peopleMorale = clamp(state.peopleMorale - 6, 0, 100)
    state.regions[battle.theater].control = clamp(state.regions[battle.theater].control - 10, 0, 100)
    if (battle.enemyType === 'qing') {
      state.qingPressure = clamp(state.qingPressure + 10, 0, 100)
      effectSummaries.push('败绩！后金压力 +10、战区掌控 -10、威望 -8')
    } else {
      state.rebelStrength = clamp(state.rebelStrength + 10, 0, 100)
      effectSummaries.push('败绩！流寇声势 +10、战区掌控 -10、威望 -8')
    }
    effectSummaries.push(applyCombatLosses(theaterArmies, Math.round(12 * lossScale), -10))
    appendCourtMemory(state, {
      kind: 'broken_promise',
      involvedIds: [commander?.id ?? 'pragmatists', 'donglin'],
      summary: `「${battle.title}」折损精锐失利，朝中言官纷起弹劾主帅与兵部失策。`,
      weight: 8,
    })
  }

  if (battle.id === 'beijing_siege') effectSummaries.push(describeSiege(baseState, state))

  const tierTitle =
    victoryTier === 'decisive_victory'
      ? '大明大捷'
      : victoryTier === 'marginal_victory'
        ? '苦战奏捷'
        : victoryTier === 'stalemate'
          ? '鏖战相持'
          : '兵败告急'

  const summary = `【${tierTitle}】${commanderName}奉旨行「${TACTIC_METADATA[options.tactic].label}」，${
    victoryTier === 'decisive_victory'
      ? '一举大破敌锋，九边振奋！'
      : victoryTier === 'marginal_victory'
        ? '浴血奋战击退来敌。'
        : victoryTier === 'stalemate'
          ? '勉力稳住防线。'
          : '损兵折将退守孤城，朝野震动！'
  }`

  // Record battle as resolved in state
  state.resolvedBattleIds = Array.from(new Set([...(state.resolvedBattleIds ?? []), battle.id]))
  const outcome: BattleOutcome = {
    victoryTier,
    commanderName,
    tactic: options.tactic,
    eunuchSupervised: options.eunuchSupervised,
    mingPower,
    enemyPower,
    phases,
    summary,
    effectSummaries,
  }
  state.activeBattle = {
    ...battle,
    resolved: true,
    result: outcome,
  }
  const dateLabel = formatImperialDate(state.turn)
  state.battleReports = [
    {
      id: `rep_${battle.id}_${state.turn}`,
      battleId: battle.id,
      turn: state.turn,
      dateLabel,
      title: battle.title,
      subtitle: battle.subtitle,
      theater: battle.theater,
      enemyType: battle.enemyType,
      enemyName: battle.enemyName,
      outcome,
    },
    ...(state.battleReports ?? []),
  ].slice(0, 12)
  state.chronicle = [
    {
      id: `bat_${battle.id}_${state.turn}`,
      turn: state.turn,
      dateLabel,
      category: 'military' as const,
      text: `【${battle.title}】${summary}`,
    },
    ...state.chronicle,
  ].slice(0, 160)

  return { state, outcome }
}
