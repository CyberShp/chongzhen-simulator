import { describe, expect, it } from 'vitest'
import { executeActions } from '../src/engine/actions'
import { buildActiveBattle, checkEligibleDecisiveBattle, previewDecisiveBattle, resolveDecisiveBattle } from '../src/engine/battles'
import { createInitialGameState } from '../src/engine/initialState'
import { resolveQuarter } from '../src/engine/turnResolver'
import { computeRegionGarrisonPower, redeployArmy } from '../src/engine/warfare'

describe('实际驻防与在途军团', () => {
  it.each([
    ['qinjun', 'central', 'rebels'],
    ['guanning', 'liaodong', 'qing'],
  ] as const)('%s 调京途中不参与攻守，空防仍可招抚或议和', (army, region, target) => {
    const state = createInitialGameState('standard')
    redeployArmy(state, army, 'jingji')
    expect(computeRegionGarrisonPower(state, region)).toBe(0)
    for (const stance of ['attack', 'defend'] as const) {
      const result = executeActions(state, [{ type: 'MILITARY_OPERATION', target, stance, tier: 'small' }])
      expect(result.state.armies).toEqual(state.armies)
      expect(result.state.regions).toEqual(state.regions)
      expect(result.state.rebelStrength).toBe(state.rebelStrength)
      expect(result.state.qingPressure).toBe(state.qingPressure)
      expect(result.warnings.join()).toContain('驻军')
    }
    const peaceful = executeActions(state, [{ type: 'MILITARY_OPERATION', target, stance: 'pacify', tier: 'small' }])
    expect(peaceful.effectSummaries.length).toBeGreaterThan(0)
    expect(state.armies[army].supplyStatus).toBe('strained')
  })

  it('调防抵达后按新战区补给，由替防部队承担战损', () => {
    const state = createInitialGameState('standard')
    redeployArmy(state, 'guanning', 'central')
    redeployArmy(state, 'qinjun', 'jingji')
    const next = resolveQuarter(state)
    expect(next.armies.guanning.region).toBe('central')
    expect(next.armies.guanning.supplyStatus).toBe('supplied')
    next.armies.qinjun.arrearsMonths = 18
    const result = executeActions(next, [{ type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' }])
    expect(result.state.armies.guanning.strength).toBeLessThan(next.armies.guanning.strength)
    expect(result.state.armies.qinjun).toEqual(next.armies.qinjun)
  })

  it('决战排除在途军团，空防时不自动触发', () => {
    const state = createInitialGameState('standard')
    state.turn = 6
    state.qingPressure = 70
    redeployArmy(state, 'guanning', 'jingji')
    expect(checkEligibleDecisiveBattle(state)).toBeNull()
    state.armies.qinjun.region = 'liaodong'
    const battle = buildActiveBattle(state, 'ningjin_defense')!
    const opts = { commanderId: null, tactic: 'fortify', eunuchSupervised: false } as const
    const preview = previewDecisiveBattle(state, battle, opts)
    const result = resolveDecisiveBattle(state, battle, opts)
    expect(preview.mingPower).toBe(result.outcome.mingPower)
    expect(result.state.armies.guanning).toEqual(state.armies.guanning)
    expect(result.state.armies.qinjun.strength).toBeLessThan(state.armies.qinjun.strength)
  })

  it('同一道旨意先调后战，按每一步的实际驻地检查', () => {
    const state = createInitialGameState('standard')
    const result = executeActions(state, [
      { type: 'REDEPLOY_ARMY', army: 'qinjun', destination: 'jingji' },
      { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
      { type: 'DRILL_ARMY', army: 'qinjun', tier: 'small' },
    ])
    expect(result.state.armies.qinjun.strength).toBe(state.armies.qinjun.strength)
    expect(result.state.fiscal.taicang).toBe(state.fiscal.taicang)
    expect(result.warnings.join()).toContain('驻军')
    expect(result.warnings.join()).toContain('整训')
  })

  it('两军共同进剿分摊总战损，胜利仍只损失五点', () => {
    const state = createInitialGameState('standard')
    state.armies.guanning.region = 'central'
    for (const army of [state.armies.guanning, state.armies.qinjun]) {
      army.strength = 90
      army.morale = 100
      army.arrearsMonths = 0
    }
    const result = executeActions(state, [
      { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
    ])
    const { guanning, qinjun } = result.state.armies
    expect(guanning.strength + qinjun.strength).toBe(175)
    expect(guanning.strength).toBeLessThan(90)
    expect(qinjun.strength).toBeLessThan(90)
  })

  it('漕运断绝时新到辽东的秦军断粮，调往江南的关宁军按当地补给', () => {
    const state = createInitialGameState('standard')
    state.grainCanalHealth = 0
    state.regions.jiangnan.control = 40
    state.regions.nanjing.control = 22
    state.regions.central.control = 20
    redeployArmy(state, 'qinjun', 'liaodong')
    redeployArmy(state, 'guanning', 'jiangnan')
    const next = resolveQuarter(state)
    expect(next.armies.qinjun.supplyStatus).toBe('cut')
    expect(next.armies.guanning.supplyStatus).toBe('supplied')
    const result = executeActions(next, [
      { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
    ])
    expect(result.state.armies.guanning).toEqual(next.armies.guanning)
    expect(result.state.armies.qinjun.morale).toBe(next.armies.qinjun.morale + 4)
  })
})
