import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newMoney, ledgerCases, ledgerAct, ledgerActions, ledgerExtra, ledgerReport, ledgerEnd } from '../public/yuji/ledger.mjs'
import { start, play, replay, effects, business } from '../public/yuji/game.mjs'
import { judge } from '../public/yuji/audience.mjs'

function season(turn) {
  const s = { money: newMoney(), turn: 1, trust: 55 }
  while (s.turn < turn) {
    ledgerEnd(s)
    s.turn++
  }
  return s
}

function issue(s, fx, file, pick, day) {
  const choices = file ? ledgerCases(s, fx).find(c => c.id === file).choices : ledgerActions(s, fx)
  const choice = choices.find(c => c.id === pick)
  assert.ok(!choice.disabled, choice.disabled)
  const reply = file ? ledgerAct(s, file, pick, fx) : ledgerExtra(s, pick, fx)
  const queue = ledgerReport(s, fx).find(r => r.title.startsWith('押运')).text
  for (const text of [choice.desc, reply, queue]) assert.ok(text.includes('第' + day + '日'), text)
  return choice.desc
}

test('邻县购粮、海运及核旧册都从发旨时起计入本案拟票，按预告的日子交付', () => {
  for (const days of [6, 12, 17, 22]) {
    const s = season(3)
    const fx = { days, bi: days === 6 ? 1 : 0 }
    const ticket = 126 + days
    const auditDay = ticket + (fx.bi ? 10 : 14)
    ledgerExtra(s, 'led-pay', { days, check: false })
    const desc = [
      issue(s, fx, '', 'led-market', ticket + 14),
      issue(s, fx, 'led-spring', 'sea', ticket + 20),
      issue(s, fx, '', 'led-audit', auditDay),
    ]
    for (const text of desc) assert.ok(text.includes('拟票' + days + '日'), text)
    ledgerEnd(s)
    const logDay = match => s.money.journal.find(row => match.test(row.text)).day
    assert.equal(logDay(/赈粮.*交讫/), ticket + 14)
    assert.equal(logDay(/军粮.*交讫/), ticket + 20)
    assert.equal(logDay(/复核使抵营/), auditDay)
  }
})

test('开仓和邻镇飞递走本地日程，修渠和驳回请饷须等拟票', () => {
  const s = season(3)
  const fx = { days: 17, lu: 1, xu: 2 }
  issue(s, fx, '', 'led-store', 129)
  issue(s, fx, 'led-spring', 'near', 143)
  issue(s, fx, 'led-seed', 'works', 169)
  ledgerEnd(s)
  assert.deepEqual(s.money.batches.map(b => b.arrive), [129, 143])
  assert.equal(s.money.journal.find(row => /水渠竣工/.test(row.text)).day, 169)
  s.turn++
  issue(s, fx, 'led-roll', 'reject', 241)
  ledgerEnd(s)
  assert.equal(s.money.journal.find(row => /请饷书退到营门/.test(row.text)).day, 241)
})

test('旧饷待勘时派出复核使，饷册不再催发同一道差事，核清当日销账', () => {
  const s = season(2)
  ledgerExtra(s, 'led-pay', { days: 12 })
  ledgerEnd(s)
  s.turn++
  const report = () => ledgerReport(s).find(r => r.title.startsWith('宁远饷册')).text
  assert.match(report(), /请遣人/)
  assert.equal(s.money.wagesPaid, 10.125)
  issue(s, { days: 12 }, '', 'led-audit', 152)
  assert.doesNotMatch(report(), /请遣人/)
  assert.equal(s.money.wagesPaid, 10.125)
  ledgerEnd(s)
  assert.equal(s.money.batches[0].claims.at(-1).day, 152)
  assert.equal(s.money.wagesPaid, 13.5)
})

test('官道预告区分首车、候车和实领，后来增派护运不改旧单', () => {
  const s = season(1)
  const fx = { days: 12 }
  ledgerAct(s, 'led-reward', 'full', fx)
  const desc = issue(s, fx, '', 'led-food', 52)
  assert.match(desc, /最快/)
  assert.match(desc, /候车/)
  ledgerEnd(s, { ...fx, guard: 1 })
  const first = s.money.batches.find(b => b.kind === 'food')
  assert.equal(first.depart, 17)
  assert.equal(first.arrive, 57)
  assert.equal(first.received, 0)
  const queue = ledgerReport(s, { ...fx, guard: 1 }).find(r => r.title.startsWith('押运')).text
  assert.match(queue, /军粮.*第57日到/)
})

test('先购粮后催办与先催办后购粮两种朱批，拟旨、用印、重放都保留各自的日期', async () => {
  const base = replay([['decide', 'palaceGate', 'retain'], ['decide', 'palaceDesk', 'replace']])
  assert.equal(effects(base).days, 22)
  assert.match(business(base, 'finance').find(o => o.id === 'led-market').desc, /第36日/)
  for (const [text, day] of [['向邻县买粮，加急军务', 36], ['加急军务，向邻县买粮', 24]]) {
    const draft = await judge(base, { text, members: [], history: [], tone: 'normal' })
    const next = play(base, draft.cmd)
    const action = draft.decisions.find(d => d.pick === 'led-market')
    assert.ok(action.reply.includes('第' + day + '日'))
    assert.deepEqual(next.decisions.slice(-2), draft.decisions)
    assert.equal(business(next, 'finance').find(o => o.id === 'led-market').desc, action.reply)
    assert.equal(effects(next).days, 10)
    const after = [['decide', 'gate', 'guard'], ['decide', 'led-reward', 'none'], ['end']].reduce(play, next)
    assert.equal(after.money.batches[0].arrive, day)
    assert.deepEqual(replay(after.log), after)
  }
  assert.deepEqual(base.money, start().money)
})
