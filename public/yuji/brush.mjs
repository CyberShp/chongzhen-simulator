import { aiReady, ask, settingsHTML, bindSettings } from './settings.mjs'
import { consult, exchange, judge, tones } from './audience.mjs'
import { roster } from './council.mjs'
import { pending } from './game.mjs'
import { interpret } from './rescript.mjs'

export function brushDesk({sheet,show,btn,text,issue,paint,toast}){
  let state,room,tab,request,queue=[],tick,notice='',preview
  const continueDebate='诸卿接着议，谁有不同看法？'
  const find=sel=>sheet.querySelector(sel)
  const button=(op,label,cls,block)=>btn('brush '+op,label,cls,block)
  const mode=layer=>aiReady(layer)?'AI 已启用':'本地推演'
  const indicator=()=>aiReady('rescript')&&aiReady('court')?'已启用':aiReady('rescript')?'仅朱批':aiReady('court')?'仅廷议':''
  const bar=()=>'<section class="brush-bar">'+button('write','<span>御笔</span>自由朱批','brush-red')+
    button('talk','召集廷议','brush-gold')+'<small>先问策，再改旨。议事不耗余暇。</small>'+
    button('config','AI 设置 · '+(indicator()||'本地推演'),'brush-link')+'</section>'
  function lines(entries){
    return entries.map(a=>'<div class="utterance '+a.kind+'"><b>'+text(a.name)+'</b><small>'+text(a.stance)+
      (a.kind==='speech'?'':a.ai?' · AI':' · 拟答')+'</small><p>'+text(a.text)+'</p></div>').join('')
  }
  function record(w){
    const replies=w.lines.filter(a=>a.kind==='reaction'),spoken=w.lines.filter(a=>a.kind!=='reaction')
    return '<div class="signed"><b>御批</b>　'+text(w.text)+'<small>　'+(w.ai?'AI 判旨':'本地判旨')+'</small></div>'+
      lines(replies)+(spoken.length?'<details class="spoken"><summary>回看廷议 · '+spoken.length+' 条</summary>'+lines(spoken)+'</details>':'')
  }
  function examples(){
    const choices=[],file=pending(state)
    if(state.money.riot&&!state.money.negotiate&&state.turn<5)choices.push('遣使赴宁远抚军')
    const both=['lu','cao'].filter(id=>state.talent[id].phase==='idle')
    if(state.turn<5&&state.ap===1&&both.length===2)choices.push('征召卢象升','征召曹变蛟')
    else if(both.length&&state.turn<5)choices.push('征召'+both.map(k=>k==='lu'?'卢象升':'曹变蛟').join('、'))
    if(['lu','cao'].every(id=>state.talent[id].phase==='reply'))choices.push('卢象升、曹变蛟，各先试一差')
    if(['lu','cao'].every(id=>state.talent[id].phase==='proof'))choices.push('卢象升、曹变蛟，凭回执转任')
    if(state.talent.yuan.phase==='idle')choices.push('征袁崇焕到京','只向袁崇焕索方略，暂勿召还')
    if(state.talent.yuan.phase==='reply')choices.push('袁崇焕，随回使发召')
    if(file)for(const opt of file.choices.filter(o=>!o.disabled).slice(0,2))choices.push(opt.label)
    return choices.filter(words=>interpret(state,words).cmds.length)
  }
  function reset(s){
    state=s
    room={text:'',draft:'',speech:'',history:[],members:[],target:'',pressure:{},tension:20,tone:'normal',interrupted:''}
    preview=null;notice='';pause()
  }
  function pause(){
    clearTimeout(tick);queue=[]
    request?.abort();request=null
  }
  sheet.addEventListener('close',()=>{if(!sheet.open)pause()})
  function writing(){
    const samples=request||preview?[]:examples()
    const examplesHTML=samples.map((sample,i)=>button('sample '+i,text(sample))).join('')
    const foot='<p class="brush-info">按原意拟办，核对后才发下。另行访人不代批眼前的折子。</p>'
    return '<label class="brush-label" for="input-custom-rescript">亲书旨意 <small>余暇 '+state.ap+' 次</small></label>'+
      '<textarea rows="3" maxlength="360" id="input-custom-rescript" placeholder="'+text(samples.length?'例：'+samples[0]:'请写明要办的差事。')+'">'+text(room.draft)+'</textarea>'+
      (request?waiting('司礼监正在拟办'):preview?review():
        '<div class="brush-samples">'+examplesHTML+'</div>'+foot+
        '<div class="brush-actions">'+button('judge','核对旨意　→','primary')+button('discuss','先问群臣','line')+'</div>')
  }
  function waiting(label){
    return '<div class="waiting" role="status">'+label+'…　'+button('stop','停笔','link')+'</div>'
  }
  function review(){
    const notes=preview.notes.map(a=>'<p>'+text(a)+'</p>').join('')
    const decisions=(preview.decisions||[]).map((d,i)=>{
      const reply=text(d.reply).replace(/第\d+日|(?:天启七年|崇祯元年)[春夏秋冬]/g,'<strong>$&</strong>')
      const charges=[d.kind==='extra'?'用余暇 1 次':'裁折不耗余暇',...d.changes]
      return '<div class="proposal"><b>第'+(i+1)+'条　'+text(d.title)+' · '+text(d.label)+
        '</b><p>'+reply+'</p><small>'+text(charges.join('　'))+'</small></div>'
    }).join('')
    const cost=preview.cmd?'　余暇 '+state.ap+' → '+preview.remaining:'　尚未发下'
    return '<section class="edict-check"><b>'+(preview.ai?'AI 判旨':'本地判旨')+cost+'</b>'+notes+decisions+
      '<div class="brush-actions">'+(preview.cmd?button('sign','用印发下　→','primary'):'')+
      button('edit','改写','line')+button('discuss','听群臣议','line')+'</div></section>'
  }
  function attending(){
    const all=roster(state)
    const checked=room.members
    const memberList=all.map(a=>button('member '+a.id,'<b>'+text(a.name)+'</b><small>'+text(a.role)+'</small>',
      checked.includes(a.id)?'chosen':'')).join('')
    const attended=all.filter(a=>!checked.length||checked.includes(a.id))
    const opts=attended.map(a=>'<option value="'+a.id+'" '+(room.target===a.id?'selected':'')+'>'+text(a.name)+
      (room.pressure[a.id]?' · 承压 '+room.pressure[a.id]:'')+'</option>').join('')
    const controls='<div class="interject">'+
      '<select id="brush-target" aria-label="点名问话"><option value="">听群臣议</option>'+opts+'</select>'+
      Object.entries(tones).filter(([k])=>k!=='observe').map(([k,v])=>button('tone '+k,v.shortLabel,room.tone===k?'chosen':'')).join('')+'</div>'+
      '<textarea rows="2" maxlength="360" id="input-audience-speech" aria-label="御前问话" placeholder="朕想提前征召卢象升、曹变蛟。谁肯保举？谁有异议？">'+text(room.speech)+'</textarea>'+
      '<div class="brush-actions">'+button('send','传问','primary')+button('observe','纵臣互辩','line')+
      button('write','拟旨定夺　→','pale')+'</div>'
    return '<div class="hall-head"><details class="attending"><summary>召见名单 · '+(checked.length?checked.length+' 人':'随案选人')+'</summary>'+
      '<p>可自选二至四人。外任只听书面覆议。　'+button('auto','随案选人','link')+'</p>'+
      '<div class="members">'+memberList+'</div></details>'+
      '<div class="tension">殿中张力 <meter min="0" max="100" value="'+room.tension+'"></meter> '+room.tension+'</div></div>'+
      (room.draft?'<p class="draft-summary">草旨　'+text(room.draft)+'</p>':'')+
      '<div class="brush-feed" aria-live="polite">'+(room.history.length?lines(room.history):
        '<div class="silence">诸臣候旨。可先挑人问话，也可让他们就案互辩。<div class="brush-samples">'+
        button('query','议提前征召卢、曹')+(pending(state)?button('case','议眼前这道奏疏'):'')+'</div></div>')+'</div>'+
      (request?waiting('诸臣正在拟答'):queue.length?'<div class="brush-actions">'+button('interrupt','拍案打断','primary')+
        button('flush','听完余下 '+queue.length+' 人','line')+'</div>':controls)
  }
  function draw(expand=false){
    const file=pending(state)
    const write=tab==='write'
    show(write?'御笔 · 自由朱批':'乾清宫 · 御前廷议',
      '<div class="brush"><div class="brush-meta"><span>'+text(file?'待批 · '+file.title:'本季主案已批毕')+'</span>'+
      button('config',mode(write?'rescript':'court')+' · 设置','link')+'</div>'+
      (notice?'<p class="brush-error" role="status">'+text(notice)+'</p>':'')+(write?writing():attending())+'</div>','brush')
    const feed=find('.brush-feed')
    if(feed)feed.scrollTop=feed.scrollHeight
    if(expand)find('.attending').open=true
    const field=find('textarea')
    if(field)field.readOnly=!!request||!!preview
    if(request||queue.length)for(const b of sheet.querySelectorAll('.members button,.attending .link'))b.disabled=true
    if(request)for(const b of sheet.querySelectorAll('.brush button:not([data-do="brush stop"])'))b.disabled=true
    if(!write)for(const [key,meta] of Object.entries(tones)){
      const button=find('[data-do="brush tone '+key+'"]')
      if(button){button.title=meta.hint;button.setAttribute('aria-pressed',String(room.tone===key))}
    }
    if(write&&preview?.cmd)sheet.scrollTop=sheet.scrollHeight
  }
  function deliver(){
    if(!sheet.open||!queue.length)return
    room.history.push(queue.shift())
    if(queue.length)tick=setTimeout(deliver,2650)
    draw()
  }
  async function run(invoke,done){
    const guard=new AbortController()
    request=guard;notice='';draw()
    const current=()=>guard===request&&!guard.signal.aborted&&sheet.open&&sheet.dataset.group==='brush'
    try{
      const out=await invoke(guard.signal)
      if(!current())return
      done(out);request=null;draw()
    }catch(e){
      if(current()){request=null;notice=e.message||'暂未办成，请重试。';draw()}
    }
  }
  function question(tone,words,fromDraft=false){
    if(room.members.length===1){notice='请再召一人，或改为随案选人。';draw(true);return}
    const target=tone==='observe'?'':room.target
    if(!words){notice='请先写下要问的话。';draw();return}
    const ctx={...exchange(room,tone,target),text:words,draft:fromDraft?room.draft:''}
    const name=roster(state).find(a=>a.id===target)?.name
    run(signal=>consult(state,ctx,aiReady('court')?ask:null,signal),out=>{
      const imperial={id:'emperor',name:'朕',stance:tones[tone].shortLabel+(name?' · '+name:''),text:words,ai:false,kind:'speech'}
      room={...ctx,tone:'normal',speech:'',history:[...room.history,imperial,out.lines[0]],interrupted:''}
      notice=out.warning
      queue=out.lines.slice(1)
      if(queue.length)tick=setTimeout(deliver,2650)
    })
  }
  function dispatch(s,op,arg){
    const changed=state!==s
    if(changed)reset(s)
    if(request&&op!=='stop')return
    const input=find('textarea')
    if(!changed&&sheet.dataset.group==='brush'&&input)room[tab==='write'?'draft':'speech']=input.value
    notice=''
    switch(op){
      case 'config':{
        pause()
        const back=sheet.open&&sheet.dataset.group==='brush'
        show('AI 设置',settingsHTML(),'settings')
        bindSettings(find('.sheet-body'),()=>{
          paint(false)
          if(back){preview=null;draw()}else sheet.close()
          toast('AI 设置已更新')
        });return
      }
      case 'write':
        tab='write';preview=null
        if(room.speech.trim()||!room.draft){
          const words=room.speech.trim()||room.history.findLast(a=>a.id==='emperor'&&a.text!==continueDebate)?.text||''
          room.draft=interpret(state,words).cmds.length?words:''
        }
        break
      case 'edit':preview=null;break
      case 'sample':room.draft=examples()[Number(arg)];preview=null;break
      case 'judge':{
        const words=room.draft.trim()
        if(!words){notice='请先落笔。';break}
        run(signal=>judge(state,{...room,text:words},aiReady('rescript')?ask:null,signal),out=>{preview=out});return
      }
      case 'sign':
        if(!preview?.cmd||preview.cmd[1].text!==room.draft.trim())return
        sheet.close();issue(preview.cmd);preview=null;return
      case 'discuss':
        tab='talk';preview=null
        if(room.draft.trim())return question('normal',room.draft.trim(),true)
        break
      case 'talk':tab='talk';preview=null;break
      case 'query':room.speech='朕想提前征召卢象升、曹变蛟。谁肯保举？谁有异议？';break
      case 'case':room.speech='就《'+pending(state).title+'》，各位看该怎么办？';break
      case 'send':return question(room.tone,room.speech.trim())
      case 'observe':return question('observe',room.speech.trim()||continueDebate,!room.speech.trim())
      case 'tone':room.tone=arg;break
      case 'member':
        if(room.members.includes(arg))room.members=room.members.filter(id=>id!==arg)
        else if(room.members.length<4)room.members.push(arg)
        else notice='最多召见四人，请先撤下一人。'
        if(!room.members.includes(room.target))room.target=''
        draw(true);return
      case 'auto':room.members=[];room.target='';break
      case 'interrupt':
        room.interrupted=queue[0]?.name||''
        pause();room.tone='slam_table';notice='已止住后面的发言，可点名追问。';break
      case 'flush':room.history.push(...queue);pause();break
      case 'stop':pause();notice='已停笔，尚未发下。';break
    }
    draw()
    if(['edit','query','sample','case','interrupt'].includes(op))find('textarea')?.focus()
  }
  sheet.addEventListener('change',e=>{
    if(e.target.id==='brush-target')room.target=e.target.value
  })
  sheet.addEventListener('input',e=>{
    if(e.target.id==='input-custom-rescript')room.draft=e.target.value
    if(e.target.id==='input-audience-speech')room.speech=e.target.value
  })
  return {dispatch,bar,record}
}
