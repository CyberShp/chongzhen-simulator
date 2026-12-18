import { describe, expect, it } from 'vitest'
import { createInitialGameState } from '../src/engine/initialState'
import { advanceReform, previewReformFunding, REFORM_IDS, resolveReformCrisis } from '../src/engine/reforms'

describe.each(REFORM_IDS)('%s 实拨结算', (id) => {
  it.each(['push', 'compromise', 'concede'] as const)('%s 零款不动、半款折减、足款生效', (stance) => {
    const initial = createInitialGameState('standard')
    const reform = initial.reforms[id]
    reform.resistance = 55
    if (stance === 'concede') {
      reform.status = 'stalled'
      reform.pendingCrisis = { title: '受阻', summary: '受阻', triggeredTurn: 1 }
    }
    const cost = { push: 22, compromise: 12, concede: 10 }[stance]
    const results = [0, cost / 2, cost].map((silver) => {
      const state = structuredClone(initial)
      state.fiscal.taicang = silver
      const before = structuredClone(state)
      const preview = previewReformFunding(state, id, stance, 'large')
      expect(state).toEqual(before)
      const result = stance === 'concede'
        ? resolveReformCrisis(state, id, stance)
        : advanceReform(state, id, stance, 'large')
      expect(state.fiscal.taicang).toBe(0)
      if (!silver) {
        expect(state).toEqual(before)
        expect(result.effectSummaries).toEqual([])
        expect(result.warnings[0]).toContain('实拨 0')
      } else {
        expect(result.effectSummaries[0]).toContain(preview.summary)
        expect(state.reforms[id].progress).toBe(preview.progress)
        expect(state.reforms[id].resistance).toBe(preview.resistance)
      }
      const faction = reform.opposingFaction
      return [
        state.reforms[id].progress,
        Math.abs(state.reforms[id].resistance - reform.resistance),
        Math.abs(state.factions[faction].satisfaction - initial.factions[faction].satisfaction),
      ]
    })
    results[2].forEach((full, i) => {
      expect(full).toBeGreaterThan(0)
      expect(Math.abs(results[1][i] - full / 2)).toBeLessThanOrEqual(0.5)
    })
  })
})

it('商税与京营分别触动勋贵和监军，低满意增加强推阻力', () => {
  for (const [id, ally] of [['commercial_tax', 'nobles'], ['jingying_overhaul', 'eunuch']] as const) {
    const state = createInitialGameState('standard')
    state.factions[ally].satisfaction = 50
    const normal = previewReformFunding(state, id, 'push', 'large')
    state.factions[ally].satisfaction = 30
    advanceReform(state, id, 'push', 'large')
    expect(state.reforms[id].resistance).toBeGreaterThan(normal.resistance)
    expect(state.factions[ally].satisfaction).toBeLessThan(30)
  }
})

it('空库仍可暂缓或巩固成法', () => {
  const state = createInitialGameState('standard')
  state.fiscal.taicang = 0
  const reform = state.reforms.commercial_tax
  reform.status = 'pushing'
  reform.progress = 40
  advanceReform(state, reform.id, 'suspend', 'small')
  expect(reform.progress).toBe(30)
  reform.status = 'enacted'
  reform.resistance = 20
  advanceReform(state, reform.id, 'push', 'tiny')
  expect(reform.resistance).toBe(10)
})
