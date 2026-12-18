import { EVENT_CHAIN_TEMPLATES, buildChainMemorialOffline, spawnEventChain, advanceEventChainAfterResolution } from '../src/engine/eventChains'
import { expect, it } from 'vitest'
import { assembleTurnMemorials, buildFallbackMemorialFromSeed } from '../src/data/fallbackMemorials'
import { executeActions } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'
import { buildGroundTruthSeed } from '../src/engine/truthFactory'
import type { GameState } from '../src/engine/types'

function sample(state: GameState) {
  return Array.from({ length: 100 }, (_, salt) =>
    buildFallbackMemorialFromSeed(state, buildGroundTruthSeed(state, salt), salt))
}

it('reports a moving paid army without inventing a garrison, famine or unpaid months', () => {
  const state = createInitialGameState('standard')
  for (const region of Object.values(state.regions)) region.disaster = 0
  for (const army of Object.values(state.armies)) {
    army.arrearsMonths = 0
    army.inTransitTo = 'jiangnan'
    army.supplyStatus = 'strained'
  }
  state.grainCanalHealth = 20
  const reports = sample(state)
  expect(reports.some(m => m.category === 'military')).toBe(true)
  for (const m of reports) {
    expect(m.title + m.content + m.auditReport).not.toMatch(/欠饷\s*0|驻防|旱蝗|断粮/)
    if (m.category === 'military') expect(m.content).toContain('行军')
  }
  const canal = reports.find(m => m.choices.some(c => c.id === 'canal_fortify'))!
  expect(canal.title).toContain('漕')
  expect(executeActions(state, canal.choices[0].actions).state.grainCanalHealth).toBeGreaterThan(20)
})

it('excludes future officials and cannot accuse oneself when offices are vacant', () => {
  const state = createInitialGameState('standard')
  const reform = Object.values(state.reforms)[0]
  reform.status = 'stalled'
  reform.resistance = 90
  const only = state.ministers[state.offices.war!] ?? Object.values(state.ministers).find(m => m.office)!
  for (const m of Object.values(state.ministers)) m.availableFromTurn = state.turn + 1
  const vacant = sample(state)
  expect(vacant.every(m => m.senderName === '通政司')).toBe(true)
  const reformReport = vacant.find(m => m.category === 'reform')!
  expect(reformReport.title).toContain(reform.name)
  expect(reformReport.choices[0].actions[0].type).toBe('ADVANCE_REFORM')
  only.availableFromTurn = state.turn
  for (const m of sample(state)) {
    expect(m.senderId).toBe(only.id)
    expect(m.groundTruth?.distortion).not.toBe('partisan_slander')
    if (m.category === 'reform') expect(m.content).toContain(reform.name)
  }
})

it('matches audited relief and inflated requests to both treasury ledgers', () => {
  const state = createInitialGameState('standard')
  state.fiscal.taicang = 300
  state.regions.central.disaster = 95
  for (const army of Object.values(state.armies)) {
    army.arrearsMonths = 0
    army.supplyStatus = 'supplied'
  }
  const reports = sample(state)
  const relief = reports.flatMap(m => m.choices).find(c => c.id === 'ud_audit_strike')!
  const after = executeActions(state, relief.actions).state
  expect(after.fiscal.taicang).toBe(233)
  expect(after.fiscal.neitang - state.fiscal.neitang).toBe(55)
  expect(relief.description).toMatch(/55.*67/)
  state.regions.central.disaster = 0
  const request = sample(state).find(m => m.choices.some(c => c.id === 'em_approve'))!
  expect(request.content).toContain('55万两')
  expect(request.auditReport).toMatch(/22万两.*33万两/)
  expect(executeActions(state, request.choices[0].actions).state.fiscal.taicang).toBe(245)
  expect(executeActions(state, request.choices[1].actions).state.fiscal.taicang).toBe(288)
})

it('does not declare a full treasury empty or offer a fourth tax increase', () => {
  const state = createInitialGameState('standard')
  state.fiscal.taicang = 900
  state.fiscal.sanxiangLevel = 3
  const fiscal = sample(state).find(m => m.choices.some(c => c.id === 'hon_fis_donate'))!
  expect(fiscal.content).toContain('900')
  expect(fiscal.title + fiscal.auditReport).not.toMatch(/见底|奇绌/)
  expect(fiscal.choices.some(c => c.id === 'hon_fis_sanxiang')).toBe(false)
})

it('keeps a verdict on a jailed official but rejects an unavailable named signer', () => {
  const state = createInitialGameState('standard')
  state.turn = 2
  state.ministers.wei_zhongxian.status = 'imprisoned'
  expect(assembleTurnMemorials(state).newlyTriggeredEventIds).toContain('evt_wei_downfall')
  state.ministers.han_kuang.status = 'defected'
  expect(assembleTurnMemorials(state).memorials[0].senderName).toBe('钱嘉征')
})

it('drops stale and duplicate sequels without advancing a chain twice', () => {
  const state = createInitialGameState('standard')
  state.turn = 10
  const chain = spawnEventChain(state, EVENT_CHAIN_TEMPLATES[0])
  state.activeEventChains = [chain]
  const first = buildChainMemorialOffline(state, chain)
  chain.currentStage = 2
  const current = buildChainMemorialOffline(state, chain)
  state.pregeneratedMemorials = [
    first,
    { ...current, chainMeta: { ...current.chainMeta!, branchTag: 'discarded' } },
    { ...current, id: 'wanted' },
    { ...current, id: 'duplicate' },
  ]
  const desk = assembleTurnMemorials(state)
  expect(desk.consumedPregeneratedCount).toBe(4)
  expect(desk.memorials.filter(m => m.chainMeta).map(m => m.id)).toEqual(['wanted'])
  const decision = { decisionLabel: '核实', outcomeSummary: '奉旨查核' }
  expect(advanceEventChainAfterResolution(state, first, decision)).toBeNull()
  expect(advanceEventChainAfterResolution(state, current, decision)).not.toBeNull()
  expect(advanceEventChainAfterResolution(state, current, decision)).toBeNull()
})

it('rebuilds a queued sequel after losing its signer and never promotes a future official', () => {
  const state = createInitialGameState('standard')
  state.turn = 10
  const chain = spawnEventChain(state, EVENT_CHAIN_TEMPLATES[0])
  chain.currentStage = 3
  state.activeEventChains = [chain]
  const queued = buildChainMemorialOffline(state, chain)
  state.pregeneratedMemorials = [{ ...queued, id: 'stale' }]
  for (const m of Object.values(state.ministers)) m.availableFromTurn = state.turn + 1
  state.ministers[queued.senderId].status = 'dead'
  const desk = assembleTurnMemorials(state)
  const rebuilt = desk.memorials.find(m => m.chainMeta)!
  expect(rebuilt.id).not.toBe('stale')
  expect(rebuilt.senderName).toBe('通政司')
  expect(rebuilt.audienceSeed).toBeUndefined()
  expect(rebuilt.groundTruth.involvedMinisterId).toBeUndefined()
  expect(desk.newlyTriggeredSideMemorialIds).toEqual([])
  const single = state.ministers[chain.antagonistMinisterId!]
  single.availableFromTurn = state.turn
  const next = buildChainMemorialOffline(state, chain)
  expect(next.senderId).toBe(single.id)
  expect(next.groundTruth.involvedMinisterId).toBeUndefined()
})
