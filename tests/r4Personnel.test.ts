import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions, orderBlockReason } from '../src/engine/actions'
import {
  choiceBlockReason, deskChoices, evaluateCabinetDraft, staleMemorialReason, withdrawObsoletePetition,
} from '../src/engine/cabinetDraft'
import { applyCourtOrder } from '../src/engine/courtPolitics'
import { buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const fresh = createInitialGameState
const event = (id: string) => HISTORICAL_EVENTS.find(e => e.id === 'evt_' + id)!
const wei = 'wei_zhongxian'
const arrest = { type: 'DISCIPLINE_MINISTER', ministerId: wei, measure: 'imprison' } as const

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

describe('人事变更后重新核对未决御案', () => {
  it.each(['imprison', 'confiscate', 'dismiss', 'execute'] as const)('%s 后旧辞呈不能慰留、准辞或借势征税，撤回不奖惩', async measure => {
    const original = fresh()
    const first = original.memorials[0]
    const changed = executeActions(original, [{ ...arrest, measure }]).state
    const game = migrateGameState(JSON.parse(JSON.stringify(changed)))
    const m = game.memorials[0]
    useGameStore.setState({ game })
    expect(staleMemorialReason(game, m)).toContain('魏忠贤')
    expect(evaluateCabinetDraft(game, m).recommendedChoiceId).toBeNull()
    expect(deskChoices(game, m)).toEqual([withdrawObsoletePetition])
    for (const c of first.choices) {
      expect(choiceBlockReason(game, m, c)).toBeTruthy()
      expect(get().requestResolveMemorialChoice(m.id, c)).toBe(false)
      get().resolveMemorialChoice(m.id, c)
      expect(await get().prepareCustomRescript(m.id, c.stampText)).toBeNull()
    }
    get().openMemorialAudience(first)
    expect(get().activeAudience).toBeNull()
    get().auditMemorial(m.id)
    await get().submitCustomRescript(m.id, '发内帑贴补太仓')
    expect(get().game).toBe(game)
    expect(get().requestResolveMemorialChoice(m.id, withdrawObsoletePetition)).toBe(true)
    const after = get().game
    expect(after.memorials[0]).toMatchObject({ resolved: true, resolutionEffects: [] })
    expect(after.chronicle[0].text).toContain('撤回旧折')
    expect({ ...after, chronicle: game.chronicle, memorials: game.memorials }).toEqual(game)
    expect(choiceBlockReason(original, first, withdrawObsoletePetition)).toBeTruthy()
  })

  it('旧廷议的八点威望和奏折的七点威望均不发，诏狱不能靠罢官解押', () => {
    const game = executeActions(fresh(), [arrest]).state
    const m = game.memorials[0]
    for (const actions of [m.choices[1].actions, m.audienceSeed!.fallbackDecrees[1].actions]) {
      expect(orderBlockReason(game, actions)).toBeTruthy()
      expect(executeActions(game, actions).state).toEqual(game)
    }
    for (const measure of ['dismiss', 'imprison', 'reprimand', 'praise'] as const) {
      const actions = [{ ...arrest, measure }]
      expect(orderBlockReason(game, actions)).toContain('诏狱')
      const result = executeActions(game, actions)
      expect(result.effectSummaries).toEqual([])
      expect(result.state.ministers[wei].status).toBe('imprisoned')
      expect(result.state.emperor).toEqual(game.emperor)
    }
    expect(orderBlockReason(game, [{ ...arrest, measure: 'pardon' }])).toBe('')
    expect(orderBlockReason(game, [{ ...arrest, measure: 'execute' }])).toBe('')
  })

  it('廷议途中另旨拿问，之前复诵的朱批、廷议预设与自由圣裁都不能落印', async () => {
    const game = fresh()
    const m = game.memorials[0]
    useGameStore.setState({ game })
    const text = m.choices[1].stampText
    const draft = await get().prepareCustomRescript(m.id, text)
    expect(draft).toBeTruthy()
    get().openMemorialAudience(m)
    const audience = get().activeAudience!
    expect(audience.fallbackDecrees[1].label).toContain('准辞')
    get().executeImperialDecree('拿问', 1, [arrest], '魏忠贤下诏狱')
    const next = get().game
    expect(get().activeAudience).toBeNull()
    await get().submitCustomRescript(m.id, text, draft!)
    useGameStore.setState({ activeAudience: audience })
    get().concludeAudiencePreset(1)
    await get().concludeAudienceFreeform('准')
    expect(get().game).toBe(next)
    expect(next.memorials[0].resolved).toBe(false)
    expect(next.ministers[wei].status).toBe('imprisoned')
  })

  it('换掌印后不追准旧辞呈，亦不借两署会核增益或消耗政令', () => {
    const game = executeActions(fresh(), [
      { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
    ]).state
    const m = game.memorials[0]
    expect(game.ministers[wei].status).toBe('idle')
    expect(deskChoices(game, m)).toEqual([withdrawObsoletePetition])
    const old = structuredClone(game)
    expect(applyCourtOrder(game, {
      type: 'commission', first: 'bi_ziyan', second: 'cui_chengxiu', memorialId: m.id,
    })).toHaveProperty('error')
    expect(game).toEqual(old)
  })

  it('新弹劾可审狱中旧臣，出折后另行抄家则不能二次追赃', () => {
    const game = executeActions(fresh(), [arrest]).state
    game.turn = 2
    const verdict = event('wei_downfall')
    const before = verdict.build(game)
    expect(staleMemorialReason(game, before)).toBe('')
    const seized = executeActions(game, [{ ...arrest, measure: 'confiscate' }]).state
    for (const c of before.choices.slice(0, 2)) expect(choiceBlockReason(seized, before, c)).toContain('已抄没')
    const current = verdict.build(seized)
    expect(choiceBlockReason(seized, current, current.choices[0])).toBe('')
    const after = executeActions(seized, current.choices[0].actions).state
    expect(after.ministers[wei].status).toBe('executed')
    expect(after.fiscal.neitang).toBe(seized.fiscal.neitang)
    expect(staleMemorialReason(after, before)).toBeTruthy()
  })

  it.each(['yuan_five_years', 'mao_wenlong_execution', 'jisi_crisis'])('%s 奏报后袁改任兵部，不能再以督辽身份领旨', id => {
    const s = fresh()
    s.turn = event(id).minTurn
    const m = event(id).build(s)
    const next = executeActions(s, [{ type: 'APPOINT_MINISTER', ministerId: 'yuan_chonghuan', office: 'war' }]).state
    expect(next.ministers.yuan_chonghuan.status).toBe('active')
    expect(staleMemorialReason(next, m)).toContain('督辽')
    expect(deskChoices(next, m)).toEqual([withdrawObsoletePetition])
    if (id === 'jisi_crisis') expect(staleMemorialReason(next, event(id).build(next))).toBe('')
  })

  it('旧折不能顺带释放另案在押的王承恩，仍可选择慰留', () => {
    const s = executeActions(fresh(), [{ ...arrest, ministerId: 'wang_chengen' }]).state
    const m = s.memorials[0]
    expect(choiceBlockReason(s, m, m.choices[0])).toBe('')
    expect(choiceBlockReason(s, m, m.choices[1])).toBeTruthy()
    useGameStore.setState({ game: s })
    get().openMemorialAudience(m)
    expect(get().activeAudience!.fallbackDecrees.map(d => d.label)).toEqual(['温言慰留，暗布杀机'])
  })

  it.each([
    ['sun_recover_four_cities', 'zu_dashou'],
    ['lu_xiangsheng_julu', 'gao_qiqian'],
    ['wen_vs_qian_nomination', 'qian_qianyi'],
  ])('%s 的关键当事人被羁押，旧议不再有效', (eventId, ministerId) => {
    const s = fresh()
    s.turn = event(eventId).minTurn
    const m = event(eventId).build(s)
    expect(staleMemorialReason(s, m)).toBe('')
    const after = executeActions(s, [{ ...arrest, ministerId }]).state
    expect(deskChoices(after, m)).toEqual([withdrawObsoletePetition])
  })

  it('襄阳告急后杨嗣昌下狱，不能令其再以督师身份殉职，其余防务照办', () => {
    const s = fresh()
    s.turn = event('xiangyang_fall').minTurn
    s.rebelStrength = 65
    const m = event('xiangyang_fall').build(s)
    const blame = m.choices.find(c => c.id === 'xiangyang_blame_yang')!
    const after = executeActions(s, [{ ...arrest, ministerId: 'yang_sichang' }]).state
    expect(choiceBlockReason(after, m, blame)).toBeTruthy()
    expect(executeActions(after, blame.actions).state).toEqual(after)
    expect(staleMemorialReason(after, m)).toBe('')
    expect(m.choices.some(c => !choiceBlockReason(after, m, c))).toBe(true)
  })

  it('连环案主审下狱，撤回只顺延本回，不增功绩或改分支', () => {
    const s = fresh()
    const chain = spawnEventChain(s, EVENT_CHAIN_TEMPLATES[0])
    s.activeEventChains = [chain]
    const m = buildChainMemorialOffline(s, chain)
    s.memorials = [m]
    const game = executeActions(s, [{ ...arrest, ministerId: m.senderId }]).state
    useGameStore.setState({ game })
    expect(get().requestResolveMemorialChoice(m.id, withdrawObsoletePetition)).toBe(true)
    expect(get().game.activeEventChains).toEqual([{ ...chain, dueTurn: s.turn + 1 }])
    expect(get().game.courtMemories).toEqual(game.courtMemories)
    expect(get().toasts.at(-1)?.text).toContain('下季再核')
  })
})
