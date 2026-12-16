import { describe, expect, it } from 'vitest'
import { executeActions } from '../src/engine/actions'
import { formatImperialDate, turnToDate } from '../src/engine/dateUtils'
import { evaluateEndings } from '../src/engine/endings'
import { createInitialGameState } from '../src/engine/initialState'
import { resolveQuarter } from '../src/engine/turnResolver'

describe('Chongzhen Simulator Core Engine', () => {
  it('maps imperial calendar turns accurately from 1627 Autumn to 1644 Spring', () => {
    expect(formatImperialDate(1)).toBe('天启七年 · 仲秋')
    expect(formatImperialDate(2)).toBe('天启七年 · 寒冬')
    expect(formatImperialDate(3)).toBe('崇祯元年 · 仲春')
    expect(turnToDate(67)).toEqual({ year: 1644, season: 'spring' })
    expect(formatImperialDate(67)).toBe('崇祯十七年 · 仲春')
  })

  it('initializes with Turn 1 Wei Zhongxian probe historical memorial', () => {
    const state = createInitialGameState('standard')
    expect(state.turn).toBe(1)
    expect(state.memorials.length).toBeGreaterThanOrEqual(2)
    expect(state.memorials[0].isHistorical).toBe(true)
    expect(state.memorials[0].senderId).toBe('wei_zhongxian')
  })

  it('enforces strict anti-cheat clamping and prevents negative silver creation', () => {
    const state = createInitialGameState('standard')
    state.fiscal.taicang = 10

    const report = executeActions(state, [
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'large' },
      { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 999 },
      { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -500 },
    ])

    expect(report.state.fiscal.taicang).toBe(0)
    expect(report.warnings.length).toBeGreaterThan(0)
    // Prestige delta clamped to +10 (minus 3 warning penalty from insufficient silver)
    expect(report.state.emperor.prestige).toBeLessThanOrEqual(state.emperor.prestige + 10)
    // Suspicion delta clamped to -10
    expect(report.state.emperor.suspicion).toBe(state.emperor.suspicion - 10)
  })

  it('tracks chillingEffect and frees office when executing a minister', () => {
    const state = createInitialGameState('standard')
    const initialChill = state.chillingEffect

    const report = executeActions(state, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
    ])

    expect(report.state.offices.director_ceremonial).toBeNull()
    expect(report.state.ministers.wei_zhongxian.status).toBe('executed')
    expect(report.state.executedMinisterNames).toContain('魏忠贤')
    expect(report.state.chillingEffect).toBe(initialChill + 22)
  })

  it('handles seasonal harvest inflow in Autumn and accumulates arrears in Winter deficit', () => {
    const autumnState = createInitialGameState('standard')
    const afterAutumn = resolveQuarter(autumnState)
    expect(afterAutumn.turn).toBe(2)
    expect(afterAutumn.season).toBe('winter')
    expect(afterAutumn.lastQuarterSummary).not.toBeNull()
    expect(afterAutumn.lastQuarterSummary!.income).toBeGreaterThan(80)

    // Now test Winter (low tax season) with empty taicang -> must trigger deficit & arrears increase
    afterAutumn.fiscal.taicang = 0
    const winterArrearsBefore = afterAutumn.armies.guanning.arrearsMonths
    const afterWinter = resolveQuarter(afterAutumn)
    expect(afterWinter.turn).toBe(3)
    expect(afterWinter.season).toBe('spring')
    expect(afterWinter.fiscal.taicang).toBe(0)
    expect(afterWinter.armies.guanning.arrearsMonths).toBeGreaterThan(winterArrearsBefore)
  })

  it('evaluates multiple distinct historical and secret endings accurately', () => {
    // 1. Canonical Jingshan Tree
    const s1 = createInitialGameState('standard')
    s1.regions.jingji.control = 5
    s1.emperor.prestige = 40
    expect(evaluateEndings(s1)?.id).toBe('jingshan_tree')

    // 2. Southern Ming relocation (requires Turn >= 28 & southern logistics)
    const s2 = createInitialGameState('standard')
    s2.turn = 36
    s2.grainCanalHealth = 60
    s2.regions.jingji.control = 8
    s2.southernPrep = 78
    s2.regions.nanjing.control = 75
    s2.regions.jiangnan.control = 65
    expect(evaluateEndings(s2)?.id).toBe('southern_ming')

    // 3. Western Modernization triumph at 1644
    const s3 = createInitialGameState('standard')
    s3.turn = 67
    s3.westernTech = 90
    s3.fiscal.maritimeTradeOpen = true
    s3.qingPressure = 30
    s3.rebelStrength = 20
    expect(evaluateEndings(s3)?.id).toBe('western_modernization')

    // 4. Hongwu Reborn secret ending
    const s4 = createInitialGameState('standard')
    s4.turn = 67
    s4.emperor.suspicion = 82
    s4.emperor.prestige = 78
    s4.executedMinisterNames = ['魏忠贤', '周延儒', '温体仁', '周奎']
    s4.chillingEffect = 75
    s4.qingPressure = 40
    s4.rebelStrength = 30
    expect(evaluateEndings(s4)?.id).toBe('hongwu_reborn')

    // 5. Chanyuan Peace (requires active secret peace & surviving Qing threat)
    const s5 = createInitialGameState('standard')
    s5.turn = 42
    s5.secretPeaceActive = true
    s5.qingPressure = 45
    s5.peaceProgress = 90
    s5.rebelStrength = 18
    s5.regions.jingji.control = 75
    expect(evaluateEndings(s5)?.id).toBe('chanyuan_peace')

    // 6. Dongning Maritime Escape
    const s6 = createInitialGameState('standard')
    s6.turn = 36
    s6.grainCanalHealth = 58
    s6.regions.jingji.control = 5
    s6.fiscal.maritimeTradeOpen = true
    s6.southernPrep = 72
    s6.westernTech = 50
    s6.flags.sea_escape_ready = true
    expect(evaluateEndings(s6)?.id).toBe('dongning_sea')
  })
})
