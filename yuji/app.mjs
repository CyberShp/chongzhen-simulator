import { start, pending, desk, play, replay, reports, business, dateName, figures, metrics, fmt, effects, verdict, firstDivergence } from './game.mjs'
import { seasons } from './frontier.mjs'
import { riotProgress } from './ledger.mjs'
import { talentList } from './talent.mjs'
import { portrait, sigil, symbol } from './art.mjs'
import { examples } from './examples.mjs'
import { brushDesk } from './brush.mjs'

const q=sel=>document.querySelector(sel), root=q('#root'), sheet=q('#sheet')
const storageKey='chongzhen.yuji.first-year.v1'
const join=items=>items.join('')
const text=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const ord=[...'壹贰叁肆伍陆柒捌玖']
const label={talent:'访贤',court:'朝局',finance:'钱粮',defense:'边防',save:'御档',archive:'起居注',compare:'对照'}
let s=start(),store={slots:[],rolls:[],active:[]},mode='home',msg='',focus='lu',branch=0,duel=0,archiveTurn=1
let persistent=true, audioOn=false,ctx,timer, comparisonSet
const brush=brushDesk({sheet,show,btn,text,issue,paint,toast})
function keep(){
  store.active=s.log
  try{localStorage.setItem(storageKey,JSON.stringify(store)); persistent=true}catch{persistent=false}
}
try{
  const json=localStorage.getItem(storageKey)
  if(json){
    const r=JSON.parse(json)
    const loaded=replay(r.active)
    if(!Array.isArray(r.slots)||!Array.isArray(r.rolls))throw Error()
    store=r;s=loaded
  }
}catch{persistent=false}
function toast(str){
  const bar=q('#notice'); bar.textContent=str;bar.classList.add('up')
  clearTimeout(timer);timer=setTimeout(()=>bar.classList.remove('up'),2800)
}
function sound(final=false){
  if(!audioOn||!window.AudioContext)return
  ctx??=new AudioContext()
  if(ctx.state==='suspended')ctx.resume().catch(()=>{})
  ;(final?[293.66,440,523.25]:[329.63,493.88]).forEach((frequency,i)=>{
    const t=ctx.currentTime+0.105*i,node=ctx.createOscillator(),gain=ctx.createGain()
    node.frequency.value=frequency
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(0.045,t+.007);gain.gain.exponentialRampToValueAtTime(.0001,t+.82)
    node.connect(gain);gain.connect(ctx.destination);node.start(t);node.stop(t+.83)
  })
}
function btn(op,caption,cls='',blocked=''){
  return `<button data-do="${text(op)}" class="${cls}" ${blocked?'disabled':''}>${caption}${blocked?'<small class="block">'+text(blocked)+'</small>':''}</button>`
}
const openBtn=(type,cls='')=>btn('open '+type,symbol(type)+label[type],cls)
const lead=(a,b)=>'<span class="rule">'+a+'</span><h2>'+b+'</h2>'
const scrollReport=a=>join(a.map(x=>'<p>'+text(x)+'</p>'))
const source=(words,url)=>words?'<details class="source"><summary>史实与拟案</summary>'+text(words)+(url?' <a target="_blank" rel="noopener noreferrer" href="'+text(url)+'">查原文 ↗</a>':'')+'</details>':''
function ribbon(){
  return '<header><div class="row"><button class="mark" data-do="home">'+sigil('大明')+'<b>御极之日</b></button><div class="tools">'+
    (mode!=='home'?btn('undo',symbol('undo')+'悔一笔','sub'+(!s.log.length?' hidden':''))+openBtn('archive'):'')+
    (mode==='home'?btn('brush config','AI 设置'):'')+btn('sound',symbol('sound')+(audioOn?'音开':'音关'))+openBtn('save')+btn('guide','玩法')+'</div></div></header>'
}
function home(){
  return `<div class="cover">
   <div class="cover-content">
   <div class="cover-meta"><span></span>崇祯模拟器　·　大明初政<span></span></div>
   <div class="heading"><h1>御极之日</h1>${sigil('五季')}</div>
   <p class="era">天启七年八月　至　崇祯元年九月</p>
   <p class="intro">即位礼毕。王体乾捧来两匣文书，魏忠贤还掌着东厂。<br>关外两月未饷，朝中却在议给边军加赏五十四万两。</p>
   <p class="call">第一道旨，交给谁去办？</p>
   <div class="start-buttons">${s.log.length?btn('go',s.finished?'重看封卷　→':'续阅御案　→','primary start')+btn('reset','另开一局','pale start'):btn('go','登 基　　→','primary start')}${btn('guide','翻阅玩法','line')}</div>
   <div class="hint">${s.log.length?'上回停在 '+dateName(s.turn)+' · '+(s.finished?'秋防封卷':'本季已办 '+s.decisions.length+' 件'):'五季剧本　 /　 自由朱批　·　点名廷议'}</div>
   ${btn('experiment',symbol('compare')+'征与不征，四局对照　↗','experiment')}</div>
   <div class="foot"><span>崇祯模拟器　·　第一卷</span><span>${persistent?'本机自动存档':'本机存储受限，请在御档导出'}　·　史源见各案</span></div>
  </div>`
}
function seasonBar(){
  const a=seasons[s.turn-1]
  return '<section class="season"><div><span>'+a.date+'</span><h1>'+dateName(s.turn)+'</h1></div><div class="steps">'+
  join(seasons.map((item,i)=>btn('season '+(i+1),'<i>'+ord[i]+'</i><span>'+item.title+'</span>',i+1===s.turn?'now':i+1<s.turn?'past':'')))+
  '</div></section>'
}
function resources(){
  const f=figures(s)
  const m=[['太仓',f.treasury,'万','finance'],['内帑',f.inner,'万','finance'],['新饷',f.military,'万','finance'],['营粮',f.food,'日','finance',f.food<40],['欠饷',f.arrears,'月','finance',f.arrears>=3],['皇命',f.seal,'','court'],['龙体',s.health,'','guide'],['余暇',s.ap,'次','talent']]
  return '<div class="resources">'+join(m.map(([k,v,u,g,w])=>btn(g==='guide'?'guide':'open '+g,'<span>'+k+'</span><b>'+fmt(v)+'<small>'+u+'</small></b>',w?'danger':'')))+'</div>'
}
function fileList(){
  const f=pending(s)
  return '<div class="files"><div class="head"><b>御前奏疏</b><small>'+s.decisions.filter(d=>d.kind==='decide').length+' / '+desk(s).length+'</small></div>'+
    join(desk(s).map((c,i)=>{
      const answered=s.decisions.find(d=>d.kind==='decide'&&d.id===c.id)
      return btn('file '+c.id,'<span>'+(answered?'已批':ord[i]+' · '+c.tag)+'</span><b>'+text(c.title)+'</b>',answered?'read':c===f||c.id===f?.id?'current':'later')
    }))+'<div class="guide-note">'+text(!s.ap&&s.turn===1?'先定传旨人选，再筹边军恩赏。裁折不耗余暇。':seasons[s.turn-1].brief)+'</div></div>'
}
function noLeisure(){
  const wait=s.turn===5?'本卷已到末季。':'其余差事可留待下季。'
  return '本季余暇已尽。'+(s.night?'今夜已加批一次。':'可秉烛夜批一次，多办一差，龙体减十五。')+wait
}
function watch(){
  const fx=effects(s),m=s.money
  let tip=s.turn===1?'想让二将冬天就办差，今秋先发两封访书。':'额外差事每件用一次余暇，裁折不扣。'
  if(m.riot){
    tip=m.negotiate?'交涉已准。查钱粮，核对乱后实领与余粮。':s.turn<5?
      (s.ap?'从边防遣使，或写「遣使赴宁远抚军」。另查钱粮、安排补发。':s.night?'本季余暇已尽，下季再议交涉。':'遣使须用一次余暇，可秉烛夜批，龙体减十五。'):
      s.decisions.some(d=>d.id==='answer')?'秋议已毕，未能交涉。可从起居注回看宁远急报。':'本季在宁远急报中议定交涉，另从钱粮安排补发。'
  }
  if(!s.ap&&!m.riot)tip=noLeisure()
  const pairs=[['阁中主笔',fx.chief],['新案拟票',fx.days+' 日'],['司礼掌印',s.court.secretary],['东厂差遣',s.court.factory],['厂印公权',fx.power+' / 100'],['宁远',m.riot?'营门聚哗':m.hungry?'连缺粮 '+m.hungry+' 日':'军心 '+m.morale]]
  return '<aside class="watch"><div class="head"><b>御前差事</b><small>余 '+s.ap+' 次</small></div>'+
    btn('open talent','<span class="cast">'+portrait('lu')+portrait('cao')+portrait('yuan')+'</span><span><b>访贤授差　→</b><small>卢象升 · 曹变蛟 · 袁崇焕等</small></span>','find')+
    '<div class="quick">'+['court','finance','defense'].map(k=>openBtn(k)).join('')+'</div>'+
    '<div class="head"><b>案头简报</b><small>银以万两计</small></div><dl>'+
    join(pairs.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+text(v)+'</dd></div>'))+
    '</dl>'+(!s.ap&& !s.night?btn('night','秉烛夜批 · 多办一差','line'):'')+
    '<p class="tip">'+tip+'</p></aside>'
}
function changeLine(d){
  return d.changes.length?'<div class="changes">'+join(d.changes.map(v=>'<span>'+text(v)+'</span>'))+'</div>':''
}
function receipt(d){
  return '<div class="receipt"><strong>'+text(d.label)+'</strong><p>'+text(d.reply)+'</p>'+changeLine(d)+'</div>'
}
function wholeOrder(d,ds=s.decisions){
  const cmd=s.log[d.index]
  if(cmd?.[0]!=='write')return receipt(d)
  return brush.record(cmd[1])+ds.filter(a=>a.index===d.index).map(a=>receipt({...a,label:a.title+' · '+a.label})).join('')
}
function paper(c){
  if(!c)return '<div class="paper ready">'+sigil('批毕')+lead('本季奏疏已全部发下','候各处覆命')+
    '<p>'+(s.ap?'本季还有 '+s.ap+' 次余暇。'+(s.turn===1?'访人需等回信，想提前征召，现在就能发书。':'可以追问一笔钱粮、访贤、整顿阁务，也可留空休养。'):noLeisure())+'</p>'+
    '<div class="quick">'+['talent','finance','court','defense'].map(k=>openBtn(k)).join('')+'</div>'+
    '<p>宁远现粮可支 '+Math.floor(s.money.campGrain*10)+' 日。'+(s.money.campGrain<4?'请先核对在途粮车，近仓与京运到达日不同。':'已签的票据将按各自的日程启运。')+'</p>'+
    btn('end',s.turn===5?'秋防结算，封卷　→':'过季，听取回报　→','primary')+'</div>'
  const art=c.id.startsWith('palace')?(c.tag==='内廷'?'inner':'old'):c.tag==='辽事'?'border':'book'
  return `<article class="paper">
    <div class="byline">${portrait(art)}<div><small>${text(c.office)}</small><b>${text(c.author)}</b></div><span>拟奏　·　${text(c.tag)}</span></div>
    <h2>${text(c.title)}</h2><p class="prose">${text(c.body)}</p>
    <div class="listen">${btn('hear','听取两方陈词　＋','link')}${source(c.history,c.source)}</div>
    <h3 class="ask">${text(c.question)}</h3>
    <div class="choices">${join(c.choices.map((o,i)=>btn('pick '+c.id+' '+o.id,'<i>'+ord[i]+'</i><span><b>'+text(o.label)+'</b><small>'+text(o.desc)+'</small></span>','option',o.disabled)))}</div></article>`
}
function surface(){
  const f=pending(s)
  const handled=desk(s).length-(desk(s).filter(c=>!s.decisions.some(x=>x.id===c.id)).length)
  return seasonBar()+resources()+brush.bar()+'<div class="mobile-menu">'+['talent','finance','court','defense'].map(k=>openBtn(k)).join('')+btn('open archive','已批 '+handled)+'</div>'+
    '<div class="work">'+fileList()+'<div class="center">'+(msg?'<aside class="last">'+btn('dismiss','×','dismiss')+msg+'</aside>':'')+paper(f)+'</div>'+watch()+'</div>'
}


function toolsHeading(){
  return '<div class="tools-heading">可再办 <strong>'+s.ap+'</strong> 件　·　太仓 '+fmt(s.money.treasury)+' 万　·　守约 '+s.trust+'</div>'
}
function extras(group,opts=business(s,group)){
  if(s.finished)return ''
  const night=s.ap===0?(s.night?'<p>'+noLeisure()+'</p>':btn('night','秉烛夜批 · 多办一差，龙体减十五','pale')):''
  return '<div class="extras">'+night+join(opts.map(o=>btn('extra '+group+' '+o.id,'<b>'+text(o.label)+'</b><small>'+text(o.desc)+'</small>','extra',o.disabled||(!s.ap?'余暇用尽':''))))+'</div>'
}
function talentPanel(){
  const list=talentList(s), t=list.find(a=>a.id===focus)||list[0]
  return toolsHeading()+'<div class="portraits">'+join(list.map(a=>btn('person '+a.id,portrait(a.id)+'<b>'+a.name+'</b><small>'+a.stage+'</small>',a.id===focus?'chosen':'')))+
    '</div><div class="person"><h3>'+t.name+'　<small>'+t.role+'</small></h3><p>'+text(t.detail)+'</p></div>'+extras(t.id,t.actions)+
    '<div class="historical"><b>史籍所载</b>　'+text(t.history)+' <a target="_blank" rel="noopener noreferrer" href="'+t.source+'">'+t.sourceName+' ↗</a></div><p class="tip">本局的举荐、答复和差事均为推演。寻访后要等回报，再决定是否任事。</p>'
}
function transit(){
  const m=s.money
  const silver=m.batches.filter(b=>['wage','reward'].includes(b.kind))
  const parts=['候车','运送','待领','实领']
  const sum=(a,key)=>a.reduce((v,b)=>v+(+b[key]||0),0)
  const out=sum(m.orders.filter(o=>['wage','reward'].includes(o.kind)),'amount')
  const sent=sum(silver,'amount'), arrived=sum(silver.filter(o=>o.arrive<=m.day),'amount'),paid=sum(silver,'received')
  const v=[out-sent,sent-arrived,arrived-paid,paid].map(n=>Math.max(n,0))
  return '<div class="transit"><b>恩赏与军饷合运 · '+fmt(out)+' 万两</b><div class="track">'+join(v.map(n=>'<span style="width:'+(out?n/out*100:0)+'%"></span>'))+'</div><div class="key">'+join(parts.map((p,i)=>'<span>'+p+' '+fmt(v[i])+'</span>'))+'</div></div>'
}
function reportPanel(group){
  const rows=reports(s,group)
  return toolsHeading()+(group==='finance'?transit():'')+
    (s.money.riot&&(group==='finance'||group==='defense')?'<section class="report"><h3>宁远 · 平息条件</h3><p>'+text(riotProgress(s.money))+'</p></section>':'')+
    (group==='defense'?'<div class="route"><b>京师</b><i>蓟镇</i><i>山海关</i><b>宁远</b></div><p class="tip">急递一程八日，粮车经官道三十六日。核票、候车、受阻另计。</p>':'')+
    extras(group)+join(rows.map(r=>'<section class="report"><h3>'+text(r.title)+'</h3><p>'+text(r.text)+'</p></section>'))+
    (group==='finance'?'<details><summary>按日查全部收发 · '+s.money.journal.length+' 笔</summary>'+scrollReport(s.money.journal.map(a=>'第'+a.day+'日　'+a.text))+'</details>':'')
}
function guide(){
  return '<div class="guide"><h3>你只需记住三件事</h3>'+
    '<p>一　按顺序点选批法，随时可以「悔一笔」。听陈词、查履历免费。处理完全部奏疏才可过季。</p>'+
    '<p>二　主案之外还有余暇。访贤、追账、另发粮饷、催交接各用一次。首季三次，以后通常四次。用尽可夜批一次，损龙体。余暇留空可休养。</p>'+
    '<p>三　想提前用卢、曹，秋天各访一次，冬天看回信后选试差或破格。想让袁督师，最迟在夏议前抵京，另须正式任命。</p>'+
    '<h3>亲笔下旨</h3><p>点自由朱批，写「征召卢象升、曹变蛟」。先问群臣，可点名追问、打断或让他们互辩。再拟旨，核对差事后用印。一次用印可发多件差，悔一笔会一并撤回。主案可写批法或「按第一案办」。</p>'+
    '<p>AI 设置可分别开启朱批与廷议。启用后，判旨和问话会把本局相关案情、旧旨与对话发给你配置的服务。离线时按关键词拟答。看不准时可改写，或点选案头批法。议而未决的草稿暂留到下一笔操作，随旨保存最近 24 条问答。</p>'+
    '<h3>看住银车与粮车</h3><p>太仓应付常支，内帑可救急，新饷管前线。钱粮页能借调、复核和追踪。出库、抵营、实领三件事相隔数十天。赏银不抵旧欠，欠饷满三月后尤其要看营粮与讨饷书。</p>'+
    '<h3>试出另一条路</h3><p>第一卷共五季。季末看回报，起居注可回到任意朱批之前。封卷后可从任一季改选、对照自己的旧局或六份同规则样局。没有暗骰，完全相同的指令得到同样结果。</p>'+
    '<p>本局采用三万军籍、陕北一县四万口的样本。天启七年八月廿四以前按史料定局。正文公文、人物对白、银粮存数、行程、交战和不同结局均为玩法推演。日期按首季约三十六日、以后各九十日折算。</p>'+
    '<a target="_blank" rel="noopener noreferrer" href="https://zh.wikisource.org/zh-hans/崇禎長編/卷001">翻阅《崇祯长编》卷一 ↗</a></div>'
}
function reportDetails(r){
  return '<div class="account">'+scrollReport([...r.accounts.slice(0,2), ...r.court, ...r.people,...r.border])+
    '<details><summary>查押运与收发 · '+(r.accounts.length-2)+' 笔</summary>'+scrollReport(r.accounts.slice(2))+'</details></div>'
}
function archive(){
  const r=s.records[archiveTurn-1], ds=r?.choices||s.decisions
  return '<div class="tabs">'+join(seasons.slice(0,s.turn).map((item,i)=>btn('season '+(i+1),ord[i]+' '+item.title,i+1===archiveTurn?'chosen':'')))+'</div>'+
    '<h3>'+dateName(archiveTurn)+'</h3>'+(r?reportDetails(r):'<p>本季还有公文在路上。</p>')+
    '<h3>每一道朱批</h3>'+join(ds.filter((d,i)=>ds[i-1]?.index!==d.index).map(d=>'<section class="act"><small>'+text(d.title)+'</small>'+wholeOrder(d,ds)+btn('branch '+d.index,'从此笔之前另走　↗','link')+'</section>'))
}
function slots(){
  return '<p>'+(persistent?'本局自动保存在这个浏览器。':'浏览器未开放本机存储。')+'换设备或更换文件前，可导出御档。导入会先核对每一步指令。</p>'+
    '<div class="inline">'+btn('export','导出本局','pale')+btn('import','导入御档','line')+btn('reset','重开五季','line')+'</div>'+
    join(Array.from({length:5},(_,i)=>{
      const v=store.slots[i]
      return '<div class="slot"><div><b>'+ord[i]+'　'+text(v?.title||'空档')+'</b><small>'+text(v?.when||'可存当前进度')+
        '</small></div>'+btn('save '+i,v?'覆盖':'存入','pale')+(v?btn('load '+i,'载入','line'):'')+'</div>'
    }))+'<p class="tip">旧版十七年剧本使用独立存档。试玩的五季记录只在本卷使用。</p>'
}
function summary(){
  const r=s.records.at(-1)
  return '<div class="result paper">'+lead(dateName(r.turn)+'　/　季报',seasons[r.turn-1].title+' · 覆命')+
    scrollReport(r.bullets)+'<div class="inline">'+btn('go','进入'+dateName(s.turn)+'　→','primary')+openBtn('archive','line')+'</div>'+
    '<h3>本季变动</h3>'+changeLine(r)+reportDetails(r)+'</div>'
}
function endPage(){
  const v=verdict(s),f=figures(s)
  return '<div class="result paper end">'+sigil('封卷')+lead('崇祯元年　/　九月　·　第五季',v.title)+
    '<div class="end-metrics">'+join([['恩赏实领',f.rewardPaid,'万'],['军心',f.morale,''],['迁出样县',f.displaced,'人'],['伤亡失散',f.lost,'人']].map(([k,n,u])=>'<div><small>'+k+'</small><b>'+fmt(n)+u+'</b></div>'))+'</div>'+
    '<div class="inline">'+btn('open compare',symbol('compare')+'两局对照','primary')+btn('open archive','回看朱批','pale')+btn('reset','重新登基','line')+'</div>'+
    scrollReport(v.lines)+'<h3>从哪一季改变主意？</h3><div class="tabs">'+join(s.records.map((r,i)=>btn('branch '+(s.records[i-1]?.index||0),ord[i]+' '+seasons[i].title)))+
    '</div><p class="tip">本局已记入对照，改走另一条路后可回来比较。五季到此封卷，后事尚未发生。</p>'+
    '<details><summary>元年秋详报</summary>'+reportDetails(s.records.at(-1))+'</details></div>'
}
function experiment(){
  const rows=examples().slice(0,4).map(e=>{
    const run=replay(e.log)
    const supply=kind=>run.money.batches.find(b=>b.kind===kind)?.arrive
    return {title:e.name.split(' · ')[1],...figures(run),aid:supply('relief'),grain:supply('food')}
  })
  return '<p>同一开局、同一批主案，只增减卢象升和曹变蛟的寻访、试差、转任。每人占三次余暇，另付实际差费。省下的余暇留空。</p>'+
    '<table><thead><tr><th>差遣</th><th>样县迁出</th><th>秋防</th><th>死伤失散</th></tr></thead><tbody>'+
    join(rows.map(r=>'<tr><th>'+r.title+'</th><td>'+r.displaced+' 人</td><td>'+r.hall+'</td><td>'+r.lost+' 人</td></tr>'))+'</tbody></table>'+
    '<h3>四天可以救下多少人？</h3><p>卢象升整顿乡递，开仓赈粮从第 '+rows[0].aid+' 日提到第 '+rows[1].aid+' 日到户。这局少了 '+(rows[0].displaced-rows[1].displaced)+' 人离乡。</p>'+
    '<p>曹变蛟领骑接运，冬粮从第 '+rows[0].grain+' 日提到第 '+rows[2].grain+' 日抵营。秋防多两路前哨，敌骑绕行时能早些应对。</p>'+
    '<p>四局秋末仍各欠 '+fmt(rows[0].arrears)+' 个月饷。换了人，户部欠下的银子还得另筹。</p>'+
    '<p class="tip">打开此页时由游戏推演。人数取自样局，另有怠政与解危两局待你封卷后查看。</p>'+
    btn('close','回到御案','primary')
}
function comparison(){
  const choices=comparisonSet||[]
  const ref=choices[duel]
  if(!ref)return '<p>尚无对照卷。</p>'
  const b=replay(ref.log),a=s.records[branch-1],r=b.records[branch-1]
  const fork=firstDivergence(s,b)
  const diffs=metrics.filter(([k])=>a.values[k]!==r.values[k])
  const row=([k,title,u=''])=>{
    const l=a.values[k],rr=r.values[k]
    return '<tr><th>'+title+'</th><td>'+text(fmt(l))+u+'</td><td>'+text(fmt(rr))+u+'</td><td>'+
      (l===rr?'—':typeof l==='number'?(l>rr?'+':'')+fmt(l-rr):'有别')+'</td></tr>'
  }
  const acts=x=>x.choices.map(d=>d.kind==='extra'?d.title+' · '+d.label:d.label)
  return '<label class="select">与哪一局对照<select id="alternative">'+join(choices.map((x,i)=>'<option value="'+i+'" '+(duel===i?'selected':'')+'>'+text(x.name)+'</option>'))+'</select></label>'+
    '<p>'+text(ref.description)+'</p>'+
    (fork?'<section class="report"><h3>首次分岔 · '+dateName(fork.turn)+'</h3>'+
      '<p>本局　'+text(fork.current)+'<br>对照　'+text(fork.other)+'</p>'+
      btn('branch '+fork.index,'回到本局这一笔之前　↗','link')+'</section>':'<p>两局所下的旨意完全相同。</p>')+
    '<div class="tabs">'+join(seasons.map((item,i)=>btn('compareTurn '+(i+1),ord[i]+' '+item.title,i+1===branch?'chosen':'')))+'</div>'+
    '<p class="tip">同一开局，按实下过的旨逐笔重演。差值为本局减对照局。各季可切换。</p>'+
    '<p>'+dateName(branch)+'　·　'+diffs.length+' 项有别</p><table><thead><tr><th>事项</th><th>本局</th><th>对照</th><th>差值</th></tr></thead><tbody>'+
    join([...diffs,...metrics.filter(x=>!diffs.includes(x))].map(row))+'</tbody></table>'+
    '<section class="report"><h3>本季批法</h3><p>本局　'+text(acts(a).join('　/　'))+'</p><p>对照　'+text(acts(r).join('　/　'))+'</p></section>'+
    btn('borrow','沿用对照卷，从本季重选　→','primary')
}


function paint(top=true){
  document.body.dataset.page=mode
  root.innerHTML=ribbon()+(mode==='home'?home():'<main>'+(mode==='result'?endPage():mode==='summary'?summary():surface())+'</main>')
  if(top)window.scrollTo(0,0)
}
function show(title,html,group=''){
  sheet.dataset.group=group
  sheet.innerHTML='<div class="sheet-head"><h2 id="sheet-title">'+text(title)+'</h2><button data-do="close" aria-label="关闭">×</button></div><div class="sheet-body">'+html+'</div>'
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
}
function showPane(group,notice=''){
  if(group==='compare'){
    duel=0;branch=5
    comparisonSet=[...store.rolls.filter(r=>JSON.stringify(r.log)!==JSON.stringify(s.log)),...examples()]
  }
  const special={save:slots,talent:talentPanel,archive,compare:comparison}
  const html=special[group]?.()||reportPanel(group)
  show(label[group],notice+html,group)
}
function confirmBox(title,note,op){
  show(title,'<p>'+text(note)+'</p><div class="inline">'+btn(op,'确认','primary')+btn('close','返回','line')+'</div>')
}
function change(state){
  s=state;msg='';sheet.close()
  mode=s.finished?'result':s.log.at(-1)?.[0]==='end'?'summary':'desk'
  keep();paint()
}
function issue(cmd){
  const group=sheet.open?sheet.dataset.group:''
  s=play(s,cmd)
  if(cmd[0]==='end'){
    if(s.finished){
      const title=verdict(s).title
      store.rolls=[{name:'我的旧局 · '+title+' '+stamp(),description:'自己曾经封卷的一局。',log:s.log},...store.rolls.filter(r=>JSON.stringify(r.log)!==JSON.stringify(s.log))].slice(0,8)
    }
    change(s);sound(true);return
  }
  sound()
  const record=s.decisions.at(-1)
  msg=wholeOrder(record)
  paint(!group);keep()
  if(group)showPane(group,'<aside class="last">'+msg+'</aside>')
}
const stamp=()=>new Date().toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})
function saveSlot(i){
  store.slots[i]={log:s.log,title:dateName(s.turn)+(s.finished?' · 已封卷':' · 已办 '+s.decisions.length+' 件'),when:stamp()}
  keep();showPane('save');toast(persistent?'已存入御档':'本次仅暂存，请导出备份')
}
function exportGame(){
  const data=JSON.stringify({version:s.log.some(a=>a[0]==='write')?2:1,log:s.log})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download='御极之日-第'+s.turn+'季.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200)
}
let imported
q('#open-file').onchange=async e=>{
  try{
    const file=e.target.files[0]
    if(!file)return
    if(file.size>3000000)throw Error()
    const doc=JSON.parse(await file.text())
    if(![1,2].includes(doc.version))throw Error()
    imported=replay(doc.log)
    confirmBox('载入'+dateName(imported.turn),'将替换当前进度，保留手动存档和封卷记录。','acceptFile')
  }catch{show('御档无法载入','<p>请选用本卷导出的完整 JSON 御档。现有进度已保留。</p>')}
  finally{e.target.value=''}
}
function dispatch(op){
  const [action,id,arg]=op.split(' ')
  const i=Number(id)
  switch(action){
    case 'brush':brush.dispatch(s,id,arg);break
    case 'close':sheet.close();break
    case 'home':sheet.close();mode='home';paint();break
    case 'go':mode=s.finished?'result':'desk';msg='';sound();paint();break
    case 'sound':audioOn=!audioOn;sound();paint(false);break
    case 'guide':show('御案须知',guide());break
    case 'experiment':show('如果先用卢象升和曹变蛟',experiment());break
    case 'reset':
      if(!s.finished&&s.log.length)confirmBox('重新登基','当前自动进度会被替换。手动存档与封卷记录保留。','new')
      else change(start())
      break
    case 'new':change(start());break
    case 'dismiss':msg='';paint(false);break
    case 'undo':if(s.log.length)change(replay(s.log.slice(0,-1)));break
    case 'open':
      if(id==='archive')archiveTurn=mode==='summary'?s.turn-1:s.turn
      showPane(id);break
    case 'person':focus=id;showPane('talent');break
    case 'extra':issue(['extra',id,arg]);break
    case 'pick':issue(['decide',id,arg]);break
    case 'night':issue(['night']);break
    case 'end':issue(['end']);break
    case 'hear':{
      const file=pending(s)
      show('御前问话 · '+file.tag,join(file.voices.map((a,j)=>'<div class="voice">'+portrait(j===0?'old':'book')+'<div><h3>'+text(a.name)+'</h3><p>'+text(a.text)+'</p></div></div>'))+
        '<p class="tip">据本局情势拟写，须与账册、原报互证。</p>'+btn('close','回案裁定','primary'))
      break
    }
    case 'file':{
      const f=desk(s).find(a=>a.id===id),d=s.decisions.find(a=>a.kind==='decide'&&a.id===id)
      if(d)show(d.title,wholeOrder(d)+btn('branch '+d.index,'从这封奏疏重选','pale'))
      else if(f.id===pending(s)?.id)q('.paper').scrollIntoView({block:'start'})
      else show('候办 · '+f.tag,'<h3>'+text(f.title)+'</h3><p>先批前一封。经手人与所余钱粮会随前令改变。</p>'+source(f.history,f.source))
      break
    }
    case 'season':
      if(i<=s.turn){archiveTurn=i;showPane('archive')}
      else show('待至 · '+dateName(i),'<h3>'+seasons[i-1].title+'</h3><p>'+seasons[i-1].brief+'</p><p>这一季的奏报要看此前发下的旨意。</p>')
      break
    case 'branch':confirmBox('在此改批','此笔以后的命令将撤回。手动御档和已完成的对照卷保留。','rewind '+i);break
    case 'rewind':change(replay(s.log.slice(0,i)));mode='desk';paint();break
    case 'save':if(store.slots[i])confirmBox('覆盖御档','本槽位将替换为当前进度。','overwrite '+i);else saveSlot(i);break
    case 'overwrite':saveSlot(i);break
    case 'load':confirmBox('载入御档','将替换自动进度，保留手动御档和已完成的对照卷。','read '+i);break
    case 'read':change(replay(store.slots[i].log));break
    case 'import':q('#open-file').click();break
    case 'acceptFile':change(imported);break
    case 'export':exportGame();break
    case 'compareTurn':branch=i;show('两局对照',comparison(),'compare');break
    case 'borrow':confirmBox('从对照卷另开','沿用对照卷此前所有选择，从所选季的第一道旨开始。本局封卷保留。','example');break
    case 'example':{
      const b=replay(comparisonSet[duel].log)
      change(replay(b.log.slice(0,b.records[branch-2]?.index||0)))
      mode='desk';paint();break
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-do]')
  if(!b||b.disabled)return
  try{dispatch(b.dataset.do)}
  catch(err){show('此事暂缓','<p>'+text(err.message)+'</p>'+btn('close','返回御案','primary'));console.error(err)}
})
sheet.addEventListener('change',e=>{
  if(e.target.id==='alternative'){duel=Number(e.target.value);show('两局对照',comparison(),'compare')}
})
sheet.addEventListener('click',e=>{
  if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)sheet.close()}
})
paint()
