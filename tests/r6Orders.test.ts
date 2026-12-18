import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeAudienceBreakthroughs, previewAudienceTicket } from '../src/ai/courtOrchestrator'
import * as client from '../src/ai/client'
import { evaluateEndings } from '../src/engine/endings'
import { buildFallbackMingBiography, streamMingBiography } from '../src/ai/historian'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { SIDE_MEMORIALS } from '../src/data/sideMemorials'
import { createInitialGameState } from '../src/engine/initialState'
import { judgeTicket, rescriptActions } from '../src/ai/rescriptJudge'
import { choiceBlockReason, evaluateCabinetDraft } from '../src/engine/cabinetDraft'
import { migrateGameState } from '../src/engine/migrate'
import { openQuarterDesk, settlePlayerQuarter } from '../src/engine/quarter'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const audience = () => get().activeAudience!
const game = () => get().game
const plague = () => game().memorials.find(m => m.id.startsWith('hist_capital_plague_'))!
const wei = () => game().memorials.find(m => m.id.startsWith('hist_wei_probe_'))!
const winter = () => game().memorials.find(m => m.id.startsWith('hist_wei_downfall_'))!
const person = 'wei_zhongxian'
const preview = (text: string) => previewAudienceTicket(game(), audience(), text, get().runId)
const crisis = () => get().startNewGame('standard', 'canonical_crisis', false, 'jiashen_100_days')
const rescue = '先发内帑补太仓，再拨银隔离灭鼠、广施汤药救我京民。'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Error('offline')))
  crisis()
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

describe('R01–04 同文复诵，按句核销', () => {
  it.each(['内帑封存，严禁动用。', '封存内帑，不得动用', '严禁动用内帑', '内帑不得动用；封存！',
    '严禁动用内帑，再拨内帑补太仓', '拨内帑十二万两补太仓，再议购炮',
    '拨内帑1000万两补太仓', '拨内帑五千两补太仓', '拨内帑1.5万两补太仓', '拨内帑零万两补太仓',
    '拨内帑5万两补太仓，发关宁军饷40万两',
    '内帑勿动，密查', '内帑不得支取，密查', '封存内帑，遣东厂查清', '先密查再拨内帑5万两补太仓',
  ])('不明、禁止或不足则两处全不执行 · %s', async text => {
    const before = game()
    const id = plague().id
    expect(await get().prepareCustomRescript(id, text)).toBeNull()
    get().openMemorialAudience(plague())
    expect(typeof preview(text)).toBe('string')
    expect(await get().prepareAudienceFreeform(text)).toBeNull()
    await get().concludeAudienceFreeform(text)
    expect(game()).toBe(before)
    expect(plague().resolved).toBe(false)
    expect(audience().concluded).toBe(false)
  })

  it.each(['十二', '12'])('拨内帑%s万，御笔、廷议都留原案，读档再批', async amount => {
    const text = '拨内帑' + amount + '万两补太仓'
    const before = game()
    const id = plague().id
    const desk = (await get().prepareCustomRescript(id, text))!
    expect(desk.instructions.join('')).toMatch(/12 万两.*原折尚未裁决/)
    expect(desk.instructions.join('')).toContain('40')
    expect(desk.instructions.join('')).toContain('56')
    await get().submitCustomRescript(id, text, desk)
    const done = game()
    expect(done.fiscal).toMatchObject({ taicang: 40, neitang: 56 })
    expect(plague().resolved).toBe(false)
    await get().submitCustomRescript(id, text, desk)
    expect(game()).toBe(done)
    useGameStore.setState({ game: before })
    get().openMemorialAudience(plague())
    expect(preview(text)).toEqual(desk)
    const hearing = (await get().prepareAudienceFreeform(text))!
    expect(game()).toBe(before)
    await get().concludeAudienceFreeform(text, hearing)
    expect(get().activeAudience).toBeNull()
    expect(game().fiscal).toEqual(done.fiscal)
    expect(game().actionPoints).toBe(before.actionPoints - 1)
    expect(game().chronicle[0].text).toContain('仍待批')
    useGameStore.setState({ game: migrateGameState(JSON.parse(JSON.stringify(game()))) })
    expect(plague().resolved).toBe(false)
    expect(game().customRescriptHistory[0]).toMatchObject({ rescript: text, receipt: expect.stringMatching(/12 万两.*仍待批/) })
    await get().submitCustomRescript(id, plague().choices[0].stampText)
    expect(game().fiscal.taicang).toBe(0)
    expect(plague().resolved).toBe(true)
  })

  it('先拨5再发5，反序则太仓空，整旨不办', async () => {
    game().fiscal.taicang = 0
    const id = plague().id
    const text = '先拨内帑5万两补太仓，再发关宁军饷5万两'
    expect(await get().prepareCustomRescript(id, '先发关宁军饷5万两，再拨内帑5万两补太仓')).toBeNull()
    const draft = (await get().prepareCustomRescript(id, text))!
    expect(rescriptActions(draft.result)).toMatchObject([
      { type: 'TRANSFER_NEITANG_TO_TAICANG', amount: 5 },
      { type: 'FUND_ARMY', army: 'guanning', amount: 5 },
    ])
    expect(draft.instructions[0]).toContain('5 万两')
    expect(draft.instructions[1]).toContain('实拨 5 万两')
    await get().submitCustomRescript(id, text, draft)
    expect(game().fiscal).toMatchObject({ taicang: 0, neitang: 63 })
    expect(game().chronicle[0].text).toContain('5 万两')
    expect(plague().resolved).toBe(false)
  })

  it('先筹后救和照录原签同办，调55再付67，余16，九门差2', async () => {
    const before = game()
    const id = plague().id
    const draft = (await get().prepareCustomRescript(id, rescue))!
    expect(draft.result.matchedChoice?.id).toBe('plague_quarantine_relief')
    expect(draft.instructions.join('')).toMatch(/55 万两.*实拨 67 万两.*太仓余 16 万两.*尚缺 2 万两/)
    expect(draft.instructions.join('')).toContain('未采纳')
    await get().submitCustomRescript(id, rescue, draft)
    const desk = game()
    expect(desk.fiscal).toMatchObject({ taicang: 16, neitang: 13 })
    expect(desk.regions.jingji.disaster).toBeLessThan(before.regions.jingji.disaster)
    expect(plague().resolved).toBe(true)
    useGameStore.setState({ game: before })
    get().openMemorialAudience(plague())
    expect(preview(rescue)).toEqual(draft)
    await get().concludeAudienceFreeform(rescue)
    expect(game().fiscal).toEqual(desk.fiscal)
    expect(game().regions.jingji.disaster).toBe(desk.regions.jingji.disaster)
    expect(game().chronicle[0].text).toBe(desk.chronicle[0].text)
    expect(audience().finalSummary).toMatch(/55 万两.*隔离施药.*67 万两/)
    expect(audience().finalSummary).not.toMatch(/另候户部接济|赞同御笔|放粮赈灾/)
  })

  it('准辞与拨银两件都做，次季承接交印', async () => {
    get().startNewGame('standard')
    const before = game()
    const text = '准如所请，发朕内帑济太仓'
    const draft = (await get().prepareCustomRescript(wei().id, text))!
    expect(draft.instructions.join('')).toMatch(/交还东厂印信.*55 万两/)
    get().openMemorialAudience(wei())
    expect(preview(text)).toEqual(draft)
    await get().concludeAudienceFreeform(text)
    expect(game().fiscal.neitang).toBe(before.fiscal.neitang - 55)
    expect(game().offices.director_ceremonial).toBe('wang_chengen')
    expect(game().chronicle[0].text).toContain('夺魏忠贤东厂印信')
    const next = settlePlayerQuarter(game())
    openQuarterDesk(next)
    expect(next.memorials.find(m => m.id.startsWith('hist_wei_downfall_'))?.content).toContain('交印')
  })

  it('拟旨后再垂询则旧稿失效，不能发两道令', async () => {
    get().openMemorialAudience(plague())
    const before = game()
    const prepared = (await get().prepareAudienceFreeform(rescue))!
    expect(prepared.instructions.length).toBeGreaterThan(1)
    await get().speakInAudience('九门还差多少？')
    await get().concludeAudienceFreeform(rescue, prepared)
    expect(game()).toBe(before)
    expect(get().toasts.at(-1)?.text).toContain('重新拟旨')
  })
})

it('R10/R02 魏供认后追问、插话、画押、读冬疏、不复抄、明示刑名，始终是同一案', async () => {
  get().startNewGame('standard')
  get().auditMemorial(wei().id)
  get().openMemorialAudience(wei())
  get().setAudienceTargetMinister(person)
  await get().speakInAudience('出示王承恩密报，当面质证', { tone: 'slam_table' })
  get().flushAudienceQueue()
  const charge = '指使崔呈秀暗调京营心腹候命'
  expect(audience().messages.at(-1)?.content).toContain(charge)
  await get().speakInAudience('再讲一遍，谁指使崔呈秀？', { interrupt: true })
  expect(audience().messages.at(-1)?.content).toContain(charge)
  expect(audience().ministerStances![person].label).toBe('当庭招认')
  await get().speakInAudience('太仓还有多少银两？')
  get().flushAudienceQueue()
  expect(audience().ministerStances![person].label).toBe('当庭招认')
  const confession = computeAudienceBreakthroughs(game(), audience()).find(b => b.kind === 'confess_seize')!
  get().concludeAudienceBreakthrough(confession)
  expect(game().ministers[person].status).toBe('imprisoned')
  get().closeAudience()
  const next = settlePlayerQuarter(game())
  openQuarterDesk(next)
  useGameStore.setState({ game: next })
  const ticket = winter().choices.find(c => c.id === 'wei_execute_neitang')!
  expect(ticket.stampText).toMatch(/处决.*魏忠贤.*毋庸复抄/)
  ticket.stampText = '逆产已入内帑，毋庸复抄'
  useGameStore.setState({ game: migrateGameState(JSON.parse(JSON.stringify(game()))) })
  const before = game()
  get().openMemorialAudience(winter())
  for (const text of ['毋庸复抄', '逆产已入内帑，毋庸复抄']) {
    expect(await get().prepareCustomRescript(winter().id, text)).toBeNull()
    expect(preview(text)).toContain('仍在押')
    await get().concludeAudienceFreeform(text)
    expect(game()).toBe(before)
  }
  const text = winter().choices.find(c => c.id === 'wei_execute_neitang')!.stampText
  expect(text).toContain('处决')
  const draft = (await get().prepareCustomRescript(winter().id, text))!
  expect(preview(text)).toEqual(draft)
  expect(draft.instructions.join('')).toContain('魏忠贤，系狱 → 处决')
  expect((await get().prepareCustomRescript(winter().id, '处决魏忠贤'))?.instructions).toEqual(draft.instructions)
  await get().concludeAudienceFreeform(text)
  expect(game().ministers[person].status).toBe('executed')
  expect(game().fiscal.neitang).toBe(before.fiscal.neitang)
})

it('R11 追问本折开销与九门缺款，未落印不动库', async () => {
  get().openMemorialAudience(plague())
  const before = game()
  get().setAudienceTargetMinister('ni_yuanlu')
  for (const question of ['太仓还有多少银两？若先拨赈灾，九门加固还差多少？', '若按此折隔离施药，应拨多少，尚缺多少？', '还差多少？']) {
    await get().speakInAudience(question)
    const answer = audience().messages.at(-1)!
    expect(answer.speakerName).toBe('倪元璐')
    expect(answer.content).toMatch(/太仓 28 万两.*应拨 67 万两.*缺 39 万两.*九门.*尚缺 18 万两/)
    get().flushAudienceQueue()
  }
  expect(game()).toBe(before)
})

it('R16 完整原签能照抄，手批代价与采纳首辅票拟分别写明', async () => {
  get().startNewGame('standard')
  const advice = evaluateCabinetDraft(game(), wei())
  const ticket = wei().choices.find(c => c.id === advice.recommendedChoiceId)!
  expect(advice.draftNote).toContain('「' + ticket.stampText + '」')
  const draft = (await get().prepareCustomRescript(wei().id, ticket.stampText))!
  expect(draft.instructions.join('')).toContain('采纳首辅')
  await get().submitCustomRescript(wei().id, ticket.stampText, draft)
  const effects = wei().resolutionEffects!.join('')
  expect(effects).toMatch(/御笔手批另耗.*采纳首辅票拟/)
  expect(effects).not.toContain('越过票拟')
})

it.each(['退回复核，拨内帑5万两补太仓', '拨内帑五万两补太仓，退回复核', '撤案不再追究，拨内帑5万两补太仓'])(
  'R04/R12 程序签与调银合批 · %s', async text => {
    get().startNewGame('standard')
    const before = game()
    const chain = spawnEventChain(before, EVENT_CHAIN_TEMPLATES[0])
    before.activeEventChains = [chain]
    const m = buildChainMemorialOffline(before, chain)
    before.memorials = [m]
    const draft = (await get().prepareCustomRescript(m.id, text))!
    expect(draft.result.matchedChoice?.id).toBe(text.includes('撤案') ? 'chain_dismiss' : 'chain_return')
    await get().submitCustomRescript(m.id, text, draft)
    expect(game().fiscal.neitang).toBe(before.fiscal.neitang - 5)
    expect(game().activeEventChains![0].resolved).toBe(text.includes('撤案'))
    expect(game().activeEventChains![0].history).toHaveLength(0)
  })

it('R06 缺款时先补银，原签带逗号仍可执行并保留陕驿', async () => {
  get().startNewGame('standard')
  game().turn = 6
  game().fiscal.taicang = 0
  const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_shaanxi_post_station')!.build(game())
  game().memorials = [m]
  const stamp = m.choices.find(c => c.id === 'post_relief_shaanxi')!.stampText
  expect(await get().prepareCustomRescript(m.id, stamp + '再拨内帑六十七万两补太仓')).toBeNull()
  await get().submitCustomRescript(m.id, '拨内帑六十七万两补太仓，' + stamp)
  expect(game().flags.shaanxi_saved_early).toBe(true)
  expect(game().fiscal.taicang).toBe(0)
})

it('R06 授职开海两件必须同时核准', async () => {
  get().startNewGame('standard')
  game().turn = 20
  const m = PALACE_MEMORIALS.find(e => e.id === 'palace_zheng_sea_envoy')!.build(game())
  game().memorials = [m]
  expect(await get().prepareCustomRescript(m.id, '授郑芝龙总兵，暂缓开海')).toBeNull()
  const text = '授郑芝龙海师总兵，开海纳饷'
  const draft = (await get().prepareCustomRescript(m.id, text))!
  expect(draft.result.matchedChoice?.id).toBe('zheng_commission_fleet')
  await get().submitCustomRescript(m.id, text, draft)
  expect(game().flags.zheng_fleet_commissioned).toBe(true)
})

it('R10 袁崇焕依当季私商案具领回执答话，不把人物动机当台词', async () => {
  get().startNewGame('standard')
  const before = game()
  before.turn = 3
  const chain = spawnEventChain(before, EVENT_CHAIN_TEMPLATES[0])
  before.activeEventChains = [chain]
  const first = buildChainMemorialOffline(before, chain)
  before.memorials = [first]
  await get().submitCustomRescript(first.id, '暗查幕后主使，暂勿抓人')
  const next = settlePlayerQuarter(game())
  openQuarterDesk(next)
  useGameStore.setState({ game: next })
  const m = next.memorials.find(m => m.chainMeta)!
  await get().submitCustomRescript(m.id, '令勋贵暗捐边饷十万两')
  expect(game().memorials.find(p => p.id === m.id)?.resolved).toBe(true)
  get().summonCustomAudience('军饷', ['yuan_chonghuan'])
  const live = game()
  await get().speakInAudience('私商案勋贵捐的十万两边饷，关宁军可已实领？尚欠几个月？')
  const answer = audience().messages.at(-1)!
  expect(answer.speakerName).toBe('袁崇焕')
  expect(answer.content).toContain('勋贵直送关宁军 10 万两')
  expect(answer.content).toContain('欠饷 ' + live.armies.guanning.arrearsMonths + ' 个月')
  expect(answer.content).not.toContain('独掌辽东')
  expect(game()).toBe(live)
})

it('R01/R02 模型不得从模糊答复中补出拨银或处决', async () => {
  get().startNewGame('standard')
  useGameStore.setState({ aiConfig: { ...get().aiConfig, enabled: true, apiKey: 'test', model: 'test',
    baseUrl: 'https://example.invalid', layers: { ...get().aiConfig.layers, rescript: true, audience: true } } })
  const request = vi.spyOn(client, 'callChatCompletion')
  const before = game()
  get().openMemorialAudience(wei())
  for (const action of [
    { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' },
    { type: 'DISCIPLINE_MINISTER', ministerId: person, measure: 'execute' },
  ]) {
    request.mockResolvedValue(JSON.stringify({ validity: 'valid', stampSummary: '照办', actions: [action],
      ministerResponse: '臣等即刻照办。', chronicleNote: '帝命依议行之。' }))
    expect(await get().prepareCustomRescript(wei().id, '容魏忠贤自陈')).toBeNull()
    expect(await get().prepareAudienceFreeform('容魏忠贤自陈')).toBeNull()
    expect(game()).toBe(before)
  }
  expect(request).toHaveBeenCalledTimes(4)
})

it('R01 独立召对：封存不发令，拟款列明两库，确认后才能到账', async () => {
  get().summonCustomAudience('核对两库', ['ni_yuanlu'])
  const before = game()
  expect(await get().prepareAudienceFreeform('封存内帑，不得动用')).toBeNull()
  const text = '拨内帑１２万两补太仓'
  const draft = (await get().prepareAudienceFreeform(text))!
  expect(draft.instructions.join('')).toMatch(/内帑 68 → 56.*太仓 28 → 40/)
  expect(game()).toBe(before)
  await get().concludeAudienceFreeform(text, draft)
  expect(game().fiscal).toMatchObject({ neitang: 56, taicang: 40 })
  expect(game().chronicle[0].text).toContain('12 万两')
})

it('R04/R16 全部可办原签与调款合写，不拆散引文，不漏掉开头或结尾的调款', () => {
  const transfer = { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium', amount: 1 }
  let checked = 0
  for (const event of [...HISTORICAL_EVENTS, ...PALACE_MEMORIALS, ...SIDE_MEMORIALS]) {
    const s = createInitialGameState()
    s.turn = event.minTurn ?? 1
    s.fiscal.taicang = 500
    s.fiscal.neitang = 500
    const m = event.build(s)
    s.memorials = [m]
    m.audited = true
    for (const choice of m.choices) {
      if (choiceBlockReason(s, m, choice)) continue
      const note = event.id + '/' + choice.id
      const stamp = choice.stampText
      expect(judgeTicket(s, m, stamp)?.matchedChoice, note).toBe(choice)
      for (const first of [true, false]) {
        const text = first ? '拨内帑1万两补太仓，再' + stamp : stamp + '，拨内帑1万两补太仓'
        const result = judgeTicket(s, m, text)
        expect(result?.matchedChoice?.id, note + ' ' + text + ' ' + result?.judgment.ministerResponse).toBe(choice.id)
        expect(rescriptActions(result!), note).toEqual(first ? [transfer, ...choice.actions] : [...choice.actions, transfer])
      }
      checked++
    }
  }
  expect(checked).toBeGreaterThan(200)
})

it('R13 甲申自带留都储备，史官不把开局家底记作玩家密令南迁', () => {
  const text = buildFallbackMingBiography(game())
  expect(text).toContain('留都筹备已达')
  expect(text).not.toContain('暗筹金陵')
})

it('R13 西安尚在时，史官误写京师陷落，玩家只看到核对过的实录', async () => {
  const s = createInitialGameState()
  s.turn = 30
  s.regions.jingji.control = 29
  s.regions.central.control = 0
  s.rebelStrength = 100
  s.rebelCampaign = { currentNode: 'xian', nodeProgress: 96, nodesFallen: ['shaanbei', 'shanxi', 'henan', 'luoyang'], momentum: 100 }
  s.ending = evaluateEndings(s)
  const ai = { ...get().aiConfig, enabled: true, apiKey: 'test', model: 'test', baseUrl: 'https://example.invalid',
    layers: { ...get().aiConfig.layers, historian: true } }
  const screen: string[] = []
  const model = vi.spyOn(client, 'streamChatCompletion').mockImplementation(async (_cfg, _msg, emit) => {
    emit('城破钟鸣，')
    emit('京师陷落。')
    return '城破钟鸣，京师陷落。'
  })
  const result = await streamMingBiography(ai, s, chunk => screen.push(chunk))
  expect(model).toHaveBeenCalledOnce()
  expect(result.usedAI).toBe(false)
  expect(screen.join('')).toBe(result.text)
  expect(result.text).toContain('中原防线崩溃')
  expect(result.text).not.toMatch(/京师陷落|城破钟鸣/)
})
