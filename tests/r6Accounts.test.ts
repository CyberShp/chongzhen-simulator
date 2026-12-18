import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { judgeTicket, rescriptActions } from '../src/ai/rescriptJudge'
import { reviewRescript } from '../src/ai/rescriptReview'
import { PlayerDecreeActionSchema, WhitelistedActionSchema } from '../src/ai/schemas'
import { assembleTurnMemorials, buildFallbackMemorialFromSeed } from '../src/data/fallbackMemorials'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { SIDE_MEMORIALS } from '../src/data/sideMemorials'
import { executeActions, orderBlockReason } from '../src/engine/actions'
import { choiceBlockReason } from '../src/engine/cabinetDraft'
import { fundingPreview } from '../src/engine/fundingPreview'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { settlePlayerQuarter } from '../src/engine/quarter'
import { resolvePetition } from '../src/engine/resolvePetition'
import { buildGroundTruthSeed } from '../src/engine/truthFactory'
import type { WhitelistedAction } from '../src/engine/types'
import { useGameStore } from '../src/store/gameStore'

function open(id: string, choice: string, cash: number) {
  const s = createInitialGameState()
  const event = [...HISTORICAL_EVENTS, ...PALACE_MEMORIALS].find(e => e.id === id)!
  s.turn = event.minTurn
  s.fiscal.taicang = cash
  const m = event.build(s)
  const c = m.choices.find(t => t.id === choice)!
  m.audited = Boolean(c.requiresAudited)
  s.memorials = [m]
  return { s, m, c }
}

const four = 'evt_sun_recover_four_cities'
const guns = 'palace_macau_cannons'
const zhou = 'palace_zhou_kui_stingy_donation'
const kitchen = 'palace_frugality_famine'

describe('原签、手批与廷议共用同一笔账', () => {
  const get = useGameStore.getState
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Error('offline')))
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    useGameStore.setState(useGameStore.getInitialState(), true)
  })

  it.each([
    [four, 'sun_four_full_push', 30], [zhou, 'zhou_kui_force_donate', 0],
    [kitchen, 'palace_cut_luxury', 0], [guns, 'macau_buy_cannons', 36],
    ['evt_zhou_kui_stingy', 'zhou_confiscate', 0],
  ] as const)('%s 从复诵到用印金额相同', async (event, choice, cash) => {
    const { s, m, c } = open(event, choice, cash)
    const { report } = resolvePetition(s, m, c)
    const text = c.stampText
    useGameStore.setState({ game: s, toasts: [] })
    const desk = (await get().prepareCustomRescript(m.id, text))!
    expect(desk.instructions).toContain(fundingPreview(s, c.actions)[0])
    expect(get().game).toBe(s)
    await get().submitCustomRescript(m.id, text, desk)
    const actual = get().game
    expect(actual.fiscal).toEqual(report.state.fiscal)
    expect(actual.memorials[0].resolutionEffects).toContain(report.effectSummaries[0])
    useGameStore.setState({ game: s })
    get().openMemorialAudience(m)
    const hearing = (await get().prepareAudienceFreeform(text))!
    expect(hearing.instructions).toEqual(desk.instructions)
    expect(get().game).toBe(s)
    await get().concludeAudienceFreeform(text, hearing)
    expect(get().game.fiscal).toEqual(actual.fiscal)
    expect(get().game.memorials[0].resolutionEffects).toEqual(actual.memorials[0].resolutionEffects)
    expect(get().activeAudience?.finalSummary).toContain(report.effectSummaries[0])
  })

  it.each([
    [four, 'sun_four_full_push', '四城行粮火药还差多少？', '行粮火药需 30 万两', '行粮火药实拨 30 万两'],
    [zhou, 'zhou_kui_force_donate', '周奎助饷实缴多少，勋贵跟捐多少？', '限十日应缴 10 万两', '十日限内实缴 10 万两'],
    [kitchen, 'palace_cut_luxury', '减膳所得的银子粥棚收到了吗？', '全数直拨京畿粥棚', '粥棚实收 12 万两'],
    [guns, 'macau_buy_cannons', '购炮与变法各需多少？', '变法另需 8 万两', '购炮实拨 28 万两'],
  ] as const)('廷议问 %s，先看拟办数，再看当季收据', async (event, choice, question, estimate, received) => {
    const { s, m, c } = open(event, choice, 36)
    useGameStore.setState({ game: s, toasts: [] })
    get().openMemorialAudience(m)
    await get().speakInAudience(question)
    get().flushAudienceQueue()
    const reply = () => get().activeAudience!.messages.filter(msg => msg.mood === '查验簿册').at(-1)!.content
    expect(reply()).toContain('尚未落印')
    expect(reply()).toContain(estimate)
    expect(reply()).not.toContain(received)
    expect(reply()).not.toMatch(/勋贵直送关宁军|按账抄没/)
    expect(get().game.fiscal).toEqual(s.fiscal)
    const { nextState } = resolvePetition(s, m, c)
    const other = HISTORICAL_EVENTS.find(e => e.id === 'evt_capital_plague')!.build(nextState)
    nextState.memorials.push(other)
    useGameStore.setState({ game: nextState, activeAudience: null })
    get().openMemorialAudience(other)
    await get().speakInAudience(question)
    get().flushAudienceQueue()
    expect(reply()).toContain(received)
    expect(reply()).not.toMatch(/尚未落印|勋贵直送关宁军/)
  })
})

describe('R07 四城行粮火药', () => {
  it.each(['sun_four_full_push', 'sun_four_audit_ambush'])('%s 必须先交齐三十万，战后缴获不能垫支', id => {
    for (const cash of [0, 1, 22, 30]) {
      const { s, m, c } = open(four, id, cash)
      const lines = fundingPreview(s, c.actions).join('')
      expect(lines).toContain('行粮火药需 30 万两')
      expect(lines).not.toContain('关宁军补饷')
      const result = judgeTicket(s, m, c.stampText)!
      const draft = reviewRescript(s, 1, m, c.stampText, result)
      if (cash < 30) {
        expect(lines).toContain('尚缺 ' + (30 - cash) + ' 万两')
        expect(draft).toBe(lines)
        expect(() => resolvePetition(s, m, c)).toThrow(/尚缺/)
        expect(executeActions(s, c.actions).state).toEqual(s)
        expect(choiceBlockReason(s, m, m.choices[1])).toBe('')
        continue
      }
      expect(result.matchedChoice?.id).toBe(c.id)
      if (typeof draft === 'string') throw Error(draft)
      expect(draft.instructions).toContain(lines)
      const { nextState: final, report } = resolvePetition(s, m, c)
      expect(report.effectSummaries[0]).toContain('行粮火药实拨 30 万两')
      expect(report.effectSummaries.join('')).toContain('决战奏捷')
      expect(final.armies.guanning.arrearsMonths).toBe(s.armies.guanning.arrearsMonths)
      expect(final.flags.four_cities_recovered).toBe(true)
      expect(final.memorials[0].resolutionResponse).toContain('三十万两行粮火药')
      if (m.audited) expect(final.fiscal.taicang).toBeGreaterThan(0)
      else expect(final.fiscal.taicang).toBe(0)
    }
  })

  it('先调银可以攻城，欠饷未解或兵已调走不能发捷报', () => {
    const { s, m, c } = open(four, 'sun_four_full_push', 1)
    const text = '先发内帑二十九万两补太仓，再' + c.stampText
    const result = judgeTicket(s, m, text)!
    expect(result.matchedChoice?.id, result.judgment.ministerResponse).toBe(c.id)
    const orders = rescriptActions(result)
    expect(orderBlockReason(s, orders)).toBe('')
    expect(fundingPreview(s, orders).join('')).toContain('太仓现有 1 万两，前项拟净入 29 万两，此项可用 30 万两')
    const ok = executeActions(s, orders).state
    expect(ok.flags.four_cities_recovered).toBe(true)
    expect(ok.fiscal.taicang).toBe(0)
    expect(ok.fiscal.neitang).toBe(s.fiscal.neitang - 29)
    s.fiscal.taicang = 30
    s.armies.guanning.arrearsMonths = 5
    expect(choiceBlockReason(s, m, c)).toContain('欠饷')
    expect(executeActions(s, c.actions).state).toEqual(s)
    s.armies.guanning.inTransitTo = 'jingji'
    expect(choiceBlockReason(s, m, c)).toContain('无可用驻军')
    expect(executeActions(s, c.actions).state).toEqual(s)
  })
})

describe('R08 国丈分项入库', () => {
  it('周府同季只呈一折，不给同一批窖银开两张签', () => {
    const s = createInitialGameState()
    s.turn = 64
    s.fiscal.taicang = 0
    s.triggeredEventIds = HISTORICAL_EVENTS.filter(e => e.id !== 'evt_zhou_kui_stingy').map(e => e.id)
    s.triggeredSideMemorialIds = [...PALACE_MEMORIALS, ...SIDE_MEMORIALS].filter(e => e.id !== zhou).map(e => e.id)
    const desk = assembleTurnMemorials(s)
    expect(desk.newlyTriggeredEventIds).toContain('evt_zhou_kui_stingy')
    expect(desk.newlyTriggeredSideMemorialIds).not.toContain(zhou)
  })

  it.each([
    [zhou, 'zhou_kui_endure', 1], [zhou, 'zhou_kui_force_donate', 10],
    [zhou, 'zhou_kui_audit_raid', 30], ['evt_zhou_kui_stingy', 'zhou_accept_10k', 1],
  ] as const)('按 %s %s 交银 %i 万两', (event, id, amount) => {
    const { s, m, c } = open(event, id, 7)
    s.fiscal.corruptionRate = 0.4
    expect(fundingPreview(s, c.actions).join('')).toContain('预计本季交库 ' + amount + ' 万两')
    expect(PlayerDecreeActionSchema.safeParse(c.actions[0]).success).toBe(false)
    expect(WhitelistedActionSchema.safeParse(c.actions[0]).success).toBe(true)
    const { nextState, report } = resolvePetition(s, m, c)
    expect(nextState.fiscal.taicang).toBe(7 + amount)
    expect(report.effectSummaries[0]).toContain('跟捐 0 万两，损耗 0 万两，在途 0 万两，太仓实入 ' + amount + ' 万两')
    if (amount === 10) expect(report.effectSummaries[0]).toContain('十日限内实缴 10 万两')
    expect(() => resolvePetition(nextState, nextState.memorials[0], c)).toThrow()
  })

  it.each([false, true])('抄没周府只入太仓一次，扣除旧案起银 · 已查夹墙 %s', earlyRaid => {
    const { s, m, c } = open(zhou, 'zhou_kui_audit_raid', 7)
    const game = earlyRaid ? migrateGameState(resolvePetition(s, m, c).nextState) : s
    const late = HISTORICAL_EVENTS.find(e => e.id === 'evt_zhou_kui_stingy')!
    game.turn = late.minTurn
    const petition = late.build(game)
    game.memorials = [petition]
    const raid = petition.choices.find(t => t.id === 'zhou_confiscate')!
    const amount = earlyRaid ? 22 : 52
    const line = fundingPreview(game, raid.actions).join('')
    expect(line).toContain('预计本季交库 ' + amount + ' 万两')
    if (earlyRaid) expect(line).toContain('前已抄入 30 万两')
    expect(PlayerDecreeActionSchema.parse(raid.actions[0])).not.toHaveProperty('purpose')
    const { nextState, report } = resolvePetition(game, petition, raid)
    expect(nextState.fiscal).toMatchObject({ taicang: 59, neitang: s.fiscal.neitang })
    expect(nextState.ministers.zhou_kui).toMatchObject({ confiscated: true, status: 'imprisoned' })
    expect(report.effectSummaries.join('')).toContain('太仓实入 ' + amount + ' 万两')
    expect(nextState.memorials[0].resolutionResponse).toContain('窖银 ' + amount + ' 万两')
    expect(orderBlockReason(nextState, raid.actions)).toContain('不能重收')
    expect(executeActions(nextState, raid.actions).state).toEqual(nextState)
    expect(late.condition!(nextState)).toBe(false)
  })
})

it('R09 减膳十二万当季直送粥棚，跨季读档不会再领一次', () => {
  const { s, m, c } = open(kitchen, 'palace_cut_luxury', 0)
  s.regions.jingji.disaster = 59
  s.fiscal.neitang = 97
  const { nextState } = resolvePetition(s, m, c)
  const paid = migrateGameState(nextState)
  expect(paid.fiscal).toMatchObject({ taicang: 0, neitang: 97 })
  expect(paid.regions.jingji.disaster).toBe(55)
  expect(paid.peopleMorale).toBe(s.peopleMorale + 8)
  const receipt = paid.memorials[0].resolutionEffects!.join('')
  expect(receipt).toContain('粥棚实收 12 万两，内帑留存 0 万两，待拨 0 万两')
  expect(receipt).toContain('京畿灾情 59 → 55')
  expect(receipt).toContain('天下民心 +8')
  const baseline = structuredClone(paid)
  baseline.memorials = []
  const later = settlePlayerQuarter(paid)
  expect(later.fiscal).toEqual(settlePlayerQuarter(baseline).fiscal)
  expect(later.chronicle.filter(row => row.text.includes('十二万两悉数交京畿粥棚'))).toHaveLength(1)
})

describe('R15 现账与购炮', () => {
  it('具奏时数字留在原折，先入五十三万再支二十万，预览随之变动', () => {
    const s = createInitialGameState()
    s.fiscal.taicang = 0
    const original = Array.from({ length: 100 }, (_, salt) =>
      buildFallbackMemorialFromSeed(s, buildGroundTruthSeed(s, salt), salt))
      .find(m => m.choices.some(c => c.id === 'hon_fis_donate'))!
    s.memorials = [original]
    expect(original.content).toContain('具奏时太仓存银 0 万两')
    expect(original.auditReport).toContain('具奏时太仓实存 0 万两')
    const transfer = [{ type: 'TRANSFER_NEITANG_TO_TAICANG', amount: 53, tier: 'medium' }] as const
    const after = executeActions(s, [...transfer]).state
    expect(after.fiscal.taicang).toBe(53)
    expect(after.memorials[0].content).toBe(original.content)
    const legacy = structuredClone(after)
    legacy.memorials[0].content = original.content.replace('具奏时太仓存银', '太仓现存银')
    legacy.memorials[0].auditReport = original.auditReport.replace('具奏时太仓实存', '太仓实存')
    const restored = migrateGameState(legacy)
    expect(restored.memorials[0].content).toBe(original.content)
    expect(restored.memorials[0].auditReport).toBe(original.auditReport)
    expect(restored.fiscal.taicang).toBe(53)
    const spend = [{ type: 'RELIEF_DISASTER', region: 'jingji', amount: 20, tier: 'small' }] as const
    expect(fundingPreview(after, spend)[0]).toContain('太仓余 33 万两')
    expect(executeActions(after, [...spend]).state.fiscal.taicang).toBe(33)
  })

  it.each([12, 28, 35, 36])('太仓现有 %i 万，先算炮款再加变法费', cash => {
    const { s, m, c } = open(guns, 'macau_buy_cannons', cash)
    const lines = fundingPreview(s, c.actions).join('')
    expect(lines).toContain('太仓现有 ' + cash + ' 万两，购炮需 28 万两')
    expect(lines).toContain('变法另需 8 万两')
    if (cash === 12) expect(lines).toContain('单项尚缺 16 万两')
    if (cash < 36) {
      expect(choiceBlockReason(s, m, c)).toBe(lines)
      expect(lines).not.toContain('太仓无银')
      expect(executeActions(s, c.actions).state).toEqual(s)
    } else {
      const { nextState, report } = resolvePetition(s, m, c)
      expect(nextState.fiscal.taicang).toBe(0)
      expect(report.effectSummaries.join('')).toMatch(/购炮实拨 28 万两.*实拨 8 万/)
    }
  })

  it('西学成法后不另收八万', () => {
    const { s, m, c } = open(guns, 'macau_buy_cannons', 28)
    s.reforms.western_firearms.status = 'enacted'
    expect(fundingPreview(s, c.actions)[0]).toContain('免另费')
    expect(resolvePetition(s, m, c).nextState.fiscal.taicang).toBe(0)
  })

  it('先赈后购的拟占用数与实际分批办理后的现账分开显示', () => {
    const { s, c } = open(guns, 'macau_buy_cannons', 32)
    const relief: WhitelistedAction = { type: 'RELIEF_DISASTER', region: 'jingji', amount: 20, tier: 'small' }
    const combined = [relief, ...c.actions]
    const reason = orderBlockReason(s, combined)
    expect(reason).toContain('太仓现有 32 万两，前项拟占用 20 万两，此项可用 12 万两')
    expect(fundingPreview(s, combined)).toContain(reason)
    expect(executeActions(s, combined).state).toEqual(s)
    const spent = executeActions(s, [relief]).state
    const now = orderBlockReason(spent, c.actions)
    expect(now).toContain('太仓现有 12 万两，购炮需 28 万两，单项尚缺 16 万两')
    expect(now).not.toContain('占用')
  })
})

it('只迁移待批旧签，保留旧收据与密查记录', () => {
  const { s, m, c } = open(guns, 'macau_buy_cannons', 12)
  c.actions[0] = { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' }
  m.audited = true
  const old = { ...m, resolved: true, resolutionEffects: ['旧收据'] }
  s.memorials.push(old)
  const updated = migrateGameState(s)
  expect(updated.memorials[0].audited).toBe(true)
  expect(updated.memorials[0].choices[0].actions[0].type).toBe('SETTLE_STORY_FUNDS')
  expect(updated.memorials[1]).toEqual(old)
})

it('手批三种明确数目均须足额且为正整数，整道失败不扣前项', () => {
  const s = createInitialGameState()
  s.fiscal.taicang = 12
  s.fiscal.neitang = 12
  for (const amount of [0, -2, 1.2, 13, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const exact: WhitelistedAction[] = [
      { type: 'TRANSFER_NEITANG_TO_TAICANG', amount, tier: 'small' },
      { type: 'FUND_ARMY', amount, army: 'guanning', tier: 'small' },
      { type: 'RELIEF_DISASTER', amount, region: 'jingji', tier: 'small' },
    ]
    for (const a of exact) {
      const orders: WhitelistedAction[] = [{ type: 'EMPEROR_TRAIT', trait: 'health', delta: -3 }, a]
      const blocked = orderBlockReason(s, orders)
      expect(blocked).toContain(amount === 13 ? '尚缺 1 万两' : '正整数')
      expect(fundingPreview(s, orders)).toContain(blocked)
      expect(executeActions(s, orders).state).toEqual(s)
    }
  }
  const orders: WhitelistedAction[] = [
    { type: 'TRANSFER_NEITANG_TO_TAICANG', amount: 8, tier: 'small' },
    { type: 'FUND_ARMY', army: 'guanning', amount: 21, tier: 'small' },
  ]
  expect(orderBlockReason(s, orders)).toContain('尚缺 1 万两')
  expect(executeActions(s, orders).state).toEqual(s)
})
