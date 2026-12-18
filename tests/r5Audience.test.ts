import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeAudienceBreakthroughs, previewAudienceTicket } from '../src/ai/courtOrchestrator'
import * as client from '../src/ai/client'
import { judgeTicket } from '../src/ai/rescriptJudge'
import { evaluateCabinetDraft } from '../src/engine/cabinetDraft'
import { buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { migrateGameState } from '../src/engine/migrate'
import { openQuarterDesk, settlePlayerQuarter } from '../src/engine/quarter'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const audience = () => get().activeAudience!
const source = () => get().game.memorials.find(m => m.id.startsWith('hist_wei_probe_'))!
const plague = () => get().game.memorials.find(m => m.id.startsWith('hist_capital_plague_'))!
const open = () => get().openMemorialAudience(source())
const wei = 'wei_zhongxian'
const confession = () => computeAudienceBreakthroughs(get().game, audience()).find(b => b.kind === 'confess_seize')
const confront = () => get().speakInAudience('出示王承恩密报，当面质证', { tone: 'slam_table' })
const balance = () => get().speakInAudience('太仓还有多少银两？', { tone: 'slam_table' })
const configureModel = (enabled: boolean) => {
  const aiConfig = { ...get().aiConfig, enabled, apiKey: 'test', model: 'test', baseUrl: 'https://example.invalid',
    layers: { ...get().aiConfig.layers, rescript: true, audience: true } }
  useGameStore.setState({ aiConfig })
  expect(client.isAIConfigured(aiConfig)).toBe(enabled)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('测试不应访问模型')))
  get().startNewGame('standard')
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

describe('原请、票拟与手批圣裁', () => {
  it('原请不随签条顺序改变，旧辞职疏也可识别。内阁票拟取自当值首辅', () => {
    const game = get().game
    const m = source()
    expect(m.requestedChoiceId).toBe('wei_strike_now')
    m.choices.reverse()
    const chosen = (text: string) => judgeTicket(game, m, text)?.matchedChoice?.id
    expect(chosen('准所请')).toBe('wei_strike_now')
    expect(chosen('依票拟')).toBe(evaluateCabinetDraft(game, m).recommendedChoiceId)
    expect(chosen('温言慰留')).toBe('wei_lull')
    delete m.requestedChoiceId
    expect(chosen('准其所请')).toBe('wei_strike_now')
    const unknown = { ...m, id: 'another_memorial' }
    expect(judgeTicket(game, unknown, '准如所请')?.judgment.ministerResponse).toContain('原请不明')
    game.offices.grand_secretary = null
    expect(judgeTicket(game, m, '依票拟')?.judgment.actions).toEqual([])
  })

  it.each([false, true])('同文同案两入口均准辞、同记起居注、次季仍由王承恩掌印，模型启用 %s', async enabled => {
    const before = get().game
    const m = source()
    const text = '准如所请'
    configureModel(enabled)
    const draft = await get().prepareCustomRescript(m.id, text)
    expect(draft?.result.matchedChoice?.id).toBe('wei_strike_now')
    await get().submitCustomRescript(m.id, text, draft!)
    const desk = get().game
    useGameStore.setState({ game: before })
    open()
    expect(previewAudienceTicket(before, audience(), text, get().runId)).toEqual(draft)
    await get().concludeAudienceFreeform(text)
    const court = get().game
    expect(audience().concluded).toBe(true)
    expect(court.actionPoints).toBe(before.actionPoints - 1)
    expect(court.actionPoints).toBe(desk.actionPoints)
    expect(court.chronicle[0].text).toBe(desk.chronicle[0].text)
    expect(court.chronicle[0].text).toContain('夺魏忠贤东厂印信')
    expect(court.emperor).toEqual(desk.emperor)
    expect(court.fiscal).toEqual(desk.fiscal)
    expect(court.chillingEffect).toBe(desk.chillingEffect)
    for (const game of [desk, court]) {
      expect(game.flags.wei_lulled).toBeFalsy()
      expect(game.flags.wei_struck_early).toBe(true)
      const next = settlePlayerQuarter(game)
      openQuarterDesk(next)
      expect(next.offices.director_ceremonial).toBe('wang_chengen')
      expect(next.memorials.find(m => m.id.startsWith('hist_wei_downfall_'))?.content).toContain('交印')
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('辞职签禁用时，两处都保留原案。明确慰留仍可办理', async () => {
    const before = get().game
    source().choices.find(c => c.id === 'wei_strike_now')!.requiresAudited = true
    const text = '准如所请'
    expect(await get().prepareCustomRescript(source().id, text)).toBeNull()
    open()
    expect(previewAudienceTicket(before, audience(), text)).toContain('密查')
    expect(audience().fallbackDecrees.some(d => d.label.includes('准辞'))).toBe(false)
    await get().concludeAudienceFreeform(text)
    expect(get().game).toBe(before)
    expect(audience().concluded).toBe(false)
    await get().concludeAudienceFreeform('慰留')
    expect(get().game.flags.wei_lulled).toBe(true)
    expect(get().game.offices.director_ceremonial).toBe(wei)
  })

  it('不能在廷议中免点照录签条', async () => {
    const before = get().game
    before.actionPoints = 0
    open()
    await get().concludeAudienceFreeform('准辞')
    expect(get().game).toBe(before)
    expect(get().toasts.at(-1)?.text).toContain('政令点')
  })

  it('救济折的问号属于完整票文。廷议复诵与御笔均按实拨办理', async () => {
    get().startNewGame('standard', 'canonical_crisis', false, 'jiashen_100_days')
    const m = plague()
    const text = m.choices.find(c => c.id === 'plague_quarantine_relief')!.stampText
    const before = get().game
    const draft = await get().prepareCustomRescript(m.id, text)
    get().openMemorialAudience(m)
    expect(previewAudienceTicket(before, audience(), text, get().runId)).toEqual(draft)
    expect(draft?.instructions.join('')).toContain('实拨 28 万两')
    await get().concludeAudienceFreeform(text)
    expect(audience().concluded).toBe(true)
    expect(get().game.fiscal.taicang).toBe(0)
    expect(get().game.actionPoints).toBe(before.actionPoints - 1)
    expect(get().game.chronicle[0].text).toContain(draft?.result.judgment.chronicleNote)
    expect(get().game.chronicle[0].text).toContain('28 万两')
  })
})

describe('问银与御前质证', () => {
  it.each([['bi_ziyan', 'sworn_loyalty'], [wei, 'forced_donation']])(
    '另令 %s 不批魏辞职疏，重读存档、再议也不得反复执行 %s', async (id, kind) => {
      const question = async () => {
        open()
        get().setAudienceTargetMinister(id)
        for (let i = 0; i < 2; i++) { await balance(); get().flushAudienceQueue() }
        return computeAudienceBreakthroughs(get().game, audience()).find(b => b.kind === kind && b.ministerId === id)
      }
      const reward = (await question())!
      expect(reward).toBeDefined()
      get().concludeAudienceBreakthrough(reward)
      expect(audience().finalSummary).toContain('原折尚未裁决')
      expect(source().resolved).toBe(false)
      get().closeAudience()
      const restored = migrateGameState(JSON.parse(JSON.stringify(get().game)))
      useGameStore.setState({ game: restored })
      expect(await question()).toBeUndefined()
      get().concludeAudienceBreakthrough(reward)
      expect(get().game).toBe(restored)
      await get().concludeAudienceFreeform('准辞')
      expect(source().resolved).toBe(true)
      expect(get().game.offices.director_ceremonial).toBe('wang_chengen')
    },
  )

  it('私商案中赐墨不推进案情，本回另批后才退回复核', async () => {
    const game = get().game
    const chain = spawnEventChain(game, EVENT_CHAIN_TEMPLATES[0])
    game.activeEventChains = [chain]
    game.memorials = [buildChainMemorialOffline(game, chain)]
    get().openMemorialAudience(game.memorials[0])
    get().setAudienceTargetMinister('bi_ziyan')
    for (let i = 0; i < 2; i++) { await balance(); get().flushAudienceQueue() }
    const reward = computeAudienceBreakthroughs(game, audience()).find(b => b.kind === 'sworn_loyalty')!
    expect(reward?.ministerId).toBe('bi_ziyan')
    get().concludeAudienceBreakthrough(reward)
    expect(get().game.memorials[0].resolved).toBe(false)
    expect(get().game.activeEventChains).toEqual([chain])
    get().closeAudience()
    get().openMemorialAudience(get().game.memorials[0])
    await get().concludeAudienceFreeform('退回复核')
    expect(get().game.activeEventChains?.[0].currentStage).toBe(chain.currentStage)
    expect(get().game.activeEventChains?.[0].lastReview).toBeTruthy()
    expect(get().game.memorials[0].resolved).toBe(true)
  })

  it('点名倪元璐问余银，读实时两库账面，不耗款', async () => {
    get().startNewGame('standard', 'canonical_crisis', false, 'jiashen_100_days')
    get().openMemorialAudience(plague())
    get().setAudienceTargetMinister('ni_yuanlu')
    const before = get().game
    await get().speakInAudience('再议太仓还有多少钱？')
    expect(audience().messages.at(-1)).toMatchObject({ speakerName: '倪元璐', content: expect.stringContaining('太仓 28 万两，内帑 68 万两') })
    expect(get().game).toBe(before)
  })

  it('反复拍案问毕自严，两轮不产生魏的口供，打断也不提前计旁听者压力', async () => {
    open()
    const start = audience().ministerStances![wei].pressure
    get().setAudienceTargetMinister('bi_ziyan')
    await balance()
    expect(audience().ministerStances![wei].pressure).toBe(start)
    expect(confession()).toBeUndefined()
    await balance()
    expect(audience().ministerStances![wei].pressure).toBe(start)
    get().flushAudienceQueue()
    expect(audience().ministerStances![wei].pressure).toBeLessThan(75)
    for (let i = 0; i < 4; i++) {
      await balance()
      get().flushAudienceQueue()
    }
    expect(confession()).toBeUndefined()
    get().setAudienceTargetMinister(wei)
    await confront()
    get().flushAudienceQueue()
    expect(confession()).toBeUndefined()
  })

  it('密报必须当面出示，未说出口的供词打断作废，散朝后不能拿旧令画押', async () => {
    get().auditMemorial(source().id)
    const before = get().game
    open()
    get().setAudienceTargetMinister(wei)
    await confront()
    expect(audience().messages.at(-1)?.content).toContain('指使崔呈秀')
    expect(audience().pendingQueue?.[0].confessionFor).toBe(source().id)
    expect(confession()).toBeUndefined()
    get().setAudienceTargetMinister('bi_ziyan')
    await balance()
    get().flushAudienceQueue()
    expect(confession()).toBeUndefined()
    get().setAudienceTargetMinister(wei)
    await confront()
    get().advanceAudienceQueue()
    const order = confession()!
    expect(order.ministerId).toBe(wei)
    get().closeAudience()
    open()
    get().concludeAudienceBreakthrough(order)
    expect(get().game).toBe(before)
    expect(confession()).toBeUndefined()
  })

  it('模型生成的同人两次答话逐句计压，不能伪造质证记录', async () => {
    configureModel(true)
    get().auditMemorial(source().id)
    open()
    get().setAudienceTargetMinister(wei)
    const start = audience().ministerStances![wei].pressure
    const answer = { speakerId: wei, mood: '惶恐', pressureDelta: 20 }
    const request = vi.spyOn(client, 'callChatCompletion').mockResolvedValue(JSON.stringify({
      speeches: [
        { ...answer, content: '请容奴婢细禀。' },
        { ...answer, content: '奴婢认罪，甘愿画押。', confessionFor: source().id },
      ],
    }))
    await get().speakInAudience('有何见解？')
    expect(request).toHaveBeenCalledTimes(1)
    expect(audience().ministerStances![wei].pressure).toBe(start + 20)
    get().flushAudienceQueue()
    expect(audience().ministerStances![wei].pressure).toBe(start + 40)
    expect(confession()).toBeUndefined()
    await confront()
    get().advanceAudienceQueue()
    expect(request).toHaveBeenCalledTimes(1)
    expect(confession()?.ministerId).toBe(wei)
  })

  it('听完本人供词才可画押一次，起居注实记人名、罪名与到账银两', async () => {
    get().auditMemorial(source().id)
    const before = get().game
    open()
    get().setAudienceTargetMinister(wei)
    await confront()
    get().flushAudienceQueue()
    const order = confession()!
    expect(audience().messages.at(-1)?.speakerId).toBe(wei)
    expect(order.description).toContain('王承恩密报')
    get().concludeAudienceBreakthrough(order)
    const after = get().game
    expect(source().resolved).toBe(true)
    const amount = after.fiscal.neitang - before.fiscal.neitang
    expect(amount).toBeGreaterThan(0)
    expect(after.ministers[wei]).toMatchObject({ status: 'imprisoned', confiscated: true })
    expect(after.ministers.bi_ziyan.status).toBe(before.ministers.bi_ziyan.status)
    expect(after.chronicle[0].text).toContain('魏忠贤供认指使崔呈秀')
    expect(after.chronicle[0].text).toContain('追赃 ' + amount + ' 万两')
    expect(after.chillingEffect).toBe(before.chillingEffect + 4)
    expect(after.emperor.prestige).toBe(before.emperor.prestige + 3)
    get().concludeAudienceBreakthrough(order)
    expect(get().game).toBe(after)
  })
})
