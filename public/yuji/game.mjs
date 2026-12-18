import { newMoney, ledgerCases, ledgerAct, ledgerActions, ledgerExtra, ledgerReport, ledgerEnd, grainAccount, loanSummary, rewardSummary, riotTimeline, riotProgress } from './ledger.mjs'
import { newTalent, talentList, talentAct, talentEffects, talentEnd } from './talent.mjs'
import { newCourt, palaceCases, palaceAct, palaceActions, palaceExtra, palaceReport, palaceEffects, palaceEnd } from './palace.mjs'
import { seasons, captains, newFront, frontCases, frontAct, frontCommand, guardLevel, frontActions, frontExtra, frontReport, frontEnd } from './frontier.mjs'

// One authoritative sequence of accepted commands. Replaying those commands
// also powers branch saves, undo, the interactive comparison and off-line tests.
export function start(){
  return {turn:1,ap:3,health:90,night:false,trust:55,finished:false,decisions:[],records:[],log:[],money:newMoney(),
    court:newCourt(),talent:newTalent(),front:newFront()}
}
export function effects(s){
  const p=palaceEffects(s), t=talentEffects(s), f=s.front
  return {...p,...t,commander:f.commander,guard:guardLevel(s),
    support:Math.min(2,p.support+f.accord+Number(f.used.includes('join')))}
}
export function desk(s){
  if(s.finished)return []
  const fx=effects(s)
  return [...palaceCases(s),...frontCases(s,fx),...ledgerCases(s,fx)]
}
export function pending(s){
  return desk(s).find(c=>!s.decisions.some(d=>d.kind==='decide'&&d.id===c.id))
}
export function business(s,group,fromLog=false){
  if(s.finished)return []
  const fx=effects(s)
  if(group==='finance')return ledgerActions(s,fx)
  if(group==='court')return palaceActions(s)
  if(group==='defense')return frontActions(s).map(a=>{
    if(a.id==='join'&&fx.support===2)return {...a,disabled:'各部已有联保'}
    // 老御档可能在已有护运后加过驿。重放仍按原令扣银、扣余暇，保留原有预算约束。
    if(a.id==='relay'&&!fromLog&&(fx.guard||fx.cao)){
      return {...a,disabled:(fx.cao?'曹变蛟已护运':'马队已在接应')+'，再加驿不会更快或更省。'}
    }
    return a
  })
  return talentList(s).find(t=>t.id===group)?.actions||[]
}
export function reports(s,group){
  if(group==='finance')return ledgerReport(s,effects(s))
  if(group==='court')return palaceReport(s)
  if(group==='defense')return frontReport(s,effects(s))
  return []
}
export function figures(s){
  const p=palaceEffects(s), m=s.money, f=s.front
  return {
    chief:p.chief, wei:p.wei, commander:captains[frontCommand(s).current], power:p.power, trust:s.trust, seal:s.court.seal,
    treasury:m.treasury,inner:m.inner,military:m.military,civilDebt:m.civilDebt,militaryDebt:m.militaryDebt,
    ...grainAccount(m),credit:m.credit,interest:m.interest,rewardPaid:m.rewardPaid,wagesPaid:m.wagesPaid,
    morale:m.morale,arrears:m.arrears,food:Math.floor(m.campGrain*10),displaced:m.displaced,people:m.people,
    harvest:m.harvest,taxGrain:m.taxGrain,village:m.village,store:m.store,
    riot:m.riot?'兵变未息':m.riotEver?'乱后复定':'未变',hall:f.line||'尚未接敌', lost:f.lost, health:s.health,
    lu:talentList(s)[0].stage,cao:talentList(s)[1].stage
  }
}
export const metrics=[
  ['chief','阁中主笔'],['wei','魏忠贤'],['power','厂印公权'],['seal','皇命效力'],['trust','朝廷守约'],
  ['commander','辽事主官'],['lu','卢象升'],['cao','曹变蛟'],['treasury','太仓','万两'],
  ['inner','内帑','万两'],['military','新饷','万两'],['civilDebt','积欠常支','万两'],['militaryDebt','别镇欠支','万两'],
  ['grainLoan','累计借粮','万石'],['grainReturned','已还邻镇','万石'],['grainQueued','归粮候车','万石'],
  ['grainTransit','归粮在途','万石'],['grainDebt','尚欠邻镇','万石'],
  ['credit','累计借商','万两'],['interest','借商利息','万两'],
  ['rewardPaid','恩赏实领','万两'],['wagesPaid','营饷实领','万两'],['arrears','宁远欠饷','月'],
  ['food','营粮可支','日'],['morale','宁远军心'],['riot','宁远军情'],['displaced','陕北样县迁出','人'],
  ['people','样县民生'],['harvest','样县秋收','万石'],['taxGrain','秋粮入仓','万石'],
  ['village','农户余粮','万石'],['store','县仓存粮','万石'],['hall','秋防'],['lost','死伤失散','人'],['health','龙体']
]
export function fmt(number){return typeof number==='number'?String(+number.toFixed(2)):number}
function delta(before,after){
  return metrics.filter(([k])=>before[k]!==after[k]).map(([k,title,unit=''])=>title+' '+fmt(before[k])+' → '+fmt(after[k])+unit)
}
function settle(s){
  if(pending(s))throw Error('尚有奏疏未裁。')
  const fx=effects(s)
  const before=s.records.at(-1)?.values||figures(start())
  const startDay=s.money.day
  const accounts=ledgerEnd(s,fx)
  const border=frontEnd(s,fx)
  const court=palaceEnd(s)
  s.trust=Math.min(100,Math.max(0,s.trust))
  // Palace power follows the emperor's ability to honour an order. A change
  // in public backing affects the seal once, not every time a report opens.
  const backing=Math.trunc((s.trust-before.trust)/2)
  s.court.seal=Math.max(0,Math.min(100,s.court.seal+backing))
  if(backing)court.push('本季守约变化传至宫中，皇命效力'+(backing>0?'增':'减')+Math.abs(backing)+'。厂印可借的公权随之变化。')
  const people=talentEnd(s)
  if(!s.night)s.health=Math.min(100,s.health+5+s.ap*2)
  const values=figures(s)
  const report={turn:s.turn,values,startDay,day:s.money.day,people,accounts,court,border,
    changes:delta(before,values), choices:s.decisions.slice(), index:s.log.length+1,
    bullets:highlights(s), avgDays:fx.days}
  s.records.push(report)
  if(s.turn===5)s.finished=true
  else{
    s.turn++;s.ap=4-(s.health<65?1:0);s.decisions=[];s.night=false
  }
  return report
}
export function highlights(s){
  const m=s.money, f=s.front, notes=[]
  if(m.riot){
    notes.push('宁远营门未开。'+m.riotCause+'。')
    const next=m.negotiate?'':s.turn<4?'下季可从边防遣使。':s.turn===4?'入秋可在宁远急报中准许交涉。':''
    notes.push(riotProgress(m)+next)
  }
  else if(m.riotEver)notes.push('宁远已复定。')
  else if(m.campGrain<=3)notes.push('营里只剩 '+Math.floor(m.campGrain*10)+' 日粮，京车走官道要三十六日。')
  else notes.push('宁远尚有 '+Math.floor(m.campGrain*10)+' 日粮。'+(m.arrears>=3?'欠饷已满三月，留意具名讨饷。':'军中未变。'))
  if(m.riotEver)notes.push('宁远兵变始末 · '+riotTimeline(m))
  if(m.displaced)notes.push('陕北样县已有 '+m.displaced+' 口背井离乡。')
  if(s.turn===1)notes.push(m.rewardPromised?rewardSummary(m):'你未许新赏。工部原款留作修仓，旧欠仍然另计。')
  if(s.turn===3)notes.push(talentEffects(s).yuan?'袁崇焕已至，入夏可议差遣。':'入夏议辽。袁若未到，可仍用王之臣。')
  if(f.line)notes.unshift(f.line+'。'+f.attack)
  return notes
}
// The annotated log is data only. Re-execute every underlying action, even
// for imported saves. Multiple instructions share a single undo boundary.
function playWrit(current,cmd,fromLog){
  const invalid=()=>{throw Error('朱批格式有误。')}
  if(cmd.length!==2||!cmd[1])invalid()
  const {text,cmds,lines,ai}=cmd[1]
  const short=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max
  if(!short(text,360)||!Array.isArray(cmds)||!cmds.length||cmds.length>5||
    !Array.isArray(lines)||lines.length>26||typeof ai!=='boolean')invalid()
  const notes=lines.map(({name,stance,text,kind,ai})=>{
    if(!short(name,32)||!short(stance,32)||!short(text,360)||
      !['speech','reply','reaction'].includes(kind)||typeof ai!=='boolean')invalid()
    return {name,stance,text,kind,ai}
  })
  const fresh=[],index=current.log.length,seen=new Set()
  let next=current
  for(const action of cmds){
    if(!Array.isArray(action)||action.length!==3||!['decide','extra'].includes(action[0]))invalid()
    if(action[0]==='decide'&&action[1]!==pending(current)?.id)invalid()
    const key=JSON.stringify(action)
    if(seen.has(key))invalid()
    seen.add(key)
    next=applyCommand(next,action,fromLog)
    next.decisions.at(-1).index=index
    fresh.push(action.slice())
  }
  next.log.splice(index,cmds.length,['write',{text,cmds:fresh,ai,lines:notes}])
  return next
}
export function play(current,cmd){
  return applyCommand(current,cmd,false)
}
function applyCommand(current,cmd,fromLog){
  if(current.finished)throw Error('本卷已结。')
  if(Array.isArray(cmd)&&cmd[0]==='write')return playWrit(current,cmd,fromLog)
  if(!Array.isArray(cmd)||cmd.some(x=>typeof x!=='string'||x.length>60))throw Error('无法辨认的朱批。')
  const [kind,id,pick]=cmd
  const s=structuredClone(current)
  if(kind==='end'){
    settle(s);s.log.push(['end']);return s
  }
  const before=figures(s)
  let title,label,reply
  if(kind==='decide'){
    const file=pending(s)
    if(!file||file.id!==id)throw Error('来折的顺序已变。')
    const opt=file.choices.find(o=>o.id===pick)
    if(!opt||opt.disabled)throw Error(opt?.disabled||'此选项已不可行。')
    title=file.title;label=opt.label
    const run=id.startsWith('palace')?palaceAct:id.startsWith('led-')?ledgerAct:frontAct
    reply=run(s,id,pick,effects(s))
  }else if(kind==='extra'){
    if(s.ap<=0)throw Error('本季余暇已用尽。')
    const opt=business(s,id,fromLog).find(o=>o.id===pick)
    if(!opt||opt.disabled)throw Error(opt?.disabled||'此项已不可办。')
    const role=talentList(s).find(t=>t.id===id)
    const run=id==='finance'?ledgerExtra:id==='defense'?frontExtra:palaceExtra
    title=role?.name||({court:'朝局',finance:'钱粮',defense:'边防'})[id]
    label=opt.label;reply=role?talentAct(s,id,pick):run(s,pick,effects(s));s.ap--
  }else if(kind==='night'&&!s.ap&&!s.night){
    s.ap=1;s.night=true;s.health=Math.max(0,s.health-15)
    title='御前';label='秉烛夜批';reply='今夜多办一差，龙体减十五。若低于六十五，下季少一次余暇。'
  }else throw Error('此时无法下令。')
  if(!reply)throw Error('经手人未回报。')
  s.trust=Math.min(100,Math.max(0,s.trust))
  const action={kind,id:id||'night',pick:pick||'',title,label,reply,changes:delta(before,figures(s)),index:s.log.length}
  s.decisions.push(action)
  s.log.push(kind==='night'?['night']:[kind,id,pick])
  return s
}
export function replay(log){
  if(!Array.isArray(log)||log.length>65)throw Error('卷宗内容有误。')
  return log.reduce((s,cmd)=>applyCommand(s,cmd,true),start())
}
// Compare the actions actually carried out, independent of wording, debate or
// grouping. A writ's actions share the log index needed to undo the entire writ.
function decisionSequence(run){
  const list=run.records.flatMap(r=>[...r.choices,{kind:'end',index:r.index-1}])
  if(!run.finished)list.push(...run.decisions)
  return list
}
export function firstDivergence(current, other){
  const left=decisionSequence(current),right=decisionSequence(other)
  const describe=action=>!action?'尚未下旨':action.kind==='end'?'就此过季':action.title+' · '+action.label
  for(let i=0;i<Math.max(left.length,right.length);i++){
    const a=left[i],b=right[i]
    if(a&&b&&a.kind===b.kind&&a.id===b.id&&a.pick===b.pick)continue
    const index=a?.index??current.log.length
    const turn=current.records.find(r=>r.index>index)?.turn??current.turn
    return {index,turn,current:describe(a),other:describe(b)}
  }
  return null
}
export function verdict(s){
  const m=s.money,f=s.front,fx=effects(s)
  const title=m.riot?'营门犹闭':f.lost>=1200?'孤堡秋声':m.displaced>7000?'守关失民':m.arrears>3?'军门索饷':m.riotEver?'乱后重整':s.trust<45?'朝堂失信':'边城有备'
  const unmet=f.guarantees.filter(g=>!g[1]).map(([who,,why])=>who+'未兑现「'+why+'」')
  const audit=f.plan==='promise'?f.guarantees.filter(g=>g[1]).length+' 部如期兑现了首期条件。'+(unmet.length?unmet.join('，')+'。':'')+'以后几年仍有变数。':
    f.plan==='hold'?'两年守关的约还在，眼下只验过第一季。':'主将获临机之权，朝廷日后收令须另议。'
  return {title,lines:[
    f.attack+' '+f.test,
    '关宁由'+captains[f.commander]+'领事。'+audit,
    '营饷实领 '+fmt(m.wagesPaid)+' 万两，尚欠 '+fmt(m.arrears)+' 个月。'+(m.riotEver?'宁远兵变始末 · '+riotTimeline(m)+'。'+m.riotCause+'。':'本局未发生兵变。'),
    rewardSummary(m),
    '内帑由六十万余下 '+fmt(m.inner)+' 万两。'+(m.credit?'向商户借 '+fmt(m.credit)+' 万，已偿本息 '+fmt(m.repaid)+' 万。':'未借商银。')+'别镇与粮运尚欠银 '+fmt(m.militaryDebt)+' 万两。',
    '宁远营粮余'+fmt(m.campGrain)+'万石，可支'+Math.floor(m.campGrain*10)+'日。'+loanSummary(m),
    '陕北样县四万口，迁出 '+m.displaced+' 人，留住 '+m.residents+' 人。秋收 '+fmt(m.harvest)+' 万石，征入县仓 '+fmt(m.taxGrain)+' 万石。封卷时农户余粮 '+fmt(m.village)+' 万石，县仓存粮 '+fmt(m.store)+' 万石。',
    '朝中由'+fx.chief+'主稿，魏忠贤'+fx.wei+'，崔呈秀'+s.court.cui+'。军功册一案，'+s.court.finding+'。'+(fx.check?'仍有一路独立凭证可用。':'核实来报仍须另找经手人。'),
    ...talentList(s).filter(t=>t.id!=='yuan'&&fx[t.id]).map(t=>t.name+' · '+t.role+'。'+t.detail)
  ]}
}
export function dateName(turn){const item=seasons[turn-1];return item.year+' · '+item.season}
