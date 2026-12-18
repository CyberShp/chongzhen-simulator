import test from 'node:test'
import assert from 'node:assert/strict'
import { start, pending, play, replay } from '../public/yuji/game.mjs'
import { examples } from '../public/yuji/examples.mjs'
import { roster, debate } from '../public/yuji/council.mjs'
import { consult, judge } from '../public/yuji/audience.mjs'

const seek = [['extra', 'lu', 'seek'], ['extra', 'cao', 'seek']]
const phrase = '朕想提前征召卢象升和曹变蛟，卿等以为如何？'
const words = lines => lines.map(line => line.text).join('')
const question = (s, text, more = {}) => debate(s, { text, tone: '平问', members: [], history: [], orders: [], cmds: [], phase: 'debate', ...more })
const ballot = (s, pick) => play(s, ['decide', pending(s).id, pick])
const at = (turn, route = 3) => {
  let s = start()
  for (const cmd of examples()[route].log) {
    if (s.turn === turn) return s
    s = play(s, cmd)
  }
  throw Error('missing turn')
}
const ids = s => roster(s).map(person => person.id)

function validate(s, lines, min = 2, max = 4) {
  assert.ok(lines.length >= min && lines.length <= max)
  assert.equal(lines.length, new Set(lines.map(row => row.id)).size)
  for (const { id, stance, text } of lines) {
    assert.ok(ids(s).includes(id))
    assert.ok(stance.length > 0 && stance.length <= 16)
    assert.ok(text.length > 0 && text.length <= 260)
    assert.doesNotMatch(text, /NaN|null|undefined|\[object Object\]/)
  }
}

test('撤印不自动免秉笔，署印与免官分开；死者、去职者和未到者不发言', () => {
  let s = start()
  assert.ok(ids(s).includes('huang') && ids(s).includes('wangti') && ids(s).includes('cui'))
  assert.ok(!ids(s).some(id => ['yuan', 'cao', 'lu', 'bi'].includes(id)))
  s = ballot(s, 'transfer')
  assert.equal(roster(s).find(r => r.id === 'wei').role, '司礼监秉笔')
  s = play(s, ['extra', 'court', 'palPetition'])
  assert.ok(!ids(s).includes('wangti'))
  s = ballot(s, 'replace')
  assert.ok(!ids(s).includes('huang'))
  assert.equal(roster(s).find(r => r.id === 'shi').role, '内阁首辅')
  s = ballot(s, 'guard')
  s = ballot(s, 'none')
  s = play(s, ['end'])
  s = ballot(s, 'remove')
  s = ballot(s, 'pursue')
  assert.ok(!ids(s).includes('wei') && !ids(s).includes('cui'))
  while (pending(s)) s = ballot(s, pending(s).choices.find(c => !c.disabled).id)
  s = play(s, ['end'])
  assert.equal(s.court.wei, '已故')
  assert.deepEqual(question(s, '魏忠贤可有供词？', { target: 'wei' }), [])
  assert.doesNotMatch(words(question(s, '魏忠贤一案如何？')), /奴婢催得动/)
  assert.ok(!ids(at(3, 5)).includes('yuan'))
  assert.match(roster(at(4, 5)).find(a => a.id === 'yuan').role, /抵京/)
  assert.match(roster(at(5, 5)).find(a => a.id === 'yuan').role, /督师/)
})

test('同问卢曹，开局议荐主与代价，候复、试差、转任依当前差遣答话', () => {
  const s = start()
  const before = structuredClone(s)
  const initial = question(s, phrase)
  validate(s, initial)
  assert.match(words(initial), /户部.*大名.*天启七年冬/)
  assert.match(words(initial), /曹文诏.*原营.*还|曹文诏.*原营.*马/)
  assert.doesNotMatch(words(initial), /天雄军|总兵|入朝应对/)
  assert.deepEqual(before, s)
  const waiting = seek.reduce(play, s)
  assert.match(words(question(waiting, '他们现在到了吗？', { orders: [phrase] })), /访书已经发/)
  const winter = at(2)
  assert.match(words(question(winter, phrase)), /试递不另支银.*支一万两/)
  const trial = play(play(winter, ['extra', 'lu', 'trial']), ['extra', 'cao', 'trial'])
  assert.match(words(question(trial, phrase)), /试差.*季末.*试差.*季末/)
  const spring = at(3)
  assert.match(words(question(spring, phrase)), /回执.*一万两.*照册归还/)
  spring.trust = 20
  spring.court.seal = 20
  assert.match(words(question(spring, phrase)), /会勘.*皇命不足/)
  for (const turn of [4, 5]) {
    const current = words(question(at(turn), phrase))
    assert.match(current, /正式任事.*轮递.*正式任事.*护运/)
    assert.doesNotMatch(current, /须先寻访|尚未寻访/)
  }
  assert.match(words(question(at(5, 0), phrase)), /赶不上/)
})

test('手选、点名、五种语气与追问只使用本席人员', () => {
  const s = start()
  const members = ['wei', 'censor', 'war']
  const lines = question(s, phrase, { members })
  assert.deepEqual(lines.map(row => row.id).sort(), [...members].sort())
  const replies = new Set()
  for (const tone of ['平问', '申斥', '密询', '抚慰', '诘问']) {
    const single = question(s, phrase, { members, target: 'wei', tone })
    validate(s, single, 1, 1)
    assert.equal(single[0].id, 'wei')
    replies.add(words(single))
  }
  assert.equal(replies.size, 5)
  const history = [{ id: 'emperor', text: phrase }, ...lines]
  const follow = question(s, '这两人谁肯担保？', { history })
  assert.match(follow[0].text, /曹文诏/)
  assert.notDeepEqual(follow, lines)
  const pressed = question(s, phrase, { target: 'wei', pressure: { wei: 80 } })
  assert.match(pressed[0].text, /旧人要保/)
  assert.match(words(question(s, '朕想召曹文诏，如何？')), /叔父.*两件事/)
})

test('离线会话经过廷议、拟旨、核准与复盘后，下一问认得已发的访书', async () => {
  const s = start()
  const ctx = { text: '提前征召卢象升、曹变蛟', members: [], target: '', pressure: {}, tone: 'normal', history: [], tension: 20 }
  const dialogue = await consult(s, ctx, null)
  const draft = await judge(s, { ...ctx, history: dialogue.lines }, null)
  assert.deepEqual(draft.cmd[1].cmds, seek)
  assert.deepEqual(s, start())
  const next = play(s, draft.cmd)
  assert.deepEqual(next, replay(next.log))
  assert.equal(next.ap, s.ap - 2)
  const follow = await consult(next, { ...ctx, text: '这两人如何？' }, null)
  assert.match(words(follow.lines), /前旨.*访书已经发了/)
  assert.equal(next.ap, s.ap - 2)
})

test('草旨试行仅在副本中办理，无权跨过访书、重收银或偷用余暇', () => {
  const s = start()
  const before = structuredClone(s)
  const result = question(s, phrase, { phase: 'reaction', cmds: seek })
  validate(s, result, 2, 2)
  assert.deepEqual(result.map(r => r.id), ['huang', 'cui'])
  assert.match(words(result), /卢象升.*署名.*里长.*曹变蛟.*原营.*借马簿/)
  assert.ok(result.every(r => r.stance !== '承旨'))
  for (const decision of seek.reduce(play, s).decisions) assert.ok(!words(result).includes(decision.reply))
  assert.deepEqual(s, before)
  const no = { ...s, ap: 1 }
  assert.match(words(question(no, phrase, { phase: 'reaction', cmds: seek })), /办不到/)
  assert.equal(no.talent.lu.phase, 'idle')
  const winter = at(2)
  const now = structuredClone(winter)
  const trial = question(winter, '二人先试差', { phase: 'reaction', cmds: seek.map(([kind, id]) => [kind, id, 'trial']), members: ['wei', 'shi', 'censor'] })
  validate(winter, trial, 2, 2)
  assert.match(words(trial), /卢象升.*里长.*曹变蛟.*归营/)
  assert.ok(trial.every(row => ['wei', 'shi', 'censor'].includes(row.id)))
  assert.deepEqual(winter, now)
})

test('双人受荐，主笔与兵部有不同顾虑，交印离任后由接手者另陈条件', () => {
  const ctx = { phase: 'reaction', cmds: seek }
  const changed = ballot(ballot(start(), 'retain'), 'replace')
  const first = question(changed, phrase, ctx)
  assert.deepEqual(first.map(r => r.id), ['shi', 'cui'])
  assert.match(first[0].text, /先封一份/)
  const removed = ballot(at(2, 0), 'remove')
  const second = question(removed, phrase, ctx)
  assert.deepEqual(second.map(r => r.id), ['shi', 'war'])
  assert.match(second[1].text, /守营的将官/)
  const limited = question(start(), phrase, { ...ctx, members: ['guo', 'war'] })
  assert.deepEqual(limited.map(r => r.id), ['guo', 'war'])
  assert.match(limited[0].text, /存底/)
})

test('六条随附路径逐案征询，题奏、所有点名与拟旨均能安全答复并保持原状态', () => {
  let cases = 0
  for (const example of examples()) {
    let s = start()
    for (const cmd of example.log) {
      if (cmd[0] === 'decide') {
        cases++
        const old = structuredClone(s)
        const actors = roster(s)
        assert.equal(actors.length, new Set(actors.map(a => a.name)).size)
        assert.equal(actors.length, new Set(actors.map(a => a.id)).size)
        assert.ok(actors.every(a => a.profile && a.role && a.name))
        validate(s, question(s, '众卿怎么看？'))
        for (const { id } of actors) validate(s, question(s, '此事如何处置？', { target: id }), 1, 1)
        validate(s, question(s, '准', { phase: 'reaction', cmds: [cmd] }), 1, 2)
        assert.deepEqual(s, old)
      }
      s = play(s, cmd)
    }
    assert.deepEqual(s, replay(example.log))
  }
  assert.ok(cases >= 100)
})
