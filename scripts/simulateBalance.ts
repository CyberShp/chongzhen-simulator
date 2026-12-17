import { assembleTurnMemorials } from '../src/data/fallbackMemorials'
import {
  computeExecutionEfficiency,
  executeActions,
  getActiveRivalConflicts,
} from '../src/engine/actions'
import { previewDecisiveBattle, resolveDecisiveBattle } from '../src/engine/battles'
import { evaluateEndings } from '../src/engine/endings'
import { advanceEventChainAfterResolution } from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { countEnactedReforms, REFORM_IDS } from '../src/engine/reforms'
import { estimateQuarterlyFinance, resolveQuarter } from '../src/engine/turnResolver'
import type {
  ArmyId,
  Difficulty,
  EndingId,
  GameState,
  ImperialMandateId,
  Memorial,
  MemorialChoice,
  Minister,
  OfficeId,
  RebelNodeId,
  ReformId,
  WhitelistedAction,
} from '../src/engine/types'
import {
  computeRegionGarrisonPower,
  getRebelNodeIndex,
  REBEL_NODE_LABELS,
  REBEL_ROUTE_ORDER,
} from '../src/engine/warfare'

export type BotStrategyId =
  | 'passive'
  | 'sanxiang_hawk'
  | 'reformer'
  | 'iron_hongwu'
  | 'peace_south'

export const BOT_STRATEGIES: readonly BotStrategyId[] = [
  'passive',
  'sanxiang_hawk',
  'reformer',
  'iron_hongwu',
  'peace_south',
] as const

export const BOT_STRATEGY_LABELS: Record<BotStrategyId, string> = {
  passive: '躺平敷衍流',
  sanxiang_hawk: '加饷死磕流',
  reformer: '稳健变法流',
  iron_hongwu: '铁血抄家流',
  peace_south: '议和南迁苟活流',
}

export const ENDING_SHORT_LABELS: Record<EndingId, string> = {
  jingshan_tree: '煤山自缢',
  die_for_country: '血战/过劳殉国',
  southern_ming: '偏安南明',
  chongzhen_revival: '崇祯中兴',
  western_modernization: '西学维新',
  hongwu_reborn: '洪武再世',
  hollow_court: '众正盈朝',
  chanyuan_peace: '澶渊议和',
  puppet_emperor: '傀儡天子',
  dongning_sea: '东宁天子',
}

export type CollapseCause =
  | 'none_survived'
  | 'jingji_fell'
  | 'rebel_gate_breach'
  | 'central_rebel_collapse'
  | 'liaodong_qing_collapse'
  | 'health_zero'
  | 'puppet_eunuch'

export const COLLAPSE_CAUSE_LABELS: Record<CollapseCause, string> = {
  none_survived: '未崩盘(存活/破局)',
  jingji_fell: '京畿掌控归零',
  rebel_gate_breach: '流寇攻破广宁门',
  central_rebel_collapse: '中原流寇彻底崩盘',
  liaodong_qing_collapse: '辽东被后金击穿',
  health_zero: '龙体过劳崩逝',
  puppet_eunuch: '厂卫架空沦为傀儡',
}

const ALL_MANDATES: readonly ImperialMandateId[] = [
  'canonical_crisis',
  'fiscal_reformer',
  'western_enlightenment',
  'iron_eunuch_purge',
  'southern_contingency',
] as const

const BREAKTHROUGH_ENDINGS: ReadonlySet<EndingId> = new Set<EndingId>([
  'chongzhen_revival',
  'western_modernization',
  'hongwu_reborn',
  'chanyuan_peace',
  'southern_ming',
  'dongning_sea',
])

const TRIUMPH_ENDINGS: ReadonlySet<EndingId> = new Set<EndingId>([
  'chongzhen_revival',
  'western_modernization',
  'hongwu_reborn',
  'chanyuan_peace',
])

export interface SingleRunRecord {
  strategy: BotStrategyId
  difficulty: Difficulty
  mandate: ImperialMandateId
  seed: number
  finalTurn: number
  survived67: boolean
  isBreakthrough: boolean
  isTriumph: boolean
  endingId: EndingId
  collapseCause: CollapseCause
  finalTaicang: number
  finalNeitang: number
  avgTaicang: number
  avgNeitang: number
  peakTaicang: number
  enactedReforms: number
  rebelNode: RebelNodeId
  rebelNodeIndex: number
  executedCount: number
  hadCanalCrisis: boolean
  hadLowEfficiency: boolean
  hadArmyMutinyRisk: boolean
  redeployments: number
  auditsLaunched: number
}

export interface CellAggregate {
  strategy: BotStrategyId
  difficulty: Difficulty
  runs: number
  avgSurvivalTurns: number
  survival67Rate: number
  breakthroughRate: number
  triumphRate: number
  top3Endings: Array<{ id: EndingId; count: number; pct: number }>
  avgTaicang: number
  avgNeitang: number
  avgPeakTaicang: number
  snowballRate: number // % runs reaching taicang >= 300
  avgEnactedReforms: number
  avgRebelNodeIndex: number
  avgRebelNodeLabel: string
  avgExecutedCount: number
  canalCrisisRate: number
  lowEfficiencyRate: number
  mutinyRiskRate: number
  collapseCauses: Array<{ cause: CollapseCause; count: number; pct: number }>
}

export interface MonteCarloSuiteResult {
  totalRuns: number
  runsPerCell: number
  records: SingleRunRecord[]
  aggregates: CellAggregate[]
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function getEligibleChoices(state: GameState, memorial: Memorial): MemorialChoice[] {
  const visible = memorial.choices.filter((c) => {
    if (c.requiresAudited && !memorial.audited) return false
    if (c.requiresHighSuspicion && state.emperor.suspicion < 62) return false
    if (c.blockedByHighSuspicion && state.emperor.suspicion >= 75) return false
    return true
  })
  // Safety fallback if suspicion locked everything
  if (visible.length > 0) return visible
  return memorial.choices.filter((c) => !c.requiresAudited || memorial.audited)
}

function shouldAuditMemorial(
  strategy: BotStrategyId,
  state: GameState,
  memorial: Memorial,
  rng: () => number,
): boolean {
  if (memorial.audited) return false
  if (state.fiscal.neitang < 8) return false

  const sender = state.ministers[memorial.senderId]
  const lowIntegrity = sender ? sender.integrity < 62 : true

  switch (strategy) {
    case 'passive':
      return false
    case 'sanxiang_hawk':
      return memorial.urgency === 'crisis' && state.fiscal.neitang >= 28 && rng() < 0.15
    case 'reformer': {
      // Smart selective auditing: avoid suspicion lockout (>= 56) & protect Donglin satisfaction
      if (state.emperor.suspicion >= 54) return false
      if (state.factions.donglin.satisfaction < 36) return false
      if (state.fiscal.neitang < 24) return false
      if (memorial.isHistorical) {
        return memorial.urgency === 'crisis' && state.turn <= 30 && rng() < 0.35
      }
      return lowIntegrity ? rng() < 0.72 : rng() < 0.25
    }
    case 'iron_hongwu': {
      // Loves Dongchang surveillance & exposing corrupt officials
      if (state.fiscal.neitang < 14) return false
      if (memorial.isHistorical) return rng() < 0.45
      return lowIntegrity ? rng() < 0.85 : rng() < 0.5
    }
    case 'peace_south': {
      if (state.emperor.suspicion >= 55 || state.fiscal.neitang < 32) return false
      return !memorial.isHistorical && lowIntegrity && rng() < 0.35
    }
  }
}

function scoreActionForStrategy(
  strategy: BotStrategyId,
  state: GameState,
  action: WhitelistedAction,
): number {
  const tierWeight =
    'tier' in action
      ? action.tier === 'large'
        ? 3
        : action.tier === 'medium'
          ? 2
          : action.tier === 'small'
            ? 1.2
            : 0.7
      : 1

  switch (strategy) {
    case 'passive': {
      // Prefers free, non-confrontational, no-reform, no-execution choices
      if (action.type === 'ALLOCATE_SILVER' && action.direction === 'spend') return -6 * tierWeight
      if (action.type === 'TRANSFER_NEITANG_TO_TAICANG') return -5 * tierWeight
      if (action.type === 'RELIEF_DISASTER' || action.type === 'FUND_ARMY') return -4 * tierWeight
      if (action.type === 'ADVANCE_REFORM') return action.stance === 'suspend' ? 7 : -6
      if (action.type === 'POLICY_TOGGLE') {
        if (action.policy === 'commercial_tax' || action.policy === 'maritime_trade') {
          return action.value ? -5 : 4
        }
        return action.value ? -2 : 2
      }
      if (action.type === 'ADJUST_SANXIANG') return action.delta > 0 ? -5 : 2
      if (action.type === 'DISCIPLINE_MINISTER') {
        if (action.measure === 'execute' || action.measure === 'confiscate' || action.measure === 'imprison') {
          return -7
        }
        return 2
      }
      if (action.type === 'FACTION_SHIFT' && action.stat === 'satisfaction') {
        return action.sign * 3 * tierWeight
      }
      if (action.type === 'MILITARY_OPERATION') return action.stance === 'attack' ? -5 : 1
      return 0
    }

    case 'sanxiang_hawk': {
      // Loves sanxiang +1, military attack, harsh discipline; hates peace/southern prep/compromise
      if (action.type === 'ADJUST_SANXIANG') return action.delta > 0 ? 11 : -8
      if (action.type === 'MILITARY_OPERATION') {
        if (action.stance === 'attack') return 9 * tierWeight
        if (action.stance === 'defend') return 2 * tierWeight
        return -10
      }
      if (action.type === 'FUND_ARMY') return 6 * tierWeight
      if (action.type === 'DISCIPLINE_MINISTER') {
        if (action.measure === 'execute') return 7
        if (action.measure === 'imprison' || action.measure === 'reprimand') return 5
        if (action.measure === 'confiscate') return 4
        return -2
      }
      if (action.type === 'POLICY_TOGGLE') {
        if (action.policy === 'secret_peace' || action.policy === 'southern_prep') {
          return action.value ? -14 : 7
        }
        if (action.policy === 'issue_paper_money') return state.fiscal.taicang < 25 ? 4 : -2
        return -3
      }
      if (action.type === 'ADVANCE_REFORM') return -4
      if (action.type === 'RELIEF_DISASTER') return -3
      if (action.type === 'ADJUST_GLOBAL') {
        if (action.stat === 'qingPressure' || action.stat === 'rebelStrength') {
          return -action.sign * 4 * tierWeight
        }
        if (action.stat === 'peaceProgress' || action.stat === 'southernPrep') {
          return -action.sign * 8
        }
      }
      return 0
    }

    case 'reformer': {
      // Disciplined long-term statecraft: reforms, canal, relief, army pay, smart tech, low chill
      if (action.type === 'ADVANCE_REFORM') {
        const ref = state.reforms[action.reform]
        if (action.stance === 'suspend') return -10
        if (action.stance === 'compromise') return ref && ref.resistance >= 52 ? 12 : 6
        return ref && ref.resistance >= 60 ? 2 : 11 * tierWeight
      }
      if (action.type === 'POLICY_TOGGLE') {
        if (
          action.policy === 'maritime_trade' ||
          action.policy === 'commercial_tax' ||
          action.policy === 'western_firearms'
        ) {
          return action.value ? 13 : -12
        }
        if (action.policy === 'secret_peace') {
          return action.value ? -28 : 4
        }
        if (action.policy === 'southern_prep') {
          return action.value ? -8 : 2
        }
        if (action.policy === 'issue_paper_money') return -9
      }
      if (action.type === 'ADJUST_SANXIANG') {
        return action.delta > 0 ? -9 : state.fiscal.taicang >= 55 ? 8 : 2
      }
      if (action.type === 'RELIEF_DISASTER') {
        const r = state.regions[action.region]
        return r.disaster >= 40 ? 9 * tierWeight : 4 * tierWeight
      }
      if (action.type === 'FUND_ARMY') {
        const a = state.armies[action.army]
        return a.arrearsMonths >= 3 ? 8 * tierWeight : 3 * tierWeight
      }
      if (action.type === 'TRANSFER_NEITANG_TO_TAICANG') {
        return state.fiscal.taicang < 45 && state.fiscal.neitang >= 25 ? 7 : 1
      }
      if (action.type === 'ALLOCATE_SILVER') {
        if (action.direction === 'collect') return 6 * tierWeight
        return state.fiscal.taicang < 30 ? -4 * tierWeight : -1 * tierWeight
      }
      if (action.type === 'MILITARY_OPERATION') {
        if (action.target === 'qing' && action.stance === 'defend') return 7 * tierWeight
        if (action.target === 'rebels' && action.stance === 'attack') return 7 * tierWeight
        if (action.target === 'rebels' && action.stance === 'pacify') {
          return state.regions.central.disaster < 50 ? 6 : -6
        }
        return 2
      }
      if (action.type === 'DISCIPLINE_MINISTER') {
        // Purge Wei Zhongxian, never execute Yuan Chonghuan or loyal pragmatists
        if (action.ministerId === 'wei_zhongxian' && action.measure === 'execute') return 14
        if (action.ministerId === 'yuan_chonghuan' && (action.measure === 'execute' || action.measure === 'imprison')) {
          return -25
        }
        if (action.measure === 'execute') return -10
        if (action.measure === 'imprison') return -6
        if (action.measure === 'praise') return 5
        if (action.measure === 'confiscate') {
          const target = action.ministerId ? state.ministers[action.ministerId] : undefined
          return target && target.integrity < 35 ? 6 : -4
        }
      }
      if (action.type === 'ADJUST_GLOBAL') {
        if (action.stat === 'westernTech' || action.stat === 'grainCanalHealth' || action.stat === 'peopleMorale') {
          return action.sign * 6 * tierWeight
        }
        if (action.stat === 'qingPressure' || action.stat === 'rebelStrength' || action.stat === 'chillingEffect') {
          return -action.sign * 6 * tierWeight
        }
      }
      if (action.type === 'EMPEROR_TRAIT') {
        if (action.trait === 'prestige' || action.trait === 'health') return action.delta * 0.8
        if (action.trait === 'suspicion' || action.trait === 'stubbornness') return -action.delta * 0.7
      }
      if (action.type === 'SET_FLAG') {
        if (action.flag === 'wei_lulled' || action.flag === 'yuan_spared') return 12
        if (action.flag === 'yuan_executed') return -22
      }
      return 0
    }

    case 'iron_hongwu': {
      // Ruthless confiscation, executions (>=4 for hongwu_reborn), high prestige & suspicion, force-push reforms
      if (action.type === 'DISCIPLINE_MINISTER') {
        if (action.measure === 'execute') return 18
        if (action.measure === 'confiscate') return 14
        if (action.measure === 'imprison') return 9
        if (action.measure === 'dismiss') return 4
        if (action.measure === 'praise') return -2
      }
      if (action.type === 'ADVANCE_REFORM') {
        if (action.stance === 'push') return 11 * tierWeight
        if (action.stance === 'compromise') return 3
        return -9
      }
      if (action.type === 'POLICY_TOGGLE') {
        if (action.policy === 'commercial_tax' || action.policy === 'maritime_trade') {
          return action.value ? 10 : -8
        }
        if (action.policy === 'secret_peace' || action.policy === 'southern_prep') {
          return action.value ? -20 : 5
        }
      }
      if (action.type === 'ALLOCATE_SILVER' && action.direction === 'collect') return 7 * tierWeight
      if (action.type === 'FUND_ARMY') return 7 * tierWeight
      if (action.type === 'RELIEF_DISASTER') {
        return state.regions[action.region].disaster >= 55 ? 5 * tierWeight : 1
      }
      if (action.type === 'MILITARY_OPERATION') {
        return action.stance === 'pacify' ? -6 : 6 * tierWeight
      }
      if (action.type === 'EMPEROR_TRAIT') {
        if (action.trait === 'prestige') return action.delta * 1.4
        if (action.trait === 'suspicion') return state.emperor.suspicion < 82 ? action.delta * 0.7 : 0
      }
      if (action.type === 'ADJUST_GLOBAL') {
        if (action.stat === 'qingPressure' || action.stat === 'rebelStrength') {
          return -action.sign * 6 * tierWeight
        }
        if (action.stat === 'chillingEffect' && state.chillingEffect < 72) {
          return action.sign * 3
        }
      }
      if (action.type === 'ADJUST_SANXIANG') return action.delta > 0 ? -4 : 2
      return 0
    }

    case 'peace_south': {
      // Prioritizes secret_peace, peaceProgress, southern_prep, sea_escape_ready, Nanjing/Jiangnan & crushing rebels
      if (action.type === 'POLICY_TOGGLE') {
        if (action.policy === 'secret_peace') return action.value ? 28 : -22
        if (action.policy === 'southern_prep') return action.value ? 24 : -18
        if (action.policy === 'maritime_trade') return action.value ? 12 : -8
        if (action.policy === 'western_firearms') return action.value ? 5 : -3
      }
      if (action.type === 'SET_FLAG') {
        if (action.flag === 'sea_escape_ready' && action.value) return 22
        if (action.flag === 'wei_lulled' || action.flag === 'yuan_spared') return 8
      }
      if (action.type === 'ADJUST_GLOBAL') {
        if (action.stat === 'peaceProgress' || action.stat === 'southernPrep') {
          return action.sign * 14 * tierWeight
        }
        if (action.stat === 'grainCanalHealth') return action.sign * 7 * tierWeight
        if (action.stat === 'rebelStrength') return -action.sign * 7 * tierWeight
        if (action.stat === 'qingPressure') return -action.sign * 4 * tierWeight
      }
      if (action.type === 'MILITARY_OPERATION') {
        if (action.target === 'qing' && action.stance === 'pacify') return 18 * tierWeight
        if (action.target === 'rebels') return 8 * tierWeight
        if (action.target === 'qing' && action.stance === 'defend') return 4 * tierWeight
        return -3
      }
      if (action.type === 'RELIEF_DISASTER') {
        return action.region === 'central' || action.region === 'jiangnan' || action.region === 'nanjing'
          ? 7 * tierWeight
          : 2
      }
      if (action.type === 'FUND_ARMY') return 5 * tierWeight
      if (action.type === 'ADVANCE_REFORM') {
        if (action.reform === 'maritime_trade' && action.stance !== 'suspend') return 10
        if (action.stance === 'compromise') return 4
        return 1
      }
      if (action.type === 'DISCIPLINE_MINISTER') {
        if (action.ministerId === 'chen_xinjia' && action.measure === 'execute') return -24
        if (action.ministerId === 'wei_zhongxian' && action.measure === 'execute') return 10
        if (action.measure === 'execute') return -6
      }
      if (action.type === 'ADJUST_SANXIANG') return action.delta > 0 ? -5 : 3
      return 0
    }
  }
}

function pickMemorialChoice(
  strategy: BotStrategyId,
  state: GameState,
  memorial: Memorial,
  rng: () => number,
): MemorialChoice {
  const eligible = getEligibleChoices(state, memorial)
  let best = eligible[0]
  let bestScore = -Infinity

  for (const choice of eligible) {
    let score = 0
    for (const action of choice.actions) {
      score += scoreActionForStrategy(strategy, state, action)
    }

    // Tone bias per persona
    if (strategy === 'passive') {
      if (choice.tone === 'compromise') score += 8
      if (choice.tone === 'harsh' || choice.tone === 'impulsive') score -= 6
    } else if (strategy === 'sanxiang_hawk') {
      if (choice.tone === 'harsh' || choice.tone === 'impulsive') score += 5
      if (choice.tone === 'compromise') score -= 4
    } else if (strategy === 'reformer') {
      if (choice.tone === 'audit_reveal') score += 16
      if (choice.tone === 'rational') score += 7
      if (choice.tone === 'impulsive') score -= 9
    } else if (strategy === 'iron_hongwu') {
      if (choice.tone === 'audit_reveal') score += 14
      if (choice.tone === 'harsh' || choice.tone === 'impulsive') score += 7
      if (choice.tone === 'compromise') score -= 6
    } else if (strategy === 'peace_south') {
      if (choice.tone === 'audit_reveal') score += 9
      if (choice.tone === 'rational') score += 4
      if (choice.tone === 'impulsive') score -= 7
    }

    // Seeded human-like jitter so Monte Carlo runs explore distinct paths
    score += (rng() - 0.5) * 4.5

    if (score > bestScore) {
      bestScore = score
      best = choice
    }
  }

  return best
}

function pickBestMinisterForOffice(
  state: GameState,
  office: OfficeId,
  avoidRivals: boolean,
  minIntegrity: number,
  rng: () => number,
): Minister | null {
  const candidates = Object.values(state.ministers).filter(
    (m) =>
      (m.status === 'idle' || m.status === 'dismissed') &&
      m.availableFromTurn <= state.turn &&
      m.integrity >= minIntegrity,
  )
  if (candidates.length === 0) return null

  const sittingIds = (Object.values(state.offices) as Array<string | null>).filter(
    (id): id is string => Boolean(id && id !== state.offices[office]),
  )

  let best: Minister | null = null
  let bestScore = -Infinity
  for (const cand of candidates) {
    let score = cand.ability * 1.1 + cand.integrity * 0.75 + cand.loyalty * 0.4
    if (cand.preferredOffices.includes(office)) score += 22
    if (cand.faction === 'pragmatists') score += 8

    if (avoidRivals) {
      let rivalHits = 0
      for (const sid of sittingIds) {
        const sitting = state.ministers[sid]
        if (sitting && (cand.rivals?.includes(sid) || sitting.rivals?.includes(cand.id))) {
          rivalHits++
        }
      }
      score -= rivalHits * 35
    }
    score += (rng() - 0.5) * 4

    if (score > bestScore) {
      bestScore = score
      best = cand
    }
  }
  return best
}

function applyDecree(state: GameState, actions: WhitelistedAction[]): GameState {
  if (state.actionPoints < 1 || state.ending) return state
  const report = executeActions(state, actions)
  const next = report.state
  next.actionPoints = Math.max(0, next.actionPoints - 1)
  const ending = evaluateEndings(next)
  if (ending) next.ending = ending
  return next
}

function estimateCentralAttackWinScore(state: GameState): number {
  const centralGarrison = computeRegionGarrisonPower(state, 'central')
  const cmdId = state.offices.rebel_commander
  const cmdAbility = cmdId && state.ministers[cmdId] ? state.ministers[cmdId].ability : 45
  return centralGarrison * 0.52 + cmdAbility * 0.5 - state.armies.qinjun.arrearsMonths * 3
}

function executeStrategyDecrees(
  strategy: BotStrategyId,
  initialState: GameState,
  rng: () => number,
  counters: { redeployments: number },
): GameState {
  let state = initialState
  const maxSteps = state.actionPoints

  for (let step = 0; step < maxSteps; step++) {
    if (state.actionPoints < 1 || state.ending) break

    if (strategy === 'passive') {
      // Passive ruler neglects statecraft; occasionally rests if tired
      if (state.emperor.health < 55 && rng() < 0.5) {
        state = applyDecree(state, [
          { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        ])
      } else {
        break
      }
      continue
    }

    if (strategy === 'sanxiang_hawk') {
      // 1. Crank Sanxiang to max level 3 immediately
      if (state.fiscal.sanxiangLevel < 3) {
        state = applyDecree(state, [{ type: 'ADJUST_SANXIANG', delta: 1 }])
        continue
      }
      // 2. Keep emperor barely alive
      if (state.emperor.health < 35) {
        state = applyDecree(state, [
          { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        ])
        continue
      }
      // 3. Emergency silver via Neitang or paper money
      if (state.fiscal.taicang < 24 && state.fiscal.neitang >= 20) {
        state = applyDecree(state, [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }])
        continue
      }
      if (state.fiscal.taicang < 15 && state.fiscal.paperMoneyInflation < 60 && rng() < 0.45) {
        state = applyDecree(state, [{ type: 'POLICY_TOGGLE', policy: 'issue_paper_money', value: true }])
        continue
      }
      // 4. Fill vacant or weak military offices (e.g. replace Yang He with Lu Xiangsheng / Sun Chuanting)
      const milOffice = (['rebel_commander', 'liaodong_commander', 'war'] as OfficeId[]).find((o) => {
        const curId = state.offices[o]
        const cur = curId ? state.ministers[curId] : null
        return !cur || cur.ability < 70
      })
      if (milOffice) {
        const cand = pickBestMinisterForOffice(state, milOffice, false, 20, rng)
        const curId = state.offices[milOffice]
        const cur = curId ? state.ministers[curId] : null
        if (cand && (!cur || cand.ability >= cur.ability + 18)) {
          state = applyDecree(state, [{ type: 'APPOINT_MINISTER', ministerId: cand.id, office: milOffice }])
          continue
        }
      }
      // 5. Fund front armies when arrears build up
      const needyArmy: ArmyId | null =
        state.armies.guanning.arrearsMonths >= 4
          ? 'guanning'
          : state.armies.qinjun.arrearsMonths >= 4
            ? 'qinjun'
            : null
      if (needyArmy && state.fiscal.taicang >= 20) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: needyArmy, tier: 'small' }])
        continue
      }
      // 6. Hardline military attacks on both fronts
      if (state.rebelStrength >= 28 && (state.rebelStrength >= state.qingPressure - 10 || rng() < 0.55)) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
        ])
        continue
      }
      if (state.qingPressure >= 42) {
        state = applyDecree(state, [
          {
            type: 'MILITARY_OPERATION',
            target: 'qing',
            stance: rng() < 0.55 ? 'attack' : 'defend',
            tier: 'small',
          },
        ])
        continue
      }
      // Occasionally confiscate a corrupt official to pay troops
      const corruptSitting = (Object.values(state.offices) as Array<string | null>)
        .map((id) => (id ? state.ministers[id] : undefined))
        .find((m): m is Minister => Boolean(m && m.integrity < 30 && m.id !== 'wei_zhongxian'))
      if (corruptSitting && rng() < 0.35) {
        state = applyDecree(state, [
          { type: 'DISCIPLINE_MINISTER', ministerId: corruptSitting.id, measure: 'confiscate' },
        ])
        continue
      }
      break
    }

    if (strategy === 'reformer') {
      // 1. Protect emperor health & avoid high suspicion lockout
      if (state.emperor.health <= 46 || state.emperor.suspicion >= 58) {
        state = applyDecree(state, [
          { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        ])
        continue
      }

      // 2. Fill vacant offices or clean up early corrupt/rival incumbents for high executionEfficiency
      const officePriority: OfficeId[] = [
        'grand_secretary',
        'revenue',
        'rebel_commander',
        'liaodong_commander',
        'war',
        'director_ceremonial',
      ]
      let appointed = false
      for (const office of officePriority) {
        const curId = state.offices[office]
        const cur = curId ? state.ministers[curId] : null
        // Don't touch Wei Zhongxian on Turn 1 (historical probe handles him)
        if (office === 'director_ceremonial' && curId === 'wei_zhongxian' && state.turn <= 2) {
          continue
        }
        const isWeakOrCorrupt =
          !cur ||
          cur.integrity < 45 ||
          cur.ability < 65 ||
          (office === 'grand_secretary' && cur.ability < 75)
        const hasRivalGridlock =
          Boolean(cur) &&
          computeExecutionEfficiency(state) < 0.8 &&
          getActiveRivalConflicts(state).some((p) => p.a.id === cur?.id || p.b.id === cur?.id)

        if (isWeakOrCorrupt || hasRivalGridlock) {
          const best = pickBestMinisterForOffice(state, office, true, 65, rng)
          if (best && (!cur || best.ability + best.integrity > cur.ability + cur.integrity + 25 || hasRivalGridlock)) {
            state = applyDecree(state, [{ type: 'APPOINT_MINISTER', ministerId: best.id, office }])
            appointed = true
            break
          }
        }
      }
      if (appointed) continue

      // 3. Emergency Neitang -> Taicang transfer before deficit spirals
      const forecast = estimateQuarterlyFinance(state)
      if (
        (state.fiscal.taicang < 32 || state.fiscal.taicang + forecast.net < 10) &&
        state.fiscal.neitang >= 28
      ) {
        state = applyDecree(state, [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }])
        continue
      }

      // 4. Protect Grand Canal lifeline (< 58)
      if (state.grainCanalHealth < 58 && state.fiscal.taicang >= 16) {
        state = applyDecree(state, [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
          { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
        ])
        continue
      }

      // 5. Smart cross-region army redeployment ("拆东墙补西墙")
      const guanning = state.armies.guanning
      const rebelUrgent =
        state.rebelStrength >= 54 ||
        getRebelNodeIndex(state.rebelCampaign.currentNode) >= 3
      const qingSafe = state.qingPressure <= 48 && state.regions.liaodong.control >= 46
      if (!guanning.inTransitTo && guanning.region === 'liaodong' && rebelUrgent && qingSafe) {
        state = applyDecree(state, [{ type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'central' }])
        counters.redeployments++
        continue
      }
      if (
        !guanning.inTransitTo &&
        guanning.region === 'central' &&
        (state.qingPressure >= 54 || state.rebelStrength <= 28 || state.regions.liaodong.control <= 42)
      ) {
        state = applyDecree(state, [{ type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'liaodong' }])
        counters.redeployments++
        continue
      }
      // Pull Nanjing militia up to Central if crisis escalates
      const militia = state.armies.militia
      if (
        !militia.inTransitTo &&
        militia.region === 'nanjing' &&
        (state.rebelStrength >= 48 || state.regions.central.control <= 50) &&
        state.regions.nanjing.control >= 68
      ) {
        state = applyDecree(state, [{ type: 'REDEPLOY_ARMY', army: 'militia', destination: 'central' }])
        counters.redeployments++
        continue
      }

      // 6. Pay front armies before arrears hit 5+
      const armyToFund: ArmyId | null =
        state.armies.guanning.arrearsMonths >= 4
          ? 'guanning'
          : state.armies.qinjun.arrearsMonths >= 4
            ? 'qinjun'
            : state.armies.jingying.arrearsMonths >= 5
              ? 'jingying'
              : null
      if (armyToFund && state.fiscal.taicang >= 24) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: armyToFund, tier: 'small' }])
        continue
      }

      // 7. Relieve disaster in Central / Jingji before famine turns into rebels
      if (state.regions.central.disaster >= 54 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }])
        continue
      }
      if (state.regions.jingji.disaster >= 60 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'RELIEF_DISASTER', region: 'jingji', tier: 'small' }])
        continue
      }

      // 8. Systematically push & de-escalate multi-stage reforms!
      const reformOrder: ReformId[] = [
        'maritime_trade',
        'commercial_tax',
        'clan_stipend_cut',
        'western_firearms',
        'jingying_overhaul',
      ]
      const hotReform = reformOrder
        .map((id) => state.reforms[id])
        .find((r) => r.status !== 'enacted' && (r.status === 'stalled' || (r.status === 'pushing' && r.resistance >= 52)))
      if (hotReform && state.fiscal.taicang >= 10) {
        state = applyDecree(state, [
          { type: 'ADVANCE_REFORM', reform: hotReform.id, stance: 'compromise', tier: 'medium' },
        ])
        continue
      }
      const pushingCount = REFORM_IDS.filter((id) => state.reforms[id].status === 'pushing').length
      const nextReform = reformOrder
        .map((id) => state.reforms[id])
        .find((r) => r.status === 'pushing' || (r.status !== 'enacted' && pushingCount < 2))
      if (nextReform && state.fiscal.taicang >= 18) {
        const stance = nextReform.resistance >= 46 ? 'compromise' : 'push'
        state = applyDecree(state, [
          { type: 'ADVANCE_REFORM', reform: nextReform.id, stance, tier: 'medium' },
        ])
        continue
      }

      // 9. Lower Sanxiang once fiscal reforms are enacted and taicang is comfortable
      if (
        state.fiscal.sanxiangLevel > 0 &&
        countEnactedReforms(state) >= 2 &&
        state.fiscal.taicang >= 75 &&
        forecast.net >= 5
      ) {
        state = applyDecree(state, [{ type: 'ADJUST_SANXIANG', delta: -1 }])
        continue
      }

      // 10. Two-front active stabilization
      if (state.qingPressure >= 44 && computeRegionGarrisonPower(state, 'liaodong') >= 30) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
        ])
        continue
      }
      if (state.rebelStrength >= 24 && estimateCentralAttackWinScore(state) >= 50) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
        ])
        continue
      }
      if (state.regions.central.disaster >= 32 && state.fiscal.taicang >= 35) {
        state = applyDecree(state, [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }])
        continue
      }
      break
    }

    if (strategy === 'iron_hongwu') {
      // 1. Keep health from hitting 0
      if (state.emperor.health <= 32) {
        state = applyDecree(state, [
          { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        ])
        continue
      }
      // 2. Confiscate corrupt incumbents to refill Neitang (classic Hongwu ATM)
      const corruptTarget = (Object.keys(state.offices) as OfficeId[])
        .map((o) => state.offices[o])
        .filter((id): id is string => Boolean(id))
        .map((id) => state.ministers[id])
        .find((m) => m.integrity < 45 && !(m.id === 'wei_zhongxian' && state.turn <= 2))
      if (corruptTarget && (state.fiscal.neitang < 140 || state.chillingEffect < 65)) {
        state = applyDecree(state, [
          { type: 'DISCIPLINE_MINISTER', ministerId: corruptTarget.id, measure: 'confiscate' },
        ])
        continue
      }
      // 3. Fill vacant or weak military/revenue offices with capable ministers
      const officeToFill = (
        ['rebel_commander', 'liaodong_commander', 'grand_secretary', 'revenue', 'war', 'director_ceremonial'] as OfficeId[]
      ).find((o) => {
        const curId = state.offices[o]
        const cur = curId ? state.ministers[curId] : null
        if (o === 'director_ceremonial' && curId === 'wei_zhongxian' && state.turn <= 2) return false
        return !cur || (o === 'rebel_commander' && cur.ability < 72)
      })
      if (officeToFill) {
        const cand = pickBestMinisterForOffice(state, officeToFill, false, 45, rng)
        if (cand) {
          state = applyDecree(state, [{ type: 'APPOINT_MINISTER', ministerId: cand.id, office: officeToFill }])
          continue
        }
      }
      // 4. Transfer confiscated Neitang wealth into Taicang
      if (state.fiscal.taicang < 38 && state.fiscal.neitang >= 35) {
        state = applyDecree(state, [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }])
        continue
      }
      // 5. Fund front armies so they don't mutiny & stay battle-ready
      if (state.armies.guanning.arrearsMonths >= 4 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: 'guanning', tier: 'small' }])
        continue
      }
      if (state.armies.qinjun.arrearsMonths >= 4 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: 'qinjun', tier: 'small' }])
        continue
      }
      // 6. Relieve Central disaster before rebels snowball uncontrollably
      if (state.regions.central.disaster >= 54 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }])
        continue
      }
      // 7. Force-push fiscal & Jingying reforms relentlessly
      const ironReforms: ReformId[] = [
        'commercial_tax',
        'maritime_trade',
        'clan_stipend_cut',
        'jingying_overhaul',
      ]
      const targetRef = ironReforms
        .map((id) => state.reforms[id])
        .find((r) => r.status !== 'enacted')
      if (targetRef && state.fiscal.taicang >= 18) {
        const stance = targetRef.status === 'stalled' || targetRef.resistance >= 60 ? 'compromise' : 'push'
        state = applyDecree(state, [
          { type: 'ADVANCE_REFORM', reform: targetRef.id, stance, tier: 'medium' },
        ])
        continue
      }
      // 8. Military suppression on both fronts + canal guard
      if (state.grainCanalHealth < 50 && state.fiscal.taicang >= 16) {
        state = applyDecree(state, [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
          { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
        ])
        continue
      }
      if (state.rebelStrength >= 30 && estimateCentralAttackWinScore(state) >= 50) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
        ])
        continue
      }
      if (state.qingPressure >= 48 && computeRegionGarrisonPower(state, 'liaodong') >= 30) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
        ])
        continue
      }
      break
    }

    if (strategy === 'peace_south') {
      // 1. Health & suspicion care
      if (state.emperor.health <= 40) {
        state = applyDecree(state, [
          { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        ])
        continue
      }
      // 2. Secure Nanjing southern fallback early (>= 72 southernPrep)
      if (state.southernPrep < 72 && state.turn >= 4 && state.emperor.prestige >= 25) {
        state = applyDecree(state, [{ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true }])
        continue
      }
      // 3. Open maritime trade for sea escape / income
      if (state.reforms.maritime_trade.status !== 'enacted' && state.fiscal.taicang >= 18) {
        const stance = state.reforms.maritime_trade.resistance >= 50 ? 'compromise' : 'push'
        state = applyDecree(state, [
          { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance, tier: 'medium' },
        ])
        continue
      }
      // 4. Fill vacant offices cleanly
      const vacant = (Object.keys(state.offices) as OfficeId[]).find((o) => !state.offices[o])
      if (vacant) {
        const cand = pickBestMinisterForOffice(state, vacant, true, 55, rng)
        if (cand) {
          state = applyDecree(state, [{ type: 'APPOINT_MINISTER', ministerId: cand.id, office: vacant }])
          continue
        }
      }
      // 5. Neitang bridge & canal protection
      if (state.fiscal.taicang < 30 && state.fiscal.neitang >= 28) {
        state = applyDecree(state, [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }])
        continue
      }
      if (state.grainCanalHealth < 55 && state.fiscal.taicang >= 16) {
        state = applyDecree(state, [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
          { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
        ])
        continue
      }
      // 6. If secretPeaceActive is on, pull Guanning to Central to wipe out rebels for chanyuan_peace!
      if (
        state.secretPeaceActive &&
        !state.armies.guanning.inTransitTo &&
        state.armies.guanning.region === 'liaodong' &&
        state.rebelStrength > 22
      ) {
        state = applyDecree(state, [{ type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'central' }])
        counters.redeployments++
        continue
      }
      // 7. Crush rebels & relieve Central China to satisfy chanyuan_peace (rebelStrength <= 22)
      if (state.armies.qinjun.arrearsMonths >= 4 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: 'qinjun', tier: 'small' }])
        continue
      }
      if (state.armies.guanning.arrearsMonths >= 5 && state.fiscal.taicang >= 22) {
        state = applyDecree(state, [{ type: 'FUND_ARMY', army: 'guanning', tier: 'small' }])
        continue
      }
      if (state.regions.central.disaster >= 55 && state.fiscal.taicang >= 20) {
        state = applyDecree(state, [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }])
        continue
      }
      if (state.rebelStrength > 20 && computeRegionGarrisonPower(state, 'central') >= 32) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
        ])
        continue
      }
      if (state.qingPressure >= 50 && !state.secretPeaceActive) {
        state = applyDecree(state, [
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
        ])
        continue
      }
      break
    }
  }

  return state
}

function classifyCollapseCause(state: GameState): CollapseCause {
  const ending = state.ending
  if (!ending) return 'none_survived'
  if (
    ending.id === 'chongzhen_revival' ||
    ending.id === 'western_modernization' ||
    ending.id === 'hongwu_reborn' ||
    ending.id === 'chanyuan_peace'
  ) {
    return 'none_survived'
  }
  if (ending.id === 'southern_ming' && state.turn >= state.maxTurns) {
    return 'none_survived'
  }
  if (state.emperor.health <= 0) return 'health_zero'
  if (ending.id === 'puppet_emperor') return 'puppet_eunuch'

  const rebelGateBreached =
    state.rebelCampaign?.currentNode === 'beijing_gate' &&
    (state.rebelCampaign?.nodeProgress ?? 0) >= 95 &&
    state.regions.jingji.control <= 35
  if (rebelGateBreached) return 'rebel_gate_breach'
  if (
    state.rebelStrength >= 96 &&
    state.regions.central.control <= 10 &&
    state.regions.jingji.control <= 35
  ) {
    return 'central_rebel_collapse'
  }
  if (state.qingPressure >= 95 && state.regions.liaodong.control <= 12) {
    return 'liaodong_qing_collapse'
  }
  return 'jingji_fell'
}

export function simulateSingleRun(
  strategy: BotStrategyId,
  difficulty: Difficulty,
  mandate: ImperialMandateId,
  seed: number,
): SingleRunRecord {
  const rng = createMulberry32(seed)
  let state = createInitialGameState(difficulty, mandate)

  let taicangSum = state.fiscal.taicang
  let neitangSum = state.fiscal.neitang
  let sampleCount = 1
  let peakTaicang = state.fiscal.taicang
  let hadCanalCrisis = false
  let hadLowEfficiency = false
  let hadArmyMutinyRisk = false
  let auditsLaunched = 0
  const counters = { redeployments: 0 }

  while (!state.ending && state.turn <= state.maxTurns) {
    // 1. Handle all memorials for this quarter
    for (let i = 0; i < state.memorials.length; i++) {
      if (state.ending) break
      let mem = state.memorials[i]
      if (mem.resolved) continue

      if (shouldAuditMemorial(strategy, state, mem, rng)) {
        const auditRep = executeActions(state, [
          { type: 'LAUNCH_SECRET_AUDIT', targetDesc: mem.title.slice(0, 12), costNeitang: true },
        ])
        state = auditRep.state
        state.memorials[i] = { ...state.memorials[i], audited: true }
        mem = state.memorials[i]
        auditsLaunched++
      }

      const choice = pickMemorialChoice(strategy, state, mem, rng)
      const report = executeActions(state, choice.actions)
      state = report.state
      state.memorials[i] = { ...state.memorials[i], resolved: true, chosenLabel: choice.stampText }
      advanceEventChainAfterResolution(state, mem, {
        decisionLabel: choice.label,
        outcomeSummary: choice.responseText,
        branchTag: choice.chainBranch,
      })

      const midEnding = evaluateEndings(state)
      if (midEnding) {
        state.ending = midEnding
        break
      }
    }

    if (state.ending) break

    // 2. Spend available Action Points on strategic decrees
    state = executeStrategyDecrees(strategy, state, rng, counters)
    if (state.ending) break

    // 3. Resolve Quarter
    state = resolveQuarter(state)

    // 3b. Resolve any triggered decisive battle cleanly instead of leaving it blocked
    if (!state.ending && state.activeBattle && !state.activeBattle.resolved) {
      const battle = state.activeBattle
      const commanderId = battle.defaultCommanderId
      const eunuchSupervised = strategy === 'iron_hongwu' && state.emperor.suspicion >= 72
      const tactics = ['fortify', 'encircle', 'blitz'] as const
      let bestTactic: (typeof tactics)[number] = 'encircle'
      let bestMargin = -999
      for (const tactic of tactics) {
        const prev = previewDecisiveBattle(state, battle, {
          commanderId,
          tactic,
          eunuchSupervised,
        })
        if (prev.margin > bestMargin) {
          bestMargin = prev.margin
          bestTactic = tactic
        }
      }
      const res = resolveDecisiveBattle(state, battle, {
        commanderId,
        tactic: bestTactic,
        eunuchSupervised,
      })
      state = res.state
      state.activeBattle = null
      const battleEnding = evaluateEndings(state)
      if (battleEnding) {
        state.ending = battleEnding
      }
    }

    taicangSum += state.fiscal.taicang
    neitangSum += state.fiscal.neitang
    sampleCount++
    if (state.fiscal.taicang > peakTaicang) peakTaicang = state.fiscal.taicang
    if (state.grainCanalHealth < 45) hadCanalCrisis = true
    if (state.executionEfficiency < 0.72) hadLowEfficiency = true
    if (Object.values(state.armies).some((a) => a.arrearsMonths >= 8 || a.supplyStatus === 'cut')) {
      hadArmyMutinyRisk = true
    }

    if (state.ending) break

    // 4. Assemble next turn memorials (syncing historical, side IDs, and spawned event chains)
    const assembled = assembleTurnMemorials(state)
    state.memorials = assembled.memorials
    state.triggeredEventIds = [...state.triggeredEventIds, ...assembled.newlyTriggeredEventIds]
    state.triggeredSideMemorialIds = [
      ...state.triggeredSideMemorialIds,
      ...assembled.newlyTriggeredSideMemorialIds,
    ]
    if (assembled.newlySpawnedChains.length > 0) {
      state.activeEventChains = [
        ...(state.activeEventChains ?? []),
        ...assembled.newlySpawnedChains,
      ]
    }
  }

  const finalEnding = state.ending ?? evaluateEndings(state)
  const endingId: EndingId = finalEnding?.id ?? 'southern_ming'
  const isBreakthrough = BREAKTHROUGH_ENDINGS.has(endingId)
  const isTriumph = TRIUMPH_ENDINGS.has(endingId)
  const survived67 =
    (state.turn >= 67 && isBreakthrough) || endingId === 'chanyuan_peace'

  return {
    strategy,
    difficulty,
    mandate,
    seed,
    finalTurn: state.turn,
    survived67,
    isBreakthrough,
    isTriumph,
    endingId,
    collapseCause: classifyCollapseCause(state),
    finalTaicang: Math.round(state.fiscal.taicang),
    finalNeitang: Math.round(state.fiscal.neitang),
    avgTaicang: Math.round(taicangSum / sampleCount),
    avgNeitang: Math.round(neitangSum / sampleCount),
    peakTaicang: Math.round(peakTaicang),
    enactedReforms: countEnactedReforms(state),
    rebelNode: state.rebelCampaign.currentNode,
    rebelNodeIndex: getRebelNodeIndex(state.rebelCampaign.currentNode),
    executedCount: state.executedMinisterNames.length,
    hadCanalCrisis,
    hadLowEfficiency,
    hadArmyMutinyRisk,
    redeployments: counters.redeployments,
    auditsLaunched,
  }
}

export function aggregateCell(
  strategy: BotStrategyId,
  difficulty: Difficulty,
  records: SingleRunRecord[],
): CellAggregate {
  const runs = records.length
  const mean = (fn: (r: SingleRunRecord) => number) =>
    runs > 0 ? records.reduce((s, r) => s + fn(r), 0) / runs : 0

  const endingCounts = new Map<EndingId, number>()
  const causeCounts = new Map<CollapseCause, number>()
  for (const r of records) {
    endingCounts.set(r.endingId, (endingCounts.get(r.endingId) ?? 0) + 1)
    causeCounts.set(r.collapseCause, (causeCounts.get(r.collapseCause) ?? 0) + 1)
  }

  const top3Endings = Array.from(endingCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, count]) => ({ id, count, pct: Math.round((count / runs) * 100) }))

  const collapseCauses = Array.from(causeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cause, count]) => ({ cause, count, pct: Math.round((count / runs) * 100) }))

  const avgNodeIdx = mean((r) => r.rebelNodeIndex)
  const roundedIdx = Math.min(REBEL_ROUTE_ORDER.length - 1, Math.max(0, Math.round(avgNodeIdx)))

  return {
    strategy,
    difficulty,
    runs,
    avgSurvivalTurns: Number(mean((r) => r.finalTurn).toFixed(1)),
    survival67Rate: Math.round(mean((r) => (r.survived67 ? 100 : 0))),
    breakthroughRate: Math.round(mean((r) => (r.isBreakthrough ? 100 : 0))),
    triumphRate: Math.round(mean((r) => (r.isTriumph ? 100 : 0))),
    top3Endings,
    avgTaicang: Math.round(mean((r) => r.avgTaicang)),
    avgNeitang: Math.round(mean((r) => r.avgNeitang)),
    avgPeakTaicang: Math.round(mean((r) => r.peakTaicang)),
    snowballRate: Math.round(mean((r) => (r.peakTaicang >= 300 ? 100 : 0))),
    avgEnactedReforms: Number(mean((r) => r.enactedReforms).toFixed(2)),
    avgRebelNodeIndex: Number(avgNodeIdx.toFixed(2)),
    avgRebelNodeLabel: REBEL_NODE_LABELS[REBEL_ROUTE_ORDER[roundedIdx]],
    avgExecutedCount: Number(mean((r) => r.executedCount).toFixed(2)),
    canalCrisisRate: Math.round(mean((r) => (r.hadCanalCrisis ? 100 : 0))),
    lowEfficiencyRate: Math.round(mean((r) => (r.hadLowEfficiency ? 100 : 0))),
    mutinyRiskRate: Math.round(mean((r) => (r.hadArmyMutinyRisk ? 100 : 0))),
    collapseCauses,
  }
}

/**
 * Runs the complete 200-game Monte Carlo balance simulation suite:
 * 5 strategies × 2 difficulties ('standard' & 'hell') × 20 runs per cell = 200 runs.
 * Within each 20-run cell, runs evenly cover all 5 starting mandates (4 seeded runs per mandate).
 */
export function runMonteCarloSuite(runsPerCell = 20, baseSeed = 162708): MonteCarloSuiteResult {
  const difficulties: Difficulty[] = ['standard', 'hell']
  const records: SingleRunRecord[] = []
  const aggregates: CellAggregate[] = []

  let runIndex = 0
  for (const strategy of BOT_STRATEGIES) {
    for (const difficulty of difficulties) {
      const cellRecords: SingleRunRecord[] = []
      for (let i = 0; i < runsPerCell; i++) {
        const mandate = ALL_MANDATES[i % ALL_MANDATES.length]
        const seed = baseSeed + runIndex * 7919 + i * 131
        const rec = simulateSingleRun(strategy, difficulty, mandate, seed)
        records.push(rec)
        cellRecords.push(rec)
        runIndex++
      }
      aggregates.push(aggregateCell(strategy, difficulty, cellRecords))
    }
  }

  return {
    totalRuns: records.length,
    runsPerCell,
    records,
    aggregates,
  }
}

export function formatBalanceReport(suite: MonteCarloSuiteResult): string {
  const lines: string[] = []
  lines.push(
    `=== 《崇祯模拟器 V2.5》蒙特卡洛数值平衡仿真报告（总计 ${suite.totalRuns} 局，每组 ${suite.runsPerCell} 局）===`,
  )
  lines.push('')
  lines.push(
    '| 策略 | 难度 | 均存活季 | 67季存活率 | 综合破局率 | 均太仓/内帑(峰值太仓) | 均成变法 | 流寇均抵城池 | Top 3 结局分布 | 崩盘主因分布 |',
  )
  lines.push('| --- | --- | ---: | ---: | ---: | --- | ---: | --- | --- | --- |')

  for (const agg of suite.aggregates) {
    const stratLabel = `${BOT_STRATEGY_LABELS[agg.strategy]}(${agg.strategy})`
    const diffLabel = agg.difficulty === 'hell' ? '历史炼狱' : '标准正史'
    const endingsText = agg.top3Endings
      .map((e) => `${ENDING_SHORT_LABELS[e.id]} ${e.pct}%`)
      .join(' / ')
    const causesText = agg.collapseCauses
      .slice(0, 2)
      .map((c) => `${COLLAPSE_CAUSE_LABELS[c.cause]} ${c.pct}%`)
      .join(' / ')

    lines.push(
      `| ${stratLabel} | ${diffLabel} | ${agg.avgSurvivalTurns} | ${agg.survival67Rate}% | ${agg.breakthroughRate}% | ${agg.avgTaicang}/${agg.avgNeitang} (峰${agg.avgPeakTaicang}) | ${agg.avgEnactedReforms} | ${agg.avgRebelNodeLabel}(${agg.avgRebelNodeIndex}) | ${endingsText} | ${causesText} |`,
    )
  }

  lines.push('')
  lines.push('--- 系统病理触发率与专项指标 ---')
  for (const agg of suite.aggregates) {
    lines.push(
      `- [${BOT_STRATEGY_LABELS[agg.strategy]} · ${agg.difficulty}] 漕运<45率:${agg.canalCrisisRate}% | 政令<72%率:${agg.lowEfficiencyRate}% | 欠饷/断粮险率:${agg.mutinyRiskRate}% | 太仓破300滚雪球率:${agg.snowballRate}% | 均诛杀重臣:${agg.avgExecutedCount}人`,
    )
  }

  lines.push('')
  lines.push('--- 先帝遗诏（5 种开局特质）跨策略破局率对比 ---')
  for (const mandate of ALL_MANDATES) {
    const stdRecs = suite.records.filter((r) => r.mandate === mandate && r.difficulty === 'standard')
    const hellRecs = suite.records.filter((r) => r.mandate === mandate && r.difficulty === 'hell')
    const stdRate = Math.round(
      (stdRecs.filter((r) => r.isBreakthrough).length / Math.max(1, stdRecs.length)) * 100,
    )
    const hellRate = Math.round(
      (hellRecs.filter((r) => r.isBreakthrough).length / Math.max(1, hellRecs.length)) * 100,
    )
    const stdTurn = (
      stdRecs.reduce((s, r) => s + r.finalTurn, 0) / Math.max(1, stdRecs.length)
    ).toFixed(1)
    const hellTurn = (
      hellRecs.reduce((s, r) => s + r.finalTurn, 0) / Math.max(1, hellRecs.length)
    ).toFixed(1)
    lines.push(
      `- ${mandate}: 标准破局 ${stdRate}% (均活 ${stdTurn} 季) | 炼狱破局 ${hellRate}% (均活 ${hellTurn} 季)`,
    )
  }

  // Canonical-only reformer & iron_hongwu & peace_south check
  lines.push('')
  lines.push('--- 纯正史危局 (canonical_crisis) 分策略表现 ---')
  for (const strategy of BOT_STRATEGIES) {
    for (const difficulty of ['standard', 'hell'] as const) {
      const sub = suite.records.filter(
        (r) =>
          r.strategy === strategy && r.difficulty === difficulty && r.mandate === 'canonical_crisis',
      )
      const rate = Math.round(
        (sub.filter((r) => r.isBreakthrough).length / Math.max(1, sub.length)) * 100,
      )
      const avgT = (sub.reduce((s, r) => s + r.finalTurn, 0) / Math.max(1, sub.length)).toFixed(1)
      const ends = sub.map((r) => ENDING_SHORT_LABELS[r.endingId]).join(',')
      lines.push(`- ${strategy}/${difficulty}: 破局 ${rate}% (均活 ${avgT} 季) [${ends}]`)
    }
  }

  return lines.join('\n')
}

// Standalone CLI execution guard (skipped when imported inside Vitest)
const maybeProcess = (
  globalThis as {
    process?: { env?: Record<string, string | undefined>; argv?: string[] }
  }
).process
const isVitest = Boolean(maybeProcess?.env?.VITEST)
const isMainModule =
  Array.isArray(maybeProcess?.argv) &&
  maybeProcess.argv.some((arg: string) => arg.includes('simulateBalance'))

if (!isVitest && isMainModule) {
  const suite = runMonteCarloSuite(20, 162708)
  console.log(formatBalanceReport(suite))
}

