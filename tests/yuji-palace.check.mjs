import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newCourt, palaceCases, palaceAct, palaceEffects, palaceEnd, palaceActions, palaceExtra, palaceReport,
} from '../public/yuji/palace.mjs'

function begin(gate = 'retain', desk = 'stay') {
  const s = { turn: 1, ap: 4, court: newCourt(), trust: 55, money: { treasury: 36, inner: 60 } }
  decide(s, 'palaceGate', gate)
  decide(s, 'palaceDesk', desk)
  return s
}

function decide(s, id, pick) {
  const options = palaceCases(s).find(c => c.id === id)?.choices
  const action = options?.find(item => item.id === pick)
  assert.ok(action, id + ' option ' + pick)
  assert.ok(!action.disabled, action.disabled)
  const result = palaceAct(s, id, pick)
  assert.ok(result)
  assert.equal(s.court.rulings[id], pick)
  return result
}

function extra(s, id) {
  const action = palaceActions(s).find(a => a.id === id)
  assert.ok(action, id)
  assert.ok(!action.disabled, action.disabled)
  const before = s.ap
  assert.ok(palaceExtra(s, id))
  assert.equal(s.ap, before, 'only the host spends AP')
}

function advance(s) {
  const news = palaceEnd(s)
  assert.deepEqual(palaceEnd(s), [])
  assert.deepEqual(palaceActions(s), [])
  s.turn++
  return news.join('')
}

function winter(s, cui = 'keep', wei = 'hold') {
  advance(s)
  decide(s, 'palaceCui', cui)
  decide(s, 'palaceWei', wei)
  return s
}

test('阁务试算复现十二、二十二、十、六日，插办留下次季旧件', () => {
  const old = begin()
  const fresh = begin('retain', 'replace')
  const prepared = begin('retain', 'prepare')
  assert.equal(palaceEffects(old).days, 12)
  assert.equal(palaceEffects(fresh).days, 22)
  assert.equal(palaceEffects(prepared).days, 13)
  extra(fresh, 'palRush')
  extra(prepared, 'palRush')
  assert.equal(palaceEffects(fresh).days, 10)
  assert.equal(palaceEffects(prepared).days, 6)
  assert.equal(palaceEffects(fresh).chief, '施凤来')
  assert.deepEqual(fresh.money, old.money)
  assert.equal(fresh.court.cui, old.court.cui)
  assert.equal(fresh.court.factory, old.court.factory)
  assert.match(advance(fresh), /四工日/)
  assert.equal(fresh.court.handover, 1)
  assert.equal(fresh.court.rush, false)
  assert.ok(palaceEffects(fresh).days > palaceEffects({ ...fresh, court: { ...fresh.court, backlog: false } }).days)
})

test('同一班人，公权受授权、渠道、皇命制约，旧人不能代替厂印', () => {
  for (const gate of ['retain', 'parallel', 'transfer', 'seal']) {
    const s = begin(gate)
    assert.equal(s.court.secretary, '王体乾')
    let last = 0
    for (let seal = 0; seal <= 100; seal++) {
      s.court.seal = seal
      const { power } = palaceEffects(s)
      assert.ok(power >= last && power <= seal)
      last = power
    }
    assert.equal(last === 0, gate === 'seal')
    assert.match(advance(s), /换新符/)
    assert.equal(s.court.circle, ['seal', 'transfer'].includes(gate) ? 9 : 12)
  }
  const weak = begin('retain', 'replace')
  const strong = structuredClone(weak)
  weak.court.seal = 40
  extra(weak, 'palDeskHand')
  extra(strong, 'palDeskHand')
  assert.equal(weak.court.handover, 1)
  assert.equal(strong.court.handover, 2)
})

test('收印、留秉笔、交出原底、核军前副册彼此独立，重复下令不重复扣款', () => {
  const s = begin()
  extra(s, 'palRecall')
  assert.equal(s.court.wei, '只留秉笔')
  assert.equal(s.court.secretary, '王体乾')
  assert.notEqual(s.court.register, '原底')
  extra(s, 'palPetition')
  assert.equal(s.court.register, '原底')
  assert.equal(s.court.pledged, false)
  assert.equal(palaceEffects(s).check, false)
  s.money.treasury = 0
  assert.match(palaceExtra(s, 'palCheck'), /不足/)
  assert.equal(palaceEffects(s).check, false)
  s.money.treasury = 1
  extra(s, 'palCheck')
  const accepted = structuredClone(s)
  palaceExtra(s, 'palCheck')
  palaceAct(s, 'palaceGate', 'retain')
  palaceAct(s, 'palaceWei', 'employ')
  assert.deepEqual(s, accepted)
  assert.equal(s.money.treasury, 0)
  assert.ok(palaceEffects(s).check)
})

test('旧人散去要先访回，重开厂库无人不得凭空取册', () => {
  const s = begin('seal')
  extra(s, 'palReopen')
  assert.equal(s.court.register, '未获')
  assert.ok(!palaceActions(s).some(a => a.id === 'palPledge'))
  extra(s, 'palSeek')
  extra(s, 'palPledge')
  assert.equal(s.court.register, '原底')
  assert.equal(s.court.pledged, true)
  assert.equal(palaceEffects(s).check, false)
})

test('是否追逮、押送及崔的去留共同决定冬季后的证人', () => {
  const both = winter(begin(), 'remove', 'pursue')
  const guarded = structuredClone(both)
  const one = winter(begin(), 'recuse', 'pursue')
  const stayed = winter(begin(), 'remove', 'hold')
  extra(guarded, 'palGuard')
  assert.match(advance(guarded), /收押/)
  assert.equal(guarded.court.wei, '在押')
  assert.equal(guarded.court.cui, '在押')
  assert.match(advance(guarded), /收齐兵部旧稿/)
  assert.doesNotMatch(advance(guarded), /收齐兵部旧稿/)
  assert.match(advance(both), /阜城/)
  assert.equal(both.court.wei, '已故')
  assert.equal(both.court.cui, '已故')
  assert.match(palaceCases(both)[0].title, /魏死后/)
  assert.ok(!palaceActions(both).some(item => item.id === 'palRecall'))
  advance(one)
  assert.equal(one.court.wei, '已故')
  assert.equal(one.court.cui, '仅掌兵部')
  assert.ok(palaceEffects(one).check)
  advance(stayed)
  assert.equal(stayed.court.wei, '留京候讯')
  assert.equal(stayed.court.cui, '解任')
})

test('撤印与回避都办妥才截断先报，事后收印追不回消息', () => {
  const early = begin('seal')
  const late = structuredClone(early)
  extra(early, 'palPetition')
  assert.equal(early.court.register, '未获')
  winter(early, 'remove', 'pursue')
  winter(late, 'remove', 'pursue')
  extra(late, 'palPetition')
  assert.ok(!palaceActions(early).some(a => a.id === 'palGuard'))
  assert.ok(palaceActions(late).some(a => a.id === 'palGuard'))
  assert.match(advance(early), /未漏风声/)
  assert.equal(early.court.wei, '在押')
  assert.equal(early.court.cui, '在押')
  assert.match(advance(late), /阜城/)
  assert.equal(late.court.wei, '已故')
  assert.equal(late.court.cui, '已故')
})

test('守约低时具结须另找见证，受理时间随季结清，先交稿再阻申诉会失信', () => {
  const s = winter(begin('parallel', 'prepare'))
  advance(s)
  s.trust = 35
  const normal = structuredClone(s)
  normal.trust = 55
  decide(s, 'palaceRegister', 'protect')
  decide(normal, 'palaceRegister', 'protect')
  assert.ok(palaceEffects(s).days > palaceEffects(normal).days)
  advance(s)
  assert.equal(s.court.work, 0)
  decide(s, 'palaceGuarantee', 'direct')
  advance(s)
  const trust = s.trust
  decide(s, 'palaceReckon', 'sweep')
  assert.equal(s.trust, trust - 17)
})

test('承诺和副稿跨季保留，按署名停差会撤保，口供不能充独立副册', () => {
  const s = winter(begin('transfer'))
  advance(s)
  const breached = structuredClone(s)
  decide(breached, 'palaceRegister', 'seize')
  assert.equal(breached.trust, 43)
  assert.equal(breached.court.seal, 72)
  assert.equal(breached.court.pledged, false)
  decide(s, 'palaceRegister', 'protect')
  assert.equal(s.trust, 61)
  advance(s)
  decide(s, 'palaceGuarantee', 'bond')
  advance(s)
  assert.ok(palaceCases(s)[0].choices[0].disabled)
  extra(s, 'palCheck')
  assert.ok(!palaceCases(s)[0].choices[0].disabled)
  const swept = structuredClone(s)
  decide(s, 'palaceReckon', 'correct')
  assert.equal(s.court.joint, '撤保')
  assert.equal(s.trust, 61)
  decide(swept, 'palaceReckon', 'sweep')
  assert.equal(swept.trust, 49)
  assert.equal(swept.court.chief, '阁臣代署')
  assert.equal(palaceEffects(swept).support, 0)
  for (const choice of ['replace', 'prepare']) {
    const other = winter(begin('retain', choice))
    advance(other)
    decide(other, 'palaceRegister', 'seize')
    assert.equal(other.court.register === '原底', choice === 'prepare')
  }
})

test('五季主案穷举，无额外行动时各分支均能结案，读报不改变世界', () => {
  const initial = { turn: 1, trust: 55, court: newCourt(), money: { treasury: 36, inner: 60 } }
  let endings = 0
  function visit(s) {
    if (s.turn === 6) {
      endings++
      assert.ok(s.court.finding)
      assert.equal(Object.keys(s.court.rulings).length, 7)
      return
    }
    const before = JSON.stringify(s)
    const cases = palaceCases(s)
    const file = cases.find(c => !Object.hasOwn(s.court.rulings, c.id))
    const reports = palaceReport(s)
    const fx = palaceEffects(s)
    assert.ok(reports.every(r => r.text && r.title))
    assert.equal(JSON.stringify(s), before)
    assert.ok(Number.isFinite(fx.days) && fx.days > 0)
    assert.ok([0, 1, 2].includes(fx.support))
    assert.ok(fx.power >= 0 && fx.power <= s.court.seal)
    if (s.court.wei === '已故') assert.notEqual(s.court.factory, '魏忠贤')
    if (!file) {
      advance(s)
      return visit(s)
    }
    const choices = file.choices.filter(a => !a.disabled)
    assert.ok(choices.length > 0)
    for (const pick of choices) {
      const next = structuredClone(s)
      decide(next, file.id, pick.id)
      visit(next)
    }
  }
  visit(initial)
  assert.equal(endings, 2307)
})
