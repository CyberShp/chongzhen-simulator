import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as court from '../src/ai/courtOrchestrator'
import { executeActions, orderBlockReason } from '../src/engine/actions'
import { buildActiveBattle } from '../src/engine/battles'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { useGameStore } from '../src/store/gameStore'
import type { WhitelistedAction } from '../src/engine/types'

const get = useGameStore.getState
const original = useGameStore.getInitialState()
const wei = () => get().game.memorials.find(m => m.id === 'hist_wei_probe_1')!
const fresh = createInitialGameState
const pay: WhitelistedAction = { type: 'FUND_ARMY', army: 'guanning', tier: 'small' }
const transfer: WhitelistedAction = { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'small' }

describe('名册、军令和旧档', () => {
  it.each([
    ['sun_chuanting', 'sun_chuanting_fell', 'dead'],
    ['lu_xiangsheng', 'lu_xiangsheng_fell', 'dead'],
    ['hong_chengchou', 'hong_chengchou_defected', 'defected'],
    ['yang_sichang', 'yang_sichang_fell', 'dead'],
  ])('%s 离场后不可复用，不因战死或降清计为诛臣', (id, flag, status) => {
    const s = fresh('standard', 'canonical_crisis', false, 'chongzhen_year9')
    const appointment = { type: 'APPOINT_MINISTER', ministerId: id, office: 'war' } as const
    const appointed = executeActions(s, [appointment]).state
    const after = executeActions(appointed, [{ type: 'SET_FLAG', flag, value: true }]).state
    expect(after.ministers[id]).toMatchObject({ office: null, status })
    expect(Object.values(after.offices)).not.toContain(id)
    expect(after.executedMinisterNames).toEqual(s.executedMinisterNames)
    expect(executeActions(after, [appointment]).state.ministers[id].status).toBe(status)
    expect(migrateGameState(after).ministers[id].status).toBe(status)
  })

  it('旧档仅认既定剧情，不从自由批红推断结局，不撤继任官', () => {
    const s = fresh('standard', 'canonical_crisis', false, 'chongzhen_year9')
    const text = '朝廷催战甚急，松锦十三万大军尽没，洪承畴降清，辽事遂不可为。'
    s.ministers.hong_chengchou.status = 'dismissed'
    s.offices.liaodong_commander = 'wu_sangui'
    s.chronicle.push({ ...s.chronicle[0], text, isCustomRescript: true })
    expect(migrateGameState(s).ministers.hong_chengchou.status).toBe('dismissed')
    s.chronicle.at(-1)!.isCustomRescript = false
    s.activeBattle = buildActiveBattle(s, 'songjin_clash')!
    s.activeBattle.candidateCommanderIds = ['hong_chengchou', 'wu_sangui']
    s.activeBattle.defaultCommanderId = 'hong_chengchou'
    const revived = migrateGameState(s)
    expect(revived.ministers.hong_chengchou.status).toBe('defected')
    expect(revived.offices.liaodong_commander).toBe('wu_sangui')
    expect(revived.activeBattle?.candidateCommanderIds).toEqual(['wu_sangui'])
    expect(revived.activeBattle?.defaultCommanderId).toBe('wu_sangui')
    expect(s.ministers.hong_chengchou.status).toBe('dismissed')
  })

  it('民心、威望与派系达到上限时按实际增减记账', () => {
    const s = fresh()
    s.peopleMorale = s.emperor.prestige = s.factions.donglin.satisfaction = 99
    const report = executeActions(s, [
      { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'large' },
      { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
      { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
    ])
    expect(report.effectSummaries.map(line => line.slice(-2))).toEqual(['+1', '+1', '+1'])
  })
})

describe('批红与廷议同案同断', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    get().startNewGame('standard')
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    useGameStore.setState(original, true)
  })

  it('同旨先筹后拨才可用，不能用最后一笔钱为两项命令同时买单', () => {
    const s = get().game
    s.fiscal.taicang = 0
    s.fiscal.neitang = 1
    expect(orderBlockReason(s, [transfer, pay])).toBe('')
    expect(orderBlockReason(s, [pay, transfer])).toContain('太仓无银')
    expect(orderBlockReason(s, [transfer, pay, pay])).toContain('太仓无银')
    s.fiscal.neitang = 0
    const actions: WhitelistedAction[] = [transfer, pay, { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 }]
    get().executeImperialDecree('内帑补饷', 1, actions, '饷银已足')
    expect(get().game).toBe(s)
    expect(get().toasts.at(-1)?.text).toContain('内帑无银')
    const failed = executeActions(s, [{ type: 'LAUNCH_SECRET_AUDIT', targetDesc: '核查饷银' }])
    expect(failed.state.emperor.suspicion).toBe(s.emperor.suspicion)
    expect(failed.effectSummaries).toEqual([])
  })

  it('廷议先查再断，密查一次只扣内帑八万两，不结案、不杀人', async () => {
    const s = get().game
    get().openMemorialAudience(wei())
    await get().concludeAudienceFreeform('不可斩魏忠贤，先密查')
    expect(get().activeAudience).toBeNull()
    expect(wei()).toMatchObject({ audited: true, resolved: false })
    expect(get().game.fiscal.neitang).toBe(s.fiscal.neitang - 8)
    expect(get().game.actionPoints).toBe(s.actionPoints)
    expect(get().game.ministers.wei_zhongxian.status).toBe('active')
    const audited = get().game
    get().openMemorialAudience(wei())
    await get().concludeAudienceFreeform('先密查再判')
    expect(get().game).toBe(audited)
    expect(get().activeAudience?.isThinking).toBe(false)
  })

  it('空库时密查和异步拨饷均被驳回，廷议可继续改拟', async () => {
    const s = get().game
    s.fiscal.taicang = s.fiscal.neitang = 0
    get().openMemorialAudience(wei())
    await get().concludeAudienceFreeform('先密查')
    expect(get().game).toBe(s)
    vi.spyOn(court, 'concludeAudienceByDecree').mockResolvedValueOnce({
      actions: [pay], outcomeSummary: '已拨饷', chronicleNote: '已拨饷', usedAI: true, validity: 'valid',
    })
    await get().concludeAudienceFreeform('给关宁军发饷')
    expect(get().activeAudience).toMatchObject({ isThinking: false, concluded: false })
    expect(get().game).toBe(s)
    get().concludeAudiencePreset(0)
    expect(wei().resolved).toBe(true)
  })

  it('封驳后能召对原旨，换档后清掉同号折件的旧封驳和旧进度', () => {
    const m = wei()
    const pendingRemonstrance = {
      memorialId: m.id, memorialTitle: m.title, choice: m.choices[0], secretaryName: '韩爌',
      secretarySupportsChoice: false, censorTitle: '六科', censorSpeech: '请陛下再议。', donglinInfluence: 50,
    }
    useGameStore.setState({ pendingRemonstrance })
    get().resolveRemonstrance('audience')
    expect(get().activeAudience?.fallbackDecrees[0].label).toBe('仍行原旨：' + m.choices[0].label)
    useGameStore.setState({ pendingRemonstrance, isPregeneratingMemorial: true, isStreamingBiography: true })
    get().importSaveJson(get().exportSaveJson())
    expect(get()).toMatchObject({ pendingRemonstrance: null, isPregeneratingMemorial: false, isStreamingBiography: false, activeAudience: null })
  })

  it('已经决断的战役不能再次点将扣点', () => {
    const s = fresh('standard', 'canonical_crisis', false, 'jiashen_100_days')
    s.resolvedBattleIds = ['beijing_siege']
    useGameStore.setState({ game: s })
    get().triggerDecisiveBattle('beijing_siege')
    expect(get().game).toBe(s)
  })
})
