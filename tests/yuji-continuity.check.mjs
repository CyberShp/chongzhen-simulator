import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../public/yuji/examples.mjs'
import { replay, play, pending, verdict, firstDivergence } from '../public/yuji/game.mjs'
import { talentList } from '../public/yuji/talent.mjs'

const logs = examples().map(ex => ex.log)
const decide = (s, choice) => play(s, ['decide', pending(s).id, choice])
const writ = cmds => ['write', { text: '照此办理', cmds, ai: false, lines: [] }]

test('两局按实际政令对照，合旨、分笔和廷议措辞都不算分岔，后续案仍能定位', () => {
  const log = logs[3]
  const combined = writ(log.slice(0, 2))
  const whole = replay([combined, ...log.slice(2)])
  const separate = replay(log)
  assert.equal(firstDivergence(whole, replay(JSON.parse(JSON.stringify(whole.log)))), null)
  combined[1].text = '先访卢象升、曹变蛟'
  combined[1].ai = true
  combined[1].lines.push({ name: '黄立极', stance: '领旨', kind: 'reaction', text: '臣这就去办。', ai: true })
  assert.equal(firstDivergence(whole, replay([combined, ...log.slice(2)])), null)
  assert.equal(firstDivergence(whole, separate), null)
  assert.equal(firstDivergence(separate, whole), null)
  const changed = replay(log.map(cmd => cmd[1] === 'led-autumn' ? ['decide', cmd[1], 'levy'] : cmd))
  const diff = firstDivergence(whole, changed)
  assert.equal(diff.turn, 5)
  assert.match(diff.other, /收粮补县仓/)
  assert.equal(pending(replay(whole.log.slice(0, diff.index))).id, 'led-autumn')
  assert.equal(firstDivergence(changed, whole).index, diff.index + 1)
})

test('合旨第二差不同，列出有别的经手人，改批时整道撤回', () => {
  const log = logs[0]
  const seek = who => ['extra', who, 'seek']
  const withOrder = who => replay([log[0], writ([seek('lu'), seek(who)]), ...log.slice(1)])
  const a = withOrder('cao'), b = withOrder('bi')
  const diff = firstDivergence(a, b)
  assert.match(diff.current, /曹变蛟/)
  assert.match(diff.other, /毕自严/)
  assert.equal(diff.turn, 1)
  assert.deepEqual(replay(a.log.slice(0, diff.index)), replay([log[0]]))
  const partial = replay([log[0], seek('lu')])
  const early = firstDivergence(partial, a)
  assert.equal(early.index, partial.log.length)
  assert.match(early.other, /曹变蛟/)
})

test('旧御档中合旨加驿仍按原价扣款，今日落印不再允许重复护运', () => {
  const prefix = [['decide', 'palaceGate', 'parallel'], ['decide', 'palaceDesk', 'prepare']]
  const guarded = ['decide', 'gate', 'guard']
  const relay = ['extra', 'defense', 'relay']
  const legacy = writ([guarded, relay])
  const before = replay(prefix)
  assert.throws(() => play(before, legacy), /已在接应/)
  const loaded = replay([...prefix, legacy])
  assert.equal(loaded.ap, before.ap - 1)
  assert.equal(loaded.money.inner, before.money.inner - 2)
  assert.equal(firstDivergence(loaded, replay([...prefix, guarded, relay])), null)
  assert.throws(() => replay([...prefix, writ([guarded, relay, relay])]))
  assert.throws(() => replay([...prefix, legacy, writ([relay])]))
  assert.deepEqual(before, replay(prefix))
})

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
