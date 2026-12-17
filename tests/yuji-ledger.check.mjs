import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newMoney, ledgerCases, ledgerAct, ledgerActions, ledgerExtra, ledgerReport, ledgerEnd } from '../public/yuji/ledger.mjs'

const usual = { days: 12, check: true, guard: 1, commander: 'wang' }
const blank = () => ({ money: newMoney(), turn: 1, trust: 55, ap: 3 })
const sum = (items, take) => items.reduce((n, x) => n + take(x), 0)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`)

function decide(s, id, pick, fx = usual) {
  const item = ledgerCases(s, fx).find(c => c.id === 'led-' + id)
  const choice = item.choices.find(x => x.id === pick)
  assert.ok(!choice.disabled, choice.disabled)
  return ledgerAct(s, item.id, pick, fx)
}

function extra(s, id, fx = usual) {
  const opt = ledgerActions(s, fx).find(x => x.id === 'led-' + id)
  assert.ok(!opt.disabled, opt.disabled)
  return ledgerExtra(s, opt.id, fx)
}

function advance(s, fx = usual) {
  const result = ledgerEnd(s, fx)
  assert.ok(result.length)
  assert.equal(s.money.day, 36 + 90 * (s.turn - 1))
  assert.deepEqual(ledgerEnd(s, fx), [])
  assert.equal(s.ap, 3)
  s.turn++
}

function audit(m) {
  for (const amount of [m.treasury, m.military, m.inner, m.store, m.village, m.campGrain, m.borrowed, m.neighbour]) {
    assert.ok(amount >= 0 && Number.isFinite(amount))
  }
  // 只对本模块内发生的支出做总账核验，三库间转拨抵销，待发款只计一次。
  const resources = 36 + 60 + 22 + 24 + m.taxIn + m.newTaxIn + m.credit
  const out = m.civilSpent + m.militarySpent + m.repaid + sum(m.orders, o => o.cost)
  const funds = m.treasury + m.military + m.inner + sum(Object.values(m.special), x => x)
  close(funds + out, resources)
  close(m.rewardIssued, sum(m.orders.filter(o => o.kind === 'reward'), o => o.amount))
  close(m.rewardPaid, sum(m.batches.filter(b => b.kind === 'reward'), b => b.received))
  close(m.wagesPaid, sum(m.batches.filter(b => b.kind === 'wage'), b => b.received))
  close(m.wagesPaid, sum(m.rolls, r => r.paid))
  close(m.wagesDue + m.wagesPaid, m.rolls.length * 4.5)
  close(m.campGrain + m.campEaten, 12.6 + sum(m.batches.filter(b => ['food', 'loan'].includes(b.kind)), b => b.received))
  close(m.neighbour + m.borrowed, 9)
  close(m.residents + m.displaced, 40000)
  const enRoute = sum(m.batches.filter(b => b.kind === 'relief'), b => b.amount - b.received)
  close(m.village + m.eaten + m.store + m.seed + m.sown + enRoute, 8 + 6 + 1.5 + m.harvest +
    sum(m.orders.filter(o => o.route === 'market'), o => o.amount))
  for (const o of m.orders) {
    if (['audit', 'works', 'reject'].includes(o.kind)) continue
    close(o.amount, o.left + sum(m.batches.filter(b => b.order === o.id), b => b.amount))
  }
  for (const b of m.batches) {
    assert.ok(b.received >= 0 && b.received <= b.amount)
    if (b.arrive > m.day) assert.equal(b.received, 0)
    for (const claim of b.claims) {
      assert.ok(claim.day >= b.checkAt)
      assert.equal(claim.report, claim.day + 8)
    }
  }
}

test('登极恩赏四种批法分库取银，不抵宁远旧欠，旧案不能再支', () => {
  for (const [pick, treasury, inner, issued] of [['full', 6, 60, 54], ['split', 18, 60, 42], ['inner', 18, 48, 54], ['none', 36, 60, 0]]) {
    const s = blank()
    decide(s, 'reward', pick)
    const m = s.money
    assert.deepEqual([m.treasury, m.inner, m.rewardIssued], [treasury, inner, issued])
    assert.deepEqual([m.rewardPaid, m.wagesPaid, m.arrears, m.military], [0, 0, 2, 22])
    const json = JSON.stringify(s)
    ledgerAct(s, 'led-reward', 'full', usual)
    ledgerReport(s, usual)
    ledgerActions(s, usual)
    assert.equal(JSON.stringify(s), json)
    advance(s)
    assert.equal(m.civilDelay, pick === 'full' ? 20 : 0)
    assert.equal(m.rewardPaid, 0)
    assert.equal(m.wagesDue, 13.5)
    audit(m)
  }
})

test('有钱付全赏仍需按旬排队。押运、过关、到营、核发与回单各有日子', () => {
  const s = blank()
  decide(s, 'reward', 'inner')
  advance(s, { days: 24, guard: 0 })
  const m = s.money
  assert.deepEqual(m.batches.map(b => [b.amount, b.depart, b.pass, b.arrive]), [[50, 12, 39, 48], [4, 17, 44, 53]])
  advance(s)
  assert.equal(m.rewardPaid, 54)
  assert.equal(m.wagesPaid, 0)
  assert.equal(m.arrears, 6)
  assert.equal(m.batches[0].claims[0].day, 54)
  assert.equal(m.batches[0].claims[0].report, 62)
  const delayed = blank()
  decide(delayed, 'reward', 'full', { ...usual, guard: 0 })
  advance(delayed)
  assert.equal(delayed.money.batches[0].amount, 40)
  assert.equal(delayed.money.batches[0].arrive, 52)
  audit(m)
})

test('未带对册的旧票不会因下季换人自动销账。另遣核使才放尾款，补发按月顺序', () => {
  const s = blank()
  const m = s.money
  const blind = { ...usual, check: false }
  decide(s, 'reward', 'split', blind)
  extra(s, 'pay', blind)
  advance(s)
  extra(s, 'balance', blind)
  advance(s, { ...usual, bi: 2 })
  assert.equal(m.rewardPaid, 0)
  assert.equal(m.rewardStatus, '失期')
  assert.equal(m.wagesPaid, 10.125)
  assert.deepEqual(m.rolls.slice(0, 3).map(r => r.paid), [4.5, 4.5, 1.125])
  extra(s, 'audit')
  advance(s)
  assert.equal(m.rewardPaid, 54)
  assert.equal(m.rewardStatus, '迟补')
  assert.equal(m.wagesPaid, 13.5)
  assert.equal(m.wagesDue, 27)
  audit(m)
})

test('库空时，重复或越额拨款不生成银票。周转借贷见到实收先扣本息', () => {
  const s = blank()
  s.money.treasury = s.money.military = s.money.inner = 0
  const saved = JSON.stringify(s)
  ledgerAct(s, 'led-reward', 'inner', usual)
  for (const id of ['pay', 'fund', 'transfer', 'food', 'market']) ledgerExtra(s, 'led-' + id, usual)
  assert.equal(JSON.stringify(s), saved)
  extra(s, 'credit')
  const m = s.money
  assert.equal(m.military, 14)
  ledgerExtra(s, 'led-credit', usual)
  assert.equal(m.military, 14)
  advance(s)
  close(m.repaid, 14.7)
  close(m.military, 14 + 47.52 - 14.7 - 22.5)
})

test('同是六万石，邻镇与京车的到日和断粮天数不同，邻镇必须运还', () => {
  const s = blank()
  advance(s)
  advance(s)
  const other = structuredClone(s)
  decide(s, 'spring', 'near')
  extra(other, 'food')
  advance(s)
  advance(other)
  assert.equal(s.money.batches[0].arrive - 126, 17)
  assert.equal(other.money.batches[0].arrive - 126, 48)
  assert.ok(s.money.campEaten > other.money.campEaten)
  assert.equal(s.money.borrowed, 6)
  assert.equal(s.money.neighbour, 3)
  advance(s)
  decide(s, 'payday', 'repay')
  assert.equal(s.money.borrowed, 6)
  advance(s)
  assert.equal(s.money.borrowed, 0)
  audit(s.money)
})

test('十日断粮的哗变需要欠饷和串联。交涉须到饷到粮，事后保留史迹', () => {
  const s = blank()
  for (let turn = 1; turn <= 4; turn++) advance(s)
  const m = s.money
  assert.ok(m.riot && m.riotEver && m.organizer)
  assert.match(m.riotCause, /第136日.*连续断粮10日/)
  m.negotiate = true
  const empty = structuredClone(s)
  advance(empty)
  assert.ok(empty.money.riot)
  decide(s, 'payday', 'both')
  assert.equal(m.riot, true)
  advance(s)
  assert.equal(m.riot, false)
  assert.ok(m.riotEver && m.riotCause)
  assert.match(m.journal.find(x => x.text.includes('交涉放人')).text, /实饷/)
  audit(m)
})

test('有粮仍可因驳回请饷而聚哗，粮足且没有驳回时仅留险情', () => {
  const s = blank()
  advance(s)
  extra(s, 'food')
  advance(s)
  decide(s, 'spring', 'both')
  advance(s)
  decide(s, 'road', 'land')
  const other = structuredClone(s)
  decide(other, 'roll', 'wait')
  decide(s, 'roll', 'reject')
  advance(s)
  advance(other)
  assert.equal(s.money.campEaten, 30.6)
  assert.ok(s.money.riot)
  assert.match(s.money.riotCause, /驳回/)
  assert.equal(other.money.riot, false)
})

test('种粮可吃，吃掉就没有这一茬。水渠只减旱损，不能追回离乡人口', () => {
  const base = blank()
  advance(base)
  decide(base, 'famine', 'store')
  advance(base)
  const result = {}
  for (const pick of ['works', 'sow', 'eat']) {
    const s = structuredClone(base)
    decide(s, 'seed', pick)
    advance(s)
    advance(s)
    const moved = s.money.displaced
    decide(s, 'autumn', 'levy')
    advance(s)
    assert.ok(s.money.displaced >= moved)
    result[pick] = s.money.harvest
    audit(s.money)
  }
  assert.ok(result.works > result.sow && result.sow > 0)
  assert.equal(result.eat, 0)
})

test('五季兼顾军民，夏末缺别镇银，秋解之后可清两账', () => {
  const s = blank()
  const m = s.money
  const choices = [
    [['inner'], ['pay', 'collect']],
    [['both', 'store'], ['market', 'collect']],
    [['works', 'both'], ['market', 'fund', 'collect']],
    [['land', 'pay'], ['market', 'fund', 'credit', 'store']],
    [['defer', 'both'], ['credit']],
  ]
  for (const [picks, extras] of choices) {
    for (const id of extras) extra(s, id)
    ledgerCases(s, usual).forEach((c, i) => decide(s, c.id.slice(4), picks[i]))
    advance(s)
    audit(m)
    if (m.season === 4) assert.ok(m.militaryDebt > 0)
  }
  assert.deepEqual([m.rewardPaid, m.wagesPaid, m.arrears, m.campGrain], [54, 67.5, 0, 9])
  assert.deepEqual([m.riotEver, m.displaced, m.civilDebt, m.militaryDebt], [false, 0, 0, 0])
  assert.equal(m.harvest, 18.4)
})

test('只记首季未发部分，此后四季同口径预算年，太仓收270、新饷收356.4', () => {
  const s = blank()
  for (let i = 0; i < 5; i++) advance(s)
  const m = s.money
  close(m.taxIn, 36 + 270)
  close(m.newTaxIn, 47.52 + 356.4)
  close(m.civilSpent + m.civilDebt, 22.5 + 270)
  close(m.militarySpent + m.militaryDebt, 22.5 + 270)
  assert.equal(m.day, 396)
  audit(m)
})

test('卢象升勘册提前开仓，曹变蛟护车缩短等待，均不凭空增加银粮', () => {
  const s = blank()
  advance(s)
  const other = structuredClone(s)
  for (const [state, officers] of [[s, 1], [other, 0]]) {
    const fx = { ...usual, guard: 0, lu: officers, cao: officers }
    decide(state, 'famine', 'store', fx)
    extra(state, 'food', fx)
    advance(state, fx)
    audit(state.money)
  }
  assert.deepEqual(s.money.batches.map(b => b.arrive), [39, 84])
  assert.deepEqual(other.money.batches.map(b => b.arrive), [43, 88])
  assert.equal(s.money.store, other.money.store)
  assert.equal(s.money.military, other.money.military)
})

test('六十四组可选分支逐季复算银、粮、人及月册，出入不重计', () => {
  let n = 16270824
  const next = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 0x100000000)
  const pick = arr => arr[Math.floor(next() * arr.length)]
  for (let j = 0; j < 64; j++) {
    const s = blank()
    while (s.turn < 6) {
      const fx = { days: Math.ceil(6 + 18 * next()), check: next() < 0.4, bi: pick([0, 0, 1, 2]),
        guard: pick([0, 1, 2]), lu: pick([0, 1]), xu: pick([0, 1]), support: pick([0, 1, 2]) }
      const spend = () => {
        const choices = ledgerActions(s, fx).filter(x => !x.disabled)
        if (choices.length) ledgerExtra(s, pick(choices).id, fx)
      }
      const ids = ledgerCases(s, fx).map(c => c.id)
      for (const id of ids) {
        if (next() < 0.5) spend()
        const choices = ledgerCases(s, fx).find(c => c.id === id).choices.filter(x => !x.disabled)
        ledgerAct(s, id, pick(choices).id, fx)
        if (next() < 0.6) spend()
      }
      assert.deepEqual(ledgerCases(s, fx).map(c => c.id), ids)
      advance(s, fx)
      audit(s.money)
      assert.deepEqual(JSON.parse(JSON.stringify(s.money)), s.money)
    }
  }
})
