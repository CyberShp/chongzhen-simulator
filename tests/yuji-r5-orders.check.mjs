import test from 'node:test'
import assert from 'node:assert/strict'
import { start, play, replay, firstDivergence } from '../public/yuji/game.mjs'
import { examples } from '../public/yuji/examples.mjs'
import { interpret } from '../public/yuji/rescript.mjs'
import { judge, consult } from '../public/yuji/audience.mjs'
import { brushDesk } from '../public/yuji/brush.mjs'

const room = text => ({ text, tone: 'normal', history: [], target: '', members: [], pressure: {}, tension: 20 })
const words = lines => lines.map(line => line.text).join('')
const speech = text => ({ id: 'emperor', name: '朕', text, stance: '问话', kind: 'speech', ai: false })
const payAndAudit = '先发军饷，再派人赴营对册'
const twoNames = '征召袁崇焕，寻访徐光启'
const twoCommands = [['extra', 'yuan', 'invite'], ['extra', 'xu', 'seek']]
const routes = examples()
function before(route, file) {
  const { log } = routes[route]
  return log.slice(0, log.findIndex(cmd => cmd[1] === file))
}

async function checkWrit(s, text, steps) {
  const old = structuredClone(s)
  const draft = await judge(s, room(text))
  assert.deepEqual(s, old)
  assert.deepEqual(draft.cmd?.[1].cmds, steps, text + draft.notes.join(''))
  const separate = steps.reduce(play, s)
  const signed = play(s, draft.cmd)
  const comparable = ({ log: _log, decisions, ...data }) => ({ ...data, decisions: decisions.map(({ index: _index, ...d }) => d) })
  assert.deepEqual(comparable(signed), comparable(separate))
  assert.equal(firstDivergence(signed, separate), null)
  assert.equal(draft.remaining, signed.ap)
  assert.deepEqual(draft.decisions, signed.decisions.slice(s.decisions.length))
  assert.ok(draft.decisions.every(d => d.index === s.log.length))
  assert.deepEqual(replay(JSON.parse(JSON.stringify(signed.log))), signed)
  assert.deepEqual(replay(signed.log.slice(0, draft.decisions.at(-1).index)), old)
  return signed
}

async function refused(s, text, expected = /./) {
  const old = structuredClone(s)
  let requested = false
  const draft = await judge(s, room(text), () => { requested = true })
  assert.equal(requested, false, text)
  assert.equal(draft.cmd, undefined, text)
  assert.match(draft.notes.join(''), expected)
  assert.deepEqual(s, old)
}

test('先派饷再对册，逐条看凭证和余暇。倒序、重复、缺额均不留半道旨', async () => {
  const s = start()
  const next = await checkWrit(s, payAndAudit, [['extra', 'finance', 'led-pay'], ['extra', 'finance', 'led-audit']])
  assert.equal(next.money.military, 8.5)
  assert.equal(next.ap, 1)
  assert.match(next.decisions[1].reply, /第26日/)
  await refused(s, '先派人赴营对册，再发军饷', /第1条.*缺册银票.*整道旨未发/)
  await refused({ ...s, ap: 1 }, payAndAudit, /第2条.*余暇.*整道旨未发/)
  await refused(s, '征袁崇焕，再征袁崇焕', /第2条.*重复/)
  await refused(s, '按第一案办，再按第二案办', /第2条.*一案/)
  await refused(s, '发军饷13.5万亿两', /数额/)
  const winter = replay(before(0, 'palaceCui'))
  const done = await checkWrit(winter, '内帑济太仓，催解两账旧欠，向邻县买粮，添设烽堠', [
    ['extra', 'finance', 'led-fund'], ['extra', 'finance', 'led-collect'],
    ['extra', 'finance', 'led-market'], ['extra', 'defense', 'post'],
  ])
  assert.equal(done.ap, 0)
})

test('袁已领辽事、太仓空时，补款后可按案名或案号立约。可选模型不能截去一项', async () => {
  // 秋议前按随附路径任袁，唯独夏天未从内帑拨款，太仓已空。
  const log = before(5, 'accord')
  log.splice(log.findLastIndex(c => c[2] === 'led-fund'), 1)
  const s = replay(log)
  assert.equal(s.money.treasury, 0)
  const steps = [['extra', 'finance', 'led-fund'], ['decide', 'accord', 'promise']]
  for (const method of ['许五年复辽，四部联署', '按第一案办']) {
    const next = await checkWrit(s, '内帑济太仓，' + method, steps)
    assert.match(next.decisions.at(-2).reply, /太仓余12万/)
    assert.equal(next.money.treasury, 8)
    assert.equal(next.front.plan, 'promise')
    await refused(s, method + '，内帑济太仓', /第1条.*太仓.*缺.*4/)
  }
  for (const count of [2, 1]) {
    const result = await judge(s, room('内帑济太仓，按第一案办'), async (layer, system, data) => {
      const request = JSON.parse(data)
      const codes = request.可办事项.map(item => item.code)
      return JSON.stringify({ validity: 'valid', actions: codes.slice(0, count), messages: [
        { id: 'war', stance: '请核', text: '请列明交割之期。' },
      ] })
    })
    assert.equal(result.ai, count === 2)
    assert.deepEqual(result.cmd[1].cmds, steps)
  }
})

test('赴京与书面问策分开。承认明确限令，否定、缓办和无名问策不能擅召', async () => {
  const s = start()
  for (const to of ['来京', '到京', '入朝', '赴京']) {
    const next = await checkWrit(s, '征袁崇焕' + to, [['extra', 'yuan', 'invite']])
    assert.equal(next.talent.yuan.phase, 'called')
    assert.match(next.decisions[0].reply, /召书已发.*崇祯元年夏可到京/)
    await refused(next, '朕命征袁崇焕入朝', /重复/)
  }
  for (const text of ['袁崇焕，先索书面方略', '朕只向袁崇焕索方略，暂勿召还', '只索袁崇焕方略，暂勿召还', '袁崇焕，只索方略，暂勿召还']) {
    const next = await checkWrit(s, text, [['extra', 'yuan', 'seek']])
    assert.equal(next.talent.yuan.phase, 'looking')
    assert.match(next.decisions[0].reply, /天启七年冬等候回音/)
  }
  for (const text of ['只索方略，暂勿召还', '朕不征袁崇焕入朝', '若库银有余，再召袁崇焕', '先发军饷，暂缓召还袁崇焕', '征袁崇焕来京，暂勿召还']) {
    await refused(s, text)
  }
})

test('敬称不影响停赏决定，旧边防提示和待用朱批都能派使者，已派不能重复办', async () => {
  const reward = replay(before(0, 'led-reward'))
  for (const head of ['', '朕', '朕命']) {
    await checkWrit(reward, head + '不许新赏，仍欠旧饷', [['decide', 'led-reward', 'none']])
  }
  await refused(reward, '朕不许新赏，仍欠旧饷，改日再议')
  const riot = replay(before(4, 'palaceGuarantee'))
  assert.ok(riot.money.riot)
  for (const text of ['先从边防遣使交涉', '即遣使赴宁远抚军', '遣使赴宁远抚军', '派人赴宁远交涉']) {
    const next = await checkWrit(riot, text, [['extra', 'defense', 'parley']])
    assert.ok(next.money.negotiate)
    await refused(next, text)
  }
  await refused(start(), '遣使赴宁远抚军')
})

test('旧旨提卢曹不妨碍改问太仓、袁的行程。此事再议承接最后的问话', async () => {
  const old = '征召卢象升、曹变蛟'
  const s = play(start(), (await judge(start(), room(old))).cmd)
  const original = structuredClone(s)
  const history = []
  for (const [text, pattern] of [
    ['再议太仓还有多少钱？', /太仓36万.*内帑60万.*新饷22万/],
    ['再议袁崇焕何时到京？', /袁崇焕尚未发召.*若今日.*崇祯元年夏/],
    ['此事再议', /袁崇焕尚未发召.*抵京之日未定/],
  ]) {
    for (const target of ['', 'wei']) {
      const { lines } = await consult(s, { ...room(text), history, draft: old, target })
      assert.match(lines[0].text, pattern)
      assert.doesNotMatch(words(lines), /卢象升|曹变蛟/)
    }
    history.push(speech(text))
    await refused(s, text)
  }
  assert.deepEqual(s, original)
  for (const [text, pattern] of [
    ['索袁崇焕方略', /尚未发召.*天启七年冬有回音/],
    ['加急召回袁崇焕', /召使已南下.*崇祯元年春抵京/],
    ['征袁崇焕入朝', /召使已南下.*崇祯元年夏抵京/],
  ]) {
    const next = play(s, (await judge(s, room(text))).cmd)
    assert.match((await consult(next, room('袁崇焕何时到京？'))).lines[0].text, pattern)
  }
})

test('袁徐合旨在廷议、核旨、御档逐人对上。点名仍能答全，模型漏一人改用本地', async () => {
  const s = start()
  const ctx = room(twoNames)
  const { lines } = await consult(s, ctx)
  assert.match(words(lines), /袁崇焕.*崇祯元年夏.*徐光启.*崇祯元年春/)
  const history = [speech(twoNames), ...lines]
  const follow = await consult(s, { ...room('此事再议'), history, members: ['wei', 'war'], target: 'wei' })
  assert.match(follow.lines[0].text, /袁崇焕.*徐光启/)
  const partial = await consult(s, ctx, async () => JSON.stringify({
    messages: ['war', 'works'].map(id => ({ id, stance: '请核', text: '请查徐光启旧籍。' })),
  }))
  assert.ok(partial.warning)
  assert.match(words(partial.lines), /袁崇焕.*徐光启/)
  const draft = await judge(s, { ...ctx, history })
  assert.deepEqual(draft.decisions.map(d => d.title), ['袁崇焕', '徐光启'])
  assert.deepEqual(s, start())
  const next = play(s, draft.cmd)
  const [, signed] = next.log[0]
  assert.deepEqual(signed.cmds, twoCommands)
  for (const kind of ['reply', 'reaction']) assert.match(words(signed.lines.filter(l => l.kind === kind)), /袁崇焕.*徐光启/)
  assert.deepEqual(replay(next.log), next)
  assert.equal(next.ap, 1)
})

test('当事人亲答不重复履历，未到京时由在席官员据册回复', async () => {
  const ctx = room('袁崇焕，今日关宁听谁节制？')
  assert.match((await consult(start(), ctx)).lines[0].text, /袁崇焕/)
  await assert.rejects(consult(start(), { ...ctx, target: 'yuan' }), /未在本席/)
  const summer = replay(before(5, 'command'))
  const appointed = play(summer, ['decide', 'command', 'yuan'])
  for (const target of ['', 'yuan', 'war', 'censor']) {
    const [first] = (await consult(appointed, { ...ctx, target })).lines
    assert.equal(first.id, target || 'yuan')
    assert.equal(first.text.match(/6 日/g)?.length, 1)
    assert.equal(first.text.match(/王之臣/g)?.length, 1)
    if (first.id === 'yuan') assert.match(first.text, /^臣已奉命/)
    else assert.match(first.text, /袁崇焕/)
  }
})

// Exercise the same dispatch and rendering paths as the writing desk without a DOM or network.
function openDesk(s) {
  const field = { value: '' }
  const sheet = {
    open: true, dataset: { group: 'brush' }, addEventListener() {},
    querySelector: key => key === 'textarea' ? field : null, querySelectorAll: () => [],
  }
  let page = ''
  const desk = brushDesk({
    sheet, text: String, btn: (op, label) => '<button data-do="' + op + '">' + label + '</button>',
    show(title, html) {
      page = html
      field.value = page.match(/<textarea[^>]*>(.*?)<\/textarea>/)?.[1] || ''
    },
  })
  return {
    field, async tap(op, input) {
      if (input) field.value = input
      desk.dispatch(s, op)
      await new Promise(resolve => setImmediate(resolve))
      return page
    },
  }
}

test('拟旨界面保留当轮合旨，换题后清空旧草稿，核旨逐条标明到达日和余暇', async () => {
  const s = start()
  const { tap, field } = openDesk(s)
  await tap('write')
  await tap('discuss', twoNames)
  await tap('flush')
  await tap('observe')
  await tap('flush')
  await tap('write')
  assert.equal(field.value, twoNames)
  assert.match(await tap('judge'), /第1条.*袁崇焕.*<strong>崇祯元年夏<\/strong>.*第2条.*徐光启.*<strong>崇祯元年春<\/strong>/)
  await tap('discuss')
  await tap('flush')
  await tap('send', '再议太仓还有多少钱？')
  await tap('flush')
  await tap('write')
  assert.equal(field.value, '')
  await tap('discuss', twoNames)
  await tap('flush')
  await tap('observe', '再议袁崇焕何时到京？')
  await tap('flush')
  await tap('write')
  assert.equal(field.value, '')
  const html = await tap('judge', payAndAudit)
  assert.match(html, /余暇 3 → 1.*新饷 22 → 8.5.*第2条.*<strong>第26日<\/strong>/)
  assert.equal(html.match(/用余暇 1 次/g).length, 2)
  assert.deepEqual(s, start())
})

test('六份随附御档各阶段，展示的朱批范例均能直接核准', async () => {
  const seen = new Set()
  for (const { log } of routes) {
    let s = start()
    for (const cmd of log) {
      const page = await openDesk(s).tap('write')
      for (const [, sample] of page.matchAll(/data-do="brush sample \d+">([^<]+)</g)) {
        seen.add(sample)
        assert.ok(interpret(s, sample).cmds.length, sample)
      }
      s = play(s, cmd)
    }
  }
  for (const sample of ['征袁崇焕到京', '只向袁崇焕索方略，暂勿召还', '遣使赴宁远抚军', '征召卢象升、曹变蛟', '卢象升、曹变蛟，各先试一差', '卢象升、曹变蛟，凭回执转任']) {
    assert.ok(seen.has(sample), sample)
  }
})

test('查账与查交印日直接据册答，模型不能把待交印说成已经掌兵', async () => {
  const log = examples()[5].log
  const waiting = replay(log.slice(0, log.findIndex(cmd => cmd[1] === 'command') + 1))
  let calls = 0
  const inaccurate = async () => {
    calls++
    return JSON.stringify({messages:[{id:'war',stance:'回奏',text:'袁已接印，太仓九十万。'}]})
  }
  const command = await consult(waiting, {...room('袁崇焕，今日关宁听谁节制？'),target:'war'}, inaccurate)
  assert.match(command.lines[0].text, /王之臣/)
  const money = await consult(start(), room('再议太仓还有多少钱？'), inaccurate)
  assert.match(money.lines[0].text, /太仓36万/)
  assert.equal(calls, 0)
})
