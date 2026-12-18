import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../public/yuji/examples.mjs'
import { replay, play, pending, verdict } from '../public/yuji/game.mjs'
import { talentList } from '../public/yuji/talent.mjs'

const logs = examples().map(ex => ex.log)
const decide = (s, choice) => play(s, ['decide', pending(s).id, choice])

test('分拨恩赏，入冬交接分清未拨与在途，封卷仍记失期', () => {
  const s = replay(logs[0].map(cmd => cmd[1] === 'led-reward' ? ['decide', cmd[1], 'split'] : cmd))
  assert.match(s.records[0].bullets.join(''), /尚未拨12.*在途42.*实领0/)
  assert.match(verdict(s).lines.join(''), /失期.*尚未拨12.*在途0.*实领42/)
  assert.equal(s.money.rewardPaid, 42)
})

test('夏议召袁而留王，访贤与秋议均承接任命', () => {
  const log = logs[5]
  const summer = replay(log.slice(0, log.findIndex(c => c[1] === 'command')))
  const yuan = s => talentList(s).find(p => p.id === 'yuan')
  assert.equal(yuan(summer).stage, '已抵京')
  assert.equal(yuan(decide(summer, 'yuan')).stage, '已受命')
  const wang = decide(summer, 'wang')
  const autumn = log.slice(wang.log.length, log.findIndex(c => c[1] === 'accord')).reduce(play, wang)
  for (const state of [wang, autumn]) {
    assert.equal(yuan(state).stage, '抵京未任')
    assert.match(yuan(state).detail, /王之臣领辽事，袁无调兵权/)
  }
  assert.match(pending(autumn).voices[0].text, /三年/)
  assert.deepEqual(replay(autumn.log), autumn)
})

test('夏已遣使，秋议续谈、夺仓和无核册人手的委任各自说明前令去留', () => {
  const riot = replay(logs[4])
  const log = riot.log.slice(0, riot.log.findIndex(c => c[1] === 'answer'))
  log.splice(riot.records[2].index, 0, ['extra', 'defense', 'parley'])
  const s = replay(log)
  const file = pending(s)
  assert.match(file.body, /前旨已准交涉/)
  assert.doesNotMatch(file.question, /第一句/)
  for (const [pick, continues, words] of [['talk', true, /继续交涉/], ['coerce', true, /仍有效/], ['delegate', false, /中止/]]) {
    assert.match(file.choices.find(c => c.id === pick).desc, words)
    const after = decide(s, pick)
    assert.equal(after.money.negotiate, continues)
    assert.deepEqual(replay(after.log), after)
  }
})
