import { PALACE_MEMORIALS } from '../data/palaceEvents'
import { SIDE_MEMORIALS } from '../data/sideMemorials'
import { buildChainMemorialOffline, chainDuration, retainPendingCase } from './eventChains'
import { shaanxiPostsCut } from './petitionContinuity'
import { evaluateEndings } from './endings'
import { HISTORICAL_EVENTS } from '../data/historicalEvents'
import { donationTicket } from './chainOrders'
import { restoreMinisterFates } from './personnel'
import { dismissInvalidSessions } from './courtPolitics'
import { createInitialMinisters } from '../data/ministers'
import { computeCorruptionRate, computeExecutionEfficiency } from './actions'
import { clamp, formatImperialDate } from './dateUtils'
import { settleArmyDebt, unpaidWages } from './payroll'
import { createInitialReforms, REFORM_IDS } from './reforms'
import type {
  ArmyId,
  GameState,
  ImperialMandateId,
  MemoryRecord,
  RebelCampaignState,
  RebelNodeId,
  ReformId,
} from './types'
import {
  computeGrainCanalHealth,
  computeRebelSoil,
  createInitialRebelCampaign,
  createInitialRivals,
  REBEL_ROUTE_ORDER,
} from './warfare'

export const CURRENT_SAVE_VERSION = 3

const VALID_MANDATES: ReadonlySet<string> = new Set<ImperialMandateId>([
  'canonical_crisis',
  'fiscal_reformer',
  'western_enlightenment',
  'iron_eunuch_purge',
  'southern_contingency',
])

const VALID_REBEL_NODES: ReadonlySet<string> = new Set<RebelNodeId>(REBEL_ROUTE_ORDER)

function synthesizeRebelCampaignFromLegacy(state: GameState): RebelCampaignState {
  const base = createInitialRebelCampaign(state.difficulty ?? 'standard')
  const strength = state.rebelStrength ?? 18

  if (strength >= 82 || (state.regions?.central?.control ?? 70) <= 22) {
    return {
      currentNode: 'xian',
      nodeProgress: clamp(Math.round((strength - 60) * 2.5), 20, 85),
      nodesFallen: ['shaanbei', 'shanxi', 'henan', 'luoyang'],
      momentum: clamp(strength, 55, 100),
    }
  }
  if (strength >= 65) {
    return {
      currentNode: 'luoyang',
      nodeProgress: clamp(Math.round((strength - 55) * 3), 15, 80),
      nodesFallen: ['shaanbei', 'shanxi', 'henan'],
      momentum: clamp(strength, 45, 95),
    }
  }
  if (strength >= 48) {
    return {
      currentNode: 'henan',
      nodeProgress: clamp(Math.round((strength - 40) * 3), 15, 75),
      nodesFallen: ['shaanbei', 'shanxi'],
      momentum: clamp(strength, 35, 85),
    }
  }
  if (strength >= 34) {
    return {
      currentNode: 'shanxi',
      nodeProgress: clamp(Math.round((strength - 25) * 3), 15, 70),
      nodesFallen: ['shaanbei'],
      momentum: clamp(strength, 25, 70),
    }
  }

  return {
    ...base,
    momentum: clamp(Math.max(base.momentum, strength), 0, 100),
  }
}

/**
 * Seamlessly migrates legacy v1 saves (or partially formed JSON imports) to V2.5 GameState,
 * filling all missing fields without breaking runtime progress or mutating the input object.
 */
export function migrateGameState(raw: GameState): GameState {
  const state = structuredClone(raw) as GameState

  state.version = Math.max(CURRENT_SAVE_VERSION, typeof state.version === 'number' ? state.version : 1)
  state.difficulty = state.difficulty === 'hell' ? 'hell' : 'standard'
  state.mandate = VALID_MANDATES.has(state.mandate) ? state.mandate : 'canonical_crisis'
  state.ironman = Boolean(state.ironman)

  // Ensure standard collection fields exist
  state.flags = state.flags && typeof state.flags === 'object' ? state.flags : {}
  state.triggeredEventIds = Array.isArray(state.triggeredEventIds) ? state.triggeredEventIds : []
  state.triggeredSideMemorialIds = Array.isArray(state.triggeredSideMemorialIds)
    ? state.triggeredSideMemorialIds
    : []
  state.memorials = Array.isArray(state.memorials) ? state.memorials : []
  state.pregeneratedMemorials = Array.isArray(state.pregeneratedMemorials)
    ? state.pregeneratedMemorials
    : []
  state.chronicle = Array.isArray(state.chronicle) ? state.chronicle : []
  state.gazette = Array.isArray(state.gazette) ? state.gazette : []
  state.customRescriptHistory = Array.isArray(state.customRescriptHistory)
    ? state.customRescriptHistory
    : []
  state.executedMinisterNames = Array.isArray(state.executedMinisterNames)
    ? state.executedMinisterNames
    : []

  // Backfill new V2.5 ministers & relationship metadata onto legacy minister records
  const templateMinisters = createInitialMinisters()
  if (!state.ministers || typeof state.ministers !== 'object') {
    state.ministers = templateMinisters
  } else {
    for (const [id, tpl] of Object.entries(templateMinisters)) {
      const existing = state.ministers[id]
      if (!existing) {
        state.ministers[id] = tpl
      } else {
        if (!Number.isFinite(existing.availableFromTurn)) existing.availableFromTurn = tpl.availableFromTurn
        if (!Array.isArray(existing.rivals)) {
          existing.rivals = tpl.rivals ? [...tpl.rivals] : []
        }
        if (!Array.isArray(existing.allies)) {
          existing.allies = tpl.allies ? [...tpl.allies] : []
        }
        if (!existing.historicalQuote && tpl.historicalQuote) {
          existing.historicalQuote = tpl.historicalQuote
        }
        if (typeof existing.sabotageCount !== 'number') {
          existing.sabotageCount = 0
        }
      }
    }
  }

  // Backfill reforms & synchronize with legacy fiscal policy flags
  const defaultReforms = createInitialReforms()
  const rawReforms = state.reforms as Partial<GameState['reforms']> | undefined
  const mergedReforms = { ...defaultReforms }
  for (const id of REFORM_IDS) {
    if (rawReforms?.[id]) {
      mergedReforms[id] = {
        ...defaultReforms[id],
        ...rawReforms[id],
      }
    }
  }

  const legacyActiveMap: Record<ReformId, boolean> = {
    maritime_trade: Boolean(state.fiscal?.maritimeTradeOpen),
    commercial_tax: Boolean(state.fiscal?.commercialTaxActive),
    western_firearms: Boolean(state.fiscal?.westernFirearmsActive),
    clan_stipend_cut: Boolean(state.fiscal?.clanStipendCutActive),
    jingying_overhaul: Boolean(state.fiscal?.jingyingOverhaulActive),
  }

  for (const id of REFORM_IDS) {
    if (legacyActiveMap[id] && mergedReforms[id].status !== 'enacted') {
      mergedReforms[id].status = 'enacted'
      mergedReforms[id].progress = 100
    }
  }
  state.reforms = mergedReforms

  state.fiscal.clanStipendCutActive = Boolean(
    state.fiscal.clanStipendCutActive || state.reforms.clan_stipend_cut.status === 'enacted',
  )
  state.fiscal.jingyingOverhaulActive = Boolean(
    state.fiscal.jingyingOverhaulActive || state.reforms.jingying_overhaul.status === 'enacted',
  )

  // Backfill army redeployment & supply fields
  const armyIds: ArmyId[] = ['guanning', 'qinjun', 'jingying', 'militia']
  for (const armyId of armyIds) {
    const army = state.armies?.[armyId]
    if (!army) continue
    settleArmyDebt(army, unpaidWages(army))
    if (army.inTransitTo === undefined) {
      army.inTransitTo = null
    }
    if (typeof army.transitTurnsLeft !== 'number' || Number.isNaN(army.transitTurnsLeft)) {
      army.transitTurnsLeft = army.inTransitTo ? 1 : 0
    }
    if (
      army.supplyStatus !== 'supplied' &&
      army.supplyStatus !== 'strained' &&
      army.supplyStatus !== 'cut'
    ) {
      army.supplyStatus = 'supplied'
    }
  }

  // Backfill 6-city rebel campaign
  const rawCampaign = state.rebelCampaign as Partial<RebelCampaignState> | undefined
  if (rawCampaign && rawCampaign.currentNode && VALID_REBEL_NODES.has(rawCampaign.currentNode)) {
    state.rebelCampaign = {
      currentNode: rawCampaign.currentNode,
      nodeProgress: clamp(
        typeof rawCampaign.nodeProgress === 'number' ? rawCampaign.nodeProgress : 15,
        0,
        100,
      ),
      nodesFallen: Array.isArray(rawCampaign.nodesFallen)
        ? rawCampaign.nodesFallen.filter((n): n is RebelNodeId => VALID_REBEL_NODES.has(n))
        : [],
      momentum: clamp(
        typeof rawCampaign.momentum === 'number' ? rawCampaign.momentum : state.rebelStrength,
        0,
        100,
      ),
    }
  } else {
    state.rebelCampaign = synthesizeRebelCampaignFromLegacy(state)
  }

  // Backfill courtMemories (and synthesize legacy execution grudges if upgrading from v1)
  if (Array.isArray(state.courtMemories)) {
    state.courtMemories = state.courtMemories.slice(0, 60)
  } else {
    const seeded: MemoryRecord[] = []
    for (const name of state.executedMinisterNames) {
      const matched = Object.values(state.ministers).find((m) => m.name === name)
      seeded.push({
        id: `mem_legacy_exec_${matched?.id ?? name}`,
        turn: Math.max(1, state.turn - 1),
        dateLabel: formatImperialDate(Math.max(1, state.turn - 1)),
        kind: 'execution',
        involvedIds: matched
          ? [matched.id, matched.faction, ...(matched.allies ?? []).slice(0, 3)]
          : ['pragmatists'],
        summary: `前岁陛下曾敕令处决${name}，朝中百官至今心有余悸、不敢忘怀。`,
        weight: 9,
      })
    }
    state.courtMemories = seeded
  }

  // Backfill Grand Canal health, corruption rate, and execution efficiency
  if (typeof state.grainCanalHealth !== 'number' || Number.isNaN(state.grainCanalHealth)) {
    state.grainCanalHealth = computeGrainCanalHealth(state)
  } else {
    state.grainCanalHealth = clamp(Math.round(state.grainCanalHealth), 0, 100)
  }

  restoreMinisterFates(state)
  state.fiscal.corruptionRate = computeCorruptionRate(state)
  dismissInvalidSessions(state)
  state.executionEfficiency = computeExecutionEfficiency(state)

  // Backfill V3.0 fields seamlessly onto older v1/v2 saves
  if (
    state.scenarioId !== 'tianqi_accession' &&
    state.scenarioId !== 'chongzhen_year9' &&
    state.scenarioId !== 'jiashen_100_days'
  ) {
    state.scenarioId = 'tianqi_accession'
  }
  if (typeof state.zhangXianzhongThreat !== 'number' || Number.isNaN(state.zhangXianzhongThreat)) {
    state.zhangXianzhongThreat = clamp(Math.round((state.rebelStrength ?? 18) * 0.65), 8, 90)
  } else {
    state.zhangXianzhongThreat = clamp(Math.round(state.zhangXianzhongThreat), 0, 100)
  }
  if (!state.externalPowers || typeof state.externalPowers !== 'object') {
    state.externalPowers = { koreaPidao: 42, zhengFleet: 26, macauGuns: 22 }
  } else {
    state.externalPowers = {
      koreaPidao: clamp(Math.round(state.externalPowers.koreaPidao ?? 42), 0, 100),
      zhengFleet: clamp(Math.round(state.externalPowers.zhengFleet ?? 26), 0, 100),
      macauGuns: clamp(Math.round(state.externalPowers.macauGuns ?? 22), 0, 100),
    }
  }
  if (!Array.isArray(state.resolvedBattleIds)) {
    state.resolvedBattleIds = []
  }
  if (state.activeBattle === undefined) {
    state.activeBattle = null
  }

  // Old palace raids had no dedicated flag. Do not re-credit the same cellar later.
  if (state.chronicle.some(e => e?.text?.startsWith('帝凭密报查抄国丈周奎藏银'))) {
    state.flags.zhou_kui_raid = true
  }
  // Refresh only outstanding tickets. Historical receipts must remain intact.
  for (const m of [...(state.memorials ?? []), ...(state.pregeneratedMemorials ?? [])]) {
    if (!m || m.resolved || m.isAiGenerated) continue
    if (m.choices?.some(c => c.id === 'hon_fis_donate') && m.content?.startsWith('太仓现存银 ')) {
      m.content = m.content.replace(/^太仓现存银 /, '具奏时太仓存银 ')
      if (m.groundTruth?.summary) m.groundTruth.summary = m.groundTruth.summary.replace(/^太仓实存 /, '具奏时太仓实存 ')
      m.auditReport = m.auditReport?.replace('【户部实账】太仓实存 ', '【户部实账】具奏时太仓实存 ')
    }
    const account = m.id?.startsWith('hist_sun_four_cities_') ? 'evt_sun_recover_four_cities'
      : m.id?.startsWith('hist_zhou_kui_') ? 'evt_zhou_kui_stingy'
      : m.id?.startsWith('palace_zhou_kui_') ? 'palace_zhou_kui_stingy_donation'
      : m.id?.startsWith('palace_frugality_') ? 'palace_frugality_famine'
      : m.id?.startsWith('palace_macau_guns_') ? 'palace_macau_cannons' : ''
    if (account && !m.choices?.some(c => c.actions?.some(a => a.type === 'SETTLE_STORY_FUNDS'))) {
      const revised = [...HISTORICAL_EVENTS, ...PALACE_MEMORIALS].find(e => e.id === account)?.build(state)
      if (revised) Object.assign(m, {
        title: revised.title, content: revised.content, choices: revised.choices,
        groundTruth: revised.groundTruth, auditReport: revised.auditReport,
      })
    }
    if (m.id?.startsWith('hist_wei_downfall_')) {
      const current = HISTORICAL_EVENTS.find(e => e.id === 'evt_wei_downfall')?.build(state)
      for (const choice of m.choices ?? []) {
        const replacement = current?.choices.find(c => c.id === choice.id)
        if (replacement && choice.actions.some(a => a.type === 'DISCIPLINE_MINISTER' && a.measure === 'execute')) {
          choice.stampText = replacement.stampText
          choice.label = replacement.label
        }
      }
    }
    if (m.id?.startsWith('hist_capital_plague_') && m.choices?.some(c => c.stampText.startsWith('库藏已空') ||
        (c.id === 'plague_quarantine_relief' && c.actions.some(a => a.type === 'RELIEF_DISASTER' && !a.purpose)))) {
      const plague = HISTORICAL_EVENTS.find(e => e.id === 'evt_capital_plague')?.build(state)
      if (plague) m.choices = plague.choices
    }
    if (m.chainMeta) {
      const deal = m.choices?.find(c => c.id === 'ch_smug_2_deal')
      if (deal) Object.assign(deal, donationTicket())
    }
  }

  // Backfill V3.2 event chains & battle reports onto older saves
  if (!Array.isArray(state.activeEventChains)) {
    state.activeEventChains = []
  }
  if (!Array.isArray(state.completedEventChainIds)) {
    state.completedEventChainIds = []
  }
  if (!Array.isArray(state.battleReports)) {
    state.battleReports = []
  }

  // Backfill V5.0 rebellion soil & fated rivals resilience state
  if (typeof state.rebelSoil !== 'number' || Number.isNaN(state.rebelSoil)) {
    state.rebelSoil = computeRebelSoil(state)
  } else {
    state.rebelSoil = clamp(Math.round(state.rebelSoil), 0, 100)
  }
  if (!state.rivals || typeof state.rivals !== 'object') {
    state.rivals = createInitialRivals(state.turn)
  } else {
    const defRivals = createInitialRivals(state.turn)
    state.rivals = {
      ...defRivals,
      ...state.rivals,
    }
  }

  // Backfill V4.0 historical empire trend snapshots
  if (!Array.isArray(state.turnHistory) || state.turnHistory.length === 0) {
    state.turnHistory = [
      {
        turn: state.turn,
        dateLabel: formatImperialDate(state.turn),
        taicang: Math.round(state.fiscal?.taicang ?? 45),
        peopleMorale: Math.round(state.peopleMorale ?? 50),
        qingPressure: Math.round(state.qingPressure ?? 40),
        rebelStrength: Math.round(state.rebelStrength ?? 20),
        rebelSoil: Math.round(state.rebelSoil ?? 30),
        chillingEffect: Math.round(state.chillingEffect ?? 20),
        prestige: Math.round(state.emperor?.prestige ?? 50),
        grainCanalHealth: Math.round(state.grainCanalHealth ?? 70),
      },
    ]
  }

  restorePetitionHistory(state)
  return state
}

// R5 did not mark the palace commission. A received petition alone proves nothing.
function restorePetitionHistory(state: GameState) {
  const entries = state.chronicle.map(e => e?.text ?? '')
  if (entries.some(t => /^(帝破格授郑芝龙东南海师总兵|帝抚郑芝龙而令其子入南京太学)/.test(t))) {
    state.flags.zheng_fleet_commissioned = true
    state.flags.zheng_recruited = true
  }
  if (entries.some(t => t.startsWith('帝拒郑芝龙开海总兵之请'))) state.flags.zheng_commission_refused = true
  if (entries.some(t => t.startsWith('帝拒郑芝龙乞抚而遣官军剿之'))) state.flags.zheng_suppression_ordered = true
  if (entries.some(t => t.startsWith('帝凭密报洞悉陕灾'))) state.flags.shaanxi_posts_preserved = true
  if (entries.some(t => t.startsWith('帝诏复设陕晋要道官驿'))) state.flags.shaanxi_posts_restored = true

  for (const c of state.activeEventChains ?? []) {
    if (!c.lastReview || c.reviews?.length) continue
    const kind = /驳回|退回/.test(c.lastReview) ? 'return' : /留中/.test(c.lastReview) ? 'hold' : 'separate'
    c.reviews = [{ stage: c.currentStage, turn: Math.max(1, c.dueTurn - 1), kind, note: c.lastReview }]
  }

  for (const m of state.memorials) {
    if (!m || m.resolved) continue
    const chain = m.chainMeta && state.activeEventChains?.find(c => !c.resolved && c.id === m.chainMeta?.chainId)
    const oldPost = chain?.templateId === 'shaanxi_mutiny_network' && m.chainMeta?.stage === 1 &&
      !shaanxiPostsCut(state) && m.title.includes('裁驿后')
    const oldDate = chain && !m.isAiGenerated && chainDuration(chain, state.turn) > 1 && (
      (chain.templateId === 'western_foundry_intrigue' && m.content?.includes('昨日王恭厂')) ||
      /历[经时]三季/.test(m.content))
    const entry = m.id?.startsWith('palace_zheng_envoy_') && !state.flags.zheng_fleet_commissioned ? 'palace_zheng_sea_envoy'
      : m.id?.startsWith('side_zheng_offer_') || m.id?.startsWith('palace_zheng_envoy_') ? 'side_eco_zheng_zhilong_offer'
      : m.id?.startsWith('palace_empress_zhou_') && m.content.includes('十七年如履薄冰') ? 'palace_empress_zhou_counsel'
      : m.id?.startsWith('side_dutch_ship_') ? 'side_ref_maritime_dutch_ship' : ''
    const current = chain && (oldPost || oldDate) ? buildChainMemorialOffline(state, chain)
      : entry && !m.isAiGenerated ? [...PALACE_MEMORIALS, ...SIDE_MEMORIALS].find(e => e.id === entry)?.build(state) : undefined
    if (current) {
      const correction = m.audited && (oldPost || current.id !== m.id)
        ? '【据前旨更正，沿用原查，无须再付银】' : ''
      const auditReport = m.audited && !correction ? m.auditReport : correction + current.auditReport
      Object.assign(m, current, { id: m.id, turn: m.turn, audited: m.audited, auditReport })
    }
    if (chain && m.audited) retainPendingCase(chain, m)
  }

  const old = state.ending
  if (old && /城破钟鸣|血战德胜门|大顺军炮轰广宁门|眼见中原与辽东|京师合围前夕/.test(old.summary + old.title)) {
    const corrected = evaluateEndings({ ...state, ending: null })
    if (corrected?.id === old.id && corrected.summary !== old.summary) {
      state.ending = corrected
      if (state.aiBiography?.includes(old.summary)) state.aiBiography = state.aiBiography.replace(old.summary, corrected.summary)
    }
  }
}
