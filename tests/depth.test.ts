import { beforeEach, describe, expect, it } from 'vitest'
import { formatBalanceReport, runMonteCarloSuite } from '../scripts/simulateBalance'
import {
  analyzeParticipantRelationships,
  formatMemoriesForPrompt,
  formatRelationshipsForPrompt,
  selectRelevantMemories,
} from '../src/ai/memory'
import { WhitelistedActionSchema } from '../src/ai/schemas'
import { ACHIEVEMENTS_BY_ID, ACHIEVEMENTS_CATALOG, ENDINGS_CATALOG } from '../src/data/codexCatalog'
import { assembleTurnMemorials } from '../src/data/fallbackMemorials'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { createInitialMinisters } from '../src/data/ministers'
import { SIDE_MEMORIALS } from '../src/data/sideMemorials'
import {
  computeExecutionEfficiency,
  executeActions,
  getActiveRivalConflicts,
} from '../src/engine/actions'
import { evaluateEndings } from '../src/engine/endings'
import { createInitialGameState } from '../src/engine/initialState'
import {
  applyMandateToState,
  getImperialMandate,
  IMPERIAL_MANDATES,
} from '../src/engine/mandates'
import { CURRENT_SAVE_VERSION, migrateGameState } from '../src/engine/migrate'
import {
  countEnactedReforms,
  REFORM_IDS,
  tickReformsQuarterly,
} from '../src/engine/reforms'
import { estimateQuarterlyFinance, resolveQuarter } from '../src/engine/turnResolver'
import type {
  GameState,
  ImperialMandateId,
  MemoryRecord,
  ReformId,
} from '../src/engine/types'
import {
  computeRegionGarrisonPower,
  pushBackRebelCampaign,
  REBEL_ROUTE_ORDER,
} from '../src/engine/warfare'
import { useCodexStore } from '../src/store/codexStore'

function assertNoNaNCoreNumbers(state: GameState): void {
  const nums = [
    state.fiscal.taicang,
    state.fiscal.neitang,
    state.fiscal.corruptionRate,
    state.fiscal.paperMoneyInflation,
    state.emperor.diligence,
    state.emperor.suspicion,
    state.emperor.stubbornness,
    state.emperor.prestige,
    state.emperor.health,
    state.peopleMorale,
    state.chillingEffect,
    state.qingPressure,
    state.rebelStrength,
    state.westernTech,
    state.southernPrep,
    state.peaceProgress,
    state.grainCanalHealth,
    state.executionEfficiency,
    state.rebelCampaign.nodeProgress,
    state.rebelCampaign.momentum,
  ]
  for (const n of nums) {
    expect(Number.isFinite(n)).toBe(true)
  }
}

describe('V2.5 Deep Systems — 1. Five Starting Mandates (先帝遗诏 / 潜邸密志)', () => {
  it('defines all 5 mandates and preserves Turn 1 historical compatibility across standard & hell', () => {
    expect(IMPERIAL_MANDATES).toHaveLength(5)
    const mandateIds: ImperialMandateId[] = [
      'canonical_crisis',
      'fiscal_reformer',
      'western_enlightenment',
      'iron_eunuch_purge',
      'southern_contingency',
    ]

    for (const id of mandateIds) {
      expect(getImperialMandate(id).id).toBe(id)
      for (const difficulty of ['standard', 'hell'] as const) {
        const state = createInitialGameState(difficulty, id)
        expect(state.mandate).toBe(id)
        expect(state.difficulty).toBe(difficulty)
        expect(state.turn).toBe(1)
        // Wei Zhongxian must remain active on Turn 1 so Turn 1 historical probe fires cleanly
        expect(state.offices.director_ceremonial).toBe('wei_zhongxian')
        expect(state.ministers.wei_zhongxian.status).toBe('active')
        expect(state.memorials.length).toBeGreaterThanOrEqual(2)
        expect(state.memorials[0].isHistorical).toBe(true)
        expect(state.memorials[0].senderId).toBe('wei_zhongxian')
        expect(state.triggeredEventIds).toContain('evt_wei_resign_probe')
        assertNoNaNCoreNumbers(state)
      }
    }
  })

  it('applies exact thematic bonuses, penalties, reforms, and memories for each mandate', () => {
    const base = createInitialGameState('standard', 'canonical_crisis')
    expect(base.flags.mandate_canonical_crisis).toBe(true)
    expect(countEnactedReforms(base)).toBe(0)
    expect(base.courtMemories).toHaveLength(0)

    const fiscal = createInitialGameState('standard', 'fiscal_reformer')
    expect(fiscal.fiscal.taicang).toBe(base.fiscal.taicang + 30)
    expect(fiscal.grainCanalHealth).toBe(base.grainCanalHealth + 6)
    expect(fiscal.emperor.diligence).toBe(base.emperor.diligence + 6)
    expect(fiscal.emperor.stubbornness).toBe(base.emperor.stubbornness + 6)
    expect(fiscal.factions.pragmatists.influence).toBe(base.factions.pragmatists.influence + 10)
    expect(fiscal.factions.donglin.satisfaction).toBe(base.factions.donglin.satisfaction - 12)
    expect(fiscal.factions.nobles.satisfaction).toBe(base.factions.nobles.satisfaction - 12)
    expect(fiscal.reforms.commercial_tax.status).toBe('pushing')
    expect(fiscal.reforms.commercial_tax.progress).toBe(30)
    expect(fiscal.reforms.commercial_tax.resistance).toBe(base.reforms.commercial_tax.resistance + 14)
    expect(fiscal.reforms.clan_stipend_cut.status).toBe('pushing')
    expect(fiscal.reforms.clan_stipend_cut.progress).toBe(30)
    expect(fiscal.courtMemories.length).toBeGreaterThanOrEqual(1)

    const western = createInitialGameState('standard', 'western_enlightenment')
    expect(western.westernTech).toBe(base.westernTech + 22)
    expect(western.armies.guanning.strength).toBe(base.armies.guanning.strength + 6)
    expect(western.fiscal.taicang).toBe(base.fiscal.taicang - 12)
    expect(western.emperor.prestige).toBe(base.emperor.prestige - 4)
    expect(western.reforms.western_firearms.status).toBe('pushing')
    expect(western.reforms.western_firearms.progress).toBe(40)
    expect(western.reforms.maritime_trade.status).toBe('pushing')
    expect(western.reforms.maritime_trade.progress).toBe(25)
    expect(western.ministers.xu_guangqi.loyalty).toBe(base.ministers.xu_guangqi.loyalty + 6)

    const iron = createInitialGameState('standard', 'iron_eunuch_purge')
    expect(iron.fiscal.neitang).toBe(base.fiscal.neitang + 45)
    expect(iron.emperor.prestige).toBe(base.emperor.prestige + 10)
    expect(iron.emperor.suspicion).toBe(base.emperor.suspicion + 14)
    expect(iron.chillingEffect).toBe(base.chillingEffect + 14)
    expect(iron.factions.eunuch.influence).toBe(base.factions.eunuch.influence - 16)
    expect(iron.armies.jingying.strength).toBe(base.armies.jingying.strength + 8)
    expect(iron.ministers.wang_chengen.loyalty).toBe(100)
    expect(iron.reforms.jingying_overhaul.status).toBe('pushing')
    expect(iron.reforms.jingying_overhaul.progress).toBe(30)

    const south = createInitialGameState('standard', 'southern_contingency')
    expect(south.southernPrep).toBe(base.southernPrep + 28)
    expect(south.regions.nanjing.control).toBe(base.regions.nanjing.control + 10)
    expect(south.regions.jiangnan.control).toBe(base.regions.jiangnan.control + 6)
    expect(south.grainCanalHealth).toBe(base.grainCanalHealth + 12)
    expect(south.armies.militia.strength).toBe(base.armies.militia.strength + 18)
    expect(south.fiscal.taicang).toBe(base.fiscal.taicang + 15)
    expect(south.fiscal.neitang).toBe(base.fiscal.neitang + 15)
    expect(south.emperor.prestige).toBe(base.emperor.prestige - 10)
    expect(south.regions.liaodong.control).toBe(base.regions.liaodong.control - 6)
    expect(south.qingPressure).toBe(base.qingPressure + 6)
    expect(south.reforms.maritime_trade.status).toBe('pushing')
    expect(south.reforms.maritime_trade.progress).toBe(30)

    // Direct call to applyMandateToState should mutate and return the state
    const direct = createInitialGameState('standard', 'canonical_crisis')
    const beforeNeitang = direct.fiscal.neitang
    applyMandateToState(direct, 'iron_eunuch_purge')
    expect(direct.mandate).toBe('iron_eunuch_purge')
    expect(direct.fiscal.neitang).toBe(beforeNeitang + 45)
  })
})

describe('V2.5 Deep Systems — 2. Five Multi-Stage Reforms (变法拉锯与永久红利)', () => {
  it('supports push, compromise resistance reduction, suspend rollback, and warning on resistance >= 75', () => {
    expect(REFORM_IDS).toHaveLength(5)
    const state = createInitialGameState('standard')
    state.fiscal.taicang = 120
    state.executionEfficiency = 0.95

    // Push commercial_tax twice with large tier to drive resistance >= 75
    const r1 = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'large' },
    ])
    expect(r1.state.reforms.commercial_tax.status).toBe('pushing')
    expect(r1.state.reforms.commercial_tax.progress).toBeGreaterThanOrEqual(20)
    expect(r1.state.reforms.commercial_tax.resistance).toBeGreaterThan(state.reforms.commercial_tax.resistance)
    expect(r1.state.fiscal.taicang).toBe(state.fiscal.taicang - 22)

    const r2 = executeActions(r1.state, [
      { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'large' },
    ])
    expect(r2.state.reforms.commercial_tax.resistance).toBeGreaterThanOrEqual(75)
    expect(r2.warnings.some((w) => w.includes('阻力飙升'))).toBe(true)
    expect(r2.state.courtMemories.some((m) => m.kind === 'reform_clash')).toBe(true)

    // Compromise lowers resistance sharply and raises opposing faction satisfaction
    const donglinSatBefore = r2.state.factions.donglin.satisfaction
    const resBeforeCompromise = r2.state.reforms.commercial_tax.resistance
    const r3 = executeActions(r2.state, [
      { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'compromise', tier: 'large' },
    ])
    expect(r3.state.reforms.commercial_tax.resistance).toBeLessThan(resBeforeCompromise - 20)
    expect(r3.state.factions.donglin.satisfaction).toBeGreaterThan(donglinSatBefore)

    // Suspend drops progress (-10) and resistance (-30) and stalls reform
    const progBeforeSuspend = r3.state.reforms.commercial_tax.progress
    const r4 = executeActions(r3.state, [
      { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'suspend', tier: 'small' },
    ])
    expect(r4.state.reforms.commercial_tax.status).toBe('stalled')
    expect(r4.state.reforms.commercial_tax.progress).toBe(Math.max(0, progBeforeSuspend - 10))
    expect(r4.state.reforms.commercial_tax.resistance).toBeLessThan(r3.state.reforms.commercial_tax.resistance)
  })

  it('triggers high-resistance backlash events (>= 65) during quarterly resolution and stalls reforms', () => {
    const reformsToTest: Array<{
      id: ReformId
      checkPenalty: (before: GameState, after: GameState) => void
      eventKeyword: string
    }> = [
      {
        id: 'commercial_tax',
        checkPenalty: (b, a) => {
          expect(a.regions.jiangnan.control).toBeLessThan(b.regions.jiangnan.control)
        },
        eventKeyword: '罢市',
      },
      {
        id: 'maritime_trade',
        checkPenalty: (b, a) => {
          expect(a.emperor.prestige).toBeLessThan(b.emperor.prestige)
        },
        eventKeyword: '死谏',
      },
      {
        id: 'clan_stipend_cut',
        checkPenalty: (b, a) => {
          expect(a.factions.nobles.satisfaction).toBeLessThan(b.factions.nobles.satisfaction)
          expect(a.emperor.prestige).toBeLessThan(b.emperor.prestige)
        },
        eventKeyword: '哭庙',
      },
      {
        id: 'jingying_overhaul',
        checkPenalty: (b, a) => {
          expect(a.armies.jingying.morale).toBeLessThan(b.armies.jingying.morale)
        },
        eventKeyword: '空饷',
      },
      {
        id: 'western_firearms',
        checkPenalty: (b, a) => {
          expect(a.westernTech).toBeLessThan(b.westernTech)
        },
        eventKeyword: '火器局',
      },
    ]

    for (const tc of reformsToTest) {
      const state = createInitialGameState('standard')
      state.westernTech = 40
      // Pick turn/progress/resistance so deterministic roll < crisisThreshold (resistance=95 => threshold 80)
      let chosenTurn = 1
      for (let t = 1; t <= 40; t++) {
        const roll = (t * 23 + 50 * 7 + 95 * 3 + tc.id.length * 11) % 100
        if (roll < 75) {
          chosenTurn = t
          break
        }
      }
      state.turn = chosenTurn
      state.reforms[tc.id].status = 'pushing'
      state.reforms[tc.id].progress = 50
      state.reforms[tc.id].resistance = 95
      const snapshot = structuredClone(state)
      const events: string[] = []

      tickReformsQuarterly(state, events)

      expect(state.reforms[tc.id].status).toBe('stalled')
      expect(state.reforms[tc.id].progress).toBe(44)
      expect(events.some((e) => e.includes(tc.eventKeyword))).toBe(true)
      tc.checkPenalty(snapshot, state)
    }
  })

  it('grants permanent structural bonuses upon reaching 100% for all 5 reforms (incl. clan stipend savings & jingying overhaul)', () => {
    const base = createInitialGameState('standard')
    base.fiscal.taicang = 300
    base.executionEfficiency = 1.0
    const baseFin = estimateQuarterlyFinance(base)

    // 1. Maritime trade + Commercial tax increase quarterly income
    let state = structuredClone(base)
    state.reforms.maritime_trade.progress = 85
    state.reforms.commercial_tax.progress = 85
    state = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance: 'push', tier: 'medium' },
      { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'medium' },
    ]).state
    expect(state.reforms.maritime_trade.status).toBe('enacted')
    expect(state.reforms.commercial_tax.status).toBe('enacted')
    expect(state.fiscal.maritimeTradeOpen).toBe(true)
    expect(state.fiscal.commercialTaxActive).toBe(true)
    expect(estimateQuarterlyFinance(state).income).toBeGreaterThan(baseFin.income + 18)

    // 2. Clan stipend cut saves 12万两/季
    const expBeforeClanCut = estimateQuarterlyFinance(state).expense
    state.reforms.clan_stipend_cut.progress = 85
    state = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'clan_stipend_cut', stance: 'push', tier: 'medium' },
    ]).state
    expect(state.reforms.clan_stipend_cut.status).toBe('enacted')
    expect(state.fiscal.clanStipendCutActive).toBe(true)
    expect(estimateQuarterlyFinance(state).expense).toBe(expBeforeClanCut - 12)

    // 3. Jingying overhaul strengthens Jingying (+22 str, +16 morale, +12 loyalty) and lowers quarterlyCost 18 -> 11
    const strBefore = state.armies.jingying.strength
    const moraleBefore = state.armies.jingying.morale
    const expBeforeJingying = estimateQuarterlyFinance(state).expense
    state.reforms.jingying_overhaul.progress = 85
    state = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'push', tier: 'medium' },
    ]).state
    expect(state.reforms.jingying_overhaul.status).toBe('enacted')
    expect(state.fiscal.jingyingOverhaulActive).toBe(true)
    expect(state.armies.jingying.strength).toBe(Math.min(100, strBefore + 22))
    expect(state.armies.jingying.morale).toBe(Math.min(100, moraleBefore + 16))
    expect(state.armies.jingying.quarterlyCost).toBe(11)
    expect(estimateQuarterlyFinance(state).expense).toBe(expBeforeJingying - 7)

    // 4. Western firearms boosts tech & guanning strength and activates permanent flag
    const techBefore = state.westernTech
    const guanningBefore = state.armies.guanning.strength
    state.reforms.western_firearms.progress = 85
    state = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'medium' },
    ]).state
    expect(state.reforms.western_firearms.status).toBe('enacted')
    expect(state.fiscal.westernFirearmsActive).toBe(true)
    expect(state.westernTech).toBe(Math.min(100, techBefore + 14))
    expect(state.armies.guanning.strength).toBe(Math.min(100, guanningBefore + 6))
    expect(countEnactedReforms(state)).toBe(5)

    // Suspending an already enacted reform deactivates its benefit and restores jingying cost
    state = executeActions(state, [
      { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'suspend', tier: 'small' },
    ]).state
    expect(state.reforms.jingying_overhaul.status).toBe('aborted')
    expect(state.fiscal.jingyingOverhaulActive).toBe(false)
    expect(state.armies.jingying.quarterlyCost).toBeGreaterThanOrEqual(18)
  })

  it('bridges legacy POLICY_TOGGLE actions into multi-stage reforms (+45 progress per push)', () => {
    const state = createInitialGameState('standard')
    const r1 = executeActions(state, [
      { type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true },
    ])
    expect(r1.state.reforms.maritime_trade.progress).toBe(45)
    expect(r1.state.reforms.maritime_trade.status).toBe('pushing')
    expect(r1.state.fiscal.maritimeTradeOpen).toBe(false)

    // Two more boosts reach 100% and enact permanently
    const r2 = executeActions(r1.state, [
      { type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true },
      { type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true },
    ])
    expect(r2.state.reforms.maritime_trade.status).toBe('enacted')
    expect(r2.state.fiscal.maritimeTradeOpen).toBe(true)
  })
})

describe('V2.5 Deep Systems — 3. Cross-Region Redeployment, Grand Canal & 6-City Rebel Campaign', () => {
  it('enforces 1-quarter transit, empty Liaodong defense penalty, and arrival settlement on REDEPLOY_ARMY', () => {
    const state = createInitialGameState('standard')
    const initialLiaodongPower = computeRegionGarrisonPower(state, 'liaodong')
    const initialCentralPower = computeRegionGarrisonPower(state, 'central')
    expect(initialLiaodongPower).toBeGreaterThan(40)

    // Issue redeployment of Guanning army from Liaodong to Central
    const redeploy = executeActions(state, [
      { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'central' },
    ])
    expect(redeploy.state.armies.guanning.inTransitTo).toBe('central')
    expect(redeploy.state.armies.guanning.transitTurnsLeft).toBe(1)
    expect(redeploy.state.flags.army_redeployed).toBe(true)
    expect(redeploy.warnings.some((w) => w.includes('辽东关宁主力调离在途'))).toBe(true)

    // While in transit, neither origin nor destination gets Guanning garrison power
    expect(computeRegionGarrisonPower(redeploy.state, 'liaodong')).toBe(0)
    expect(computeRegionGarrisonPower(redeploy.state, 'central')).toBe(initialCentralPower)

    // Next quarter settles arrival in Central AND penalizes undefended Liaodong
    const qingBefore = redeploy.state.qingPressure
    const liaodongCtrlBefore = redeploy.state.regions.liaodong.control
    const settled = resolveQuarter(redeploy.state)

    expect(settled.armies.guanning.region).toBe('central')
    expect(settled.armies.guanning.inTransitTo).toBeNull()
    expect(settled.armies.guanning.transitTurnsLeft).toBe(0)
    expect(computeRegionGarrisonPower(settled, 'central')).toBeGreaterThan(initialCentralPower + 30)
    expect(settled.qingPressure).toBeGreaterThan(qingBefore + 5)
    expect(settled.regions.liaodong.control).toBeLessThan(liaodongCtrlBefore - 5)

    const summaryEvents = settled.lastQuarterSummary?.events ?? []
    expect(summaryEvents.some((e) => e.includes('万里驰援抵达陕豫中原'))).toBe(true)
    expect(summaryEvents.some((e) => e.includes('辽东空虚'))).toBe(true)
    expect(summaryEvents.some((e) => e.includes('关宁铁骑跨区入援中原'))).toBe(true)
  })

  it('shrinks autumn tax when Grand Canal < 45 and cuts northern army supply when canal collapses (< 25)', () => {
    const healthy = createInitialGameState('standard')
    healthy.grainCanalHealth = 78
    const healthyFin = estimateQuarterlyFinance(healthy)

    const strained = structuredClone(healthy)
    strained.grainCanalHealth = 40
    const strainedFin = estimateQuarterlyFinance(strained)
    expect(strainedFin.income).toBeLessThan(healthyFin.income)

    const collapsed = structuredClone(healthy)
    collapsed.grainCanalHealth = 18
    // Also reduce regional control so canalTarget remains severely low during resolveQuarter
    collapsed.regions.jiangnan.control = 22
    collapsed.regions.nanjing.control = 22
    collapsed.regions.central.control = 20
    collapsed.regions.central.disaster = 80
    collapsed.regions.jiangnan.disaster = 65
    const collapsedFin = estimateQuarterlyFinance(collapsed)
    expect(collapsedFin.income).toBeLessThan(strainedFin.income)

    const guanningMoraleBefore = collapsed.armies.guanning.morale
    const jingjiDisasterBefore = collapsed.regions.jingji.disaster
    const afterCollapse = resolveQuarter(collapsed)

    expect(afterCollapse.grainCanalHealth).toBeLessThan(25)
    expect(afterCollapse.armies.guanning.supplyStatus).toBe('cut')
    expect(afterCollapse.armies.jingying.supplyStatus).toBe('cut')
    expect(afterCollapse.armies.guanning.morale).toBeLessThan(guanningMoraleBefore - 7)
    expect(afterCollapse.regions.jingji.disaster).toBeGreaterThan(jingjiDisasterBefore)
    const events = afterCollapse.lastQuarterSummary?.events ?? []
    expect(events.some((e) => e.includes('漕运断绝'))).toBe(true)
    expect(events.some((e) => e.includes('断粮'))).toBe(true)
  })

  it('advances the 6-city rebel campaign (incl. Luoyang/Xian milestones & Beijing siege) and supports military pushback', () => {
    expect(REBEL_ROUTE_ORDER).toEqual([
      'shaanbei',
      'shanxi',
      'henan',
      'luoyang',
      'xian',
      'beijing_gate',
    ])

    // Advance from Luoyang -> Xian -> Beijing Gate
    const state = createInitialGameState('standard')
    state.rebelStrength = 75
    state.regions.central.disaster = 75
    state.armies.qinjun.strength = 10
    state.armies.qinjun.morale = 20
    state.rebelCampaign = {
      currentNode: 'luoyang',
      nodeProgress: 92,
      nodesFallen: ['shaanbei', 'shanxi', 'henan'],
      momentum: 70,
    }

    const prestigeBeforeLuoyang = state.emperor.prestige
    const afterLuoyang = resolveQuarter(state)
    expect(afterLuoyang.rebelCampaign.nodesFallen).toContain('luoyang')
    expect(afterLuoyang.rebelCampaign.currentNode).toBe('xian')
    expect(afterLuoyang.emperor.prestige).toBeLessThan(prestigeBeforeLuoyang)
    expect(
      afterLuoyang.lastQuarterSummary?.events.some((e) => e.includes('洛阳陷落')),
    ).toBe(true)
    expect(afterLuoyang.courtMemories.some((m) => m.summary.includes('福王'))).toBe(true)

    // Advance Xian -> Beijing Gate
    afterLuoyang.rebelCampaign.nodeProgress = 95
    const afterXian = resolveQuarter(afterLuoyang)
    expect(afterXian.rebelCampaign.nodesFallen).toContain('xian')
    expect(afterXian.rebelCampaign.currentNode).toBe('beijing_gate')
    expect(
      afterXian.lastQuarterSummary?.events.some((e) => e.includes('西安沦陷')),
    ).toBe(true)

    // Pushback liberates Xian back from Beijing Gate
    const libMsg = pushBackRebelCampaign(afterXian, 25)
    expect(libMsg).toContain('西安关中')
    expect(afterXian.rebelCampaign.currentNode).toBe('xian')
    expect(afterXian.rebelCampaign.nodesFallen).not.toContain('xian')

    // Beijing gate breach triggers capital collapse ending
    const siege = createInitialGameState('standard')
    siege.rebelCampaign = {
      currentNode: 'beijing_gate',
      nodeProgress: 96,
      nodesFallen: ['shaanbei', 'shanxi', 'henan', 'luoyang', 'xian'],
      momentum: 90,
    }
    siege.regions.jingji.control = 30
    siege.emperor.prestige = 40
    expect(evaluateEndings(siege)?.id).toBe('jingshan_tree')
  })
})

describe('V2.5 Deep Systems — 4. Rival Conflicts, Execution Efficiency & Court Memories', () => {
  it('detects active cabinet rival conflicts, lowers executionEfficiency, and triggers bureaucratic sabotage warnings', () => {
    const harmonious = createInitialGameState('standard')
    // Appoint a clean, harmonious cabinet without rivals
    harmonious.offices = {
      grand_secretary: 'xu_guangqi',
      revenue: 'bi_ziyan',
      war: 'fan_jingwen',
      liaodong_commander: 'sun_chengzong',
      rebel_commander: 'lu_xiangsheng',
      director_ceremonial: 'wang_chengen',
    }
    for (const mid of Object.values(harmonious.offices)) {
      if (mid) {
        harmonious.ministers[mid].status = 'active'
        harmonious.ministers[mid].office = Object.entries(harmonious.offices).find(
          ([, v]) => v === mid,
        )![0] as GameState['ministers'][string]['office']
      }
    }
    harmonious.chillingEffect = 15
    for (const f of Object.values(harmonious.factions)) {
      f.satisfaction = 65
    }

    expect(getActiveRivalConflicts(harmonious)).toHaveLength(0)
    const highEff = computeExecutionEfficiency(harmonious)
    expect(highEff).toBeGreaterThanOrEqual(0.95)

    // Appoint rivals into the cabinet (wen_tiren is rival of yuan_chonghuan, sun_chengzong, fan_jingwen, xu_guangqi)
    const appointReport = executeActions(harmonious, [
      { type: 'APPOINT_MINISTER', ministerId: 'wen_tiren', office: 'grand_secretary' },
      { type: 'APPOINT_MINISTER', ministerId: 'gao_qiqian', office: 'director_ceremonial' },
    ])
    expect(appointReport.warnings.some((w) => w.includes('朝堂内耗警告'))).toBe(true)
    const conflicts = getActiveRivalConflicts(appointReport.state)
    expect(conflicts.length).toBeGreaterThanOrEqual(3)

    // Drive executionEfficiency below 0.72 with high chillingEffect + rival conflicts + disgruntled faction
    const gridlocked = structuredClone(appointReport.state)
    gridlocked.chillingEffect = 68
    gridlocked.factions.donglin.satisfaction = 25
    const lowEff = computeExecutionEfficiency(gridlocked)
    expect(lowEff).toBeLessThan(0.72)

    // Executing RELIEF_DISASTER / ALLOCATE_SILVER (collect) must trigger sabotage warning & increment sabotageCount
    const beforeSabotageTotal = Object.values(gridlocked.ministers).reduce(
      (sum, m) => sum + (m.sabotageCount ?? 0),
      0,
    )
    const sabotageReport = executeActions(gridlocked, [
      { type: 'RELIEF_DISASTER', region: 'central', tier: 'medium' },
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
    ])
    expect(sabotageReport.warnings.some((w) => w.includes('阳奉阴违'))).toBe(true)
    const afterSabotageTotal = Object.values(sabotageReport.state.ministers).reduce(
      (sum, m) => sum + (m.sabotageCount ?? 0),
      0,
    )
    expect(afterSabotageTotal).toBeGreaterThan(beforeSabotageTotal)
  })

  it('automatically records courtMemories for executions, confiscations, imprisonments, secret peace, and heroic rescues', () => {
    const state = createInitialGameState('standard')
    const r1 = executeActions(state, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
      { type: 'DISCIPLINE_MINISTER', ministerId: 'cui_chengxiu', measure: 'confiscate' },
      { type: 'DISCIPLINE_MINISTER', ministerId: 'yang_he', measure: 'imprison' },
      { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
    ])

    const kinds = r1.state.courtMemories.map((m) => m.kind)
    expect(kinds).toContain('execution')
    expect(kinds).toContain('factional_purge')
    expect(kinds).toContain('secret_peace')
    expect(
      r1.state.courtMemories.some(
        (m) => m.kind === 'execution' && m.involvedIds.includes('wei_zhongxian'),
      ),
    ).toBe(true)
    expect(
      r1.state.courtMemories.some(
        (m) => m.kind === 'factional_purge' && m.summary.includes('崔呈秀'),
      ),
    ).toBe(true)

    // Rescuing imprisoned Yang He logs a heroic_save memory
    const r2 = executeActions(r1.state, [
      { type: 'APPOINT_MINISTER', ministerId: 'yang_he', office: 'rebel_commander' },
    ])
    expect(
      r2.state.courtMemories.some(
        (m) => m.kind === 'heroic_save' && m.involvedIds.includes('yang_he'),
      ),
    ).toBe(true)
  })
})

describe('V2.5 Deep Systems — 5. Legacy v1 Save Migration (migrateGameState)', () => {
  it('losslessly upgrades a v1 save without mutating input and supports subsequent turns', () => {
    const fresh = createInitialGameState('standard')
    // Strip all V2.5 fields to construct an authentic v1 save snapshot
    const legacyRaw = structuredClone(fresh) as unknown as Record<string, unknown>
    legacyRaw.version = 1
    delete legacyRaw.mandate
    delete legacyRaw.grainCanalHealth
    delete legacyRaw.executionEfficiency
    delete legacyRaw.reforms
    delete legacyRaw.rebelCampaign
    delete legacyRaw.courtMemories
    delete legacyRaw.triggeredSideMemorialIds

    // Simulate v1 fiscal flags & historical stats
    const fiscal = legacyRaw.fiscal as Record<string, unknown>
    fiscal.maritimeTradeOpen = true
    fiscal.commercialTaxActive = false
    delete fiscal.clanStipendCutActive
    delete fiscal.jingyingOverhaulActive

    legacyRaw.turn = 22
    legacyRaw.rebelStrength = 68
    legacyRaw.executedMinisterNames = ['袁崇焕']

    // Simulate v1 ministers missing V2.5 newcomers & relationship arrays
    const ministers = legacyRaw.ministers as Record<string, Record<string, unknown>>
    delete ministers.zu_dashou
    delete ministers.zheng_zhilong
    delete ministers.chen_xinjia
    delete ministers.bi_ziyan.rivals
    delete ministers.bi_ziyan.allies
    delete ministers.bi_ziyan.historicalQuote
    delete ministers.bi_ziyan.sabotageCount
    ministers.bi_ziyan.loyalty = 99 // custom v1 progress to verify lossless preservation

    // Simulate v1 armies missing transit & supply fields
    const armies = legacyRaw.armies as Record<string, Record<string, unknown>>
    for (const army of Object.values(armies)) {
      delete army.inTransitTo
      delete army.transitTurnsLeft
      delete army.supplyStatus
    }

    const migrated = migrateGameState(legacyRaw as unknown as GameState)

    // Input must remain untouched
    expect(legacyRaw.version).toBe(1)
    expect(legacyRaw.reforms).toBeUndefined()

    // V2.5 fields properly populated
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION)
    expect(migrated.mandate).toBe('canonical_crisis')
    expect(Object.keys(migrated.ministers).length).toBe(Object.keys(createInitialMinisters()).length)
    expect(migrated.ministers.zu_dashou).toBeDefined()
    expect(migrated.ministers.zheng_zhilong).toBeDefined()
    expect(migrated.ministers.chen_xinjia).toBeDefined()
    expect(migrated.ministers.bi_ziyan.loyalty).toBe(99)
    expect(migrated.ministers.bi_ziyan.rivals?.length).toBeGreaterThan(0)
    expect(migrated.ministers.bi_ziyan.historicalQuote).toBeTruthy()
    expect(migrated.ministers.bi_ziyan.sabotageCount).toBe(0)

    // Legacy maritimeTradeOpen synced to enacted reform
    expect(migrated.reforms.maritime_trade.status).toBe('enacted')
    expect(migrated.reforms.maritime_trade.progress).toBe(100)
    expect(migrated.reforms.commercial_tax.status).toBe('idle')

    // Rebel campaign synthesized for rebelStrength 68 -> luoyang
    expect(migrated.rebelCampaign.currentNode).toBe('luoyang')
    expect(migrated.rebelCampaign.nodesFallen).toEqual(['shaanbei', 'shanxi', 'henan'])

    // Legacy execution memory synthesized for 袁崇焕
    expect(migrated.courtMemories).toHaveLength(1)
    expect(migrated.courtMemories[0].kind).toBe('execution')
    expect(migrated.courtMemories[0].involvedIds).toContain('yuan_chonghuan')

    // Armies backfilled
    expect(migrated.armies.guanning.inTransitTo).toBeNull()
    expect(migrated.armies.guanning.transitTurnsLeft).toBe(0)
    expect(migrated.armies.guanning.supplyStatus).toBe('supplied')

    // Derived numbers valid and playable across next quarter
    assertNoNaNCoreNumbers(migrated)
    const nextQuarter = resolveQuarter(migrated)
    expect(nextQuarter.turn).toBe(23)
    const assembled = assembleTurnMemorials(nextQuarter)
    expect(assembled.memorials.length).toBeGreaterThanOrEqual(2)
  })
})

describe('V2.5 Deep Systems — 6. Full 67-Quarter Memorial Assembly & Catalog Integrity (36 Historical + 36 Side)', () => {
  it('validates all 36 historical events and all 36 side memorials have unique IDs, valid senders, and schema-legal actions', () => {
    expect(HISTORICAL_EVENTS).toHaveLength(36)
    expect(SIDE_MEMORIALS).toHaveLength(36)

    const histIds = new Set(HISTORICAL_EVENTS.map((e) => e.id))
    const sideIds = new Set(SIDE_MEMORIALS.map((s) => s.id))
    expect(histIds.size).toBe(36)
    expect(sideIds.size).toBe(36)

    const baseState = createInitialGameState('standard')
    const validMinisterIds = new Set(Object.keys(baseState.ministers))

    const validateCatalogEntries = (
      entries: ReadonlyArray<{ id: string; minTurn?: number; build: (s: GameState) => ReturnType<typeof HISTORICAL_EVENTS[number]['build']> }>,
    ) => {
      for (const entry of entries) {
        const probe = structuredClone(baseState)
        probe.turn = entry.minTurn ?? 10
        const mem = entry.build(probe)

        expect(mem.id, `entry ${entry.id} missing id`).toBeTruthy()
        expect(mem.title.length, `entry ${entry.id} missing title`).toBeGreaterThan(2)
        expect(validMinisterIds.has(mem.senderId), `entry ${entry.id} invalid senderId ${mem.senderId}`).toBe(true)
        expect(mem.choices.length, `entry ${entry.id} needs >= 2 choices`).toBeGreaterThanOrEqual(2)

        for (const choice of mem.choices) {
          expect(choice.actions.length, `entry ${entry.id}/${choice.id} empty actions`).toBeGreaterThan(0)
          for (const action of choice.actions) {
            const parsed = WhitelistedActionSchema.safeParse(action)
            expect(
              parsed.success,
              `Illegal action in ${entry.id}/${choice.id}: ${JSON.stringify(action)}`,
            ).toBe(true)
          }
          // Smoke-execute every choice to guarantee zero runtime throws or NaN states
          const res = executeActions(probe, choice.actions)
          assertNoNaNCoreNumbers(res.state)
        }

        if (mem.audienceSeed) {
          for (const decree of mem.audienceSeed.fallbackDecrees) {
            for (const action of decree.actions) {
              const parsed = WhitelistedActionSchema.safeParse(action)
              expect(
                parsed.success,
                `Illegal audience action in ${entry.id}: ${JSON.stringify(action)}`,
              ).toBe(true)
            }
            const res = executeActions(probe, decree.actions)
            assertNoNaNCoreNumbers(res.state)
          }
        }
      }
    }

    validateCatalogEntries(HISTORICAL_EVENTS)
    validateCatalogEntries(SIDE_MEMORIALS)
  })

  it('assembles 67 consecutive quarters without repeating historical events or side memorials and with only legal actions', () => {
    const state = createInitialGameState('standard', 'canonical_crisis')
    // Keep empire healthy enough so all 67 turns can assemble memorials smoothly
    const seenHistorical = new Set<string>(state.triggeredEventIds)
    const seenSide = new Set<string>(state.triggeredSideMemorialIds)

    // Activate several reforms & varied states across turns to exercise diverse side memorial pools
    for (let turn = 2; turn <= 67; turn++) {
      state.turn = turn
      state.fiscal.taicang = Math.max(80, state.fiscal.taicang)
      state.regions.jingji.control = 80
      state.regions.central.disaster = 45
      if (turn === 8) state.reforms.maritime_trade.status = 'pushing'
      if (turn === 12) state.reforms.commercial_tax.status = 'pushing'
      if (turn === 16) state.reforms.western_firearms.status = 'pushing'
      if (turn === 20) state.reforms.clan_stipend_cut.status = 'pushing'
      if (turn === 24) state.reforms.jingying_overhaul.status = 'pushing'
      if (turn === 30) state.grainCanalHealth = 48

      const assembled = assembleTurnMemorials(state)
      expect(assembled.memorials.length).toBeGreaterThanOrEqual(2)
      expect(assembled.memorials.length).toBeLessThanOrEqual(3)

      for (const evtId of assembled.newlyTriggeredEventIds) {
        expect(seenHistorical.has(evtId), `Duplicate historical event ${evtId} at turn ${turn}`).toBe(false)
        seenHistorical.add(evtId)
        state.triggeredEventIds.push(evtId)
      }

      for (const sideId of assembled.newlyTriggeredSideMemorialIds) {
        expect(seenSide.has(sideId), `Duplicate side memorial ${sideId} at turn ${turn}`).toBe(false)
        seenSide.add(sideId)
        state.triggeredSideMemorialIds.push(sideId)
      }

      for (const mem of assembled.memorials) {
        for (const choice of mem.choices) {
          for (const action of choice.actions) {
            expect(WhitelistedActionSchema.safeParse(action).success).toBe(true)
          }
        }
      }
    }

    // Confirm substantial historical & side coverage across the 67-quarter arc
    expect(seenHistorical.size).toBeGreaterThanOrEqual(28)
    expect(seenSide.size).toBeGreaterThanOrEqual(25)
  })
})

describe('V2.5 Deep Systems — 7. AI Long-Term Memory Retrieval & Rival Network Prompts (src/ai/memory.ts)', () => {
  it('ranks memories by direct/ally relevance, weight, and salience so major executions resurface years later', () => {
    const state = createInitialGameState('standard')
    state.turn = 45

    const memories: MemoryRecord[] = [
      {
        id: 'mem_old_yuan_exec',
        turn: 10,
        dateLabel: '崇祯二年 · 寒冬',
        kind: 'execution',
        involvedIds: ['yuan_chonghuan', 'pragmatists', 'zu_dashou'],
        summary: '陛下信反间计磔杀督师袁崇焕，辽东宿将心寒彻骨。',
        weight: 10,
      },
      {
        id: 'mem_recent_trivial',
        turn: 44,
        dateLabel: '崇祯十一年 · 仲夏',
        kind: 'custom_rescript',
        involvedIds: ['zhou_kui'],
        summary: '陛下朱批斥责嘉定伯吝财。',
        weight: 2,
      },
      {
        id: 'mem_mid_reform',
        turn: 30,
        dateLabel: '崇祯七年 · 寒冬',
        kind: 'reform_clash',
        involvedIds: ['donglin', 'qian_qianyi'],
        summary: '苏松士绅反对江南商税清丈爆发罢市。',
        weight: 7,
      },
      {
        id: 'mem_recent_scapegoat',
        turn: 42,
        dateLabel: '崇祯十年 · 寒冬',
        kind: 'scapegoat',
        involvedIds: ['chen_xinjia', 'pragmatists'],
        summary: '密议事泄，陛下推陈新甲顶缸下狱。',
        weight: 9,
      },
    ]
    state.courtMemories = memories

    // Focus on Zu Dashou (Yuan Chonghuan's ally & pragmatist) -> old weight-10 Yuan execution must rank #1!
    const selected = selectRelevantMemories(state, ['zu_dashou'], 2)
    expect(selected).toHaveLength(2)
    expect(selected[0].id).toBe('mem_old_yuan_exec')
    expect(selected[1].id).toBe('mem_recent_scapegoat')

    const formatted = formatMemoriesForPrompt(selected)
    expect(formatted).toContain('【君臣旧账与朝野长期记忆】')
    expect(formatted).toContain('诛杀重臣')
    expect(formatted).toContain('铭记度10/10')
    expect(formatted).toContain('袁崇焕')

    // Empty memory prompt should render graceful baseline message
    expect(formatMemoriesForPrompt([])).toContain('尚无重大积怨旧账')
  })

  it('analyzes rival pairs, ally pairs, and fallen-ally grievances for multi-agent court prompts', () => {
    const state = createInitialGameState('standard')
    state.ministers.yuan_chonghuan.status = 'executed'

    // Participants: wen_tiren & qian_qianyi (rivals), xu_guangqi & song_yingxing (allies), zu_dashou (fallen ally: yuan_chonghuan)
    const analysis = analyzeParticipantRelationships(state, [
      'wen_tiren',
      'qian_qianyi',
      'xu_guangqi',
      'song_yingxing',
      'zu_dashou',
    ])

    expect(
      analysis.rivalPairs.some(
        (p) =>
          (p.a.id === 'wen_tiren' && p.b.id === 'qian_qianyi') ||
          (p.a.id === 'qian_qianyi' && p.b.id === 'wen_tiren'),
      ),
    ).toBe(true)
    expect(
      analysis.allyPairs.some(
        (p) =>
          (p.a.id === 'xu_guangqi' && p.b.id === 'song_yingxing') ||
          (p.a.id === 'song_yingxing' && p.b.id === 'xu_guangqi'),
      ),
    ).toBe(true)
    expect(
      analysis.fallenAllyBonds.some(
        (b) => b.minister.id === 'zu_dashou' && b.fallen.id === 'yuan_chonghuan',
      ),
    ).toBe(true)

    const prompt = formatRelationshipsForPrompt(state, [
      'wen_tiren',
      'qian_qianyi',
      'xu_guangqi',
      'song_yingxing',
      'zu_dashou',
    ])
    expect(prompt).toContain('【在场重臣政敌与同党关系网】')
    expect(prompt).toContain('政敌宿怨')
    expect(prompt).toContain('同党渊源')
    expect(prompt).toContain('故友蒙难心结')
    expect(prompt).toContain('温体仁')
    expect(prompt).toContain('钱谦益')
    expect(prompt).toContain('祖大寿')
    expect(prompt).toContain('袁崇焕')
  })
})

describe('V2.5 Deep Systems — 8. Codex Store & All 12 Achievements (src/store/codexStore.ts)', () => {
  beforeEach(() => {
    useCodexStore.getState().resetCodex()
  })

  it('tracks runs, encountered ministers, ending unlocks, and difficulty upgrades cleanly', () => {
    expect(ENDINGS_CATALOG).toHaveLength(10)
    expect(ACHIEVEMENTS_CATALOG).toHaveLength(12)
    expect(new Set(ACHIEVEMENTS_CATALOG.map((a) => a.id)).size).toBe(12)

    const startState = createInitialGameState('standard')
    useCodexStore.getState().recordRunStarted(startState)

    let codex = useCodexStore.getState().codex
    expect(codex.totalRuns).toBe(1)
    expect(codex.bestSurvivalTurn).toBe(1)
    expect(codex.encounteredMinisterIds).toContain('wei_zhongxian')
    expect(codex.encounteredMinisterIds).toContain('yuan_chonghuan')

    // Sync progress mid-run with a new minister in courtMemories and purge Wei achievement
    const midState = executeActions(startState, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
      { type: 'APPOINT_MINISTER', ministerId: 'xu_guangqi', office: 'grand_secretary' },
    ]).state
    midState.turn = 18

    const newlyUnlocked = useCodexStore.getState().syncRunProgress(midState)
    expect(newlyUnlocked).toContain('潜龙除珰')
    // Calling sync again must not duplicate the achievement notification
    expect(useCodexStore.getState().syncRunProgress(midState)).toHaveLength(0)

    codex = useCodexStore.getState().codex
    expect(codex.bestSurvivalTurn).toBe(18)
    expect(codex.encounteredMinisterIds).toContain('xu_guangqi')
    expect(codex.unlockedAchievements).toContain('ach_purge_wei')

    // Record standard ending, then repeat on hell -> count increments & difficulty upgrades to hell
    const stdEnd = structuredClone(midState)
    stdEnd.turn = 67
    stdEnd.qingPressure = 25
    stdEnd.rebelStrength = 18
    stdEnd.peopleMorale = 70
    stdEnd.fiscal.taicang = 90
    stdEnd.ending = evaluateEndings(stdEnd)
    expect(stdEnd.ending?.id).toBe('chongzhen_revival')

    useCodexStore.getState().recordEnding(stdEnd)
    codex = useCodexStore.getState().codex
    expect(codex.unlockedEndings.chongzhen_revival?.count).toBe(1)
    expect(codex.unlockedEndings.chongzhen_revival?.difficulty).toBe('standard')
    expect(codex.unlockedEndings.chongzhen_revival?.bestTurn).toBe(67)

    const hellEnd = structuredClone(stdEnd)
    hellEnd.difficulty = 'hell'
    hellEnd.turn = 70
    hellEnd.ending = { ...stdEnd.ending!, triggeredTurn: 70 }
    const hellTitles = useCodexStore.getState().recordEnding(hellEnd)
    expect(hellTitles).toContain('炼狱生还')

    codex = useCodexStore.getState().codex
    expect(codex.unlockedEndings.chongzhen_revival?.count).toBe(2)
    expect(codex.unlockedEndings.chongzhen_revival?.difficulty).toBe('hell')
    expect(codex.unlockedEndings.chongzhen_revival?.bestTurn).toBe(70)
  })

  it('evaluates all 12 curated achievements accurately (false at start, true when earned)', () => {
    const clean = createInitialGameState('standard')
    // None of the 12 achievements should trigger on Turn 1 fresh start
    for (const ach of ACHIEVEMENTS_CATALOG) {
      expect(ach.check(clean), `Achievement ${ach.id} falsely triggered on Turn 1`).toBe(false)
    }

    // 1. ach_purge_wei
    const s1 = executeActions(clean, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
    ]).state
    expect(ACHIEVEMENTS_BY_ID.ach_purge_wei.check(s1)).toBe(true)

    // 2. ach_spare_yuan
    const s2 = structuredClone(clean)
    s2.flags.yuan_spared = true
    expect(ACHIEVEMENTS_BY_ID.ach_spare_yuan.check(s2)).toBe(true)

    // 3. ach_iron_reforms
    const s3 = structuredClone(clean)
    s3.reforms.maritime_trade.status = 'enacted'
    s3.reforms.commercial_tax.status = 'enacted'
    s3.reforms.clan_stipend_cut.status = 'enacted'
    expect(ACHIEVEMENTS_BY_ID.ach_iron_reforms.check(s3)).toBe(true)

    // 4. ach_grain_canal
    const s4 = structuredClone(clean)
    s4.turn = 50
    s4.grainCanalHealth = 72
    expect(ACHIEVEMENTS_BY_ID.ach_grain_canal.check(s4)).toBe(true)

    // 5. ach_redeploy_army
    const s5 = executeActions(clean, [
      { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'central' },
    ]).state
    expect(ACHIEVEMENTS_BY_ID.ach_redeploy_army.check(s5)).toBe(true)

    // 6. ach_secret_audit
    const s6 = structuredClone(clean)
    s6.memorials[0].audited = true
    s6.memorials[0].groundTruth.distortion = 'partisan_slander'
    expect(ACHIEVEMENTS_BY_ID.ach_secret_audit.check(s6)).toBe(true)

    // 7. ach_imperial_brush
    const s7 = structuredClone(clean)
    s7.customRescriptHistory = [
      { turn: 1, dateLabel: 't1', memorialTitle: 'm1', rescript: '准奏', validity: 'valid' },
      { turn: 2, dateLabel: 't2', memorialTitle: 'm2', rescript: '核减', validity: 'valid' },
      { turn: 3, dateLabel: 't3', memorialTitle: 'm3', rescript: '发内帑', validity: 'overreach_fiscal' },
    ]
    expect(ACHIEVEMENTS_BY_ID.ach_imperial_brush.check(s7)).toBe(true)

    // 8. ach_survive_1644
    const s8 = structuredClone(clean)
    s8.turn = 67
    s8.ending = null
    expect(ACHIEVEMENTS_BY_ID.ach_survive_1644.check(s8)).toBe(true)

    // 9. ach_firearms_era
    const s9 = structuredClone(clean)
    s9.westernTech = 80
    expect(ACHIEVEMENTS_BY_ID.ach_firearms_era.check(s9)).toBe(true)

    // 10. ach_hongwu_legacy
    const s10 = structuredClone(clean)
    s10.executedMinisterNames = ['魏忠贤', '崔呈秀', '周延儒', '温体仁']
    s10.emperor.prestige = 72
    expect(ACHIEVEMENTS_BY_ID.ach_hongwu_legacy.check(s10)).toBe(true)

    // 11. ach_hell_survivor
    const s11 = createInitialGameState('hell')
    s11.turn = 45
    s11.secretPeaceActive = true
    s11.qingPressure = 45
    s11.peaceProgress = 90
    s11.rebelStrength = 15
    s11.regions.jingji.control = 70
    s11.ending = evaluateEndings(s11)
    expect(s11.ending?.id).toBe('chanyuan_peace')
    expect(ACHIEVEMENTS_BY_ID.ach_hell_survivor.check(s11)).toBe(true)

    // 12. ach_ministers_betrayed
    const s12 = structuredClone(clean)
    s12.regions.jingji.control = 5
    s12.emperor.prestige = 30
    s12.ending = evaluateEndings(s12)
    expect(s12.ending?.id).toBe('jingshan_tree')
    expect(ACHIEVEMENTS_BY_ID.ach_ministers_betrayed.check(s12)).toBe(true)
  })
})

describe('V2.5 Deep Systems — 9. Monte Carlo Balance Simulator Harness (scripts/simulateBalance.ts)', () => {
  it('executes all 5 bot strategies across standard & hell difficulties cleanly and formats diagnostics', () => {
    const suite = runMonteCarloSuite(1, 162708)
    expect(suite.totalRuns).toBe(10)
    expect(suite.aggregates).toHaveLength(10)
    for (const rec of suite.records) {
      expect(rec.finalTurn).toBeGreaterThanOrEqual(2)
      expect(rec.finalTurn).toBeLessThanOrEqual(81)
      expect(rec.endingId).toBeTruthy()
    }
    const report = formatBalanceReport(suite)
    expect(report).toContain('躺平敷衍流')
    expect(report).toContain('稳健变法流')
    expect(report).toContain('历史炼狱')
  }, 20_000)
})

