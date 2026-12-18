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

  // Replace only pending R4 tickets. Historical receipts must remain intact.
  for (const m of [...(state.memorials ?? []), ...(state.pregeneratedMemorials ?? [])]) {
    if (!m || m.resolved || m.isAiGenerated) continue
    if (m.id?.startsWith('hist_capital_plague_') && m.choices?.some(c => c.stampText.startsWith('库藏已空'))) {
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

  return state
}
