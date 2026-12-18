import test from 'node:test'
import assert from 'node:assert/strict'
import { consult, judge } from '../public/yuji/audience.mjs'
import { brushDesk } from '../public/yuji/brush.mjs'
import { debate } from '../public/yuji/council.mjs'
import { examples } from '../public/yuji/examples.mjs'
import { firstDivergence, pending, play, replay, reports, start, verdict } from '../public/yuji/game.mjs'
import { leisureTip } from '../public/yuji/talent.mjs'

const base = examples()[5].log
const replace = (log, id, pick) => log.map(c => c[1] === id ? ['decide', id, pick] : c)
const before = (log, id) => log.slice(0, log.findIndex(c => c[1] === id))
const decide = (s, ...picks) => picks.reduce((next, pick) =>
  play(next, pick === 'end' ? ['end'] : ['decide', pending(next).id, pick]), s)
const room = (text, history = [], target = '') => ({ text, history, target, tone: 'normal', members: [], pressure: {}, tension: 20 })
const speech = text => ({ id: 'emperor', name: '朕', text, stance: '平问', kind: 'speech', ai: false })
const words = lines => lines.map(l => l.text).join('')
const readBack = s => replay(JSON.parse(JSON.stringify(s.log)))

async function ask(s, text, history = [], target = '') {
  const state = structuredClone(s)
  let calls = 0
  const { lines } = await consult(s, room(text, history, target), () => { calls++ })
  assert.equal(calls, 0, text)
  assert.deepEqual(s, state)
  if (target) assert.deepEqual(lines.map(l => l.id), [target])
  assert.doesNotMatch(words(lines), /NaN|undefined|…/)
  return words(lines)
}

async function sign(s, text, history = []) {
  const state = structuredClone(s)
  const draft = await judge(s, room(text, history))
  assert.ok(draft.cmd, draft.notes.join(''))
  assert.deepEqual(s, state)
  const next = play(s, draft.cmd)
  assert.equal(next.ap, draft.remaining)
  assert.deepEqual(next.decisions.slice(s.decisions.length), draft.decisions)
  assert.deepEqual(readBack(next), next)
  assert.deepEqual(replay(next.log.slice(0, -1)), state)
  return next
}

test('C1 · 开销按逐条核旨计算，点名、追问、倒序、余暇不足和投递途中都不支银', async () => {
  const s = start()
  const order = '先发军饷，再派人赴营对册'
  const price = order + '，需多少银、几次余暇？'
  const cost = /新饷支13\.5万两.*余暇2次.*尚余1次.*22万.*8\.5万.*第52日.*第26日.*领状最快第65日/
  assert.match(await ask(s, price, [], 'wei'), cost)
  assert.match(await ask(s, '还差多少？', [speech(price)]), cost)
  assert.match(await ask(s, '发饷后对册要多少钱？'), cost)
  assert.match(await ask(s, order + '，需用新饷多少？'), cost)
  assert.match(await ask({ ...s, ap: 1 }, price), /还差1次/)
  assert.match(await ask(s, '先派人赴营对册，再发军饷，需多少银？'), /第1条.*缺册银票/)
  assert.equal((await judge(s, room(price))).cmd, undefined)
  let asked = false
  assert.equal((await judge(s, room(order + '，需几次余暇'), () => { asked = true })).cmd, undefined)
  assert.equal(asked, false)
  const paid = await sign(s, order, [speech(price)])
  assert.equal(paid.money.military, 8.5)
  assert.equal(paid.ap, 1)
  assert.match(await ask(paid, '军饷到了吗？何日对册？'), /支13\.5.*候车13\.5.*实领0.*第52日.*第26日.*第65日/)
  const winter = decide(paid, 'parallel', 'prepare', 'guard', 'inner', 'end')
  assert.match(await ask(winter, '军饷回单何日到？'), /在途13\.5.*第52日.*第65日/)
  const spring = decide(winter, 'recuse', 'hold', 'audit', 'wait', 'store', 'end')
  assert.equal(spring.money.batches.find(b => b.kind === 'wage').claims[0].report, 65)
  assert.match(await ask(paid, '太仓还剩多少？', [speech(price)]), /太仓36万.*新饷8\.5万/)
})

test('C5 · 孙承宗试差、奉命、交印、临机与扩核各堡，每步分清钱与兵权', async () => {
  const spring = replay([...before(examples()[4].log, 'palaceRegister'), ['extra', 'sun', 'seek']])
  const trial = play(decide(spring, 'protect', 'repair', 'works', 'both', 'end'), ['extra', 'sun', 'trial'])
  const waiting = decide(trial, 'bond', 'sun')
  const autumn = decide(waiting, 'land', 'pay', 'end')
  const open = decide(autumn, 'shelve', 'open')
  const price = '孙承宗核册还需多少银两？'
  assert.match(await ask(waiting, price), /季末验看回执.*暂不能扩核/)
  assert.match(await ask(autumn, price), /太仓1万两.*余暇1次.*统兵权照旧.*仍须请旨/)
  assert.match(await ask(open, '第一案还需花几万，守费是否已按各堡核算？'), /不另支银.*一堡.*太仓1万两/)
  assert.match(await ask(open, price, [], 'personnel'), /太仓1万两.*余暇1次.*统兵权照旧.*临机调兵/)
  const short = structuredClone(open)
  short.money.treasury = 0
  assert.match(await ask(short, '还差多少？', [speech(price)]), /太仓1万两.*还差1万两/)
  const paid = await sign(open, '孙承宗凭回执联核各堡')
  assert.equal(paid.money.treasury, open.money.treasury - 1)
  assert.deepEqual(paid.front, open.front)
  assert.match(await ask(paid, price), /已联核各堡.*毋须再支银.*临机调兵/)
  assert.match(verdict(decide(paid, 'talk', 'defer', 'wait', 'end')).lines.join(''), /联核各堡守备/)
})

test('E · 购还邻镇先问价，支出后候车、在途、实还与借券分别据路单核实', async () => {
  const loan = replace(base, 'led-road', 'near')
  const s = replay(before(loan, 'led-payday'))
  const price = '若购还邻镇六万石，须扣新饷多少？余银几何？'
  const progress = '还欠邻镇多少粮？车到仓了吗？'
  assert.match(await ask(s, price), /新饷6万两.*不耗余暇.*27万两.*余21万两.*最快第357日/)
  assert.match(await ask({ ...s, money: { ...s.money, military: 0 } }, '还差多少？', [speech(price)]), /新饷少6万两/)
  const ordered = await sign(s, '购还邻镇6万石')
  assert.equal(ordered.money.military, 21)
  assert.equal(ordered.ap, s.ap)
  assert.match(words(ordered.log.at(-1)[1].lines), /购粮银.*粮未到仓/)
  for (const state of [ordered, readBack(ordered), play(ordered, ['extra', 'defense', 'relay'])]) {
    assert.match(await ask(state, progress), /已支新饷6万两.*6万石候车.*尚欠邻镇6万石.*借券未销.*第317日.*最快第357日/)
  }
  const end = play(ordered, ['end'])
  assert.match(words(debate(end, { text: progress })), /已运还6万石.*已抵仓销券/)
  assert.match(verdict(end).lines.join(''), /已运还6万石。已抵仓销券/)
  const partial = structuredClone(end)
  const last = partial.money.batches.filter(b => b.kind === 'repay').at(-1)
  partial.money.day = last.arrive - 1
  partial.money.borrowed = last.amount
  last.received = 0
  assert.match(await ask(partial, progress), /在途.*借券未销.*第\d+日抵仓/)
  assert.match(await ask(decide(s, 'wait'), progress), /借券未销.*未批购还/)
})

test('B、E · 封卷前据已批运单预核四部，未兑现的部与实核相符', async () => {
  const askAll = '五年之约，四部联署有哪几部尚未兑现？'
  const askGuns = '工部如今究竟有几支合格炮队？'
  const loan = replace(replace(base, 'led-road', 'near'), 'led-payday', 'repay')
  for (const log of [base, replace(base, 'spring', 'repair'), loan, replace(loan, 'spring', 'repair')]) {
    const s = replay(log.slice(0, -1))
    const estimate = await ask(s, askAll, [], 'war')
    const detail = await ask(s, askGuns, [speech(askAll)], 'works')
    assert.match(detail, new RegExp('合格炮队' + s.front.guns + '支'))
    if (!s.front.guns) assert.match(detail, /工部.*还差1支/)
    assert.equal(estimate, reports(s, 'defense').find(r => r.title === '四部首期履约').text)
    assert.deepEqual(s.front.guarantees, [])
    const end = play(s, ['end'])
    const missing = end.front.guarantees.filter(([, ok]) => !ok).map(([who]) => who)
    assert.ok(estimate.includes(missing.length ? '预计未兑现的是' + missing.join('、') : '预计四项均可兑现'))
    assert.match(estimate, /第396日据实查验.*户部今日欠饷0月/)
    if (missing.includes('户部')) assert.match(estimate, /预计欠3月/)
    for (const name of missing) assert.ok((await ask(end, askAll)).includes(name + '未兑现'))
  }
  assert.match(await ask(start(), askGuns), /合格炮队0支.*尚未签订/)
})

test('B1 · 限令只约束袁的问策书，曹得访书，廷议、朱批、御档和入冬的回音一致', async () => {
  const yuan = '只向袁崇焕索方略，暂勿召还'
  const cao = '征召曹变蛟'
  for (const text of [yuan + '；另' + cao + '。', cao + '，另' + yuan, cao + '；' + yuan.replace('，', '；'), cao + '，先不授官，另' + yuan]) {
    const s = start()
    const { lines } = await consult(s, room(text))
    assert.match(words(lines), /袁崇焕尚未发召.*索书面方略/)
    assert.match(words(lines), /曹变蛟.*按册寻访/)
    const next = await sign(s, text, [speech(text), ...lines])
    assert.deepEqual(next.decisions.map(d => [d.id, d.pick]).sort(), [['cao', 'seek'], ['yuan', 'seek']])
    assert.match(words(next.log.at(-1)[1].lines.filter(l => l.kind === 'reaction')), /袁崇焕.*只问方略.*未发召书/)
    assert.equal(next.ap, 1)
    const winter = decide(next, 'parallel', 'prepare', 'guard', 'inner', 'end')
    assert.equal(winter.talent.yuan.phase, 'reply')
    assert.equal(winter.talent.cao.phase, 'reply')
    assert.deepEqual(readBack(winter), winter)
  }
  const s = start()
  const called = play(s, ['extra', 'yuan', 'invite'])
  for (const [state, words] of [
    [s, '征召袁崇焕，暂勿召还；另征召曹变蛟'], [s, '只索方略，暂勿召还；另征召曹变蛟'],
    [s, yuan + '；不征召曹变蛟'], [s, '另议此人；暂不征召曹变蛟'], [called, yuan + '，另' + cao],
    [{ ...s, ap: 1 }, yuan + '，另' + cao],
  ]) {
    let calls = 0
    const old = structuredClone(state)
    assert.equal((await judge(state, room(words), () => calls++)).cmd, undefined)
    assert.deepEqual(state, old)
    assert.equal(calls, 0)
  }
})

test('B5 · 含否定词的完整签条和按案号执行相同，混入真正的禁令仍整道退回', async () => {
  const log = before(base, 'accord')
  log.splice(log.findLastIndex(c => c[2] === 'led-fund'), 1)
  const s = replay(log)
  const first = '内帑济太仓，不定死期，边将临机调兵'
  assert.match(await ask(s, first), /内帑济太仓.*不定死期.*内帑支12万.*余暇1次.*太仓0万→12万.*皇命效力减六/)
  assert.equal(await ask(s, first), await ask(s, '内帑济太仓，按第三案办'))
  const a = await sign(s, first)
  const b = await sign(s, '内帑济太仓，按第三案办')
  assert.equal(firstDivergence(a, b), null)
  assert.deepEqual(a.front, b.front)
  assert.equal(a.front.plan, 'open')
  assert.equal(a.money.treasury, 12)
  assert.equal(a.ap, s.ap - 1)
  assert.match(words(a.log.at(-1)[1].lines), /内帑.*不定死期.*临机调兵/)
  assert.equal((await judge(s, room(first + '，暂不动内帑'))).cmd, undefined)
  const reward = replay(before(base, 'led-reward'))
  const next = await sign(reward, '内帑济太仓，不许新赏，仍欠旧饷')
  assert.equal(next.decisions.at(-1).pick, 'none')
})

test('C1 · 余暇一、零、夜批前后与已经发出的访书，提示、样例、廷议同步变动', async () => {
  const s = await sign(start(), '先发军饷，再派人赴营对册')
  const options = state => {
    let html
    const sheet = { open: true, dataset: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }
    brushDesk({ sheet, text: String, btn: (_, label) => '[' + label + ']', show(title, page) { html = page } }).dispatch(state, 'write')
    return html
  }
  const one = /先择一人.*夜批.*龙体减十五/
  assert.match(await ask(s, '现在征召卢象升、曹变蛟，余暇够吗？'), one)
  assert.match(leisureTip(s), one)
  assert.match(options(s), /\[征召卢象升\]\[征召曹变蛟\]/)
  assert.match(options(start()), /\[征召卢象升、曹变蛟\]/)
  const zero = play(s, ['extra', 'lu', 'seek'])
  assert.match(leisureTip(zero), /余暇已尽.*夜批一次.*龙体减十五/)
  const night = play(zero, ['night'])
  assert.match(leisureTip(night), /一封访书已发.*曹变蛟/)
  assert.doesNotMatch(leisureTip(night), /可秉烛/)
  const done = play(night, ['extra', 'cao', 'seek'])
  assert.match(leisureTip(done), /余暇已尽.*今夜已加批一次/)
  assert.match(leisureTip(await sign(start(), '征召卢象升、曹变蛟')), /访书都已发出/)
})
