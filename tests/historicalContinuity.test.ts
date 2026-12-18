import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { choiceBlockReason } from '../src/engine/cabinetDraft'
import { describe, expect, it } from 'vitest'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'

const fresh = () => createInitialGameState('standard')
const event = (id: string) => HISTORICAL_EVENTS.find(e => e.id === 'evt_' + id)!
const probe = event('wei_resign_probe')
const verdict = event('wei_downfall')

describe('魏案沿用前季处分', () => {
  it.each(['wei_strike_now', 'wei_lull'])('%s 后仍可追责，已交印则不重授', id => {
    const s = fresh()
    const choice = probe.build(s).choices.find(c => c.id === id)!
    const next = executeActions(s, choice.actions).state
    next.turn = 2
    expect(verdict.condition!(next)).toBe(true)
    const m = verdict.build(next)
    const dismissed = id === 'wei_strike_now'
    expect(m.content).toContain(dismissed ? '已交印' : '仍掌印')
    for (const c of m.choices) {
      expect(c.actions.some(a => a.type === 'APPOINT_MINISTER' && a.office === 'director_ceremonial')).toBe(!dismissed)
      const after = executeActions(next, c.actions).state
      expect(after.ministers.wei_zhongxian.status).toBe('executed')
      expect(after.offices.director_ceremonial).toBe('wang_chengen')
      expect(verdict.condition!(after)).toBe(false)
    }
  })

  it('另授掌印后不再请辞，未奉诏不起复旧人', () => {
    const s = executeActions({ ...fresh(), turn: 2 }, [
      { type: 'APPOINT_MINISTER', ministerId: 'cao_huachun', office: 'director_ceremonial' },
      { type: 'APPOINT_MINISTER', ministerId: 'wen_tiren', office: 'grand_secretary' },
    ]).state
    expect(probe.condition!(s)).toBe(false)
    expect(verdict.condition!(s)).toBe(true)
    for (const c of verdict.build(s).choices) {
      expect(executeActions(s, c.actions).state.offices).toMatchObject({
        director_ceremonial: 'cao_huachun', grand_secretary: 'wen_tiren',
      })
    }
  })

  it('已抄没魏宅不能再把同一份钱拨往太仓', () => {
    const s = executeActions(fresh(), [{ type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'confiscate' }]).state
    const m = verdict.build(s)
    expect(m.content).toContain('已系狱')
    expect(m.choices.some(c => c.id === 'wei_execute_taicang')).toBe(false)
    expect(m.choices.flatMap(c => c.actions)).not.toContainEqual(expect.objectContaining({ ministerId: 'wei_zhongxian', measure: 'confiscate' }))
  })

  it.each(['dead', 'executed', 'defected'] as const)('%s 后不再请辞或问罪', status => {
    const s = fresh()
    s.flags.wei_lulled = true
    s.ministers.wei_zhongxian.status = status
    expect(probe.condition!(s)).toBe(false)
    expect(verdict.condition!(s)).toBe(false)
  })
})

describe('军情接续', () => {
  it.each([
    ['songjin_battle', 'songjin_rush', 'hong_chengchou_defected'],
    ['sun_chuanting_tongguan', 'tongguan_force_battle', 'sun_chuanting_fell'],
    ['lu_xiangsheng_julu', 'lu_abandon', 'lu_xiangsheng_fell'],
    ['xiangyang_fall', 'xiangyang_blame_yang', 'yang_sichang_fell'],
  ])('%s 批红与廷议记录同一结局', (id, choice, flag) => {
    const s = fresh()
    s.rebelStrength = 60
    const m = event(id).build(s)
    const mark = { type: 'SET_FLAG', flag, value: true }
    expect(m.choices.find(c => c.id === choice)?.actions).toContainEqual(mark)
    if (m.audienceSeed) expect(m.audienceSeed.fallbackDecrees[1].actions).toContainEqual(mark)
  })

  it('襄阳守住时不报失城，不追责已故之人', () => {
    const s = fresh()
    s.rebelStrength = 5
    s.ministers.yang_sichang.status = 'dead'
    s.ministers.sun_chuanting.status = 'executed'
    const m = event('xiangyang_fall').build(s)
    expect(JSON.stringify(m)).not.toMatch(/杨嗣昌|孙传庭|襄阳失守|襄王遇害|袭破襄阳|亲王遇害/)
    expect(m.content).toContain('城防未溃')
  })

  it('议和密奏与真实署名一致，不冒用现任兵部尚书', () => {
    const s = fresh()
    const m = event('qing_proclaimed').build(s)
    expect(s.ministers[m.senderId].name).toBe(m.senderName)
    expect(m.senderTitle).not.toBe('兵部尚书')
  })
})

it('蓟镇提前增戍挡住敌军，或四城已复，均无须再发收复疏', () => {
  const s = fresh()
  const recover = event('sun_recover_four_cities')
  expect(recover.condition!(s)).toBe(true)
  s.flags.jisi_fortified = true
  expect(recover.condition!(s)).toBe(false)
  s.flags.jisi_fortified = false
  s.flags.four_cities_recovered = true
  expect(recover.condition!(s)).toBe(false)
})

it('刘懋裁驿疏由现任户部尚书转呈，无人代呈时署本人', () => {
  const s = fresh()
  const post = event('shaanxi_post_station')
  s.turn = post.minTurn
  const relay = post.build(s)
  expect(relay.senderId).toBe(s.offices.revenue)
  expect(relay.senderName).toBe('毕自严（代呈刘懋疏）')
  s.offices.revenue = null
  expect(post.build(s)).toMatchObject({ senderId: 'liu_mao', senderName: '刘懋' })
})

it('空饷空防仍可暂缓南迁或驳回福王，不得凭空完成守备或赈灾', () => {
  const s = fresh()
  s.fiscal.taicang = s.fiscal.neitang = 0
  for (const army of Object.values(s.armies)) army.inTransitTo = 'jingji'
  for (const e of [event('jiashen_south_move'), PALACE_MEMORIALS.find(p => p.id === 'palace_prince_fu_luoyang')!]) {
    s.turn = e.minTurn!
    const m = e.build(s)
    const c = m.choices.find(c => ['jiashen_defer_move', 'fu_wang_refuse'].includes(c.id))!
    expect(choiceBlockReason(s, m, c)).toBe('')
    const next = executeActions(s, c.actions).state
    expect(next.armies).toEqual(s.armies)
    expect(next.regions).toEqual(s.regions)
    expect(next.southernPrep).toBe(s.southernPrep)
    if (m.audienceSeed) {
      expect(m.audienceSeed.fallbackDecrees.find(d => d.label === c.label)?.actions).toEqual(c.actions)
      expect(next.emperor.prestige).toBeLessThan(s.emperor.prestige)
    } else expect(next.factions.nobles.satisfaction).toBeLessThan(s.factions.nobles.satisfaction)
  }
})
