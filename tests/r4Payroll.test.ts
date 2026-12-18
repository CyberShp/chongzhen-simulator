import { describe, expect, it } from 'vitest'
import { summarizeStateForPrompt } from '../src/ai/schemas'
import { executeActions } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { arrearsTotal, effectiveArrears, PAYROLL_RESERVE, quarterlyWages, unpaidWages } from '../src/engine/payroll'
import { activateReformBenefits } from '../src/engine/reforms'
import { buildFinanceBreakdown } from '../src/engine/telemetry'
import { buildGroundTruthSeed } from '../src/engine/truthFactory'
import { estimateQuarterlyFinance, resolveQuarter } from '../src/engine/turnResolver'
import type { GameState } from '../src/engine/types'
import { getMilitaryBlockReason } from '../src/engine/warfare'

function winterWithBalance(balanceAfterCurrentWages: number) {
  const state = createInitialGameState()
  state.turn = 2
  state.season = 'winter'
  state.fiscal.taicang = 0
  const f = estimateQuarterlyFinance(state)
  state.fiscal.taicang = f.expense - f.income + balanceAfterCurrentWages
  return state
}

function totalDebt(state: GameState) {
  return Object.values(state.armies).reduce((sum, army) => sum + arrearsTotal(army), 0)
}

describe('户部季饷与清欠', () => {
  it('全额支付常费和季饷后，四军各补一月，补多少、扣多少，季报与预算一致', () => {
    const state = createInitialGameState()
    state.fiscal.taicang = 400
    const original = structuredClone(state)
    const f = estimateQuarterlyFinance(state)
    expect(f.payroll.repaid).toBe(11 + 8 + 6 + 3)
    expect(f.expense).toBe(22 + 38 + 24 + 18 + 10 + f.payroll.repaid)
    expect(buildFinanceBreakdown(state).lines.some(l => l.label.includes('清旧饷') && l.value === '-28 万')).toBe(true)
    const next = resolveQuarter(state)
    expect(state).toEqual(original)
    expect(next.fiscal.taicang).toBe(400 + f.net)
    expect(next.fiscal.lastQuarterExpense).toBe(f.expense)
    expect(next.lastQuarterSummary).toMatchObject({ income: f.income, expense: f.expense, repaid: 28, shortfall: 0 })
    expect(totalDebt(state) - totalDebt(next)).toBe(f.payroll.repaid)
    for (const army of Object.values(state.armies)) {
      expect(unpaidWages(next.armies[army.id])).toEqual(unpaidWages(army).slice(1))
    }
  })

  it('不挪用仓底，余银只够一笔时优先补最久欠的军团', () => {
    const reserve = winterWithBalance(PAYROLL_RESERVE)
    const next = resolveQuarter(reserve)
    expect(next.fiscal.taicang).toBe(PAYROLL_RESERVE)
    expect(totalDebt(next)).toBe(totalDebt(reserve))
    const one = winterWithBalance(PAYROLL_RESERVE + 8)
    one.armies.qinjun.arrearsMonths = 6
    const result = resolveQuarter(one)
    expect(result.fiscal.taicang).toBe(PAYROLL_RESERVE)
    expect(result.armies.qinjun.arrearsMonths).toBe(5)
    expect(result.armies.guanning.arrearsMonths).toBe(3)
    expect(totalDebt(one) - totalDebt(result)).toBe(8)
  })

  it('一万两缺口只记到一支军队，后续自动补发只扣尾欠', () => {
    const state = winterWithBalance(-1)
    for (const army of Object.values(state.armies)) army.arrearsMonths = 0
    const f = estimateQuarterlyFinance(state)
    const next = resolveQuarter(state)
    expect(next.fiscal.taicang).toBe(0)
    expect(next.lastQuarterSummary).toMatchObject({ shortfall: 1, expense: f.expense - 1, repaid: 0 })
    expect(next.fiscal.lastQuarterExpense).toBe(f.paid)
    expect(totalDebt(next)).toBe(1)
    const debtors = Object.values(next.armies).filter(a => a.arrearsMonths)
    expect(debtors).toHaveLength(1)
    expect(unpaidWages(debtors[0])).toEqual([1])
    expect(next.lastQuarterSummary!.events.join()).toContain(debtors[0].shortName)
    next.fiscal.taicang = 200
    const paid = resolveQuarter(next)
    expect(paid.lastQuarterSummary!.repaid).toBe(1)
    expect(totalDebt(paid)).toBe(0)
  })

  it('季饷按月轮发，行军不免饷，欠饷明细不随读档、京营改制重算', () => {
    const state = winterWithBalance(-16)
    state.armies.qinjun.inTransitTo = 'jingji'
    state.armies.qinjun.transitTurnsLeft = 1
    const f = estimateQuarterlyFinance(state)
    expect(f.payroll.rows.find(r => r.id === 'qinjun')!.due).toBe(24)
    const result = resolveQuarter(state)
    expect(totalDebt(result) - totalDebt(state)).toBe(16)
    expect(f.payroll.rows.map(r => [r.id, r.newMonths, r.due - r.paid])).toEqual([
      ['guanning', 0, 0], ['qinjun', 1, 7], ['jingying', 1, 6], ['militia', 1, 3],
    ])
    const imported = migrateGameState(JSON.parse(JSON.stringify(result)))
    expect(totalDebt(imported)).toBe(totalDebt(result))
    const bills = unpaidWages(imported.armies.jingying)
    activateReformBenefits(imported, 'jingying_overhaul')
    expect(quarterlyWages(imported.armies.jingying)).toBe(11)
    expect(unpaidWages(imported.armies.jingying)).toEqual(bills)
  })

  it('旧档缺少明细时还原旧欠，紧急拨付不足一月只减实拨银数', () => {
    const old = createInitialGameState()
    delete old.armies.guanning.unpaidWages
    const state = migrateGameState(old)
    expect(unpaidWages(state.armies.guanning)).toEqual([11, 11, 11])
    state.fiscal.taicang = 1
    const report = executeActions(state, [{ type: 'FUND_ARMY', army: 'guanning', tier: 'small' }])
    expect(report.state.fiscal.taicang).toBe(0)
    expect(unpaidWages(report.state.armies.guanning)).toEqual([10, 11, 11])
    expect(report.effectSummaries.join()).toContain('清欠 1 万两')
    expect(report.state.armies.guanning.arrearsMonths).toBe(3)
  })

  it('各季不同库存下，拨付、军饷缺口和太仓余额逐笔守恒', () => {
    const state = createInitialGameState()
    for (const turn of [1, 2, 3, 4]) {
      state.turn = turn
      for (const balance of [0, 1, 11, 30, 69, 84, 105, 131, 500]) {
        state.fiscal.taicang = balance
        const f = estimateQuarterlyFinance(state)
        const next = resolveQuarter(state)
        const q = next.lastQuarterSummary!
        expect(next.fiscal.taicang).toBe(balance + f.income - f.paid + q.incidentNet!)
        expect(q.expense + q.shortfall!).toBe(f.expense)
        for (const row of f.payroll.rows) {
          expect(arrearsTotal(next.armies[row.id]) - arrearsTotal(state.armies[row.id])).toBe(row.due - row.paid - row.repaid)
        }
      }
    }
  })

  it('超十八个月的欠账不随新一季或迁档抹掉，战力惩罚仍封顶', () => {
    const state = createInitialGameState()
    state.turn = 2
    state.fiscal.taicang = 0
    state.armies.qinjun.arrearsMonths = 19
    delete state.armies.qinjun.unpaidWages
    const next = resolveQuarter(migrateGameState(state))
    const army = next.armies.qinjun
    expect(army.arrearsMonths).toBeGreaterThan(19)
    expect(unpaidWages(army).length).toBe(army.arrearsMonths)
    expect(arrearsTotal(army)).toBeGreaterThan(19 * 8)
    expect(migrateGameState(next).armies.qinjun).toEqual(army)
    expect(effectiveArrears([army])).toBe(18)
    expect(effectiveArrears([army, { ...army, arrearsMonths: 0 }])).toBe(9)
    expect(effectiveArrears([{ ...army, strength: 0 }])).toBe(0)
  })

  it('入寇劫饷列作额外损失，太仓无银不凭空扣十八万', () => {
    const state = createInitialGameState()
    state.qingPressure = 82
    state.armies.guanning.strength = 0
    state.fiscal.taicang = 100
    const next = resolveQuarter(state)
    expect(next.lastQuarterSummary!.incidentNet).toBe(-18)
    expect(next.lastQuarterSummary!.events.join()).toContain('失银 18 万两')
    state.fiscal.taicang = 0
    for (const r of Object.values(state.regions)) r.taxBase = 0
    const poor = resolveQuarter(state)
    expect(poor.lastQuarterSummary!.incidentNet).toBe(0)
    expect(poor.lastQuarterSummary!.events.join()).not.toContain('失银')
  })
})

describe('军团溃散与哗变', () => {
  it('空编军团保留旧欠，连续三季均不领新饷、不哗变、不自动恢复战力', () => {
    let state = createInitialGameState()
    state.fiscal.taicang = 500
    state.fiscal.westernFirearmsActive = true
    const army = state.armies.guanning
    Object.assign(army, { strength: 0, arrearsMonths: 18, loyalty: 5, supplyStatus: 'cut' })
    expect(quarterlyWages(army)).toBe(0)
    expect(getMilitaryBlockReason(state, { type: 'REDEPLOY_ARMY', army: army.id, destination: 'jingji' })).toContain('重整')
    for (let i = 0; i < 3; i++) {
      state = resolveQuarter(state)
      expect(state.armies.guanning).toMatchObject({ strength: 0, arrearsMonths: 18, loyalty: 5 })
      expect(state.lastQuarterSummary!.events.join()).not.toMatch(/关宁铁骑.*(哗变|断粮)|关宁军补/)
      expect(state.gazette.map(g => g.text).join()).not.toContain('18月寒')
    }
    const rebuilt = executeActions(state, [{ type: 'DRILL_ARMY', army: 'guanning', tier: 'small' }]).state
    expect(quarterlyWages(rebuilt.armies.guanning)).toBe(38)
    expect(arrearsTotal(rebuilt.armies.guanning)).toBe(arrearsTotal(army))
    expect(getMilitaryBlockReason(rebuilt, { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'jingji' })).toBeNull()
  })

  it('本季耗尽战力的军团不会再产生一批倒戈士卒', () => {
    const state = createInitialGameState()
    Object.assign(state.armies.qinjun, { strength: 3, arrearsMonths: 15, loyalty: 10 })
    const next = resolveQuarter(state)
    expect(next.armies.qinjun.strength).toBe(0)
    expect(next.lastQuarterSummary!.events.join()).toContain('余部溃散')
    expect(next.lastQuarterSummary!.events.join()).not.toContain('倒戈')
  })

  it('同一粮饷危机只倒戈一次，旧饷仍欠，补足稳定之后再欠可再变', () => {
    const state = createInitialGameState()
    state.fiscal.taicang = 900
    Object.assign(state.armies.qinjun, { strength: 95, arrearsMonths: 13, loyalty: 20 })
    const first = resolveQuarter(state)
    expect(first.lastQuarterSummary!.events.join()).toContain('哗变')
    expect(first.armies.qinjun.arrearsMonths).toBe(12)
    const second = resolveQuarter(first)
    expect(second.lastQuarterSummary!.events.join()).not.toContain('哗变')
    expect(second.armies.qinjun.arrearsMonths).toBe(11)
    const paid = executeActions(second, [{ type: 'FUND_ARMY', army: 'qinjun', tier: 'large' }]).state
    const stable = resolveQuarter(paid)
    expect(stable.armies.qinjun.mutinyActive).toBe(false)
    stable.armies.qinjun.arrearsMonths = 11
    expect(resolveQuarter(stable).lastQuarterSummary!.events.join()).toContain('哗变')
  })

  it('全军空编时，户部不会收到无兵军团的请饷或断粮急报', () => {
    const state = createInitialGameState()
    for (const army of Object.values(state.armies)) Object.assign(army, { strength: 0, arrearsMonths: 13, supplyStatus: 'cut' })
    for (let i = 0; i < 100; i++) expect(buildGroundTruthSeed(state, i).category).not.toBe('military')
  })

  it('给廷议和朱批的军情如实标注在途、空编和旧欠金额', () => {
    const state = createInitialGameState()
    Object.assign(state.armies.qinjun, { strength: 0, supplyStatus: 'cut' })
    Object.assign(state.armies.guanning, { inTransitTo: 'jingji', transitTurnsLeft: 1 })
    const prompt = summarizeStateForPrompt(state)
    expect(prompt).toContain('关宁铁骑[辽东→京畿在途(余1季,两地均不驻防)')
    expect(prompt).toContain('秦军[战力0,待整编,停发季饷,不可调防或哗变,欠饷2月共16万两]')
  })
})
