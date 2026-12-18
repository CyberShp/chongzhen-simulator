import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as court from '../src/ai/courtOrchestrator'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const original = useGameStore.getInitialState()
const wei = 'wei_zhongxian'
const memorial = () => get().game.memorials.find((m) => m.id === 'hist_wei_probe_1')!
const open = () => get().openMemorialAudience(memorial())

const verdict = {
  validity: 'valid',
  outcomeSummary: '准魏忠贤辞去差使。',
  chronicleNote: '帝准辞。',
  actions: [{ type: 'DISCIPLINE_MINISTER', ministerId: wei, measure: 'dismiss' }],
  usedAI: false,
} satisfies Awaited<ReturnType<typeof court.concludeAudienceByDecree>>

function deferVerdict() {
  const task = Promise.withResolvers<Awaited<ReturnType<typeof court.concludeAudienceByDecree>>>()
  vi.spyOn(court, 'concludeAudienceByDecree').mockReturnValueOnce(task.promise)
  const done = get().concludeAudienceFreeform('准辞')
  return { ...task, done }
}

beforeEach(() => {
  vi.useFakeTimers()
  get().startNewGame('standard')
  open()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useGameStore.setState(original, true)
})

describe('廷议与当季案情一致', () => {
  it('旧局的圣裁不能批到新局同季、同名、同编号的奏折上', async () => {
    const task = deferVerdict()
    get().closeAudience()
    get().startNewGame('standard')
    open()
    const fresh = get()
    task.resolve(verdict)
    await task.done
    expect(get()).toBe(fresh)
    expect(memorial().resolved).toBe(false)
    expect(get().game.ministers[wei].status).toBe('active')
  })

  it.each(['换季', '别处已批', '涉案人已处决'] as const)('%s后应丢弃旧案回包', async (change) => {
    const task = deferVerdict()
    const game = structuredClone(get().game)
    if (change === '换季') game.turn++
    if (change === '别处已批') game.memorials.find((m) => m.id === memorial().id)!.resolved = true
    if (change === '涉案人已处决') game.ministers[wei].status = 'executed'
    useGameStore.setState({ game })
    task.resolve(verdict)
    await task.done
    expect(get().game).toBe(game)
    expect(get().activeAudience).toBeNull()
  })

  it('暂离又重开同案，旧裁决失败不能打断新一次裁决', async () => {
    const first = deferVerdict()
    get().closeAudience()
    open()
    const second = deferVerdict()
    const current = get()
    first.reject(new Error('超时'))
    await first.done
    expect(get()).toBe(current)
    expect(get().activeAudience?.isThinking).toBe(true)
    second.resolve(verdict)
    await second.done
    expect(memorial().resolved).toBe(true)
    expect(get().game.ministers[wei].status).toBe('dismissed')
  })

  it('圣裁送出后，预设与再次提交不得抢先结案或重复执行', async () => {
    const task = deferVerdict()
    get().concludeAudiencePreset(0)
    await get().concludeAudienceFreeform('再准')
    expect(memorial().resolved).toBe(false)
    task.resolve(verdict)
    await task.done
    await get().concludeAudienceFreeform('再准')
    expect(court.concludeAudienceByDecree).toHaveBeenCalledTimes(1)
    expect(get().game.customRescriptHistory).toHaveLength(1)
    expect(get().game.flags.wei_lulled).toBeUndefined()
  })

  it.each(['此事留中，容朕再思', '若魏忠贤有罪就斩', '不可斩魏忠贤', '听听诸臣的意见'])(
    '未决圣裁「%s」保留原折和廷议，允许重新拟旨', async (text) => {
    const before = get().game
    await get().concludeAudienceFreeform(text)
    expect(get().game).toBe(before)
    expect(memorial().resolved).toBe(false)
    expect(get().activeAudience).toMatchObject({ concluded: false, isThinking: false })
    expect(get().toasts.at(-1)?.tone).toBe('warn')
    get().concludeAudiencePreset(0)
    expect(get().game.flags.wei_lulled).toBe(true)
  })

  it.each(['插话', '旁听'])('旧%s的发言、压力与告警不得写入重开的廷议', async (mode) => {
    const task = Promise.withResolvers<court.AudienceRoundResult>()
    vi.spyOn(court, 'runAudienceRound').mockReturnValueOnce(task.promise)
    const done = mode === '插话' ? get().speakInAudience('再议') : get().triggerAutonomousDebate()
    get().closeAudience()
    open()
    const current = get()
    task.resolve({
      usedAI: false, tensionDelta: 10, stanceUpdates: {}, errorNote: '旧请求回退',
      newMessages: [{ id: 'old', role: 'minister', speakerId: wei, speakerName: '魏忠贤', content: '旧答' }],
    })
    await done
    expect(get()).toBe(current)
  })

  it('本次应答异常能重试；候答时点名下一人不丢失本轮回话', async () => {
    vi.spyOn(court, 'runAudienceRound').mockRejectedValueOnce(new Error('超时'))
    await get().triggerAutonomousDebate()
    expect(get().activeAudience?.isThinking).toBe(false)
    expect(get().toasts.at(-1)?.tone).toBe('warn')
    const next = get().speakInAudience('厂臣请讲')
    get().setAudienceTargetMinister(wei)
    await next
    expect(get().activeAudience).toMatchObject({ targetMinisterId: wei, round: 2, isThinking: false })
  })

  it('旧折不能再召已处决的具奏人，另行点名也不能白扣政令点', () => {
    get().closeAudience()
    for (const measure of ['confiscate', 'execute'] as const) {
      get().executeImperialDecree('魏案', 1, [{ type: 'DISCIPLINE_MINISTER', ministerId: wei, measure }], '魏案')
    }
    const after = get().game
    open()
    expect(get().activeAudience).toBeNull()
    get().summonCustomAudience('旧案', [wei])
    expect(get().activeAudience).toBeNull()
    expect(get().game).toBe(after)
  })

  it('无关陪议人已故时其余人照常议事，开场不能再有其发言', () => {
    get().closeAudience()
    const game = structuredClone(get().game)
    game.ministers.huang_liji.status = 'dead'
    useGameStore.setState({ game })
    open()
    const audience = get().activeAudience!
    expect(audience.participantIds).toContain(wei)
    expect(audience.participantIds).not.toContain('huang_liji')
    expect(audience.messages.some((m) => m.speakerId === 'huang_liji')).toBe(false)
  })
})
