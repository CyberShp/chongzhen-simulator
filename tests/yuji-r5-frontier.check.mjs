import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../public/yuji/examples.mjs'
import { business, figures, pending, play, replay, reports, verdict } from '../public/yuji/game.mjs'
import { talentList } from '../public/yuji/talent.mjs'
import { debate, roster } from '../public/yuji/council.mjs'
import { interpret } from '../public/yuji/rescript.mjs'

const logs = examples().map(sample => sample.log)
const card = (s, id) => talentList(s).find(person => person.id === id)
const ask = (s, target, text) => debate(s, { target, text })[0].text
const defense = s => reports(s, 'defense')[0]
const decide = (s, ...choices) => choices.reduce((state, pick) =>
  play(state, pick === 'end' ? ['end'] : ['decide', pending(state).id, pick]), s)
const readBack = s => replay(JSON.parse(JSON.stringify(s.log)))

test('袁崇焕抵京、夏季授命、交印后签发军令分三步，读档和改批不越过交印', () => {
  const log = logs[5]
  const before = replay(log.slice(0, log.findIndex(cmd => cmd[1] === 'command')))
  const appointed = decide(before, 'yuan')
  const autumn = replay(log.slice(0, log.findIndex(cmd => cmd[1] === 'accord')))
  const question = '袁崇焕，今日关宁听谁节制？'
  const role = s => roster(s).find(p => p.id === 'yuan').role
  assert.match(role(before), /抵京/)
  for (const who of ['yuan', 'war']) assert.match(ask(before, who, question), /王之臣/)
  assert.equal(appointed.front.commandDay, 217)
  assert.equal(appointed.front.handoverDay, 222)
  assert.match(appointed.decisions.at(-1).reply, /第217日.*6 日.*第222日.*王之臣/)
  for (const s of [appointed, readBack(appointed)]) {
    assert.equal(figures(s).commander, '王之臣')
    assert.match(role(s), /尚未接印/)
    assert.match(defense(s).title, /王之臣/)
    for (const text of [card(s, 'yuan').detail, defense(s).text, ask(s, 'yuan', question), ask(s, 'war', question)]) {
      assert.match(text, /6 日.*王之臣/)
      assert.doesNotMatch(text, /军令既交臣|关宁听袁崇焕/)
    }
  }
  assert.match(autumn.records[3].border.join(''), /王之臣照旧令.*第222日袁崇焕接印/)
  assert.match(role(autumn), /已接印/)
  assert.equal(figures(autumn).commander, '袁崇焕')
  assert.match(ask(autumn, 'yuan', question), /第222日接印/)
  assert.match(ask(autumn, 'war', question), /关宁听袁崇焕/)
  const keep = decide(before, 'wang')
  assert.match(ask(keep, 'war', question), /关宁听王之臣/)
  assert.doesNotMatch(defense(keep).text, /交印/)
})

test('会推区分收到方略、抵京和授差，不催已回信的人再答一次', () => {
  const base = logs[4].slice(0, logs[4].findIndex(cmd => cmd[1] === 'palaceRegister'))
  const spring = replay([['extra', 'yuan', 'seek'], ...base, ['extra', 'sun', 'seek']])
  const summer = decide(spring, 'protect', 'repair', 'works', 'both', 'end', 'bond')
  const meeting = pending(summer)
  assert.match(meeting.body, /书面方略已到.*人未抵京.*孙承宗已回信/)
  assert.match(meeting.choices.find(c => c.id === 'yuan').disabled, /赶不上/)
  assert.match(meeting.choices.find(c => c.id === 'sun').disabled, /授差/)
  const updated = pending(play(summer, ['extra', 'sun', 'trial']))
  assert.match(updated.body, /孙承宗已在核册/)
  assert.equal(updated.choices.find(c => c.id === 'sun').disabled, '')
})

test('孙承宗试差、受命、接印、临机调兵各有凭据，另付一万只扩大核册范围', () => {
  const base = logs[4].slice(0, logs[4].findIndex(cmd => cmd[1] === 'palaceRegister'))
  const spring = replay([...base, ['extra', 'sun', 'seek']])
  const trial = play(decide(spring, 'protect', 'repair', 'works', 'both', 'end'), ['extra', 'sun', 'trial'])
  const waiting = decide(trial, 'bond', 'sun')
  const autumn = decide(waiting, 'land', 'pay', 'end')
  const open = decide(autumn, 'shelve', 'open')
  // 候印期间可先联核营饷，不能据此提前发军令，也不能追改先前的票。
  for (const s of [trial, waiting, decide(trial, 'bond', 'wang')]) {
    const newTicket = business(s, 'finance').find(a => a.id === 'led-pay')
    assert.equal(newTicket.desc.includes('附独立验册'), s === waiting)
    assert.equal(ask(s, 'censor', '军饷对册').includes('附独立验册'), s === waiting)
    assert.equal(play(s, ['extra', 'finance', 'led-pay']).money.orders.at(-1).check, s === waiting)
  }
  assert.deepEqual(autumn.money.orders.filter(o => o.kind === 'wage').map(o => o.check), [false, true])
  const query = '孙承宗今天能否出堡接援？'
  for (const [s, expected] of [
    [trial, /未奉命守辽.*不能自行出堡接援/],
    [readBack(waiting), /11 日.*王之臣.*不能自行出堡接援/],
    [autumn, /第227日.*出堡接援仍须请旨/],
    [open, /可临机调兵.*出堡接援无须另请/],
  ]) {
    for (const text of [card(s, 'sun').detail, defense(s).text, ask(s, 'personnel', query), ask(s, 'war', query)]) {
      assert.match(text, expected)
      assert.doesNotMatch(text, /未转任仍按试差办/)
    }
  }
  assert.match(autumn.records[3].border.join(''), /第227日孙承宗接印.*打了折扣/)
  assert.match(card(autumn, 'sun').stage, /已接印/)
  const extension = card(open, 'sun').actions.find(a => a.id === 'promote')
  assert.match(extension.desc, /太仓1万两.*一堡扩至各堡.*统兵权照旧/)
  for (const wording of ['孙承宗凭回执转任', '孙承宗' + extension.label]) {
    assert.deepEqual(interpret(open, wording).cmds, [['extra', 'sun', 'promote']])
  }
  const extended = play(open, ['extra', 'sun', 'promote'])
  assert.equal(extended.ap, open.ap - 1)
  assert.equal(extended.money.treasury, open.money.treasury - 1)
  assert.deepEqual(extended.front, open.front)
  assert.throws(() => play(extended, ['extra', 'sun', 'promote']))
  const hold = decide(play(autumn, ['extra', 'sun', 'promote']), 'shelve', 'hold')
  assert.match(ask(hold, 'war', query), /出堡接援仍须请旨/)
  for (const s of [open, extended]) {
    const end = decide(s, 'talk', 'defer', 'wait', 'end')
    const lines = verdict(end).lines.join('')
    assert.match(lines, /孙承宗领事.*获临机之权.*出堡接援无须另请/)
    assert.doesNotMatch(lines, /未转任仍按试差办|出堡接援另须军令/)
    assert.match(lines, s === open ? /核一堡守费/ : /联核各堡守备/)
    assert.deepEqual(end, readBack(end))
  }
})

test('无哨、仅曹、仅烽堠、两者同用，春奏分清上季与今日，秋防按同一警戒数结算', () => {
  for (const [route, posts, winter, today, lost] of [
    [0, 0, 0, 0, 1200], [2, 0, 1, 2, 340], [0, 1, 0, 1, 340], [2, 1, 1, 3, 80],
  ]) {
    const log = logs[route].slice()
    const index = log.findIndex(cmd => cmd[1] === 'spring')
    if (posts) log.splice(index, 0, ['extra', 'defense', 'post'])
    const s = replay(log.slice(0, index + posts))
    assert.match(pending(s).body, new RegExp('上季有 ' + winter + ' 路哨报'))
    for (const text of [pending(s).body, defense(s).text, ask(s, 'war', '秋防如何？')]) {
      assert.ok(text.includes('常设烽堠 ' + posts + ' 路'))
      assert.ok(text.includes('今日合计 ' + today + ' 路'))
      assert.equal(text.includes('缺远哨'), today === 0)
      assert.equal(text.includes('曹变蛟另领 2 路斥候'), route === 2)
    }
    const end = replay(log)
    assert.deepEqual(end.front.watches.map(w => w.warning), [0, winter, today, today, today])
    assert.equal(end.front.attack.includes('哨骑先行示警'), today >= 2)
    assert.equal(end.front.lost, lost)
    if (route === 2) {
      const cao = card(s, 'cao')
      for (const text of [cao.role + cao.detail, verdict(end).lines.join('')]) {
        assert.equal(text.split('轮派前哨，全程护运').length - 1, 1)
      }
    }
  }
})
