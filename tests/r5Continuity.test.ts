import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildFallbackMingBiography } from '../src/ai/historian'
import { reviewRescript } from '../src/ai/rescriptReview'
import { PlayerDecreeActionSchema } from '../src/ai/schemas'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions } from '../src/engine/actions'
import { evaluateEndings } from '../src/engine/endings'
import { buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { fundingPreview } from '../src/engine/fundingPreview'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { arrearsTotal } from '../src/engine/payroll'
import { openQuarterDesk, settlePlayerQuarter } from '../src/engine/quarter'
import { resolvePetition } from '../src/engine/resolvePetition'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const initial = useGameStore.getInitialState()
const first = () => get().game.memorials.find(m => m.chainMeta)!
const chain = () => get().game.activeEventChains![0]
const preview = (text: string) => get().prepareCustomRescript(first().id, text)
const issue = (text: string) => get().submitCustomRescript(first().id, text)
function next() {
  const game = settlePlayerQuarter(get().game)
  openQuarterDesk(game)
  useGameStore.setState({ game })
}
beforeEach(() => {
  vi.useFakeTimers()
  const game = createInitialGameState()
  game.turn = 3
  const arc = spawnEventChain(game, EVENT_CHAIN_TEMPLATES[0])
  game.activeEventChains = [arc]
  game.memorials = [buildChainMemorialOffline(game, arc)]
  useGameStore.setState({ game, toasts: [] })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(initial, true)
})

it('裸驳回先问清，退回复核与留中都不查出新证，撤案也不算破案', async () => {
  const original = get().game
  for (const text of ['驳回', '朕驳回此议。', '结案']) expect(await preview(text)).toBeNull()
  expect(get().game).toBe(original)
  expect(get().toasts[0].text).toMatch(/撤案/)
  await issue('驳回原议，责成经办衙门复核')
  expect(chain()).toMatchObject({ currentStage: 1, dueTurn: 4, history: [], resolved: false })
  const stale = structuredClone(first())
  stale.resolved = false
  stale.content = '旧的预生成续折，密探已得密账'
  get().game.pregeneratedMemorials = [stale]
  next()
  expect(first().content).toContain('原议已驳回')
  expect(first().content).not.toMatch(/夹层秘账|已得密账/)
  expect(await preview('留中')).toBeNull()
  next()
  expect(first().content).toContain('原折留中')
  expect(chain().currentStage).toBe(1)
  await issue('撤案不再追究')
  expect(chain()).toMatchObject({ dismissed: true, resolved: true, history: [] })
  expect(get().game.completedEventChainIds).not.toContain(chain().templateId)
  expect(get().game.courtMemories.some(m => m.summary.includes('终告落幕'))).toBe(false)
  next()
  expect(get().game.memorials.some(m => m.chainMeta?.chainId === chain().id)).toBe(false)
})

it('无关手批可以执行，但不能凭空获得私商密账', async () => {
  const before = get().game.fiscal.neitang
  await issue('发内帑充太仓')
  expect(get().game.fiscal.neitang).toBeLessThan(before)
  next()
  expect(first().content).toContain('本案未断')
  expect(first().content).not.toContain('夹层秘账')
})

it.each(['暗查幕后主使', '莫打草惊蛇，暗查幕后主使！', '暗查幕后主使，暂勿抓人'])('奉旨%s后才取得密账，十万边饷直抵军前且只发一次', async text => {
  await issue(text)
  expect(chain().branchTag).toBe('secret_probe')
  next()
  expect(first().content).toMatch(/奉前旨跟查商队，密探.*夹层秘账/)
  const game = get().game
  const m = first()
  const ticket = m.choices.find(c => c.id === 'ch_smug_2_deal')!
  expect(PlayerDecreeActionSchema.safeParse(ticket.actions[0]).success).toBe(false)
  const g = game.armies.guanning
  g.arrearsMonths = 2
  g.unpaidWages = [6, 9]
  const review = (await preview(ticket.stampText))!
  expect(review.instructions.join('')).toContain('直送关宁军 10 万两')
  const preset = resolvePetition(game, m, ticket).nextState
  await get().submitCustomRescript(m.id, ticket.stampText, review)
  const paid = get().game
  expect(paid.armies.guanning.unpaidWages).toEqual([5])
  expect(paid.armies.guanning).toEqual(preset.armies.guanning)
  expect(paid.fiscal.neitang).toBe(game.fiscal.neitang)
  expect(paid.fiscal.taicang).toBe(game.fiscal.taicang)
  expect(first().resolutionEffects?.join('')).toContain('抵欠饷 10 万两')
  expect(chain().history).toHaveLength(2)
  const saved = migrateGameState(paid)
  expect(arrearsTotal(saved.armies.guanning)).toBe(5)
  useGameStore.setState({ game: saved })
  await issue(ticket.stampText)
  expect(get().game).toBe(saved)
  next()
  expect(first().content).toContain('勋贵已捐银助饷')
  await issue('退回复核')
  expect(chain().currentStage).toBe(3)
  expect(chain().resolved).toBe(false)
  next()
  await issue(first().choices[0].stampText)
  expect(chain().resolved).toBe(true)
  expect(chain().history).toHaveLength(3)
  expect(get().game.courtMemories.some(m => m.summary.includes('历时 4 季'))).toBe(true)
})

it('读旧档仅修正未落印的暗捐签，无欠饷时十万全为犒军', async () => {
  await issue('暗查幕后主使')
  next()
  const old = first().choices.find(c => c.id === 'ch_smug_2_deal')!
  old.actions[0] = { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'small' }
  const game = migrateGameState(get().game)
  Object.assign(game.armies.guanning, { arrearsMonths: 0, unpaidWages: [] })
  useGameStore.setState({ game })
  await issue('暗捐边饷十万')
  expect(first().resolutionEffects?.join('')).toContain('犒军 10 万两')
  expect(get().game.fiscal.neitang).toBe(game.fiscal.neitang)
})

it.each([0, 28, 67])('太仓 %i 万，京畿隔离核旨、到账和余款相符', async cash => {
  const game = createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
  game.fiscal.taicang = cash
  const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_capital_plague')!.build(game)
  game.memorials = [m]
  useGameStore.setState({ game })
  expect(JSON.stringify(m.choices)).not.toMatch(/库藏已空|太仓无银/)
  const c = m.choices[0]
  const line = `应拨 67 万两，实拨 ${cash} 万两，缺 ${67 - cash} 万两`
  expect(fundingPreview(game, c.actions).join('')).toContain(line)
  const draft = await get().prepareCustomRescript(m.id, c.stampText)
  if (!cash) {
    expect(draft).toBeNull()
    expect(get().toasts.at(-1)?.text).toContain(line)
    expect(get().game).toBe(game)
    return
  }
  expect(draft?.instructions.join('')).toContain(line)
  expect(draft?.instructions.join('')).toContain('加固九门全额需 18 万两')
  await get().submitCustomRescript(m.id, c.stampText, draft!)
  expect(get().game.fiscal.taicang).toBe(0)
  expect(get().game.memorials[0].resolutionEffects?.join('')).toContain(`拨银 ${cash} 万两`)
})

it('手批先办城防再拨内帑，复诵不能倒置两步或提前花掉后调的银子', () => {
  const game = get().game
  game.fiscal.taicang = 13
  const r = reviewRescript(game, 1, first(), '先加固九门，再发内帑充太仓', {
    usedAI: false,
    judgment: {
      validity: 'valid', stampSummary: '固城调银', ministerResponse: '遵旨办理。', chronicleNote: '帝命先固城后拨银。',
      actions: [
        { type: 'FORTIFY_REGION', region: 'jingji', tier: 'small' },
        { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'small' },
      ],
    },
  })
  if (typeof r === 'string') throw Error(r)
  expect(r.instructions[0]).toContain('实拨 13 万两，缺 5 万两')
  expect(r.instructions[1]).toMatch(/内帑.*28.*太仓/)
  expect(game.fiscal.taicang).toBe(13)
})

it('赈济预览纳入先前的抄银，预览后余款变化必须改拟', async () => {
  const game = get().game
  const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_capital_plague')!.build(game)
  game.memorials = [m]
  game.fiscal.taicang = 28
  m.audited = true
  const actions = m.choices[2].actions
  const actual = executeActions(game, actions.slice(0, 1)).state.fiscal.taicang
  expect(fundingPreview(game, actions)[0]).toContain(`实拨 ${actual} 万两`)
  const text = m.choices[0].stampText
  const draft = (await get().prepareCustomRescript(m.id, text))!
  game.fiscal.taicang = 12
  await get().submitCustomRescript(m.id, text, draft)
  expect(get().game).toBe(game)
  expect(get().game.memorials[0].resolved).toBe(false)
})

it.each([['imprisoned', '系狱'], ['dismissed', '革职交印'], ['executed', '伏诛'], ['active', '仍掌司礼监印']] as const)(
  '史官据实记载魏忠贤%s，朱批末句完整', (status, verb) => {
    const g = get().game
    g.turn = 13
    g.factions.eunuch.influence = 95
    g.emperor.prestige = 13
    g.ministers.wei_zhongxian.status = status
    if (status !== 'active') g.offices.director_ceremonial = null
    if (status === 'executed') g.executedMinisterNames.push('魏忠贤')
    g.ending = evaluateEndings(g)
    const rescript = '生死存亡岂容坐等鬼神？着即刻发银隔离灭鼠、广施汤药救我京民！'
    g.customRescriptHistory = [{ turn: 4, dateLabel: '崇祯元年夏', memorialTitle: '救济京畿', rescript, validity: 'valid' }]
    const bio = buildFallbackMingBiography(g)
    expect(g.ending?.id).toBe('puppet_emperor')
    expect(g.ending?.subtitle).toContain(verb)
    expect(bio).toContain('魏忠贤' + verb)
    expect(bio).not.toContain('初诛逆珰')
    expect(bio).toContain('「' + rescript + '」')
  })
