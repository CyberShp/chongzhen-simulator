import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeExecutionEfficiency, executeActions, getActiveAllySynergies, getActiveRivalConflicts } from '../src/engine/actions'
import { activeProtest, applyCourtOrder, commissionMembers, settleCourtPolitics } from '../src/engine/courtPolitics'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { resolveQuarter } from '../src/engine/turnResolver'
import { useGameStore } from '../src/store/gameStore'

const first = 'bi_ziyan'
const second = 'cui_chengxiu'
const wei = 'wei_zhongxian'
const order = { type: 'commission', first, second } as const
const dismiss = { type: 'DISCIPLINE_MINISTER', ministerId: wei, measure: 'dismiss' } as const
const initial = useGameStore.getInitialState()
const get = useGameStore.getState
beforeEach(() => {
  vi.useFakeTimers()
  get().startNewGame('standard')
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(initial, true)
})

describe('两署会办与对读', () => {
  it('一折两份相反具结，密报另付，调阅和读档均不能刷回执', () => {
    const game = get().game
    const memorialId = game.memorials[0].id
    const start = { ...order, memorialId }
    get().issueCourtOrder(start)
    const now = get().game
    expect(now.actionPoints).toBe(game.actionPoints - 1)
    expect(now.fiscal.neitang).toBe(game.fiscal.neitang)
    expect(now.memorials[0]).toMatchObject({ resolved: false, audited: false })
    const receipts = now.memorials[0].counterReports
    expect(receipts?.map(r => r.opinion)).toEqual(['存疑','采信'])
    expect(JSON.stringify(receipts)).not.toContain(game.memorials[0].auditReport)
    expect(JSON.stringify(receipts)).not.toContain(game.memorials[0].groundTruth.summary)
    expect(getActiveRivalConflicts(now)).toHaveLength(getActiveRivalConflicts(game).length - 1)
    expect(getActiveAllySynergies(now)).toHaveLength(getActiveAllySynergies(game).length + 1)
    expect(now.executionEfficiency).toBeGreaterThan(game.executionEfficiency)
    get().issueCourtOrder(start)
    get().issueCourtOrder({ type: 'collate', memorialId: now.memorials[1].id })
    expect(get().game).toBe(now)
    const restored = migrateGameState(JSON.parse(JSON.stringify(now)))
    expect(restored.memorials[0].counterReports).toEqual(receipts)
    expect(applyCourtOrder(restored, { type: 'collate', memorialId: now.memorials[1].id })).toHaveProperty('error')
    get().auditMemorial(memorialId)
    expect(get().game.memorials[0].counterReports).toEqual(receipts)
    expect(get().game.memorials[0].audited).toBe(true)
    expect(get().game.fiscal.neitang).toBe(game.fiscal.neitang - 8)
  })

  it('同派联署壮大势力，涉事者回避，回执在离任后仍可读', () => {
    const s = createInitialGameState()
    const influence = s.factions.eunuch.influence
    applyCourtOrder(s, { ...order, first: wei, memorialId: s.memorials[0].id })
    expect(s.factions.eunuch.influence).toBe(influence + 4)
    expect(s.memorials[0].counterReports?.[0].opinion).toBe('回避')
    const later = executeActions(s, [dismiss]).state
    expect(later.commission).toBeUndefined()
    expect(later.memorials[0].counterReports).toEqual(s.memorials[0].counterReports)
    expect(later.protest?.ministerId).toBe(second)
  })

  it('会办跨两季，每季限一折，最后一季仍可查，期满政敌恢复掣肘', () => {
    const s = createInitialGameState()
    applyCourtOrder(s, { ...order, memorialId: s.memorials[0].id })
    const t = resolveQuarter(s)
    expect(commissionMembers(t)).not.toBeNull()
    const ap = t.actionPoints
    expect(applyCourtOrder(t, { type: 'collate', memorialId: t.memorials[1].id })).toHaveProperty('text')
    expect(t.actionPoints).toBe(ap)
    const u = resolveQuarter(t)
    expect(u.commission).toBeUndefined()
    expect(getActiveRivalConflicts(u).some(({a,b}) => [a.id,b.id].includes(first) && [a.id,b.id].includes(second))).toBe(true)
    expect(u.executionEfficiency).toBe(computeExecutionEfficiency(u))
  })

  it.each(['duplicate', 'idle', 'dead', 'audited', 'resolved', 'busy', 'unfunded', 'recused'])('无效会办不花点不结盟 · %s', mode => {
    const s = createInitialGameState()
    if (mode === 'audited') s.memorials[0].audited = true
    if (mode === 'resolved') s.memorials[0].resolved = true
    if (mode === 'unfunded') s.actionPoints = 0
    if (mode === 'dead') s.ministers[second].status = 'dead'
    if (mode === 'recused') s.memorials[0].groundTruth.involvedMinisterId = second
    useGameStore.setState({ game:s, isRescriptPending: mode === 'busy' })
    get().issueCourtOrder({ type:'commission', first: mode === 'recused' ? wei : first,
      second: mode === 'duplicate' ? first : mode === 'idle' ? 'han_kuang' : second, memorialId: s.memorials[0].id })
    expect(get().game).toBe(s)
    expect(s.commission).toBeUndefined()
  })
})

describe('抗疏处置', () => {
  it('未经查证惩处在任官，故交搁笔。召见可止，不能重复消耗', () => {
    const s = executeActions(createInitialGameState(), [dismiss]).state
    const protester = activeProtest(s)!
    expect(protester.status).toBe('active')
    expect(s.courtMemories.some(m => m.summary.includes('抗疏'))).toBe(true)
    const eff = computeExecutionEfficiency(s)
    useGameStore.setState({ game: s })
    get().issueCourtOrder({ type: 'hear' })
    expect(get().game.executionEfficiency - eff).toBeCloseTo(0.06)
    expect(get().game.protest).toBeUndefined()
    get().issueCourtOrder({ type: 'hear' })
    expect(get().game.actionPoints).toBe(s.actionPoints - 1)
  })

  it('留中至季末一次扣忠诚和满意，离任后无权继续封还', () => {
    const s = executeActions(createInitialGameState(), [dismiss]).state
    const m = activeProtest(s)!
    const loyalty = m.loyalty
    const f = s.factions[m.faction]
    const satisfaction = f.satisfaction
    const events: string[] = []
    const removed = executeActions(s, [{ ...dismiss, ministerId: m.id }]).state
    expect(removed.protest).toBeUndefined()
    settleCourtPolitics(s, events)
    settleCourtPolitics(s, events)
    expect(events).toHaveLength(1)
    expect(m.loyalty).toBe(loyalty - 6)
    expect(f.satisfaction).toBe(satisfaction - 4)
  })

  it('东厂铁证及据实查办的签条不触发说情，孤臣亦无人可动员', () => {
    const s = createInitialGameState()
    expect(executeActions(s, [dismiss], {provenByAudit: true}).state.protest).toBeUndefined()
    s.flags.saboteur_exposed_wei_zhongxian = true
    expect(executeActions(s, [dismiss]).state.protest).toBeUndefined()
    delete s.flags.saboteur_exposed_wei_zhongxian
    for (const m of Object.values(s.ministers)) m.allies = []
    expect(executeActions(s, [dismiss]).state.protest).toBeUndefined()
  })
})
