import { describe, expect, it } from 'vitest'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'
import type { GameState } from '../src/engine/types'

const event = (id: string) => HISTORICAL_EVENTS.find(e => e.id === 'evt_' + id)!
const platform = event('yuan_five_years')
const mao = event('mao_wenlong_execution')
const jisi = event('jisi_crisis')
const wuqiao = event('wuqiao_mutiny')
const fresh = () => createInitialGameState('standard')

function choose(s: GameState, e: typeof mao, id: string) {
  s.turn = e.minTurn
  expect(e.condition?.(s) ?? true).toBe(true)
  const choice = e.build(s).choices.find(c => c.id === id)!
  s.triggeredEventIds.push(e.id)
  return executeActions(s, choice.actions).state
}

describe('平台召对至己巳之变', () => {
  it.each(['yuan_oath', 'yuan_pragmatic'])('%s 的问责与廷议同源', id => {
    const s = choose(fresh(), platform, id)
    const oath = id === 'yuan_oath'
    expect(JSON.stringify(mao.build(s)).includes('五年')).toBe(oath)
    const m = jisi.build(choose(s, mao, 'mao_reprimand_strict'))
    expect(m.content).toContain('擅杀毛文龙')
    expect(m.content.includes('五年')).toBe(oath)
    expect(JSON.stringify(m.audienceSeed).includes('五年')).toBe(oath)
    for (const option of [m.choices[0], m.audienceSeed!.fallbackDecrees[0]]) {
      expect(option.actions.some(a => a.type === 'EMPEROR_TRAIT' && a.trait === 'prestige' && a.delta < 0)).toBe(oath)
    }
  })

  it.each(['mao_pay', 'mao_watch_passes'])('监军止斩后 %s', id => {
    const s = choose(choose(fresh(), platform, 'yuan_distrust'), mao, id)
    const m = jisi.build(s)
    expect(JSON.stringify(m)).not.toMatch(/五年|擅杀|毛文龙/)
    expect(m.title.includes('阻击战')).toBe(id === 'mao_watch_passes')
    expect(wuqiao.build(s).content).not.toContain('毛文龙旧部')
  })

  it('旧档兼容东江安抚与已触发的斩帅事件，新局分开记录增戍', () => {
    const s = fresh()
    expect(JSON.stringify(jisi.build(s))).not.toMatch(/五年|擅杀/)
    s.triggeredEventIds.push(mao.id)
    expect(jisi.build(s).content).toContain('擅杀毛文龙')
    s.flags.dongjiang_stabilized = true
    expect(jisi.build(s).title).toContain('阻击战')
    expect(jisi.build(choose(fresh(), mao, 'mao_ratify_and_stabilize')).title).not.toContain('阻击战')
    expect(jisi.build(choose(fresh(), mao, 'mao_audit_prepare_jisi')).title).toContain('阻击战')
  })

  it.each(['executed', 'dead', 'dismissed', 'imprisoned', 'defected', 'idle'] as const)('袁已 %s，兵部仍有可行军令', status => {
    const s = fresh()
    s.ministers.yuan_chonghuan.status = status
    expect(platform.condition!(s)).toBe(false)
    expect(mao.condition!(s)).toBe(false)
    for (const fortified of [false, true]) {
      s.flags.jisi_fortified = fortified
      const m = jisi.build(s)
      expect(JSON.stringify(m)).not.toMatch(/袁|yuan_/)
      expect(m.choices.length).toBeGreaterThanOrEqual(2)
      for (const c of m.choices) expect(executeActions(s, c.actions).warnings).toEqual([])
    }
  })

  it('调离蓟辽不能统兵，已故孙承宗不能接任或上奏', () => {
    const s = fresh()
    s.ministers.sun_chengzong.status = 'dead'
    expect(JSON.stringify(jisi.build(s))).not.toContain('孙承宗')
    expect(event('sun_recover_four_cities').condition!(s)).toBe(false)
    const moved = executeActions(s, [{ type: 'APPOINT_MINISTER', ministerId: 'yuan_chonghuan', office: 'war' }]).state
    expect(mao.condition!(moved)).toBe(false)
    expect(jisi.build(moved).choices.some(c => c.id === 'jisi_kill_yuan')).toBe(false)
  })
})

describe('辽东主力离防后的应急批法', () => {
  it.each(['jisi_crisis', 'sun_recover_four_cities', 'xuanda_raid'])('%s 在成折后调兵仍能批复', id => {
    const s = fresh()
    const e = event(id)
    s.turn = e.minTurn
    if (e === jisi) s.ministers.yuan_chonghuan.status = 'imprisoned'
    const m = e.build(s)
    const moved = executeActions(s, [{ type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'jingji' }]).state
    const emergency = m.choices.find(c => c.id.endsWith('_liaodong_empty'))!
    expect(emergency.actions.some(a => a.type === 'MILITARY_OPERATION' || a.type === 'REDEPLOY_ARMY')).toBe(false)
    const result = executeActions(moved, emergency.actions)
    expect(result.warnings).toEqual([])
    expect(result.effectSummaries.length).toBeGreaterThan(0)
    expect(result.state.flags.four_cities_recovered).toBeFalsy()
    expect(result.state.qingPressure).toBeGreaterThanOrEqual(s.qingPressure)
  })

  it('己巳廷议可以暂缓问责，且与批红同效', () => {
    const m = jisi.build(fresh())
    const relief = m.choices.find(c => c.id === 'jisi_liaodong_empty')!
    const decree = m.audienceSeed!.fallbackDecrees.find(d => d.label === relief.label)
    expect(decree?.actions).toEqual(relief.actions)
    expect(decree?.outcomeText).toBe(relief.responseText)
  })

  it('宣大急调唯一驻军，当季只有移防，没有战果', () => {
    const s = fresh()
    const moved = choose(s, event('xuanda_raid'), 'xuanda_redeploy_guanning')
    expect(moved.armies.guanning.inTransitTo).toBe('jingji')
    expect(moved.qingPressure).toBe(s.qingPressure)
    expect(moved.emperor.prestige).toBe(s.emperor.prestige)
  })
})
