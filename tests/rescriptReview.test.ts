import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as judge from '../src/ai/rescriptJudge'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const initial = useGameStore.getInitialState()
const id = 'hist_wei_probe_1'
const wei = () => get().game.memorials.find((m) => m.id === id)!
const preview = (text: string) => get().prepareCustomRescript(id, text)

beforeEach(() => {
  vi.useFakeTimers()
  get().startNewGame('standard')
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useGameStore.setState(initial, true)
})

describe('御笔拟旨与落印', () => {
  it.each(['不可斩魏忠贤，先密查', '不要杀魏忠贤。只准暗查', '先密查军饷去向', '核查京营空饷', '密查内帑去向', '密查魏忠贤滥杀一案'])(
    '「%s」只取密报，原折仍能改批，重复核查不收钱',
    async (text) => {
      const before = get().game
      const draft = await preview(text)
      expect(get().game).toBe(before)
      expect(draft?.auditOnly).toBe(true)
      expect(draft?.instructions).toHaveLength(1)
      await get().submitCustomRescript(id, text, draft!)
      const after = get().game
      expect(after.actionPoints).toBe(before.actionPoints)
      expect(after.fiscal.neitang).toBe(before.fiscal.neitang - 8)
      expect(after.ministers.wei_zhongxian.status).toBe('active')
      expect(wei()).toMatchObject({ audited: true, resolved: false })
      expect(await preview(text)).toBeNull()
      expect(get().game).toBe(after)
    },
  )

  it.each(['不准议和', '勿斩魏忠贤', '魏忠贤不可杀', '若魏忠贤有罪就斩', '斩了他', '留中再议', '风和日丽'])(
    '没有可执行的旨意时保留原案和政令点 · %s',
    async (text) => {
      const before = get().game
      await get().submitCustomRescript(id, text)
      expect(get().game).toBe(before)
      expect(get().isRescriptPending).toBe(false)
      expect(get().toasts.at(-1)?.tone).toBe('warn')
    },
  )

  it('只处分明令所指的臣子，改拟和跨局不沿用旧批', async () => {
    const text = '不可斩魏忠贤，罢官黄立极'
    const draft = (await preview(text))!
    expect(draft.instructions).toEqual(['罢官 · 黄立极'])
    const first = get().game
    await get().submitCustomRescript(id, '改拟', draft)
    expect(get().game).toBe(first)
    get().startNewGame('standard')
    const fresh = get().game
    await get().submitCustomRescript(id, text, draft)
    expect(get().game).toBe(fresh)
    await get().submitCustomRescript(id, text)
    expect(get().game.ministers.huang_liji.status).toBe('dismissed')
    expect(get().game.ministers.wei_zhongxian.status).toBe('active')
  })

  it('复诵后只认本次拟办，不重复转译，也不重复扣点', async () => {
    const spy = vi.spyOn(judge, 'judgeCustomRescript')
    const before = get().game
    const text = '准卿所请，着交还东厂印信。'
    const draft = (await preview(text))!
    expect(draft.instructions[0]).toContain('交还东厂印信')
    expect(get().game).toBe(before)
    await get().submitCustomRescript(id, text, draft)
    const after = get().game
    expect(after.flags.wei_struck_early).toBe(true)
    expect(after.ministers.wei_zhongxian.status).toBe('dismissed')
    expect(after.offices.director_ceremonial).toBe('wang_chengen')
    expect(after.actionPoints).toBe(before.actionPoints - 1)
    expect(after.fiscal.neitang).toBe(before.fiscal.neitang)
    expect(wei().audited).toBe(false)
    await get().submitCustomRescript(id, text, draft)
    expect(get().game).toBe(after)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('亲笔慰留承接下季弹劾，未密查不得照抄隐藏签条', async () => {
    const game = structuredClone(get().game)
    game.memorials.find((m) => m.id === id)!.choices[1].requiresAudited = true
    useGameStore.setState({ game })
    expect(await preview(wei().choices[1].stampText)).toBeNull()
    expect(get().game).toBe(game)
    await get().submitCustomRescript(id, '慰留')
    expect(get().game.flags.wei_lulled).toBe(true)
    expect(HISTORICAL_EVENTS.find((e) => e.id === 'evt_wei_downfall')!.condition!({ ...get().game, turn: 2 })).toBe(true)
  })

  it('密查只看内帑，内帑不够时不发令，政令点用尽仍可密查', async () => {
    const game = structuredClone(get().game)
    game.actionPoints = 0
    game.fiscal.neitang = 7
    useGameStore.setState({ game })
    await get().submitCustomRescript(id, '密查')
    expect(get().game).toBe(game)
    game.fiscal.neitang = 8
    await get().submitCustomRescript(id, '密查')
    expect(wei().audited).toBe(true)
    expect(get().game.fiscal.neitang).toBe(0)
    expect(await preview('准')).toBeNull()
  })

  it('太仓无银时单批补饷不结案，先拨内帑再补饷可办', async () => {
    const game = structuredClone(get().game)
    game.fiscal.taicang = 0
    useGameStore.setState({ game })
    await get().submitCustomRescript(id, '补饷')
    expect(get().game).toBe(game)
    expect(get().toasts.at(-1)?.text).toContain('太仓无银')
    await get().submitCustomRescript(id, '先拨内帑，再补饷')
    expect(get().game.fiscal.neitang).toBeLessThan(game.fiscal.neitang)
    expect(get().game.armies.guanning.arrearsMonths).toBeLessThan(game.armies.guanning.arrearsMonths)
    expect(wei().resolved).toBe(true)
  })

  it('裁驿赈陕须先有款，密查后可用东南驿银救急', async () => {
    const game = structuredClone(get().game)
    game.turn = 6
    game.fiscal.taicang = 0
    const post = HISTORICAL_EVENTS.find((e) => e.id === 'evt_shaanxi_post_station')!.build(game)
    game.memorials = [post]
    useGameStore.setState({ game })
    expect(get().requestResolveMemorialChoice(post.id, post.choices[1])).toBe(false)
    await get().submitCustomRescript(post.id, post.choices[1].stampText)
    expect(get().game).toBe(game)
    expect(get().game.flags.shaanxi_saved_early).toBeUndefined()
    get().auditMemorial(post.id)
    const live = get().game.memorials[0]
    expect(get().requestResolveMemorialChoice(live.id, live.choices[2])).toBe(true)
    expect(get().game.regions.central.disaster).toBeLessThan(game.regions.central.disaster)
    expect(get().game.fiscal.taicang).toBe(0)
  })
})
