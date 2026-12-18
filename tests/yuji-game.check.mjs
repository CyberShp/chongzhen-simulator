import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start, play, replay, pending, business, figures, effects, verdict, reports, metrics, firstDivergence} from '../public/yuji/game.mjs'
import {riotProgress, riotTimeline} from '../public/yuji/ledger.mjs'
import {examples} from '../public/yuji/examples.mjs'

const logs=examples().map(e=>e.log)
const all=logs.map(log=>replay(log))
const decide=(s,id)=>play(s,['decide',pending(s).id,id])
const extra=(s,p,id)=>play(s,['extra',p,id])

test('三处权柄分离，换阁仅延误新票，皇赏、欠饷及旧印不变',()=>{
  const initial=start()
  assert.equal(initial.court.chief,'黄立极')
  assert.equal(initial.court.secretary,'王体乾')
  assert.equal(initial.court.factory,'魏忠贤')
  const first=decide(initial,'transfer')
  assert.equal(first.court.secretary,'王体乾')
  assert.notEqual(first.court.factory,'魏忠贤')
  const keep=decide(first,'stay'),replace=decide(first,'replace'),prep=decide(first,'prepare')
  assert.deepEqual([keep,replace,prep].map(s=>effects(s).days),[12,22,13])
  assert.deepEqual(keep.money,replace.money)
  const approved=decide(decide(replace,'guard'),'inner')
  const priority=extra(approved,'court','palRush')
  assert.equal(effects(priority).days,10)
  assert.equal(priority.money.orders[0].ready,22)
  assert.equal(approved.money.wagesDue,9)
  assert.deepEqual(start(),initial)
})

test('六份五季局均是有效指令，可逐季接续且没有越期任免',()=>{
  for(const s of all){
    assert.ok(s.finished)
    assert.equal(s.records.length,5)
    assert.deepEqual(s.records.map(r=>r.day),[36,126,216,306,396])
    assert.deepEqual(s.records.map(r=>r.choices.filter(d=>d.kind==='decide').length),[4,5,4,4,5])
    for(const r of s.records){
      const section=replay(JSON.parse(JSON.stringify(s.log.slice(0,r.index))))
      assert.deepEqual(s.log.slice(r.index).reduce(play,section),s)
    }
    assert.throws(()=>play(s,['end']))
    assert.equal(pending(s),undefined)
    assert.equal(s.money.residents+s.money.displaced,40000)
    assert.equal(s.money.wagesPaid+s.money.wagesDue,67.5)
    assert.equal(s.front.commander==='yuan',s.log.some(([,id,pick])=>id==='command'&&pick==='yuan'))
    assert.equal(/平台问对/.test(JSON.stringify(s.records[4])),s.front.commander==='yuan')
    assert.ok(!JSON.stringify(verdict(s)).includes('undefined'))
  }
})

test('同政令只差卢曹的六道差事，既影响来路与秋防，又不改写旧欠',()=>{
  const control=logs[0]
  for(const log of logs.slice(1,4)){
    assert.deepEqual(log.filter(([,id])=>id!=='lu'&&id!=='cao'),control)
  }
  const group=all.slice(0,4)
  const first=(s,kind)=>s.money.batches.find(b=>b.kind===kind).arrive
  assert.deepEqual(group.map(s=>first(s,'relief')),[133,129,133,129])
  assert.deepEqual(group.map(s=>first(s,'food')),[87,87,83,83])
  assert.deepEqual(group.map(s=>s.money.displaced),[3136,2112,3136,2112])
  assert.deepEqual(group.map(s=>s.front.lost),[1200,1200,340,340])
  assert.deepEqual(group.map(s=>s.money.arrears),[3,3,3,3])
})

test('按实际兵变出案，解危须付代价，旧令不因重演而消失',()=>{
  const riot=all[4],supplied=all[5]
  assert.equal(riot.money.riot,true)
  assert.equal(riot.money.arrears,15)
  assert.equal(riot.front.line,'前堡失守')
  assert.match(riot.money.riotCause,/第136日/)
  assert.equal(supplied.money.riotEver,false)
  assert.equal(supplied.money.arrears,0)
  assert.equal(supplied.money.displaced,0)
  assert.equal(supplied.money.rewardPaid,54)
  assert.equal(supplied.money.inner,12)
  assert.equal(supplied.money.credit,48)
  assert.equal(supplied.money.repaid,50.4)
  assert.equal(supplied.front.guarantees.filter(g=>g[1]).length,4)
  const summer=replay(riot.log.slice(0,riot.records[2].index))
  const talks=extra(summer,'defense','parley')
  assert.ok(talks.money.negotiate&&talks.money.riot)
  const rescue=extra(extra(talks,'finance','led-pay'),'finance','led-food')
  const checkpoint=riot.log.slice(riot.records[2].index,riot.records[3].index).reduce(play,rescue)
  assert.equal(checkpoint.money.riot,false)
  assert.equal(checkpoint.money.riotEver,true)
})

test('宁远平息后再变，急报、季报与封卷取最近军情，前次领饷不抵本次缺额',()=>{
  const riot=all[4]
  const summer=replay(riot.log.slice(0,riot.records[2].index))
  const talks=extra(summer,'defense','parley')
  assert.match(riotProgress(talks.money),/已准交涉/)
  const paid=extra(talks,'finance','led-pay')
  assert.match(riotProgress(paid.money),/实领0万两/)
  const orders=riot.log.slice(riot.records[2].index,riot.records[3].index)
    .map(cmd=>cmd[1]==='led-road'?['decide','led-road','near']:cmd)
  const autumn=orders.reduce(play,paid)
  const path='第136日初变 → 第274日平息 → 第306日再变'
  assert.equal(riotTimeline(autumn.money),path)
  assert.equal(autumn.money.riot,true)
  assert.ok(autumn.money.wagesPaid>4.5)
  assert.match(riotProgress(autumn.money),/尚未准许交涉.*实领0万两.*4\.5万两.*营粮可支0日.*10日/)
  assert.match(autumn.records.at(-1).bullets[0],/第306日欠饷9\.75个月，连续断粮14日/)
  assert.ok(reports(autumn,'finance').some(row=>row.text.includes(path)))
  const alert=decide(decide(autumn,'shelve'),'hold')
  assert.match(pending(alert).body,/第306日欠饷9\.75个月/)
  assert.doesNotMatch(pending(alert).body,/第136日/)
  const closed=play(decide(decide(decide(alert,'talk'),'levy'),'wait'),['end'])
  assert.ok(verdict(closed).lines.some(line=>line.includes(path)&&line.includes('第306日欠饷9.75个月')))
  assert.deepEqual(replay(closed.log),closed)
})

test('已有马队或曹变蛟时不再花钱加驿，旧档仍按原预算与路程重放',()=>{
  const gate=decide(decide(start(),'parallel'),'prepare')
  const guarded=decide(gate,'guard')
  const cao=extra(replay(logs[2].slice(0,all[2].records[0].index)),'cao','trial')
  for(const s of [guarded,cao]){
    const relay=business(s,'defense').find(o=>o.id==='relay')
    assert.match(relay.disabled,/已/)
    assert.throws(()=>extra(s,'defense','relay'),/已/)
  }
  const legacy=replay([...guarded.log,['extra','defense','relay']])
  assert.equal(legacy.ap,guarded.ap-1)
  assert.equal(legacy.money.inner,guarded.money.inner-2)
  const send=s=>play(extra(decide(s,'inner'),'finance','led-pay'),['end'])
  const old=send(legacy)
  assert.deepEqual(old.money.batches,send(guarded).money.batches)
  assert.deepEqual(old.money.batches.map(b=>b.arrive),[49,53,53])
  assert.deepEqual(replay(old.log),old)
  const first=decide(decide(gate,'wall'),'inner')
  const relayed=extra(first,'defense','relay')
  assert.deepEqual(extra(relayed,'finance','led-pay').money.orders.map(o=>o.delay),[4,0])
  assert.throws(()=>replay([...relayed.log,['extra','defense','relay']]))
})

test('秋粮免征与补仓的差额进入对照表，秋收总量不变',()=>{
  const original=all[5]
  const levy=replay(original.log.map(cmd=>cmd[1]==='led-autumn'?['decide','led-autumn','levy']:cmd))
  const a=original.records.at(-1).values,b=levy.records.at(-1).values
  assert.equal(a.harvest,b.harvest)
  assert.deepEqual([a.village,a.store,a.taxGrain],[18,0,0])
  assert.deepEqual([b.village,b.store,b.taxGrain],[16.5,1.5,1.5])
  assert.deepEqual(metrics.filter(([key])=>a[key]!==b[key]).map(([key])=>key),['taxGrain','village','store'])
  assert.ok(verdict(levy).lines.some(line=>line.includes('农户余粮 16.5 万石，县仓存粮 1.5 万石')))
})

test('不能跳案、提前授袁、超支余暇、越权伪造存档',()=>{
  assert.throws(()=>play(start(),['end']))
  assert.throws(()=>play(start(),['decide','command','yuan']))
  assert.throws(()=>replay([['extra','cao','warrant']]))
  assert.throws(()=>replay([['extra','not-a-person','seek']]))
  assert.throws(()=>replay([['decide','palaceGate',{money:1e6}]]))
  const r=logs[0].findIndex(([,id])=>id==='command')
  assert.throws(()=>decide(replay(logs[0].slice(0,r)),'yuan'))
  let s=start()
  for(const name of ['lu','cao','bi'])s=extra(s,name,'seek')
  assert.throws(()=>extra(s,'sun','seek'))
  s=extra(play(s,['night']),'sun','seek')
  assert.equal(s.health,75)
  assert.throws(()=>play(s,['night']))
})

test('混合路线都能到封卷，报表为有限值且二次重放一致',()=>{
  let seed=16270824
  const random=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n)
  const groups=['finance','defense','court','lu','cao','bi','xu','sun','yuan']
  for(let k=0;k<64;k++){
    let s=start()
    while(!s.finished){
      if(s.ap>0&&random(5)<3){
        const group=groups[random(groups.length)]
        const actions=business(s,group).filter(a=>!a.disabled)
        if(actions.length)s=extra(s,group,actions[random(actions.length)].id)
      }
      const f=pending(s)
      if(f){
        const actions=f.choices.filter(a=>!a.disabled)
        assert.ok(actions.length,f.id)
        s=decide(s,actions[random(actions.length)].id)
      }else s=play(s,['end'])
      for(const [key,v] of Object.entries(figures(s))){
        assert.ok(typeof v==='string'||(Number.isFinite(v)&&v>=0),key+' '+v)
      }
    }
    assert.deepEqual(s,replay(s.log))
  }
})

test('封卷从首个不同指令改批，区分额外差事与直接过季',()=>{
  const original=all[5]
  const levy=replay(original.log.map(cmd=>cmd[1]==='led-autumn'?['decide','led-autumn','levy']:cmd))
  assert.equal(firstDivergence(levy,levy),null)
  const fork=firstDivergence(levy,original)
  assert.equal(fork.turn,5)
  assert.match(fork.current,/收粮补县仓/)
  assert.match(fork.other,/免本茬仓粮/)
  assert.equal(pending(replay(levy.log.slice(0,fork.index))).id,'led-autumn')
  const plain=all[0]
  const insert=plain.records[0].index-1
  const extended=replay([...plain.log.slice(0,insert),['extra','lu','seek'],...plain.log.slice(insert)])
  const earlier=firstDivergence(plain,extended)
  assert.equal(earlier.index,insert)
  assert.equal(earlier.current,'就此过季')
  assert.match(earlier.other,/卢象升/)
  assert.equal(replay(plain.log.slice(0,insert)).turn,1)
})
