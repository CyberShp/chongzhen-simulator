import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, play, replay, pending, figures } from '../public/yuji/game.mjs'
import { consult, exchange, judge } from '../public/yuji/audience.mjs'
import { examples } from '../public/yuji/examples.mjs'

const room={tone:'normal',target:'',members:[],pressure:{},history:[],tension:20,draft:'',text:'朕要提前征召卢象升、曹变蛟'}
const seek=[['extra','lu','seek'],['extra','cao','seek']]
const voice=id=>({id,stance:'请缓',text:'请先核履历。'})
const model=(actions=seek.map(a=>a.join('/')),id='huang')=>async()=>JSON.stringify({
  validity:'valid',actions,messages:[voice(id)]
})

test('廷议与拟办不耗余暇，一道朱批让两人同时候复，可整道改批',async()=>{
  const s=start()
  const {lines}=await consult(s,room)
  assert.ok(lines.length>=2)
  assert.match(lines.map(a=>a.text).join(''),/曹文诏/)
  const {cmd,remaining}=await judge(s,{...room,history:lines})
  assert.deepEqual(s,start())
  assert.equal(remaining,1)
  const after=play(s,cmd)
  assert.equal(after.talent.cao.phase,'looking')
  assert.equal(after.talent.lu.phase,'looking')
  assert.equal(pending(after).id,pending(s).id)
  assert.equal(after.ap,1)
  assert.equal(after.log.length,1)
  assert.deepEqual(after.decisions.map(a=>a.index),[0,0])
  assert.deepEqual(after.log[0][1].lines.filter(a=>a.kind==='reaction').map(a=>a.name),['黄立极','崔呈秀'])
  assert.deepEqual(replay(JSON.parse(JSON.stringify(after.log))),after)
  assert.deepEqual(replay(after.log.slice(0,after.decisions[1].index)),start())
})

test('五季 22 件主案、卢曹三次合旨与案头同策同账，跨季重放不再请求服务',async()=>{
  const words=['征召卢象升、曹变蛟','卢象升、曹变蛟，各先试一差','卢象升、曹变蛟，凭回执转任']
  const baseline=examples()[3].log
  let current=start(),requests=0
  const responder=async(layer,_system,user)=>{
    requests++
    const data=JSON.parse(user)
    assert.equal(layer,'rescript')
    assert.ok(data.时令)
    assert.ok(data.按原文初拟.every(code=>data.可办事项.some(o=>o.code===code)))
    return model(data.按原文初拟,data.臣班[0].id)()
  }
  for(const cmd of baseline){
    if(cmd[1]==='cao')continue
    if(cmd[0]==='decide'||cmd[1]==='lu'){
      const text=cmd[1]==='lu'?words[current.turn-1]:pending(current).choices.find(c=>c.id===cmd[2]).label
      const outcome=await judge(current,{...room,text},responder)
      assert.ok(outcome.ai&&outcome.cmd,text)
      current=play(current,outcome.cmd)
    }else current=play(current,cmd)
  }
  assert.equal(current.finished,true)
  assert.deepEqual(figures(current),figures(replay(baseline)))
  assert.deepEqual(replay(current.log),current)
  assert.equal(requests,25)
})

test('点名、拦话、承压及旧旨进入本轮提示，错人或缺席者不代言',async()=>{
  const s=play(start(),(await judge(start(),room)).cmd)
  const turn={...exchange(room,'slam_table','huang'),text:'刚才两封访书，谁去盯？',interrupted:'崔呈秀'}
  const mock=async(layer,system,user)=>{
    const data=JSON.parse(user)
    assert.equal(layer,'court')
    assert.match(system,/龙案/)
    assert.equal(data.点名,'huang')
    assert.equal(data.殿中张力,38)
    assert.equal(data.承压.huang,22)
    assert.equal(data.打断了,'崔呈秀')
    assert.deepEqual(data.已发朱批,[room.text])
    assert.equal(data.可另办差事,1)
    assert.ok(!data.臣班.some(a=>a.id==='yuan'))
    return JSON.stringify({messages:[voice('huang')]})
  }
  const reply=await consult(s,turn,mock)
  assert.equal(reply.lines[0].ai,true)
  assert.equal(reply.lines[0].name,'黄立极')
  for(const id of ['wei','yuan']){
    const rejected=await consult(s,turn,model([],id))
    assert.equal(rejected.lines.length,1)
    assert.equal(rejected.lines[0].ai,false)
    assert.equal(rejected.lines[0].id,'huang')
    assert.ok(rejected.warning)
  }
})

test('模型能翻译未识别语句，但无权擅自结季、加派第三件差或换人',async()=>{
  const s=start()
  const ctx={...room,text:'户部循旧档找卢象升下落，兵部循营册访曹变蛟行踪。'}
  assert.equal((await judge(s,ctx)).cmd,undefined)
  assert.equal((await judge(s,ctx,model())).ai,true)
  assert.equal((await judge(s,ctx,model(['extra/lu/seek']))).cmd,undefined)
  assert.equal((await judge(s,ctx,model(['extra/sun/seek']))).cmd,undefined)
  for(const response of [model(['end']),model(['extra/lu/seek']),model(['extra/sun/seek']),model(undefined,'yuan'),
    model(['extra/lu/seek','extra/cao/seek','extra/finance/led-fund']),async()=>'{bad',async()=>{throw Error('private-detail')} ]){
    const result=await judge(s,room,response)
    assert.equal(result.ai,false)
    assert.ok(!JSON.stringify(result).includes('private-detail'))
    assert.deepEqual(result.cmd[1].cmds,seek)
  }
  let called=false
  for(const text of ['征召卢象升？','不要征召曹变蛟','封曹变蛟为总兵']){
    const result=await judge(s,{...room,text},()=>{called=true})
    assert.equal(result.cmd,undefined)
  }
  assert.equal(called,false)
  assert.equal((await judge(s,ctx,model(['end']))).cmd,undefined)
  assert.deepEqual(s,start())
})

test('御档按动作复核，拒绝嵌套指令、伪造官缺、重复扣费和一旨连批两案',async()=>{
  const s=start()
  const [,base]=(await judge(s,room)).cmd
  for(const cmds of [[],[seek[0],['night']],[['write',base]],[['end']],[...seek,['extra','cao','warrant']],
    [seek[0],seek[0]],[['decide','palaceGate','retain'],['decide','palaceDesk','stay']]]){
    assert.throws(()=>play(s,['write',{...base,cmds}]))
    assert.deepEqual(s,start())
  }
  assert.throws(()=>play(s,['write',{...base,text:'字'.repeat(361)}]))
  const loaded=replay([['write',{...base,fakeStats:9999}]])
  assert.equal(loaded.log[0][1].fakeStats,undefined)
  assert.equal(loaded.money.treasury,s.money.treasury)
})
