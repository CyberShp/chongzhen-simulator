import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sanitizePlayerDecreeActions } from '../src/ai/schemas'
import { tickMinisterLifecycle } from '../src/engine/ministerLifecycle'
import { SIDE_MEMORIALS } from '../src/data/sideMemorials'
import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { buildActiveBattle } from '../src/engine/battles'
import { choiceBlockReason } from '../src/engine/cabinetDraft'
import { createInitialGameState } from '../src/engine/initialState'
import { militaryOrdersBlocked, redeployArmy } from '../src/engine/warfare'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const initial = useGameStore.getInitialState()
const fresh = createInitialGameState
const defend = { type:'MILITARY_OPERATION', stance:'defend', target:'qing', tier:'small' } as const
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(initial, true)
})

describe('空防与空饷跨入口校验', () => {
  it('空防不扣点，不许先调走唯一驻军再守城，旧档无兵可退出决战', () => {
    const s = fresh()
    const battle = buildActiveBattle(s, 'ningjin_defense')!
    const orders = [{ type:'REDEPLOY_ARMY',army:'guanning',destination:'jingji' } as const,defend]
    expect(militaryOrdersBlocked(s,orders)).toContain('无可用驻军')
    expect(s.armies.guanning.inTransitTo).toBeFalsy()
    redeployArmy(s, 'guanning', 'jingji')
    useGameStore.setState({game:s})
    get().executeImperialDecree('守城',1,[defend],'守住辽东','military')
    get().triggerDecisiveBattle('ningjin_defense')
    expect(get().game).toBe(s)
    const stale = { ...s,activeBattle:battle }
    useGameStore.setState({game:stale})
    get().commitActiveBattle({commanderId:null,tactic:'fortify',eunuchSupervised:false})
    expect(get().game).toBe(stale)
    get().dismissActiveBattle()
    expect(get().game.activeBattle).toBeNull()
  })
  it('己巳之变调防前后，御案、廷议与御笔都按当前驻军判断', async () => {
    const s = fresh()
    s.turn = 10
    const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_jisi_crisis')!.build(s)
    s.memorials = [m]
    useGameStore.setState({game:s})
    const spare = m.choices.find(c => c.id === 'jisi_spare_yuan')!
    const wait = m.choices.find(c => c.id === 'jisi_liaodong_empty')!
    expect(choiceBlockReason(s,m,wait)).toBeTruthy()
    get().openMemorialAudience(m)
    expect(get().activeAudience?.fallbackDecrees.some(d=>d.label===wait.label)).toBe(false)
    get().closeAudience()
    redeployArmy(s,'guanning','jingji')
    expect(choiceBlockReason(s,m,wait)).toBe('')
    expect(get().requestResolveMemorialChoice(m.id,spare)).toBe(false)
    expect(await get().prepareCustomRescript(m.id,spare.stampText)).toBeNull()
    get().openMemorialAudience(m)
    const options = get().activeAudience!.fallbackDecrees
    expect(options.some(d=>d.label===wait.label)).toBe(true)
    expect(options.every(d=>!militaryOrdersBlocked(s,d.actions))).toBe(true)
    get().concludeAudiencePreset(options.findIndex(d=>d.label===wait.label))
    expect(get().game.memorials[0].resolved).toBe(true)
    expect(get().game.armies.guanning.strength).toBe(s.armies.guanning.strength)
  })
  it('零预算不能用御笔或变法面板获得进度、追记虚假成法或扣除点数', async () => {
    const s = fresh()
    s.fiscal.taicang = 0
    useGameStore.setState({game:s})
    get().executeImperialDecree('商税',1,[{type:'ADVANCE_REFORM',reform:'commercial_tax',tier:'large',stance:'compromise'}],'推动商税','reform')
    await get().submitCustomRescript(s.memorials[0].id,'强推江南商税')
    expect(get().game).toBe(s)
  })
  it('双岛欠款时不能白得东江安抚，空防也有核册选项', () => {
    const s = fresh()
    s.turn = 8
    s.flags.yuan_supervised = true
    s.fiscal.taicang = 0
    redeployArmy(s,'guanning','jingji')
    const mao = HISTORICAL_EVENTS.find(e => e.id === 'evt_mao_wenlong_execution')!.build(s)
    const eligible = () => mao.choices.filter(c => !choiceBlockReason(s,mao,c)).map(c=>c.id)
    expect(eligible()).toEqual(['mao_defer'])
    s.fiscal.taicang = 28
    expect(eligible()).toContain('mao_pay')
  })
})


it('预制奏折在空防、缺饷和高猜忌下仍留有可执行的批法', () => {
  const failures = new Set<string>()
  for (const empty of [false, true]) for (const suspicion of [26, 80]) for (const silver of [0, 85]) {
    const s = fresh()
    s.emperor.suspicion = suspicion
    s.fiscal.taicang = silver
    if (empty) for (const a of Object.values(s.armies)) a.inTransitTo = 'jingji'
    for (const e of [...HISTORICAL_EVENTS, ...SIDE_MEMORIALS, ...PALACE_MEMORIALS]) {
      s.turn = e.minTurn ?? 1
      const m = e.build(s)
      if (m.choices.every(c => choiceBlockReason(s, m, c))) failures.add(e.id + ' / ' + [empty, suspicion, silver].join(','))
    }
  }
  expect([...failures]).toEqual([])
})


it('旧式模型变法指令仍须走实拨，不可套用史实奖励', () => {
  expect(sanitizePlayerDecreeActions('valid', [{ type: 'POLICY_TOGGLE', policy: 'commercial_tax', value: true }]))
    .toEqual([{ type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'medium' }])
})

it('兵变只波及本地久欠军饷的军团，撤防军不背替防军的损失', () => {
  const s = fresh()
  s.turn = 14
  s.chillingEffect = 60
  s.ministers.yang_he.loyalty = 20
  s.armies.qinjun.arrearsMonths = 10
  const departing = s.armies.qinjun.strength
  redeployArmy(s, 'qinjun', 'jingji')
  tickMinisterLifecycle(s, [])
  expect(s.ministers.yang_he.status).toBe('active')
  s.armies.jingying.region = 'central'
  s.armies.jingying.arrearsMonths = 10
  const replacement = s.armies.jingying.strength
  tickMinisterLifecycle(s, [])
  expect(s.ministers.yang_he.status).toBe('defected')
  expect(s.armies.qinjun.strength).toBe(departing)
  expect(s.armies.jingying.strength).toBe(replacement - 14)
})
