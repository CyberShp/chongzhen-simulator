import { describe, expect, it } from 'vitest'
import { executeActions } from '../src/engine/actions'
import {
  buildActiveBattle,
  previewDecisiveBattle,
  resolveDecisiveBattle,
} from '../src/engine/battles'
import { createInitialGameState } from '../src/engine/initialState'
import {
  activateReformBenefits,
  advanceReform,
  evaluateReformSponsor,
  getEnactedReformLedger,
  resolveReformCrisis,
  tickReformsQuarterly,
} from '../src/engine/reforms'

describe('Phase 4B Deep Polish — Reforms Sponsor/Crisis & Battle Sandbox/Military Actions', () => {
  it('evaluates reform sponsor bonuses for specialist ministers and penalizes opposing incumbents', () => {
    const state = createInitialGameState('standard')
    // Put Xu Guangqi in Grand Secretary -> specialist for western_firearms
    state.offices.grand_secretary = 'xu_guangqi'
    state.ministers.xu_guangqi.status = 'active'
    state.ministers.xu_guangqi.office = 'grand_secretary'

    const westernSponsor = evaluateReformSponsor(state, 'western_firearms')
    expect(westernSponsor.tone).toBe('positive')
    expect(westernSponsor.speedMultiplier).toBeGreaterThanOrEqual(1.2)
    expect(westernSponsor.resistanceDelta).toBeLessThan(0)

    // Bi Ziyan sits in revenue -> specialist for commercial_tax
    const taxSponsor = evaluateReformSponsor(state, 'commercial_tax')
    expect(taxSponsor.tone).toBe('positive')
    expect(taxSponsor.ministerId).toBe('bi_ziyan')

    // Put Zhu Chunchen in war -> drags down jingying_overhaul
    state.offices.war = 'zhu_chunchen'
    state.ministers.zhu_chunchen.status = 'active'
    state.ministers.zhu_chunchen.office = 'war'
    const jingyingSponsor = evaluateReformSponsor(state, 'jingying_overhaul')
    expect(jingyingSponsor.tone).toBe('negative')
    expect(jingyingSponsor.speedMultiplier).toBeLessThan(0.9)
    expect(jingyingSponsor.resistanceDelta).toBeGreaterThan(0)
  })

  it('triggers interactive pendingCrisis on high-resistance backlash and resolves via crackdown/concede/audit_escort', () => {
    const state = createInitialGameState('standard')
    state.reforms.commercial_tax.status = 'pushing'
    state.reforms.commercial_tax.progress = 55
    state.reforms.commercial_tax.resistance = 90
    state.fiscal.taicang = 80
    state.fiscal.neitang = 40

    // Run ticks until crisis triggers deterministically
    const events: string[] = []
    for (let t = 1; t <= 8 && !state.reforms.commercial_tax.pendingCrisis; t++) {
      state.turn = t
      state.reforms.commercial_tax.status = 'pushing'
      state.reforms.commercial_tax.resistance = 92
      tickReformsQuarterly(state, events)
    }
    expect(state.reforms.commercial_tax.pendingCrisis).toBeTruthy()
    expect(state.reforms.commercial_tax.status).toBe('stalled')

    // Resolve via crackdown
    const crackState = structuredClone(state)
    const crackRes = resolveReformCrisis(crackState, 'commercial_tax', 'crackdown')
    expect(crackState.reforms.commercial_tax.pendingCrisis).toBeNull()
    expect(crackState.reforms.commercial_tax.status).toBe('pushing')
    expect(crackState.reforms.commercial_tax.progress).toBeGreaterThan(
      state.reforms.commercial_tax.progress,
    )
    expect(crackRes.effectSummaries.length).toBeGreaterThan(0)

    // Resolve via audit_escort when neitang insufficient -> warning & crisis persists
    const poorState = structuredClone(state)
    poorState.fiscal.neitang = 4
    const poorRes = resolveReformCrisis(poorState, 'commercial_tax', 'audit_escort')
    expect(poorRes.warnings.length).toBeGreaterThan(0)
    expect(poorState.reforms.commercial_tax.pendingCrisis).toBeTruthy()

    // Resolve via RESOLVE_REFORM_CRISIS whitelisted action (concede)
    const concedeRep = executeActions(state, [
      { type: 'RESOLVE_REFORM_CRISIS', reform: 'commercial_tax', mode: 'concede' },
    ])
    expect(concedeRep.state.reforms.commercial_tax.pendingCrisis).toBeNull()
    expect(concedeRep.state.reforms.commercial_tax.resistance).toBeLessThan(
      state.reforms.commercial_tax.resistance,
    )

    // Enacted reform live ledger reflects real state
    activateReformBenefits(crackState, 'commercial_tax')
    const ledger = getEnactedReformLedger(crackState, 'commercial_tax')
    expect(ledger).toContain('万两')

    // Advancing with large tier progresses faster than small tier
    const smallState = createInitialGameState('standard')
    const largeState = createInitialGameState('standard')
    smallState.fiscal.taicang = 120
    largeState.fiscal.taicang = 120
    advanceReform(smallState, 'maritime_trade', 'push', 'small')
    advanceReform(largeState, 'maritime_trade', 'push', 'large')
    expect(largeState.reforms.maritime_trade.progress).toBeGreaterThan(
      smallState.reforms.maritime_trade.progress,
    )
  })

  it('matches previewDecisiveBattle combat power 100% identically with resolveDecisiveBattle', () => {
    const state = createInitialGameState('standard')
    state.turn = 12
    state.qingPressure = 70
    state.westernTech = 48
    const battle = buildActiveBattle(state, 'ningjin_defense')
    expect(battle).not.toBeNull()

    for (const tactic of ['fortify', 'encircle', 'blitz'] as const) {
      for (const eunuchSupervised of [false, true]) {
        const opts = {
          commanderId: battle!.defaultCommanderId,
          tactic,
          eunuchSupervised,
        }
        const preview = previewDecisiveBattle(state, battle!, opts)
        const resolved = resolveDecisiveBattle(state, battle!, opts)
        expect(preview.mingPower).toBe(resolved.outcome.mingPower)
        expect(preview.enemyPower).toBe(resolved.outcome.enemyPower)
        expect(preview.expectedTier).toBe(resolved.outcome.victoryTier)
        expect(preview.items.length).toBeGreaterThan(2)
      }
    }
  })

  it('executes FORTIFY_REGION and DRILL_ARMY with region-specific bonuses and army recovery', () => {
    const state = createInitialGameState('standard')
    state.fiscal.taicang = 120
    state.regions.jingji.control = 65
    state.regions.nanjing.control = 70
    state.regions.jiangnan.control = 70
    state.armies.guanning.strength = 60
    state.armies.guanning.morale = 55

    const rep = executeActions(state, [
      { type: 'FORTIFY_REGION', region: 'jingji', tier: 'small' },
      { type: 'FORTIFY_REGION', region: 'nanjing', tier: 'small' },
      { type: 'FORTIFY_REGION', region: 'jiangnan', tier: 'small' },
      { type: 'DRILL_ARMY', army: 'guanning', tier: 'small' },
    ])

    expect(rep.state.regions.jingji.control).toBeGreaterThan(65)
    expect(rep.state.southernPrep).toBeGreaterThan(state.southernPrep)
    expect(rep.state.grainCanalHealth).toBeGreaterThan(state.grainCanalHealth)
    expect(rep.state.armies.guanning.strength).toBeGreaterThan(60)
    expect(rep.state.armies.guanning.morale).toBeGreaterThan(55)
  })
})
