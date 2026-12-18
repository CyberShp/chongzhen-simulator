import { afterEach, expect, it, vi } from 'vitest'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions, orderBlockReason } from '../src/engine/actions'
import { choiceBlockReason, deskChoices } from '../src/engine/cabinetDraft'
import { formatImperialDate } from '../src/engine/dateUtils'
import { evaluateEndings } from '../src/engine/endings'
import { advanceEventChainAfterResolution, buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { isTerminal } from '../src/engine/personnel'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const late = () => createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
const event = (id: string) => HISTORICAL_EVENTS.find(e => e.id === 'evt_' + id)!

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

it('关宁军在途时不能预记守京之功，已入卫后不再催调', () => {
  const s = late()
  s.turn = 65
  const wu = event('dashun_wu_sangui')
  expect(wu.condition!(s)).toBe(true)
  const memorial = wu.build(s)
  expect(memorial.content).toContain('已逼京师')
  const recall = memorial.choices.find(c => c.id === 'wu_recall_to_jingji')!
  const next = executeActions(s, recall.actions).state
  expect(next.armies.guanning.inTransitTo).toBe('jingji')
  expect(next.regions.jingji.control).toBe(s.regions.jingji.control)
  expect(next.rebelStrength).toBe(s.rebelStrength)
  expect(wu.condition!(next)).toBe(false)
  next.armies.guanning.inTransitTo = null
  next.armies.guanning.region = 'jingji'
  expect(wu.condition!(next)).toBe(false)
})

it('十六年冬的密议不预写十七年春，守九门核京畿实际驻军', () => {
  const s = late()
  s.turn = 66
  const move = event('jiashen_south_move').build(s)
  expect(move.title + move.content + move.audienceSeed?.context).not.toMatch(/今岁甲申|十七年/)
  const orders = move.choices.find(c => c.id === 'jiashen_hold_capital')!.actions
  const after = executeActions(s, orders).state
  expect(after.regions.jingji.control).toBeGreaterThan(s.regions.jingji.control)
  expect(after.regions.central.control).toBe(s.regions.central.control)
  s.armies.jingying.inTransitTo = 'central'
  expect(orderBlockReason(s, orders)).toContain('无可用驻军')
})

it('内侍已不在时，大朝会与煤山结局不再请他出场', () => {
  const s = late()
  s.turn = 68
  s.ministers.wang_chengen.status = 'executed'
  s.offices.director_ceremonial = null
  const eve = event('jiashen_eve_absent_court').build(s)
  expect(eve.title).toContain(formatImperialDate(s.turn))
  expect(JSON.stringify(eve)).not.toContain('王承恩')
  s.regions.jingji.control = 0
  s.southernPrep = 0
  s.factions.donglin.influence = 10
  s.flags.sea_escape_ready = false
  const ending = evaluateEndings(s)
  expect(ending?.id).toBe('jingshan_tree')
  expect(JSON.stringify(ending)).not.toContain('王承恩')
})

it('前折用尽库银，退回本回重核不计破案，也不改后续分支', () => {
  const s = late()
  const chain = spawnEventChain(s, EVENT_CHAIN_TEMPLATES[0])
  s.activeEventChains = [chain]
  const m = buildChainMemorialOffline(s, chain)
  m.choices = [{ ...m.choices[0], actions: [{ type: 'FUND_ARMY', army: 'guanning', tier: 'small' }] }]
  expect(deskChoices(s, m)).toHaveLength(1)
  s.fiscal.taicang = 0
  const back = deskChoices(s, m).find(c => !choiceBlockReason(s, m, c))!
  expect(back.chainBranch).toBe('return_for_review')
  const result = advanceEventChainAfterResolution(s, m, {
    decisionLabel: back.label, outcomeSummary: back.responseText, branchTag: back.chainBranch,
  })
  expect(result?.chain).toMatchObject({ currentStage: chain.currentStage, history: [], resolved: false, dueTurn: s.turn + 1 })
  s.fiscal.taicang = 20
  expect(choiceBlockReason(s, m, back)).not.toBe('')
})

it('三剧本、两难度、四种批法逐季核验官职、未决奏折和战役', () => {
  vi.useFakeTimers()
  for (const scenario of ['tianqi_accession', 'jiashen_100_days', 'chongzhen_year9'] as const) {
    for (const difficulty of ['standard', 'hell'] as const) {
      for (let path = 0; path < 4; path++) {
        get().startNewGame(difficulty, 'canonical_crisis', false, scenario)
        for (let t = 0; t < 81 && !get().game.ending; t++) {
          const battle = get().game.activeBattle
          if (battle) {
            expect(get().game.resolvedBattleIds).not.toContain(battle.id)
            get().commitActiveBattle({ commanderId: battle.defaultCommanderId, tactic: 'fortify', eunuchSupervised: false })
            expect(get().game.activeBattle?.resolved).toBe(true)
            get().dismissActiveBattle()
          }
          const current = get().game
          if (current.ending) break
          for (const m of Object.values(current.ministers)) {
            if (m.office || m.status === 'active') {
              expect(m.status).toBe('active')
              expect(current.offices[m.office!]).toBe(m.id)
              expect(m.availableFromTurn).toBeLessThanOrEqual(current.turn)
            }
          }
          for (const old of current.memorials) {
            const author = current.ministers[old.senderId]
            if (author && old.senderName.includes(author.name)) {
              expect(isTerminal(author.status) || author.status === 'imprisoned', old.title).toBe(false)
            }
            const g = get().game
            if (g.ending) break
            const report = g.memorials.find(m => m.id === old.id)!
            const valid = deskChoices(g, report).filter(c => !choiceBlockReason(g, report, c))
            expect(valid.length, report.title).toBeGreaterThan(0)
            get().resolveMemorialChoice(report.id, valid[path % valid.length])
            expect(get().game.memorials.find(m => m.id === old.id)?.resolved).toBe(true)
          }
          if (!get().game.ending) get().advanceQuarter()
        }
        expect(get().game.ending, scenario).toBeTruthy()
      }
    }
  }
}, 20000)
