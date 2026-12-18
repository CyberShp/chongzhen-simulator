import { describe, expect, it } from 'vitest'
import { getEligibleChoices, simulateSingleRun } from '../scripts/simulateBalance'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions } from '../src/engine/actions'
import { choiceBlockReason, deskChoices } from '../src/engine/cabinetDraft'
import { createInitialGameState } from '../src/engine/initialState'
import { pendingPetitionCount, settlePlayerQuarter } from '../src/engine/quarter'
import { resolvePetition } from '../src/engine/resolvePetition'
import { resolveQuarter } from '../src/engine/turnResolver'
import type { Memorial, MemorialChoice } from '../src/engine/types'

describe('模拟器遵守同一份御案', () => {
  it('无饷、无兵、未查、猜忌封锁全都算数，穷尽所有办法才可驳回', () => {
    const s = createInitialGameState()
    const m = s.memorials[0]
    const option = (id: string, entry: Partial<MemorialChoice>): MemorialChoice =>
      ({ ...m.choices[0], id, actions: [], ...entry })
    const petition: Memorial = { ...m, choices: [
      option('silver', { actions: [{ type: 'RELIEF_DISASTER', region: 'central', tier: 'small' }] }),
      option('march', { actions: [{ type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' }] }),
      option('audit', { requiresAudited: true }),
      option('suspicion', { blockedByHighSuspicion: true }),
    ] }
    s.fiscal.taicang = 0
    s.armies.qinjun.inTransitTo = 'jingji'
    s.emperor.suspicion = 80
    const ids = () => getEligibleChoices(s, petition).map(c => c.id)
    expect(ids()).toEqual(['return_unworkable_petition'])
    petition.audited = true
    expect(ids()).toEqual(['audit'])
    s.fiscal.taicang = 30
    s.armies.qinjun.inTransitTo = null
    expect(ids()).toEqual(['silver', 'march', 'audit'])
    s.emperor.suspicion = 74
    expect(ids()).toEqual(['silver', 'march', 'audit', 'suspicion'])
    petition.resolved = true
    expect(ids()).toEqual([])
  })

  it('东江专饷差一万也不能选，御案和模拟同进同退', () => {
    const s = createInitialGameState()
    s.turn = 8
    s.flags.yuan_supervised = true
    const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_mao_wenlong_execution')!.build(s)
    for (const silver of [27, 28]) {
      s.fiscal.taicang = silver
      const options = getEligibleChoices(s, m)
      expect(options).toEqual(deskChoices(s, m).filter(c => !choiceBlockReason(s, m, c)))
      expect(options.some(c => c.actions.some(a => a.type === 'SET_FLAG' && a.flag === 'dongjiang_stabilized' && a.value)))
        .toBe(silver === 28)
    }
  })

  it('人事失效的旧折不奖励也不罚留中，不能执行缓存的原议', () => {
    const before = createInitialGameState()
    const s = executeActions(before, [{ type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'imprison' }]).state
    s.memorials = s.memorials.slice(0, 1)
    const m = s.memorials[0]
    expect(getEligibleChoices(s, m).map(c => c.id)).toEqual(['withdraw_obsolete_petition'])
    expect(() => resolvePetition(s, m, m.choices[1])).toThrow(/掌印|魏忠贤/)
    expect(pendingPetitionCount(s)).toBe(0)
    expect(settlePlayerQuarter(s).emperor).toEqual(resolveQuarter(s).emperor)
  })

  it('相同策略与种子可复算至同一结局', () => {
    const run = () => simulateSingleRun('reformer', 'standard', 'canonical_crisis', 162708)
    expect(run()).toEqual(run())
  }, 20_000)
})
