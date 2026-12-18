import { describe, expect, it } from 'vitest'
import { executeActions } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'
import type { WhitelistedAction } from '../src/engine/types'

const orders: Array<[WhitelistedAction, number]> = [
  [{ type: 'FUND_ARMY', army: 'guanning', tier: 'small' }, 22],
  [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }, 20],
  [{ type: 'DRILL_ARMY', army: 'guanning', tier: 'small' }, 18],
  [{ type: 'FORTIFY_REGION', region: 'jingji', tier: 'small' }, 18],
  [{ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true }, 20],
]

describe('Taicang disbursements', () => {
  it.each(orders)('does not execute %j when the treasury is empty', (order) => {
    const base = createInitialGameState()
    base.fiscal.taicang = 0
    base.rebelCampaign.currentNode = 'beijing_gate'
    const { state, warnings, effectSummaries } = executeActions(base, [order])
    expect(warnings[0]).toContain('太仓无银')
    expect(effectSummaries).toHaveLength(0)
    // Only the warning in the chronicle may change.
    expect({ ...state, chronicle: base.chronicle }).toEqual(base)
  })

  it.each(orders)('charges the actual payment for %j', (order, cost) => {
    const base = createInitialGameState()
    base.fiscal.taicang = 10
    const partial = executeActions(base, [order])
    expect(partial.state.fiscal.taicang).toBe(0)
    expect(partial.warnings[0]).toContain(`应拨 ${cost} 万两，实拨 10 万两`)
    expect(partial.effectSummaries[0]).toContain('10 万两')
    base.fiscal.taicang = cost + 1
    const full = executeActions(base, [order])
    expect(full.state.fiscal.taicang).toBe(1)
    expect(full.warnings).toHaveLength(0)
    expect(full.effectSummaries[0]).toContain(`${cost} 万两`)
  })

  it('uses the remaining balance for each order without dropping later funded actions', () => {
    const base = createInitialGameState()
    base.fiscal.taicang = 22
    const { state, warnings } = executeActions(base, [
      { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
      { type: 'RELIEF_DISASTER', region: 'central', tier: 'large' },
      { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'small' },
      { type: 'DRILL_ARMY', army: 'qinjun', tier: 'small' },
    ])
    expect(state.armies.guanning.arrearsMonths).toBe(1)
    expect(state.regions.central).toEqual(base.regions.central)
    expect(warnings).toHaveLength(1)
    expect(state.armies.qinjun.strength).toBe(base.armies.qinjun.strength + 11)
    expect(state.fiscal.taicang).toBe(10)
  })

  it('reports only the arrears actually paid off, including when partially funded', () => {
    const base = createInitialGameState()
    base.fiscal.taicang = 38
    base.armies.guanning.arrearsMonths = 1
    const result = executeActions(base, [{ type: 'FUND_ARMY', army: 'guanning', tier: 'large' }])
    expect(result.state.armies.guanning.arrearsMonths).toBe(0)
    expect(result.effectSummaries[0]).toContain('欠饷减 1 月，尚欠 0 月')
  })

  it('reports capped benefits without changing normal secondary effects', () => {
    const base = createInitialGameState()
    base.regions.central.disaster = 1
    base.armies.qinjun.strength = 97
    base.armies.qinjun.morale = 99
    base.regions.nanjing.control = 99
    base.southernPrep = 91
    const { effectSummaries, state } = executeActions(base, [
      { type: 'RELIEF_DISASTER', region: 'central', tier: 'small' },
      { type: 'DRILL_ARMY', army: 'qinjun', tier: 'small' },
      { type: 'FORTIFY_REGION', region: 'nanjing', tier: 'small' },
      { type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true },
    ])
    expect(effectSummaries[0]).toContain('灾情缓解 1 点')
    expect(effectSummaries[1]).toContain('战力 +3（达 100）、士气 +1')
    expect(effectSummaries[2]).toContain('掌控 +1，留都南迁筹备 +8%')
    expect(effectSummaries[3]).toContain('南迁筹备 +1%')
    expect(state.southernPrep).toBe(100)
    expect(state.emperor.prestige).toBe(base.emperor.prestige - 6)
  })
})

describe('Terminal minister status', () => {
  it.each(['executed', 'dead', 'defected'] as const)('cannot revive or punish a %s minister', (status) => {
    const ministerId = 'yuan_chonghuan'
    const base = executeActions(createInitialGameState(), [
      { type: 'DISCIPLINE_MINISTER', ministerId, measure: 'execute' },
    ]).state
    base.ministers[ministerId].status = status
    const { state, effectSummaries, warnings } = executeActions(base, [
      { type: 'DISCIPLINE_MINISTER', ministerId, measure: 'dismiss' },
      { type: 'DISCIPLINE_MINISTER', ministerId, measure: 'confiscate' },
      { type: 'APPOINT_MINISTER', ministerId, office: 'liaodong_commander' },
    ])
    expect(state.ministers[ministerId].status).toBe(status)
    expect(state.offices.liaodong_commander).toBeNull()
    expect(state.fiscal.neitang).toBe(base.fiscal.neitang)
    expect(state.chillingEffect).toBe(base.chillingEffect)
    expect(effectSummaries).toHaveLength(0)
    expect(warnings).toHaveLength(3)
  })
})
