import test from 'node:test'
import assert from 'node:assert/strict'
import { newTalent, talentList, talentAct, talentEnd, talentEffects } from '../public/yuji/talent.mjs'

function state(turn = 1) {
  return {
    turn, ap: 5, trust: 60, money: { treasury: 36 }, court: { seal: 60 },
    front: { commander: 'wang' }, talent: newTalent(),
  }
}

function card(s, id) {
  return talentList(s).find(x => x.id === id)
}

function act(s, id, action) {
  const choice = card(s, id).actions.find(x => x.id === action)
  assert.ok(choice, id + ' ' + action)
  assert.ok(!choice.disabled, choice.disabled)
  const before = s.ap
  const report = talentAct(s, id, action)
  assert.equal(s.ap, before, 'the host charges the action')
  return report
}

function advance(s) {
  const notes = talentEnd(s)
  assert.deepEqual(talentEnd(s), [], 'no repeated receipts at the same boundary')
  s.turn += 1
  return notes.join('\n')
}

test('A name or a history entry alone gives no current command', () => {
  const s = state()
  const initial = structuredClone(s)
  assert.deepEqual(talentEffects(s), { lu: 0, cao: 0, yuan: false, sun: 0, bi: 0, xu: 0 })
  const cards = talentList(s)
  assert.equal(new Set(cards.map(x => x.id)).size, 6)
  for (const item of cards) {
    assert.match(item.source, /^https:\/\/zh\.wikisource\.org\/zh-hans\/明史\/卷\d+$/)
    assert.ok(item.sourceName && item.history && item.role && item.detail && item.stage)
  }
  assert.match(card(s, 'cao').history, /曹文诏.*官衔未详/)
  assert.doesNotMatch(card(s, 'cao').role, /游击|总兵/)
  assert.doesNotMatch(card(s, 'lu').role, /天雄军|督师/)
  talentAct(s, 'wrong', 'seek')
  talentAct(s, 'lu', 'promote')
  assert.deepEqual(s, initial)
  assert.deepEqual(JSON.parse(JSON.stringify(s.talent)), newTalent())
})

test('Lu and Cao can be found in autumn, trialled locally in winter and retained with proof in spring', () => {
  const s = state()
  for (const id of ['lu', 'cao']) {
    act(s, id, 'seek')
    assert.equal(card(s, id).actions.length, 0)
    assert.equal(talentEffects(s)[id], 0)
  }
  const replies = advance(s)
  assert.match(replies, /卢象升.*丁册/)
  assert.match(replies, /曹变蛟.*马匹/)
  for (const id of ['lu', 'cao']) {
    assert.equal(talentEffects(s)[id], 0)
    act(s, id, 'trial')
    assert.equal(talentEffects(s)[id], 1)
    assert.equal(card(s, id).actions.length, 0)
  }
  assert.equal(s.money.treasury, 35)
  const receipts = advance(s)
  assert.match(receipts, /乡递簿/)
  assert.match(receipts, /护运路单/)
  const restored = JSON.parse(JSON.stringify(s))
  for (const id of ['lu', 'cao']) {
    assert.equal(talentEffects(restored)[id], 1)
    act(restored, id, 'promote')
    assert.equal(talentEffects(restored)[id], 2)
    assert.equal(talentEffects(s)[id], 1)
  }
  assert.equal(restored.money.treasury, 34)
  assert.equal(restored.court.seal, 60)
  assert.equal(advance(restored), '')
})

test('Extraordinary appointments have an immediate effect, lose support and cannot be bought twice', () => {
  const s = state()
  for (const id of ['lu', 'cao']) act(s, id, 'seek')
  advance(s)
  for (const id of ['lu', 'cao']) {
    assert.match(act(s, id, 'warrant'), /抗疏/)
    assert.equal(talentEffects(s)[id], 2)
    const copy = structuredClone(s)
    talentAct(s, id, 'warrant')
    assert.deepEqual(s, copy)
  }
  assert.equal(s.trust, 57)
  assert.equal(s.court.seal, 49)
  assert.equal(s.money.treasury, 32)
  assert.match(advance(s), /护运路单/)
  assert.equal(talentEffects(s).cao, 2)
})

test('A weak seal, public resistance and a short treasury have separate remedies', () => {
  const s = state()
  s.court.seal = 39
  s.trust = 39
  s.money.treasury = 0
  act(s, 'lu', 'seek')
  act(s, 'cao', 'seek')
  advance(s)
  const before = structuredClone(s)
  assert.match(card(s, 'cao').actions.find(a => a.id === 'trial').disabled, /太仓不足/)
  assert.match(talentAct(s, 'cao', 'trial'), /太仓不足/)
  assert.match(talentAct(s, 'lu', 'warrant'), /皇命不足/)
  assert.deepEqual(s, before)
  act(s, 'lu', 'trial')
  s.money.treasury = 2
  act(s, 'cao', 'trial')
  advance(s)
  assert.match(talentAct(s, 'lu', 'promote'), /乡里/)
  assert.match(talentAct(s, 'cao', 'promote'), /衙门/)
  act(s, 'lu', 'mediate')
  assert.equal(talentEffects(s).lu, 1)
  act(s, 'lu', 'promote')
  s.court.seal = 40
  act(s, 'cao', 'promote')
  assert.equal(s.trust, 39)
  assert.equal(s.money.treasury, 0)
})

test('Answering Yuan, travelling to court and receiving a military command are independent', () => {
  for (const [start, mode, arrival, cost] of [[1, 'invite', 4, 0], [2, 'invite', 4, 0],
    [1, 'express', 3, 1], [3, 'express', 4, 1], [1, 'seek', 3, 0], [2, 'seek', 4, 0]]) {
    const s = state(start)
    act(s, 'yuan', mode)
    if (mode === 'seek') {
      assert.match(advance(s), /书策先到/)
      assert.equal(talentEffects(s).yuan, false)
      act(s, 'yuan', 'invite')
    }
    while (s.turn < arrival) {
      assert.equal(talentEffects(s).yuan, false)
      advance(s)
    }
    assert.equal(talentEffects(s).yuan, true)
    assert.equal(s.front.commander, 'wang')
    assert.equal(s.money.treasury, 36 - cost)
    assert.match(card(s, 'yuan').detail, /无调兵权/)
    s.front.commander = 'yuan'
    assert.equal(card(s, 'yuan').stage, '已受命')
    assert.deepEqual(card(s, 'yuan').actions, [])
    assert.equal(talentEffects(s).yuan, true)
  }
})

test('A summons that would miss the summer council cannot use couriers or money', () => {
  const s = state(3)
  assert.deepEqual(card(s, 'yuan').actions.filter(a => !a.disabled).map(a => a.id), ['express'])
  advance(s)
  assert.ok(card(s, 'yuan').actions.every(a => a.disabled.includes('会推')))
  const before = structuredClone(s)
  assert.match(talentAct(s, 'yuan', 'express'), /会推/)
  assert.deepEqual(s, before)
})

test('The longer Shanghai route and a five-season horizon affect planning', () => {
  const s = state()
  for (const id of ['sun', 'bi', 'xu']) act(s, id, 'seek')
  advance(s)
  assert.equal(card(s, 'xu').actions.length, 0)
  for (const id of ['sun', 'bi']) act(s, id, 'trial')
  const notes = advance(s)
  assert.match(notes, /堡图/)
  assert.match(notes, /两联样册/)
  act(s, 'xu', 'trial')
  assert.match(advance(s), /种耗.*药量/)
  for (const id of ['sun', 'bi', 'xu']) {
    act(s, id, 'promote')
    assert.equal(talentEffects(s)[id], 2)
  }
  const late = state(4)
  assert.ok(card(late, 'xu').actions.every(a => a.disabled))
  act(late, 'lu', 'seek')
  advance(late)
  act(late, 'lu', 'trial')
  assert.equal(talentEffects(late).lu, 1)
  assert.ok(card(late, 'yuan').actions.every(a => a.disabled))
  assert.doesNotMatch(JSON.stringify(talentList(late)), /undefined/)
})
