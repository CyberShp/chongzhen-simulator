import { donationReceipt, GUANNING_DONATION } from './chainOrders'
import { fundingPosition, isZhouEstate, liaodongAttack, storyFunds } from './storyFunds'
import { applyMinisterFate, personnelBlockReason } from './personnel'
import { activeProtest, commissionMembers, dismissInvalidSessions, petitionForAlly } from './courtPolitics'
import { clamp, formatImperialDate, OFFICE_LABELS } from './dateUtils'
import { arrearsTotal, effectiveArrears, payArmyDebt } from './payroll'
import { advanceReform, applyLegacyPolicyToggleToReform, resolveReformCrisis } from './reforms'
import type {
  ActionTier,
  ExecutionReport,
  GameState,
  MemoryRecord,
  Minister,
  OfficeId,
  WhitelistedAction,
} from './types'
import {
  applyCombatLosses,
  computeRegionGarrisonPower,
  getMilitaryBlockReason,
  getStationedArmies,
  operationRegion,
  pushBackRebelCampaign,
  redeployArmy,
} from './warfare'

export const SILVER_TIERS: Record<ActionTier, number> = {
  tiny: 12,
  small: 28,
  medium: 55,
  large: 95,
}

export const SOUTHERN_PREP_COST = 20

export function recuperationOrders(): WhitelistedAction[] {
  return [
    { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
    { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -6 },
    { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -4 },
    { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -3 },
  ]
}

export function getMilitaryCosts(tier: ActionTier) {
  return {
    relief: Math.round(SILVER_TIERS[tier] * 0.7),
    fund: Math.round(SILVER_TIERS[tier] * 0.8),
    fortify: { tiny: 10, small: 18, medium: 30, large: 48 }[tier],
    drill: { tiny: 10, small: 18, medium: 28, large: 42 }[tier],
  }
}

const STAT_TIERS: Record<ActionTier, number> = {
  tiny: 4,
  small: 8,
  medium: 14,
  large: 22,
}

const ARMY_ARREARS_RELIEF: Record<ActionTier, number> = {
  tiny: 1,
  small: 2,
  medium: 4,
  large: 6,
}

export function cloneGameState(state: GameState): GameState {
  return structuredClone(state)
}

export function appendCourtMemory(
  state: GameState,
  entry: {
    kind: MemoryRecord['kind']
    involvedIds: string[]
    summary: string
    weight?: number
  },
): void {
  const dateLabel = formatImperialDate(state.turn)
  const cleanInvolved = Array.from(new Set(entry.involvedIds.filter(Boolean)))
  const record: MemoryRecord = {
    id: `mem_${state.turn}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    turn: state.turn,
    dateLabel,
    kind: entry.kind,
    involvedIds: cleanInvolved,
    summary: entry.summary,
    weight: clamp(Math.round(entry.weight ?? 7), 1, 10),
  }
  state.courtMemories = [record, ...(state.courtMemories ?? [])].slice(0, 60)
}

/**
 * Finds all pairs of active office-holders who are mutual or declared political rivals.
 */
export function getActiveRivalConflicts(
  state: GameState,
): Array<{ a: Minister; b: Minister }> {
  const officeMinisters: Minister[] = []
  const seenIds = new Set<string>()
  for (const officeId of Object.keys(state.offices) as OfficeId[]) {
    const mid = state.offices[officeId]
    if (!mid || seenIds.has(mid)) continue
    const minister = state.ministers[mid]
    if (minister && minister.status === 'active') {
      seenIds.add(mid)
      officeMinisters.push(minister)
    }
  }

  const commission = commissionMembers(state)
  const pairs: Array<{ a: Minister; b: Minister }> = []
  for (let i = 0; i < officeMinisters.length; i += 1) {
    const a = officeMinisters[i]
    for (let j = i + 1; j < officeMinisters.length; j += 1) {
      const b = officeMinisters[j]
      if (commission?.includes(a) && commission.includes(b)) continue
      if (a.rivals?.includes(b.id) || b.rivals?.includes(a.id)) {
        pairs.push({ a, b })
      }
    }
  }
  return pairs
}

/**
 * Finds all pairs of active office-holders who are mutual or declared political allies.
 */
export function getActiveAllySynergies(
  state: GameState,
): Array<{ a: Minister; b: Minister }> {
  const officeMinisters: Minister[] = []
  const seenIds = new Set<string>()
  for (const officeId of Object.keys(state.offices) as OfficeId[]) {
    const mid = state.offices[officeId]
    if (!mid || seenIds.has(mid)) continue
    const minister = state.ministers[mid]
    if (minister && minister.status === 'active') {
      seenIds.add(mid)
      officeMinisters.push(minister)
    }
  }

  const commission = commissionMembers(state)
  const pairs: Array<{ a: Minister; b: Minister }> = []
  for (let i = 0; i < officeMinisters.length; i += 1) {
    const a = officeMinisters[i]
    for (let j = i + 1; j < officeMinisters.length; j += 1) {
      const b = officeMinisters[j]
      if ((commission?.includes(a) && commission.includes(b)) || a.allies?.includes(b.id) || b.allies?.includes(a.id)) {
        pairs.push({ a, b })
      }
    }
  }
  return pairs
}

export function computeCorruptionRate(state: GameState): number {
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
  // Higher eunuch influence slightly increases hidden skimming unless integrity is high
  const eunuchFactor = (state.factions.eunuch.influence - 40) * 0.0015
  // Iron-fist deterrence (high prestige + high chilling) actually suppresses petty skimming!
  const ironDeterrence = state.emperor.prestige >= 68 && state.chillingEffect >= 50
  const chillFactor = ironDeterrence ? -0.05 : state.chillingEffect * 0.0011
  const raw = 0.42 - avgIntegrity * 0.0038 + eunuchFactor + chillFactor
  return Number(clamp(raw, 0.06, 0.52).toFixed(3))
}

/**
 * Computes imperial decree execution efficiency (0.45 - 1.05).
 * Driven by Grand Secretary loyalty & ability, minimum faction satisfaction,
 * global chillingEffect, active political rival conflicts, and active ally synergies within the cabinet.
 */
export function computeExecutionEfficiency(state: GameState): number {
  let eff = 0.91

  // 1. Grand Secretary leadership
  const gsId = state.offices.grand_secretary
  const gs = gsId ? state.ministers[gsId] : undefined
  if (!gs || gs.status !== 'active') {
    eff -= 0.12
  } else {
    eff += (gs.loyalty - 60) * 0.0018 + (gs.ability - 60) * 0.0018
  }

  // 2. Faction minimum satisfaction (disgruntled faction drags down administration)
  const satisfactions = Object.values(state.factions).map((f) => f.satisfaction)
  const minSatisfaction = satisfactions.length > 0 ? Math.min(...satisfactions) : 50
  if (minSatisfaction < 40) {
    eff -= (40 - minSatisfaction) * 0.0048
  } else if (minSatisfaction >= 62) {
    eff += 0.04
  }

  // 3. Global chilling effect (fear breeds passive resistance, partially offset by high imperial prestige)
  if (state.chillingEffect > 35) {
    const prestigeOffset = state.emperor.prestige >= 70 ? 0.0024 : 0.0032
    eff -= (state.chillingEffect - 35) * prestigeOffset
  } else if (state.chillingEffect <= 20) {
    eff += 0.04
  }

  // 4. Active rival conflicts among sitting office-holders
  const rivalPairs = getActiveRivalConflicts(state)
  eff -= Math.min(0.24, rivalPairs.length * 0.06)

  // 5. Active ally synergies among sitting office-holders (+3% per pair, capped at +9%)
  const allyPairs = getActiveAllySynergies(state)
  eff += Math.min(0.09, allyPairs.length * 0.03)

  if (activeProtest(state)) eff -= 0.06
  return Number(clamp(eff, 0.45, 1.05).toFixed(2))
}

function recordSaboteurTick(state: GameState): void {
  const incumbents = (Object.values(state.offices) as Array<string | null>)
    .map((id) => (id ? state.ministers[id] : undefined))
    .filter((m): m is Minister => Boolean(m && m.status === 'active'))

  if (incumbents.length === 0) return
  incumbents.sort((a, b) => a.loyalty - b.loyalty)
  const culprit = incumbents[0]
  if (culprit && culprit.loyalty < 75) {
    culprit.sabotageCount = (culprit.sabotageCount ?? 0) + 1
  }
}

// A handwritten amount is a firm order. Only the suggested tiers can scale down.
export function exactPaymentBlock(state: GameState, a: WhitelistedAction, opening = state): string {
  if ((a.type !== 'FUND_ARMY' && a.type !== 'RELIEF_DISASTER' && a.type !== 'TRANSFER_NEITANG_TO_TAICANG') ||
      a.amount === undefined) return ''
  if (!Number.isSafeInteger(a.amount) || a.amount <= 0) return '银数须为正整数（万两），整道旨意未发。'
  const transfer = a.type === 'TRANSFER_NEITANG_TO_TAICANG'
  const balance = fundingPosition(opening, state, transfer ? 'neitang' : 'taicang')
  const cash = transfer ? state.fiscal.neitang : state.fiscal.taicang
  if (cash >= a.amount) return ''
  const item = transfer ? '补太仓' : a.type === 'FUND_ARMY' ? '补饷' : '赈灾'
  return `${balance}，${item}需 ${a.amount} 万两，尚缺 ${a.amount - cash} 万两。整道旨意未发。`
}

// Check in dispatch order. Only simulate a prefix when the next order can depend
// on it. This reuses actual receipts (leakage, confiscation, transfers and partial pay).
export function orderBlockReason(state: GameState, actions: readonly WhitelistedAction[]): string {
  let live = state
  let dirty = false
  for (const [i, a] of actions.entries()) {
    if (a.type === 'EMPEROR_TRAIT' || a.type === 'ADJUST_GLOBAL' || a.type === 'FACTION_SHIFT' ||
        a.type === 'RECORD_GRUDGE' || a.type === 'ADJUST_EXTERNAL_POWER' || a.type === 'ADJUST_ZHANG_THREAT') continue
    if (dirty) live = executeActions(state, actions.slice(0, i)).state
    dirty = true
    const blocked = getMilitaryBlockReason(live, a) || personnelBlockReason(live, a) ||
      exactPaymentBlock(live, a, state) || (a.type === 'SETTLE_STORY_FUNDS' && storyFunds(live, a.purpose, state).blocked) ||
      (isZhouEstate(a) && storyFunds(live, 'zhou_estate').blocked)
    if (blocked) return blocked
    if (a.type === 'LAUNCH_SECRET_AUDIT' && a.costNeitang !== false && live.fiscal.neitang < 8) return '内帑不足 8 万两，未遣东厂。'
    if ((a.type === 'TRANSFER_NEITANG_TO_TAICANG' ||
          (a.type === 'ALLOCATE_SILVER' && a.direction === 'spend' && a.treasury === 'neitang')) &&
        live.fiscal.neitang < 1) return '内帑无银，请先筹款或改拟。'
    if (live.fiscal.taicang < 1 &&
        (a.type === 'FUND_ARMY' || a.type === 'RELIEF_DISASTER' ||
          a.type === 'FORTIFY_REGION' || a.type === 'DRILL_ARMY' ||
          (a.type === 'ADVANCE_REFORM' && a.stance !== 'suspend' && live.reforms[a.reform].status !== 'enacted') ||
          (a.type === 'POLICY_TOGGLE' && a.policy === 'southern_prep' && a.value) ||
          (a.type === 'ALLOCATE_SILVER' && a.direction === 'spend' && a.treasury === 'taicang'))) {
      if (state.fiscal.taicang > 0) return fundingPosition(state, live, 'taicang') + '。请先筹款，或改拟从内帑拨银。'
      return '太仓无银，未发中旨。请先筹款，或改拟从内帑拨银。'
    }
  }
  return ''
}

export function executeActions(
  baseState: GameState,
  actions: WhitelistedAction[],
  options?: { maxActions?: number; provenByAudit?: boolean },
): ExecutionReport {
  const state = cloneGameState(baseState)
  const effectSummaries: string[] = []
  const warnings: string[] = []
  // Model orders are capped in the schema. A verified script can have more
  // than eight effects, especially when the player appends a transfer.
  const safeActions = options?.maxActions === undefined ? actions : actions.slice(0, options.maxActions)

  const initialEfficiency = computeExecutionEfficiency(state)
  state.executionEfficiency = initialEfficiency
  const hasSabotage = initialEfficiency < 0.72
  let sabotageWarned = false

  const warnSabotageOnce = (detail: string): void => {
    if (!sabotageWarned) {
      warnings.push(
        `内阁与地方阳奉阴违，政令折损（通达率 ${Math.round(initialEfficiency * 100)}%）：${detail}`,
      )
      recordSaboteurTick(state)
      sabotageWarned = true
    }
  }

  // Read the live balance for every order, including later orders in the same memorial.
  const payTaicang = (cost: number, purpose: string): number => {
    const paid = Math.min(cost, Math.max(0, Math.round(state.fiscal.taicang)))
    if (paid === 0) {
      warnings.push(`太仓无银，${purpose}未能执行（需 ${cost} 万两）`)
      return 0
    }
    state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)
    if (paid < cost) {
      warnings.push(`太仓不足，${purpose}应拨 ${cost} 万两，实拨 ${paid} 万两`)
    }
    return paid
  }

  for (const action of safeActions) {
    const invalid = exactPaymentBlock(state, action, baseState)
    if (invalid) return { state: cloneGameState(baseState), effectSummaries: [], warnings: [invalid] }
    const blocked = getMilitaryBlockReason(state, action) || personnelBlockReason(state, action)
    if (blocked) {
      // A scripted event and its rewards stand or fall together.
      if (action.type === 'SET_FLAG') return { state: cloneGameState(baseState), effectSummaries: [], warnings: [blocked] }
      warnings.push(blocked)
      continue
    }
    switch (action.type) {
      case 'ALLOCATE_SILVER': {
        const amount = SILVER_TIERS[action.tier]
        const label = action.treasury === 'taicang' ? '太仓' : '内帑'
        if (action.direction === 'spend') {
          const available = state.fiscal[action.treasury]
          if (available >= amount) {
            state.fiscal[action.treasury] = Math.round(available - amount)
            effectSummaries.push(`${label}支出 ${amount} 万两`)
          } else if (available > 0) {
            const actual = Math.round(available)
            state.fiscal[action.treasury] = 0
            state.emperor.prestige = clamp(state.emperor.prestige - 3, 0, 100)
            warnings.push(`${label}银两不足，仅勉强凑出 ${actual} 万两（原拟 ${amount} 万两）`)
            effectSummaries.push(`${label}竭泽支出 ${actual} 万两`)
          } else {
            state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
            warnings.push(`${label}已如洗，无银可拨，圣旨难以落实`)
          }
        } else {
          // Collect silver: capped and subject to corruption leakage & bureaucratic sabotage if taicang
          const leak =
            action.treasury === 'taicang' ? Math.round(amount * state.fiscal.corruptionRate * 0.5) : 0
          let net = Math.max(5, amount - leak)
          if (action.treasury === 'taicang' && hasSabotage) {
            const discounted = Math.max(4, Math.round(net * initialEfficiency))
            if (discounted < net) {
              warnSabotageOnce('州县推诿拖延催科，入库税银遭暗中折损！')
              net = discounted
            }
          }
          state.fiscal[action.treasury] = Math.round(state.fiscal[action.treasury] + net)
          effectSummaries.push(
            leak > 0 ? `${label}入账 ${net} 万两（官吏中饱 ${leak} 万两）` : `${label}入账 ${net} 万两`,
          )
        }
        break
      }

      case 'TRANSFER_NEITANG_TO_TAICANG': {
        const amount = action.amount ?? SILVER_TIERS[action.tier]
        const actual = Math.min(amount, Math.round(state.fiscal.neitang))
        if (actual <= 0) {
          warnings.push('内帑空虚，已无私银可贴补太仓')
        } else {
          state.fiscal.neitang = Math.round(state.fiscal.neitang - actual)
          state.fiscal.taicang = Math.round(state.fiscal.taicang + actual)
          state.emperor.prestige = clamp(state.emperor.prestige + (actual >= 50 ? 4 : actual >= 10 ? 2 : 0), 0, 100)
          effectSummaries.push(`发内帑 ${actual} 万两贴补太仓，朝野微感圣恩`)
        }
        break
      }

      case 'ADJUST_SANXIANG': {
        const next = clamp(state.fiscal.sanxiangLevel + action.delta, 0, 3) as 0 | 1 | 2 | 3
        if (next !== state.fiscal.sanxiangLevel) {
          state.fiscal.sanxiangLevel = next
          if (action.delta > 0) {
            state.peopleMorale = clamp(state.peopleMorale - 9, 0, 100)
            state.rebelStrength = clamp(state.rebelStrength + 6, 0, 100)
            effectSummaries.push(`三饷加派升至第 ${next} 级，太仓增收而天下怨沸`)
          } else {
            state.peopleMorale = clamp(state.peopleMorale + 8, 0, 100)
            state.rebelStrength = clamp(state.rebelStrength - 4, 0, 100)
            effectSummaries.push(`减免三饷至第 ${next} 级，民间稍得喘息`)
          }
        }
        break
      }

      case 'POLICY_TOGGLE': {
        if (
          action.policy === 'maritime_trade' ||
          action.policy === 'commercial_tax' ||
          action.policy === 'western_firearms'
        ) {
          const reformRes = applyLegacyPolicyToggleToReform(state, action.policy, action.value)
          effectSummaries.push(...reformRes.effectSummaries)
          warnings.push(...reformRes.warnings)
        } else if (action.policy === 'secret_peace') {
          const wasActive = state.secretPeaceActive
          state.secretPeaceActive = action.value
          if (action.value) {
            if (wasActive) {
              warnings.push('关外秘密议和本就在暗中推进，无须重复遣使')
            } else {
              state.peaceProgress = clamp(state.peaceProgress + 16, 0, 100)
              state.qingPressure = clamp(state.qingPressure - 6, 0, 100)
              state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
              effectSummaries.push('密遣使臣赴关外试探议和（若走漏风声，清议必沸）')
              const involved: string[] = ['donglin']
              if (state.offices.war) involved.push(state.offices.war)
              if (state.offices.grand_secretary) involved.push(state.offices.grand_secretary)
              appendCourtMemory(state, {
                kind: 'secret_peace',
                involvedIds: involved,
                summary: '陛下曾密诏兵部与关外试探停战款议，若为清议察觉必起轩然大波。',
                weight: 8,
              })
            }
          } else {
            if (wasActive) {
              state.peaceProgress = clamp(state.peaceProgress - 18, 0, 100)
              effectSummaries.push('断绝关外秘密和议，前番密约进度受损（议和 -18）')
              if (state.peaceProgress >= 10) {
                const involved: string[] = ['pragmatists']
                if (state.offices.war) involved.push(state.offices.war)
                appendCourtMemory(state, {
                  kind: 'broken_promise',
                  involvedIds: involved,
                  summary: '陛下中途骤然叫停关外秘议，经办密使与兵部重臣顿感君心难测。',
                  weight: 7,
                })
              }
            } else {
              effectSummaries.push('重申誓不与建奴两立，严拒关外和议')
            }
          }
        } else if (action.policy === 'southern_prep') {
          if (action.value) {
            const paid = payTaicang(SOUTHERN_PREP_COST, '南京留都整备')
            if (!paid) break
            const prepGain = Math.min(
              100 - state.southernPrep,
              paid >= SOUTHERN_PREP_COST ? 12 : paid >= 10 ? 7 : 4,
            )
            state.southernPrep += prepGain
            state.regions.nanjing.control = clamp(state.regions.nanjing.control + 5, 0, 100)
            state.regions.jingji.control = clamp(state.regions.jingji.control - 3, 0, 100)
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 8, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
            effectSummaries.push(
              `拨银 ${paid} 万两暗筹南京留都行宫与漕船（南迁筹备 +${prepGain}%，京师流言顿起）`,
            )
          } else {
            state.southernPrep = clamp(state.southernPrep - 10, 0, 100)
            effectSummaries.push('严斥南迁之议，明示君王死社稷')
          }
        } else if (action.policy === 'issue_paper_money') {
          if (action.value) {
            state.fiscal.taicang = Math.round(state.fiscal.taicang + 60)
            state.fiscal.paperMoneyInflation = clamp(state.fiscal.paperMoneyInflation + 24, 0, 100)
            state.peopleMorale = clamp(state.peopleMorale - 8, 0, 100)
            effectSummaries.push('强行颁行大明宝钞应急，太仓暂得 60 万两折银，然市井物价飞涨')
          }
        }
        break
      }

      case 'ADVANCE_REFORM': {
        const res = advanceReform(state, action.reform, action.stance, action.tier)
        effectSummaries.push(...res.effectSummaries)
        warnings.push(...res.warnings)
        break
      }

      case 'REDEPLOY_ARMY': {
        const res = redeployArmy(state, action.army, action.destination)
        effectSummaries.push(...res.effectSummaries)
        warnings.push(...res.warnings)
        break
      }

      case 'RELIEF_DISASTER': {
        const region = state.regions[action.region]
        const normalCost = getMilitaryCosts(action.tier).relief
        const cost = action.amount ?? normalCost
        const paid = payTaicang(cost, `${region.shortName}赈灾`)
        if (!paid) break
        const reliefPower = STAT_TIERS[action.tier] + 4
        const ratio = Math.min(1, paid / normalCost)
        const effFactor = hasSabotage ? initialEfficiency : 1
        const effPower = Math.max(
          3,
          Math.round(
            reliefPower *
              Math.max(0.35, ratio) *
              (1 - state.fiscal.corruptionRate * 0.45) *
              effFactor,
          ),
        )
        if (hasSabotage) {
          warnSabotageOnce(`${region.shortName}赈灾钱粮遭地方胥吏层层敷衍，实效大打折扣！`)
        }
        const disasterBefore = region.disaster
        region.disaster = clamp(region.disaster - effPower, 0, 100)
        region.control = clamp(region.control + Math.round(effPower * 0.45), 0, 100)
        state.peopleMorale = clamp(state.peopleMorale + Math.round(effPower * 0.5), 0, 100)
        if (action.region === 'central') {
          state.rebelStrength = clamp(state.rebelStrength - Math.round(effPower * 0.4), 0, 100)
        }
        effectSummaries.push(
          `${region.shortName}${action.purpose === 'quarantine' ? '隔离施药' : '放粮赈灾'}（拨银 ${paid} 万两），灾情缓解 ${disasterBefore - region.disaster} 点`,
        )
        break
      }

      case 'SETTLE_STORY_FUNDS': {
        const plan = storyFunds(state, action.purpose, baseState)
        if (plan.blocked) return { state: cloneGameState(baseState), effectSummaries: [], warnings: [plan.blocked] }
        state.fiscal.taicang += plan.taicangDelta
        if (action.purpose === 'zhou_raid') state.flags.zhou_kui_raid = true
        state.regions.jingji.disaster -= plan.relief
        effectSummaries.push(plan.receipt)
        break
      }

      case 'DELIVER_GUANNING_DONATION': {
        const army = state.armies.guanning
        const paid = payArmyDebt(army, GUANNING_DONATION, army.arrearsMonths)
        army.morale = clamp(army.morale + STAT_TIERS.tiny, 0, 100)
        effectSummaries.push(donationReceipt(paid))
        break
      }
      case 'FUND_ARMY': {
        const army = state.armies[action.army]
        const normalCost = getMilitaryCosts(action.tier).fund
        const cost = action.amount ?? normalCost
        const paid = payTaicang(cost, `${army.shortName}补饷`)
        if (!paid) break
        const ratio = Math.min(1, paid / normalCost)
        const effFactor = hasSabotage ? Math.max(0.65, initialEfficiency) : 1
        if (hasSabotage) {
          warnSabotageOnce(`户兵二部互相推诿，拨往${army.shortName}之军饷未能如数及时抵营！`)
        }
        const arrearsCut = Math.max(
          1,
          Math.round(ARMY_ARREARS_RELIEF[action.tier] * Math.max(0.3, ratio) * effFactor),
        )
        const arrearsBefore = army.arrearsMonths
        const delivered = Math.max(1, Math.round(paid * effFactor))
        const debtPaid = payArmyDebt(army, delivered, arrearsCut)
        army.morale = clamp(
          army.morale + Math.round(STAT_TIERS[action.tier] * Math.max(0.4, ratio) * effFactor),
          0,
          100,
        )
        army.loyalty = clamp(
          army.loyalty + Math.round(STAT_TIERS[action.tier] * 0.6 * Math.max(0.4, ratio) * effFactor),
          0,
          100,
        )
        army.strength = clamp(
          army.strength + Math.round(STAT_TIERS[action.tier] * 0.4 * Math.max(0.4, ratio) * effFactor),
          0,
          100,
        )
        effectSummaries.push(
          `${army.shortName}拨饷 ${paid} 万两，欠饷减 ${arrearsBefore - army.arrearsMonths} 月，尚欠 ${army.arrearsMonths} 月（${arrearsTotal(army)} 万两）。` +
          `清欠 ${debtPaid} 万两，犒军 ${delivered - debtPaid} 万两` +
          (delivered < paid ? `，转运耗损 ${paid - delivered} 万两` : ''),
        )
        break
      }

      case 'MILITARY_OPERATION': {
        const power = STAT_TIERS[action.tier]
        const region = operationRegion(action)
        const armies = getStationedArmies(state, region).filter((army) => army.strength > 0)
        const arrears = effectiveArrears(armies)
        if (action.target === 'qing') {
          if (action.stance === 'attack') {
            const { garrison, reason } = liaodongAttack(state)
            if (!reason) {
              state.qingPressure = clamp(state.qingPressure - (power + 4), 0, 100)
              state.regions.liaodong.control = clamp(state.regions.liaodong.control + power, 0, 100)
              effectSummaries.push(applyCombatLosses(armies, 6, 0))
              state.emperor.prestige = clamp(state.emperor.prestige + 6, 0, 100)
              effectSummaries.push(`辽东驻军出塞决战奏捷，后金威势挫损 ${power + 4} 点`)
            } else {
              state.qingPressure = clamp(state.qingPressure + 8, 0, 100)
              effectSummaries.push(applyCombatLosses(armies, 14, -12))
              state.emperor.suspicion = clamp(state.emperor.suspicion + 7, 0, 100)
              effectSummaries.push(
                garrison < 25
                  ? '辽东主力不在关外，仓促出击反遭建奴大败！'
                  : '辽东轻进失利，驻军折损惨重，建奴气焰更炽',
              )
            }
          } else if (action.stance === 'defend') {
            state.regions.liaodong.control = clamp(
              state.regions.liaodong.control + Math.round(power * 0.6),
              0,
              100,
            )
            state.qingPressure = clamp(state.qingPressure - Math.round(power * 0.55), 0, 100)
            for (const army of armies) army.morale = clamp(army.morale + 4, 0, 100)
            effectSummaries.push('敕令辽东驻军凭坚城大炮稳守，辽东防线趋稳')
          } else {
            state.peaceProgress = clamp(state.peaceProgress + power, 0, 100)
            state.qingPressure = clamp(state.qingPressure - Math.round(power * 0.6), 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
            effectSummaries.push('边关暗通款曲暂缓兵锋，然士林微辞渐起')
          }
        } else {
          // Rebels in central China (considers actual stationed garrison including redeployed Guanning!)
          const centralGarrison = computeRegionGarrisonPower(state, 'central')
          const commanderId = state.offices.rebel_commander
          const cmdAbility =
            commanderId && state.ministers[commanderId] ? state.ministers[commanderId].ability : 45
          if (action.stance === 'attack') {
            const winScore = centralGarrison * 0.52 + cmdAbility * 0.5 - arrears * 3
            if (winScore >= 50) {
              state.rebelStrength = clamp(state.rebelStrength - (power + 5), 0, 100)
              state.regions.central.rebelPresence = clamp(
                state.regions.central.rebelPresence - power,
                0,
                100,
              )
              state.regions.central.control = clamp(
                state.regions.central.control + Math.round(power * 0.7),
                0,
                100,
              )
              effectSummaries.push(applyCombatLosses(armies, 5, 0))
              const liberatedMsg = pushBackRebelCampaign(state, Math.round(power * 1.5))
              effectSummaries.push(
                liberatedMsg ?? `官军合围剿贼大捷，中原流寇声势骤减 ${power + 5} 点`,
              )
            } else {
              state.rebelStrength = clamp(state.rebelStrength + 7, 0, 100)
              effectSummaries.push(applyCombatLosses(armies, 11, -10))
              state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
              effectSummaries.push('中原催战冒进反遭流寇伏击，官军受挫')
            }
          } else if (action.stance === 'defend') {
            state.regions[region].control = clamp(
              state.regions[region].control + Math.round(power * 0.6),
              0,
              100,
            )
            state.rebelStrength = clamp(state.rebelStrength - Math.round(power * 0.45), 0, 100)
            pushBackRebelCampaign(state, Math.round(power * 0.8))
            effectSummaries.push(region === 'jingji' ? '京畿驻军分守九门，京师城防加固' : '中原坚壁清野、稳步进剿，流寇难越雷池')
          } else {
            // Pacify / 招抚
            if (state.regions.central.disaster < 55) {
              state.rebelStrength = clamp(state.rebelStrength - power, 0, 100)
              state.peopleMorale = clamp(state.peopleMorale + 6, 0, 100)
              pushBackRebelCampaign(state, Math.round(power * 0.9))
              effectSummaries.push('行抚贼安民之策，数部饥民受抚归农')
            } else {
              state.rebelStrength = clamp(state.rebelStrength + 6, 0, 100)
              state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
              effectSummaries.push('陕豫饥荒未解，流寇借受抚之机休整坐大、旋即复叛')
            }
          }
        }
        break
      }

      case 'FACTION_SHIFT': {
        const faction = state.factions[action.faction]
        const before = faction[action.stat]
        faction[action.stat] = clamp(before + STAT_TIERS[action.tier] * action.sign, 0, 100)
        const delta = faction[action.stat] - before
        const statName = action.stat === 'influence' ? '势力' : '满意度'
        effectSummaries.push(`${faction.shortName}${statName} ${delta > 0 ? '+' : ''}${delta}`)
        break
      }

      case 'DISCIPLINE_MINISTER': {
        let targetId = action.ministerId
        if (!targetId && action.office) {
          targetId = state.offices[action.office] ?? undefined
        }
        const minister = targetId ? state.ministers[targetId] : undefined
        if (!minister) break
        const faction = state.factions[minister.faction]
        const wasImprisoned = minister.status === 'imprisoned'
        const priorOfficeLabel = minister.office
          ? OFFICE_LABELS[minister.office]
          : wasImprisoned
            ? '诏狱在押旧臣'
            : faction.shortName
        const evidenceKey = `saboteur_exposed_${minister.id}`
        const hasEvidence = Boolean(state.flags[evidenceKey])

        if (!hasEvidence && !options?.provenByAudit &&
            ['dismiss', 'imprison', 'confiscate', 'execute'].includes(action.measure)) {
          const petition = petitionForAlly(state, minister)
          if (petition) {
            effectSummaries.push(petition)
            appendCourtMemory(state, {
              kind: 'factional_purge', involvedIds: [minister.id, state.protest!.ministerId], summary: petition,
            })
          }
        }

        if (action.measure === 'praise') {
          minister.loyalty = clamp(minister.loyalty + 14, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction + 6, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect - 5, 0, 100)
          effectSummaries.push(`御笔嘉奖${minister.name}，君臣稍得和睦`)
        } else if (action.measure === 'reprimand') {
          minister.loyalty = clamp(minister.loyalty - 8, 0, 100)
          state.emperor.prestige = clamp(state.emperor.prestige + 2, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 4, 0, 100)
          effectSummaries.push(`切责${minister.name}戴罪立功`)
        } else if (action.measure === 'dismiss') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'dismissed'
          minister.loyalty = clamp(minister.loyalty - 18, 0, 100)
          if (hasEvidence) {
            faction.satisfaction = clamp(faction.satisfaction - 4, 0, 100)
            state.chillingEffect = clamp(state.chillingEffect + 2, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige + 2, 0, 100)
            state.flags[evidenceKey] = false
            minister.sabotageCount = 0
            effectSummaries.push(`凭东厂铁证罢免${minister.name}官职（朝野寒心 +2、威望 +2）`)
          } else {
            faction.satisfaction = clamp(faction.satisfaction - 10, 0, 100)
            state.chillingEffect = clamp(state.chillingEffect + 9, 0, 100)
            effectSummaries.push(`罢免${minister.name}官职（朝野寒心 +9）`)
          }
        } else if (action.measure === 'imprison') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'imprisoned'
          minister.loyalty = clamp(minister.loyalty - 35, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction - 16, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 15, 0, 100)
          state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
          effectSummaries.push(`诏锦衣卫拿问${minister.name}下诏狱（朝野寒心 +15）`)
          appendCourtMemory(state, {
            kind: 'factional_purge',
            involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 3)],
            summary: `陛下诏锦衣卫拿问${priorOfficeLabel}${minister.name}下诏狱，同僚故旧兔死狐悲。`,
            weight: minister.integrity >= 75 || minister.ability >= 80 ? 8 : 6,
          })
        } else if (action.measure === 'execute') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'executed'
          if (!state.executedMinisterNames.includes(minister.name)) {
            state.executedMinisterNames.push(minister.name)
          }
          faction.satisfaction = clamp(faction.satisfaction - 22, 0, 100)
          faction.influence = clamp(faction.influence - 10, 0, 100)
          state.emperor.suspicion = clamp(state.emperor.suspicion + 10, 0, 100)
          if (hasEvidence) {
            state.chillingEffect = clamp(state.chillingEffect + 10, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige + 6, 0, 100)
            state.flags[evidenceKey] = false
            minister.sabotageCount = 0
            effectSummaries.push(
              wasImprisoned
                ? `凭东厂铁证将诏狱在押之${minister.name}明正典刑！罪证确凿（寒心 +10、威望 +6）`
                : `凭东厂铁证处决${minister.name}以正国法！罪证确凿（寒心 +10、威望 +6）`,
            )
            appendCourtMemory(state, {
              kind: 'execution',
              involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 4)],
              summary: `陛下凭东厂铁证敕令处决${priorOfficeLabel}${minister.name}，虽罪证确凿，其同党仍暗自悚然。`,
              weight: minister.ability >= 80 || minister.integrity >= 75 ? 8 : 6,
            })
          } else {
            state.chillingEffect = clamp(state.chillingEffect + 22, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige + 4, 0, 100)
            effectSummaries.push(
              wasImprisoned
                ? `敕令将诏狱在押之${minister.name}押赴西市处斩！满朝噤若寒蝉（寒心 +22）`
                : `敕令处决${minister.name}以正国法！满朝噤若寒蝉（寒心 +22）`,
            )
            appendCourtMemory(state, {
              kind: 'execution',
              involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 4)],
              summary: `陛下敕令处决${priorOfficeLabel}${minister.name}，满朝噤若寒蝉，其旧部同党铭记此血债。`,
              weight: minister.ability >= 80 || minister.integrity >= 75 ? 10 : 8,
            })
          }
        } else if (action.measure === 'confiscate') {
          const estate = isZhouEstate(action) ? storyFunds(state, 'zhou_estate') : null
          if (estate?.blocked) return { state: cloneGameState(baseState), effectSummaries: [], warnings: [estate.blocked] }
          const treasury = estate ? '太仓' : '内帑'
          const alreadyConfiscated = Boolean(
            minister.confiscated || state.flags[`confiscated_${minister.id}`],
          )
          // Seize corrupt wealth: more silver if low integrity, +25% with Dongchang evidence!
          // Each minister's estate can only be confiscated once to prevent prison-reappoint farming.
          const seized = estate ? estate.taicangDelta : alreadyConfiscated
            ? 0
            : hasEvidence
              ? clamp(Math.round((105 - minister.integrity) * 1.1 * 1.25), 20, 140)
              : clamp(Math.round((105 - minister.integrity) * 1.1), 15, 110)
          if (estate) {
            state.fiscal.taicang += seized
            effectSummaries.push(estate.receipt)
          } else if (seized > 0) {
            state.fiscal.neitang = Math.round(state.fiscal.neitang + seized)
          }
          minister.confiscated = true
          state.flags[`confiscated_${minister.id}`] = true
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'imprisoned'
          if (alreadyConfiscated) {
            faction.satisfaction = clamp(faction.satisfaction - 10, 0, 100)
            state.chillingEffect = clamp(state.chillingEffect + 8, 0, 100)
            warnings.push(`${minister.name}府邸早年已被抄没一空，复抄竟无余财可追（徒增寒心 +8）`)
            effectSummaries.push(`复抄${minister.name}家产未得寸银，复押诏狱（寒心 +8）`)
          } else if (hasEvidence) {
            faction.satisfaction = clamp(faction.satisfaction - 6, 0, 100)
            state.chillingEffect = clamp(state.chillingEffect + 4, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige + 3, 0, 100)
            state.flags[evidenceKey] = false
            minister.sabotageCount = 0
            effectSummaries.push(
              `凭东厂铁证抄没${minister.name}家产并下诏狱，追赃 ${seized} 万两归入${treasury}（寒心仅 +4、威望 +3）`,
            )
            appendCourtMemory(state, {
              kind: 'factional_purge',
              involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 2)],
              summary: `陛下凭东厂铁证籍没${priorOfficeLabel}${minister.name}家产追赃 ${seized} 万两充${treasury}，百官见罪证确凿不敢多言。`,
              weight: 5,
            })
          } else {
            faction.satisfaction = clamp(faction.satisfaction - 18, 0, 100)
            state.chillingEffect = clamp(state.chillingEffect + 14, 0, 100)
            effectSummaries.push(estate ? '周奎家产已抄没，押入诏狱。' : `抄没${minister.name}家产，得脏银 ${seized} 万两归入内帑`)
            appendCourtMemory(state, {
              kind: 'factional_purge',
              involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 2)],
              summary: `陛下籍没${priorOfficeLabel}${minister.name}家产得银 ${seized} 万两充${treasury}，${faction.shortName}人人自危。`,
              weight: 8,
            })
          }
        } else if (action.measure === 'pardon') {
          minister.status = 'idle'
          minister.office = null
          minister.loyalty = clamp(minister.loyalty + 18, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction + 8, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect - 7, 0, 100)
          state.flags[evidenceKey] = false
          effectSummaries.push(
            `诏释${minister.name}出诏狱、准其戴罪候用（寒心 -7、忠诚 +18）`,
          )
          appendCourtMemory(state, {
            kind: 'heroic_save',
            involvedIds: [minister.id, minister.faction, ...(minister.allies ?? []).slice(0, 2)],
            summary: `陛下法外施仁，诏释在押旧臣${minister.name}出诏狱并准其戴罪候用，${faction.shortName}与同僚颇感圣恩。`,
            weight: 6,
          })
        }
        break
      }

      case 'APPOINT_MINISTER': {
        const minister = state.ministers[action.ministerId]
        const wasRescued = minister.status === 'imprisoned' || minister.status === 'dismissed'
        const prevId = state.offices[action.office]
        if (prevId && prevId !== minister.id && state.ministers[prevId]?.status === 'active') {
          state.ministers[prevId].office = null
          state.ministers[prevId].status = 'idle'
          state.chillingEffect = clamp(state.chillingEffect + 5, 0, 100)
        }
        if (minister.office && minister.office !== action.office && state.offices[minister.office] === minister.id) {
          state.offices[minister.office] = null
        }
        minister.office = action.office
        minister.status = 'active'
        minister.loyalty = clamp(minister.loyalty + 8, 0, 100)
        state.offices[action.office] = minister.id
        state.factions[minister.faction].influence = clamp(
          state.factions[minister.faction].influence + 5,
          0,
          100,
        )
        state.factions[minister.faction].satisfaction = clamp(
          state.factions[minister.faction].satisfaction + 6,
          0,
          100,
        )
        effectSummaries.push(`任命${minister.name}出任${OFFICE_LABELS[action.office]}`)

        if (wasRescued) {
          appendCourtMemory(state, {
            kind: 'heroic_save',
            involvedIds: [minister.id, minister.faction],
            summary: `陛下破格起复曾遭贬斥下狱之${minister.name}出任${OFFICE_LABELS[action.office]}，感恩涕零。`,
            weight: 6,
          })
        }

        // Warn immediately if newly appointed minister sits alongside political rivals in cabinet
        const activeRivals = (Object.values(state.offices) as Array<string | null>)
          .filter((id): id is string => Boolean(id && id !== minister.id))
          .map((id) => state.ministers[id])
          .filter(
            (other): other is Minister =>
              Boolean(other && (minister.rivals?.includes(other.id) || other.rivals?.includes(minister.id))),
          )
        if (activeRivals.length > 0) {
          const rivalNames = activeRivals.map((r) => r.name).join('、')
          warnings.push(
            `朝堂内耗警告：${minister.name}与在任${rivalNames}素为政敌，同朝倾轧将显著拖累政令通达率！`,
          )
        }
        break
      }

      case 'LAUNCH_SECRET_AUDIT': {
        const cost = action.costNeitang === false ? 0 : 8
        if (cost > state.fiscal.neitang) {
          warnings.push('内帑不足 8 万两，未遣东厂。')
          break
        }
        state.fiscal.neitang = Math.round(state.fiscal.neitang - cost)
        state.emperor.suspicion = clamp(state.emperor.suspicion + 5, 0, 100)
        state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 6, 0, 100)
        const weiStillActive = state.ministers.wei_zhongxian?.status === 'active'
        const ceremonialId = state.offices.director_ceremonial
        const ambitiousEunuchInCharge = Boolean(
          ceremonialId &&
            ceremonialId !== 'wang_chengen' &&
            state.ministers[ceremonialId]?.faction === 'eunuch',
        )
        const eunuchInc = weiStillActive || ambitiousEunuchInCharge ? 4 : 2
        const eunuchCap = weiStillActive || ambitiousEunuchInCharge ? 100 : 86
        const curInfluence = state.factions.eunuch.influence
        state.factions.eunuch.influence = Math.max(
          curInfluence,
          Math.min(eunuchCap, clamp(curInfluence + eunuchInc, 0, 100)),
        )
        effectSummaries.push(`敕令东厂锦衣卫密查「${action.targetDesc}」（猜忌 +5，东林不满）`)
        break
      }

      case 'ADJUST_GLOBAL': {
        const before = state[action.stat]
        const labels: Record<typeof action.stat, string> = {
          peopleMorale: '天下民心',
          chillingEffect: '朝野寒心',
          qingPressure: '后金威胁',
          rebelStrength: '流寇声势',
          westernTech: '西学火器进度',
          southernPrep: '南迁筹备',
          peaceProgress: '秘密议和进度',
          grainCanalHealth: '江南漕运命脉',
        }
        state[action.stat] = clamp(before + STAT_TIERS[action.tier] * action.sign, 0, 100)
        const delta = state[action.stat] - before
        effectSummaries.push(`${labels[action.stat]} ${delta > 0 ? '+' : ''}${delta}`)
        break
      }

      case 'EMPEROR_TRAIT': {
        // Strict anti-cheat clamp [-10, +10]
        const before = state.emperor[action.trait]
        const labels: Record<typeof action.trait, string> = {
          diligence: '勤政',
          suspicion: '猜忌',
          stubbornness: '刚愎',
          prestige: '威望',
          health: '龙体',
        }
        state.emperor[action.trait] = clamp(before + clamp(Math.round(action.delta), -10, 10), 0, 100)
        const clampedDelta = state.emperor[action.trait] - before
        if (clampedDelta !== 0) {
          effectSummaries.push(`${labels[action.trait]} ${clampedDelta > 0 ? '+' : ''}${clampedDelta}`)
        }
        break
      }

      case 'RECORD_GRUDGE': {
        appendCourtMemory(state, {
          kind: action.kind,
          involvedIds: action.involvedIds,
          summary: action.summary,
          weight: action.weight,
        })
        break
      }

      case 'SET_FLAG': {
        state.flags[action.flag] = action.value
        if (action.value) {
          const note = applyMinisterFate(state, action.flag)
          if (note) effectSummaries.push(note)
        }
        break
      }

      case 'ADJUST_EXTERNAL_POWER': {
        if (!state.externalPowers) {
          state.externalPowers = { koreaPidao: 42, zhengFleet: 26, macauGuns: 22 }
        }
        const delta = clamp(Math.round(action.delta), -25, 25)
        state.externalPowers[action.target] = clamp(
          state.externalPowers[action.target] + delta,
          0,
          100,
        )
        const names: Record<typeof action.target, string> = {
          koreaPidao: '皮岛与朝鲜牵制力',
          zhengFleet: '东南郑芝龙海师羁縻',
          macauGuns: '澳门葡商红夷火炮',
        }
        effectSummaries.push(
          `${names[action.target]} ${delta >= 0 ? '+' : ''}${delta}（达 ${state.externalPowers[action.target]}）`,
        )
        // High Zheng fleet loyalty unlocks maritime escape readiness organically!
        if (action.target === 'zhengFleet' && state.externalPowers.zhengFleet >= 65) {
          state.flags.sea_escape_ready = true
        }
        if (action.target === 'macauGuns' && delta > 0) {
          state.westernTech = clamp(state.westernTech + Math.round(delta * 0.35), 0, 100)
        }
        break
      }

      case 'ADJUST_ZHANG_THREAT': {
        const delta = clamp(Math.round(action.delta), -30, 30)
        state.zhangXianzhongThreat = clamp((state.zhangXianzhongThreat ?? 12) + delta, 0, 100)
        effectSummaries.push(
          `张献忠湖广游击势头 ${delta >= 0 ? '+' : ''}${delta}（现 ${state.zhangXianzhongThreat}）`,
        )
        break
      }

      case 'RESOLVE_REFORM_CRISIS': {
        const res = resolveReformCrisis(state, action.reform, action.mode)
        effectSummaries.push(...res.effectSummaries)
        warnings.push(...res.warnings)
        break
      }

      case 'FORTIFY_REGION': {
        const region = state.regions[action.region]
        const gainMap: Record<ActionTier, number> = { tiny: 6, small: 10, medium: 15, large: 20 }
        const cost = getMilitaryCosts(action.tier).fortify
        const paid = payTaicang(cost, `${region.shortName}城防工程`)
        if (!paid) break
        const ratio = Math.max(0.35, paid / cost)
        const effFactor = hasSabotage ? Math.max(0.65, initialEfficiency) : 1
        const ctrlGain = Math.min(
          100 - region.control,
          Math.max(3, Math.round(gainMap[action.tier] * ratio * effFactor)),
        )
        region.control += ctrlGain

        let extraNote = ''
        if (action.region === 'jingji') {
          const defenders = getStationedArmies(state, 'jingji').filter((army) => army.strength > 0)
          for (const army of defenders) army.morale = clamp(army.morale + 6, 0, 100)
          if (defenders.length && state.rebelCampaign?.currentNode === 'beijing_gate') {
            pushBackRebelCampaign(state, 14)
          }
          extraNote = defenders.length ? '，京畿驻军士气提升、九门城防加固' : '，九门城防加固'
        } else if (action.region === 'nanjing') {
          const gain = Math.min(8, 100 - state.southernPrep)
          state.southernPrep += gain
          extraNote = `，留都南迁筹备 +${gain}%`
        } else if (action.region === 'jiangnan') {
          const canal = state.grainCanalHealth ?? 70
          const gain = Math.min(8, 100 - canal)
          state.grainCanalHealth = canal + gain
          extraNote = `，大运河漕运 +${gain}`
        } else if (action.region === 'liaodong') {
          const loss = Math.min(5, state.qingPressure)
          state.qingPressure -= loss
          extraNote = `，后金压迫 -${loss}`
        } else if (action.region === 'central') {
          const loss = Math.min(4, state.rebelStrength)
          region.rebelPresence = clamp(region.rebelPresence - 8, 0, 100)
          state.rebelStrength -= loss
          extraNote = `，中原贼势 -${loss}`
        }

        effectSummaries.push(
          `${region.shortName}修筑防务（拨银 ${paid} 万两）：掌控 +${ctrlGain}${extraNote}`,
        )
        break
      }

      case 'DRILL_ARMY': {
        const army = state.armies[action.army]
        const strMap: Record<ActionTier, number> = { tiny: 6, small: 11, medium: 16, large: 22 }
        const cost = getMilitaryCosts(action.tier).drill
        const paid = payTaicang(cost, `${army.shortName}整训募兵`)
        if (!paid) break
        const ratio = Math.max(0.35, paid / cost)
        const effFactor = hasSabotage ? Math.max(0.7, initialEfficiency) : 1
        const techBonus = state.westernTech >= 45 ? 1.15 : 1.0
        const overhaulBonus =
          action.army === 'jingying' && state.fiscal.jingyingOverhaulActive ? 1.2 : 1.0
        const strGain = Math.max(
          3,
          Math.round(strMap[action.tier] * ratio * effFactor * techBonus * overhaulBonus),
        )
        const moraleGain = Math.max(3, Math.round(strGain * 0.7))
        const strengthBefore = army.strength
        const moraleBefore = army.morale
        army.strength = clamp(army.strength + strGain, 0, 100)
        army.morale = clamp(army.morale + moraleGain, 0, 100)
        effectSummaries.push(
          `整训扩募${army.shortName}（拨银 ${paid} 万两）：战力 +${army.strength - strengthBefore}（达 ${army.strength}）、士气 +${army.morale - moraleBefore}`,
        )
        break
      }
    }
  }

  state.fiscal.corruptionRate = computeCorruptionRate(state)
  dismissInvalidSessions(state)
  state.executionEfficiency = computeExecutionEfficiency(state)

  // Add a compact chronicle entry if warnings occurred
  if (warnings.length > 0) {
    state.chronicle = [
      {
        id: `warn_${state.turn}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        turn: state.turn,
        dateLabel: formatImperialDate(state.turn),
        category: 'fiscal' as const,
        text: warnings[0],
      },
      ...state.chronicle,
    ].slice(0, 160)
  }

  return { state, effectSummaries, warnings }
}
