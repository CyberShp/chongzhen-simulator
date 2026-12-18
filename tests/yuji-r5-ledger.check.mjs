import { test } from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../public/yuji/examples.mjs'
import { figures, firstDivergence, metrics, play, replay, reports, verdict } from '../public/yuji/game.mjs'
import { grainAccount, loanSummary } from '../public/yuji/ledger.mjs'

const baseline = examples()[5].log
const change = (log, name, choice) => log.map(row => row[1] === name ? ['decide', name, choice] : row)
const loan = change(baseline, 'led-road', 'near')

test('只改夏季续粮，同为边城有备，封卷和对照给出两种借券结果', () => {
  const [a, b] = [baseline, loan].map(replay)
  assert.equal(firstDivergence(a, b).turn, 4)
  assert.equal(verdict(a).title, '边城有备')
  assert.equal(verdict(b).title, verdict(a).title)
  assert.match(verdict(a).lines.join(''), /可支90日。未借邻镇粮/)
  assert.match(verdict(b).lines.join(''), /可支60日.*尚欠邻镇6万石，借券未销/)
  assert.match(reports(b,'finance').map(r => r.text).join(''), /尚欠邻镇6万石/)
  for (const [key, expected, unit] of [
    ['grainLoan', [0, 6], '万石'], ['grainDebt', [0, 6], '万石'],
    ['grainReturned', [0, 0], '万石'], ['militaryDebt', [0, 0], '万两'],
  ]) {
    assert.equal(metrics.find(row => row[0] === key)[2], unit)
    assert.deepEqual([a, b].map(s => s.records.at(-1).values[key]), expected)
  }
})

test('购还候车、在途、抵仓逐步销券。还粮挤占发饷时，点明未兑现的部和条件', () => {
  const ordered = replay(change(loan, 'led-payday', 'repay').slice(0, -1))
  assert.deepEqual(grainAccount(ordered.money), {
    grainLoan: 6, grainQueued: 6, grainTransit: 0, grainReturned: 0, grainDebt: 6,
  })
  const settled = play(ordered, ['end'])
  const shipped = structuredClone(settled.money)
  const last = shipped.batches.filter(b => b.kind === 'repay').at(-1)
  shipped.borrowed = last.amount
  last.received = 0
  assert.equal(grainAccount(shipped).grainTransit, last.amount)
  assert.match(loanSummary(shipped), /在途，抵仓才销券.*借券未销/)
  assert.equal(figures(settled).grainReturned, 6)
  assert.equal(figures(settled).grainDebt, 0)
  assert.match(verdict(settled).lines.join(''), /户部未兑现「旧欠不逾一月」.*已运还6万石。已抵仓销券/)
  assert.deepEqual(verdict(replay(settled.log)), verdict(settled))
})

test('试炮不成则由工部名下记缺，不把四部承诺一概写成兑现', () => {
  const s = replay(change(baseline, 'spring', 'repair'))
  assert.match(verdict(s).lines.join(''), /工部未兑现「有验过的炮队」/)
})
