import test from 'node:test'
import assert from 'node:assert/strict'
import { start, pending, play, replay } from '../public/yuji/game.mjs'
import { examples } from '../public/yuji/examples.mjs'
import { catalogue, interpret } from '../public/yuji/rescript.mjs'

function parse(s, text, expected) {
  const before = structuredClone(s)
  const result = interpret(s, text)
  assert.deepEqual(s, before, 'reading an edict must not charge the player')
  assert.deepEqual(result.cmds, expected, text + ' ' + result.notes.join(' '))
  assert.equal(result.blocked, false)
  return result.cmds.reduce(play, s)
}

function blocked(s, text, why) {
  const result = interpret(s, text)
  assert.deepEqual(result.cmds, [], text)
  assert.equal(result.blocked, true, text)
  assert.match(result.notes.join(' '), why || /./)
}

function season(n) {
  const log = examples()[3].log
  let turn = 1
  return replay(log.slice(0, log.findIndex(cmd => cmd[0] === 'end' && ++turn === n) + 1))
}

const seek = [['extra', 'lu', 'seek'], ['extra', 'cao', 'seek']]

test('One edict can seek two people, including a named order and a repeated request', () => {
  const s = start()
  for (const text of ['朕要提前征召卢象升、曹变蛟', '提前召卢象升，曹变蛟！', '着人访卢象升和曹变蛟', '徵召盧象昇與曹變蛟',
    '召卢象升、曹变蛟进京', '给朕把卢象升和曹变蛟找来']) {
    const next = parse(s, text, seek)
    assert.equal(next.ap, 1)
    assert.equal(next.talent.lu.phase, 'looking')
    assert.equal(next.talent.cao.phase, 'looking')
    blocked(next, text, /重复/)
  }
  const one = play(s, seek[0])
  const text = '朕要提前征召卢象升、曹变蛟'
  assert.match(interpret(one, text).notes.join(''), /卢象升.*重复/)
  parse(one, text, [seek[1]])
  parse(one, '先征卢象升，再征曹变蛟', [seek[1]])
  parse(s, '命兵部寻曹变蛟，命户部访卢象升', [...seek].reverse())
  parse(s, '着户部查卢象升履历，令曹文诏保荐其侄曹变蛟。', seek)
  blocked(s, '勿令曹文诏保荐曹变蛟')
})

test('A limit on an appointment is distinct from cancelling a summons', () => {
  const s = start()
  for (const tail of ['先不给官', '先不授官', '暂不授予官职']) {
    const line = '征召卢象升、曹变蛟，' + tail
    parse(s, line, seek)
    assert.match(interpret(s, line).notes.join(''), /未授官/)
    blocked(s, tail)
    blocked(s, '不征召卢象升、曹变蛟，' + tail)
    blocked(s, '破格委任曹变蛟，' + tail)
  }
})

test('Absence of a reply, a trial record or sufficient time cannot be bypassed', () => {
  blocked(start(), '卢象升试差', /可寻访/)
  blocked(start(), '任命曹变蛟为总兵', /官缺/)
  blocked(start(), '破格任命曹变蛟', /可寻访/)
  blocked(start(), '征召曹文诏', /叔侄/)
  const winter = season(2)
  blocked(winter, '正式任用曹变蛟', /试/)
  parse(winter, '令卢象升与曹变蛟试差', [['extra', 'lu', 'trial'], ['extra', 'cao', 'trial']])
  parse(winter, '卢象升、曹变蛟，各先试一差', [['extra', 'lu', 'trial'], ['extra', 'cao', 'trial']])
  parse(winter, '破格专委曹变蛟', [['extra', 'cao', 'warrant']])
  parse(season(3), '卢象升、曹变蛟凭回执转任', [['extra', 'lu', 'promote'], ['extra', 'cao', 'promote']])
  parse(season(3), '卢象升、曹变蛟，凭回执转任', [['extra', 'lu', 'promote'], ['extra', 'cao', 'promote']])
  blocked(season(4), '加急召回袁崇焕', /会推/)
})

test('Named advisers and invitations are distinct from giving away a command', () => {
  const s = start()
  parse(s, '先请袁崇焕问策', [['extra', 'yuan', 'seek']])
  parse(s, '召回袁崇焕', [['extra', 'yuan', 'invite']])
  parse(s, '加急召回袁崇焕', [['extra', 'yuan', 'express']])
  parse(s, '征召孙承宗、毕自严、徐光启', ['sun', 'bi', 'xu'].map(key => ['extra', key, 'seek']))
  blocked(s, '即刻让袁崇焕督师蓟辽', /督师|官缺/)
  const summer = play(season(4), ['decide', 'palaceGuarantee', 'bond'])
  blocked(summer, '命袁崇焕督师蓟辽', /征袁/)
  parse(summer, '留任王之臣守辽', [['decide', 'command', 'wang']])
})

test('Negation, debate, retractions and competing alternatives never yield executable commands', () => {
  for (const text of [
    '不要征召卢象升', '先征召卢象升，曹变蛟暂缓', '朕反对征召曹变蛟', '别再征召卢象升',
    '撤销征召卢象升的命令', '取消补发军饷', '先召曹变蛟，算了', '内阁说“拨军饷”',
    '想召袁崇焕是否可行', '能否提前征召卢象升', '征召卢象升？', '先征召卢象升还是曹变蛟',
    '传旨，先任命卢象升，别征召曹变蛟', '第一条，第二条', '准奏',
  ]) blocked(start(), text)
  const unknown = interpret(start(), '访卢象升，另立水师学堂')
  assert.deepEqual(unknown.cmds, [])
  assert.equal(unknown.blocked, false, 'unmatched wording may go to the optional model')
})

test('Decisions follow the live case. Finance orders require matching amounts and units', () => {
  const s = start()
  const next = parse(s, '留魏忠贤，另派科臣取证', [['decide', 'palaceGate', 'parallel']])
  parse(next, '按第三条办', [['decide', 'palaceDesk', 'prepare']])
  blocked(next, '换首辅', /施凤来/)
  assert.equal(pending(next).id, 'palaceDesk')
  parse(s, '补发军饷13.5万两', [['extra', 'finance', 'led-pay']])
  blocked(s, '发军饷3万两', /数额/)
  blocked(s, '发军饷13.5万石', /数额/)
  assert.deepEqual(interpret(s, '拨13.5万').cmds, [])
  parse(s, '先征召卢象升、曹变蛟，再发军饷', [...seek, ['extra', 'finance', 'led-pay']])
  parse(s, '动用内帑十二万补太仓', [['extra', 'finance', 'led-fund']])
  parse(s, '开仓赈灾', [['extra', 'finance', 'led-store']])
  parse(s, '添设烽堠', [['extra', 'defense', 'post']])
})

test('An unaffordable second order cannot silently leave a partial command', () => {
  const s = start()
  s.ap = 1
  blocked(s, '征召卢象升和曹变蛟', /余暇/)
  s.ap = 0
  assert.ok(catalogue(s).filter(r => r.cmd[0] === 'extra').every(r => r.disabled))
  parse(s, '第二条', [['decide', 'palaceGate', 'parallel']])
  const winter = season(2)
  winter.money.treasury = 2
  blocked(winter, '破格任用卢象升和曹变蛟', /太仓/)
  assert.equal(winter.money.treasury, 2)
})

test('All six example logs are catalogued at the right time, including every exact case label', () => {
  for (const example of examples()) {
    let s = start()
    for (const cmd of example.log) {
      if (cmd[0] !== 'end') {
        const rows = catalogue(s)
        const item = rows.find(r => String(r.cmd) === String(cmd))
        assert.ok(item?.topic && item.label && item.desc)
        assert.equal(item.disabled, '')
        if (cmd[0] === 'decide') for (const choice of rows.filter(r => r.cmd[0] === 'decide')) {
          if (choice.disabled) blocked(s, choice.label)
          else assert.deepEqual(interpret(s, choice.label).cmds, [choice.cmd])
        }
      }
      s = play(s, cmd)
    }
    assert.deepEqual(catalogue(s), [])
    blocked(s, '补发军饷', /已结/)
  }
})
