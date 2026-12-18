import { ledgerEnd } from './ledger.mjs'

// 史实只界定开局与沿史参照。战局全由此前军令、补给、指挥与实到人手决定。
export const seasons = [
  {year:'天启七年', season:'秋', date:'八月廿四 · 即位礼毕', title:'宫门初启', brief:'先决定谁替你传旨，再筹边军恩赏。想提前用人，本季就能在「访贤」发出征书。'},
  {year:'天启七年', season:'冬', date:'十月至腊月', title:'风起阙下', brief:'旧臣的去留牵动两部印信。关外入冬，银与粮须分别送到。'},
  {year:'崇祯元年', season:'春', date:'正月至三月', title:'春耕与春防', brief:'朝廷改元。春种过时难补，关外的路也在等人修。'},
  {year:'崇祯元年', season:'夏', date:'四月至六月', title:'谁掌关门', brief:'本季议定辽东统属。先看访贤的回信，再决定谁带兵、谁担保。'},
  {year:'崇祯元年', season:'秋', date:'七月至九月', title:'秋防覆命', brief:'本季议定辽事，秋末验看各部交付。封卷后可任选一季重新裁断。'},
]
export const captains = {wang:'王之臣',yuan:'袁崇焕',sun:'孙承宗'}
export function newFront(){
  return {commander:'wang',commandDay:0,handoverDay:0,wall:54, scouts:0, posts:0, hurt:0, escort:0, east:'', guns:0, plan:'', accord:0,
    line:'', response:'', test:'', attack:'', watches:[], lost:0, delay:0, used:[], guarantees:[]}
}

// commander 记敕书上的人选。day 是已经结清的日数，交接末日过完才由新帅发令。
export function frontCommand(s){
  const f=s.front, left=Math.max(0,(f.handoverDay||0)-(s.money.day||0))
  const current=left?'wang':f.commander
  const name=captains[current]
  const text=left
    ? captains[f.commander]+'第'+f.commandDay+'日奉命，尚需 '+left+' 日交印。第'+f.handoverDay+'日交印前，关宁仍听王之臣节制。'
    : (f.handoverDay?'第'+f.handoverDay+'日已交印，':'')+'今日关宁听'+name+'节制。'
  return {current,left,text}
}

// 核守费、接帅印和获准临机调兵是三件事。
export function sunAuthority(s){
  const f=s.front
  if(f.commander!=='sun')return '孙承宗未奉命守辽，不能自行出堡接援。'
  if(frontCommand(s).left)return '孙承宗尚未接印，不能自行出堡接援。'
  if(f.plan==='open')return '可临机调兵，出堡接援无须另请。'
  return '守军按令换防，出堡接援仍须请旨。'
}

function warningCount(f,fx){return f.scouts+fx.cao}

export function scoutReport(s,fx){
  const f=s.front, total=warningCount(f,fx)
  const sources='常设烽堠 '+f.posts+' 路，其他哨报 '+(f.scouts-f.posts)+' 路，'+
    (fx.cao?'曹变蛟另领 '+fx.cao+' 路斥候，':'')+'今日合计 '+total+' 路。'
  const advice=total===0?'眼下缺远哨。':total===1?'正面有警可报，防绕袭还缺一路。':'敌骑若绕道，已有两路可先行示警。'
  return sources+advice
}
const ms = n=>'https://zh.wikisource.org/zh-hans/明史/卷'+n
function commandCandidates(s,fx){
  const yuan=fx.yuan?'袁崇焕已抵京候命，督师辖地须在敕书中写清。'
    :s.talent.yuan.phase==='reply'?'袁崇焕的书面方略已到，未发召书，人未抵京。'
    :'袁崇焕未抵京，赶不上本次会推。'
  const sun=fx.sun?'孙承宗已在核册，可另授守辽之差。'
    :s.talent.sun.phase==='reply'?'孙承宗已回信，愿核守费。可先在访贤授差，再议守辽。'
    :s.talent.sun.phase==='looking'?'问策书已送往高阳，孙承宗尚未回信。'
    :'尚未请孙承宗出山。'
  return '王之臣仍守宁远。'+yuan+sun+'今日若另授新帅，旧将等新令抵达才交印。'
}
function option(id,label,desc,disabled){return {id,label,desc,disabled:disabled||''}}
function docket(id,title,author,office,body,question,choices,voices,history,source=ms(259)){
  return {id,title,author,office,tag:'辽事',body,question,choices,voices:voices.map(([name,text])=>({name,text})),history,source}
}
export function frontCases(s,fx){
  const m=s.money, f=s.front, cmd=captains[f.commander], silver=n=>m.treasury<n?'太仓尚缺 '+(n-m.treasury).toFixed(1)+' 万两':''
  const previous=f.watches.at(-1)
  switch(s.turn){
    case 1:return [docket('gate','旧帅去，新令未至','王之臣','宁远来报',
      '宁锦战罢，袁崇焕已去，关外诸将仍照旧令换防。新朝第一封关防文书若只说「候另旨」，下月本该出关接饷的马队便要原地等候。臣请先定这队人马的去处。',
      '宁远只有一队能动的马，先派往何处？',[
        option('guard','迎饷车，沿路设接应','护运至冬末。减少沿途耽搁，前哨今冬人手不足。'),
        option('wall','归建守堡，补缺口','立补城防，保留旧将指挥。饷队自行出关。'),
        option('scout','向北探路，回报敌骑','得一条哨线，明春能预判敌骑去向。首批粮饷无人专护。')],
      [['兵部职方司','谁接任尚可再议，军中今日得有一人说了算。'],['关门押解官','赏银是从四处凑的。少了一批，沿途谁肯认整张收单？']],
      '七月袁去职，王之臣接手宁远。此处马队差遣为拟案。要征袁、访卢或曹，可在访贤另下诏书。')]
    case 2:return [docket('island','海上来的两张饷册','登莱巡抚衙门','登州转呈',
      '皮岛报来一张兵数，登州船户交来的却是另一张口粮单。两册差着随营家口。扣下这批船，来年过海的向导恐怕不肯再来。'+(fx.check?'内廷另收到一份独立抄册，可供对读。':'抄册出自同一班书手，不能互相作证。'),
      '东江与关宁，怎样分这一批船？',[
        option('ship','给东江留船，换取海上塘报','太仓付 3 万。留住海路，东江单独出报，秋防多一处牵制。',silver(3)),
        option('audit','对册后给船，列清随营家口',fx.bi||fx.check?'有独立复核，可保住哨路并取回底册。':'眼下无独立复核，拖到开春可能失去向导。'),
        option('requisition','截船护辽，改走关宁','今冬至明春护运增加，东江以后不再送独立军报。')],
      [['东江来使','船户记的是吃饭的嘴，营中报的是拿刀的人。'],['登州船户','若两镇拿着同一道敕书催船，出事时小人该跟谁交账？']],
      '东江、登莱与关宁各有统属。此处核册与交换船路属推演。毛文龙仍在，后事不预判。')]
    case 3:return [docket('spring','一班人，修堡还是出哨','关宁兵备道','春防条议',
      '西北来的粮车在关口排队，松山一带也报见游骑。'+(previous?'上季有 '+previous.warning+' 路哨报。':'')+scoutReport(s,fx)+(fx.lu?'卢象升已带回役册，能把占役的民夫另编。':'修堡要用乡民，误农时须给补偿。'),
      '入夏以前，先办哪一桩？',[
        option('repair','修关外堡垒，留粮待守',fx.lu?'卢象升核清役册，免再抽春耕人手，付 2 万料费。':'付 2 万料费，抽役会伤及当地民生。',silver(2)),
        option('riders','两路并探，沿途接应',fx.cao?'曹变蛟可分领一哨，护运与侦察同时加强。':'派原有斥候，哨路恢复。抽调守兵，堡垒稍弱。'),
        option('gun','修旧炮，择地试放',fx.xu?'徐光启查验炮材，可成两队。太仓付 3 万。':'太仓付 3 万，只能先成一队，无炮手不能再扩。',silver(3))],
      [['守堡把总','堡能顶几日，先看营里还剩几顿饭。'],['巡按御史','本地的田若误了春播，明年仍向外地要粮。']],
      '宁远既有城炮。修堡、哨路、试炮是本局选择，数字按局部兵站试算。')]
    case 4:return [docket('command','关门的印交给谁','兵部','会推辽事',
      commandCandidates(s,fx),
      '先定经手人与职责，秋天再验他能否承担。',[
        option('wang','仍以王之臣守宁远','不换防，不夺印。守备连续，东江与登莱各自报事。'),
        option('yuan','起用袁崇焕，合督数镇','今季先交印。秋季面议期限，若无协力或底册，接防会迟。',fx.yuan?'':'须提前征袁到京，本季再召已赶不上会推'),
        option('sun','请孙承宗主持守辽','接印后统领守军，原守将仍管本镇。核册另议，临机调兵须待秋议。',fx.sun?'':s.talent.sun.phase==='reply'?'须先在访贤授差':'本季会推前等不到回信')],
      [['吏部','兵部尚书是衔，督师是差。出镇的人不能同时替北京管部。'],['老营军官','换将可换印，前任欠下的军饷又算给谁？']],
      '沿史至崇祯元年四月，袁受督师蓟辽、兼督登莱天津军务之命。本局若未征袁，可以另作安排。')]
    default:{
      const troubled=m.riot, ongoing=m.negotiate
      const camp=troubled?docket('answer','宁远兵变，先保谁的性命','宁远守备','军前急报',
        m.riotCause+'。'+(ongoing?'前旨已准交涉，营中尚未放人。':'营中推来三名士卒，请给积欠，愿凭实领簿放还人质。')+'原有欠款不会因换将消失。',
        ongoing?'使者已奉旨核账，接下来如何处置？':'你给军前的第一句回话是什么？',[
          option('talk','护住出面的人，发到账的粮饷',(ongoing?'照前旨继续交涉。':'准许交涉。')+'须本次变后实领至少 4.5 万两且营粮尚余十日，逐日验收。'),
          option('coerce','以兵夺门，先保仓库','夺回仓门，伤亡加大，欠饷仍在。'+(ongoing?'原交涉令仍有效。':'')),
          option('delegate','交驻将便宜处置',fx.cao||fx.lu?'有可用的核册或护送人手，准验册交涉，主将获得更多自行处分权。':(ongoing?'改由驻将接手将中止原交涉。':'')+'无人能独立核册，军中不肯先放人。')],
        [['老军','只请把领过银的名册摊开，一队一队地点。'],['关门守吏','京师的车队纵然此刻起程，也不能明日到账。']],
        '《明史》记元年七月宁远兵变。此处依本局实情、欠账与来报生成。',ms(23)):
        docket('answer',m.riotEver?'乱后谁来销旧账':'宁远交秋，点兵请饷','宁远守备','实领册',
        '眼下营门仍有人值守。'+(m.riotEver?'前次哗变已息，但仍有失散之人。':'未见哗变。')+' 账上仍欠约 '+Number(m.arrears).toFixed(1)+' 个月，秋防要从值守兵中抽一队。有人提议先清被占的役，有人要他们一齐出哨。',
        '这队人留下办哪件事？',[
          option('roll','逐营实点，归还占役',fx.lu||fx.bi||fx.check?'有独立底册，守兵可归队，旧名仍可追查。':'独立底册不足，只能核一部分。'),
          option('sortie','放轻骑出关追踪',fx.cao?'曹变蛟领哨，能在敌骑临堡前报信。':'可补一条哨线，营中要多守一夜。'),
          option('rest','暂免远役，合营轮休','军心与驻防见好，关外消息依旧有限。')],
        [['户部','登极恩赏不能抵旧欠。'],['军前塘马','今夜出城，明早就少一队守门。']],
        '若本局压住兵变的诱因，就不重演哗变。本案为秋防拟议。',ms(23))
      const yuan=f.commander==='yuan'
      const contract=docket('accord',yuan?'平台问对，五年之约':cmd+'请定守期',cmd,yuan?'平台召对':'军前复疏',
        (yuan?'袁崇焕愿以五年为期。朝廷须照应军饷、器械、用人和调兵。四部之中，谁肯同他一道署名？':'你未授袁崇焕督师之权。'+cmd+'请示，今后以守住现有城堡为限，还是将防线再向外推？')+' 眼下四部会同程度为'+['各自为政','部分会同','有人联保'][fx.support]+'。',
        '这份约定，朝廷肯押上什么？',[
          option('promise',yuan?'许五年复辽，四部联署':'定三年进取，四部联署','列足饷、备械、用人、调兵四项。先占太仓 4 万为首期筹备，秋末据实查验。',silver(4)),
          option('hold','只约两年守关','现有兵马先守堡，少许一件大事，但不能替旧欠销账。'),
          option('open','不定死期，边将临机调兵','多一队机动，削弱中枢对调兵的约束。若军令不一，失散更多。')],
        [['户部','一年都许不下的事，如何替'+(yuan?'五':'三')+'年作保？'],['兵部','若从别镇抽兵，原来的城也要有人守。']],
        '史载袁于元年七月平台召对，提出四部配合。其他人不会代说袁的誓言。五季封卷只验首期条件，不能提前宣布复辽。')
      return [contract,camp]
    }
  }
}

function adjust(s,key,n){s.money[key]=Math.min(100, Math.max(0,s.money[key]+n))}
export function frontAct(s,id,pick,fx){
  const f=s.front,m=s.money
  if(id==='gate'){
    if(pick==='guard'){f.escort=2;return '马队改赴山海关接车，今冬之前的运单有护送。哨线仍空。'}
    if(pick==='scout'){f.scouts+=1;return '一队塘马向北出发，今冬多一路哨报。运车得另请接应。'}
    f.wall+=14;return '调回巡骑补上缺口，城防由五十四升至六十八，关外无人远探。'
  }
  if(id==='island'){
    if(pick==='ship'){m.treasury-=3;f.east='有援';f.scouts++;return '太仓支三万安船户。东江约定烽号，来年再有骑兵绕道，可从海上先报。'}
    if(pick==='audit'){
      const ok=fx.bi||fx.check
      if(ok){f.east='核实';f.scouts++;f.accord=1}
      else f.east='积压'
      return ok?'两册勾出随营家口，船得放行。东江继续传报，户部愿意同押军需。':'没有第二份可信名册，船户不肯认押。错过封冻前的航期，海哨停报。'
    }
    f.east='征用'; f.escort=3
    return '船北调至来春，关宁护运有人。东江船户散去，海上的塘报断了。'
  }
  if(id==='spring'){
    if(pick==='repair'){
      m.treasury-=2;f.wall+=16
      if(!fx.lu)adjust(s,'people',-6)
      return fx.lu?'支二万修堡。卢象升改派轮役，陕北来投的流户仍能归田。':'支二万补墙，强留流户充役。滞留者误了农时，民生减六。'
    }
    if(pick==='riders'){
      f.scouts+=fx.cao?2:1
      if(fx.cao)f.escort=4
      else f.wall-=6
      return fx.cao?'曹变蛟分骑探路，探明两处渡口，护运延至夏末。':'斥候见到浅滩的蹄印，哨线多一路。抽走堡丁，城防减六。'
    }
    m.treasury-=3;f.guns=fx.xu?2:1
    return '支三万整修旧炮。'+(fx.xu?'徐光启另验药料，两支炮队可用。':'只够配齐一队炮手。')
  }
  if(id==='command'){
    f.commander=pick
    f.delay=pick==='wang'?0:(fx.support===0?13:6)+(fx.check?0:5)
    f.commandDay=m.day+1
    f.handoverDay=f.delay?m.day+f.delay:0
    f.supportAtOrder=fx.support
    return pick==='wang'?'原关防照旧，王之臣续守。各镇仍各有印，跨镇调兵须再会同。':
      '第'+f.commandDay+'日敕授'+captains[pick]+'。交接需 '+f.delay+' 日，第'+f.handoverDay+'日交印。其间王之臣照旧令守关。'+(pick==='yuan'?'秋季请至平台面议四部之责。':'核册差遣照旧，临机调兵待秋议。')
  }
  if(id==='accord'){
    f.plan=pick
    if(pick==='promise'){m.treasury-=4;return '太仓锁定并支出四万首期备办。秋末按实领、试炮、任职与援路分别查验。'}
    if(pick==='open'){s.court.seal=Math.max(0,s.court.seal-6);return '前线可自行换防，皇命效力减六。军令若冲突，事后须逐营查问。'}
    f.wall=Math.min(100,f.wall+7);return '兵力收回堡内，城防加七。此后两年先以粮路与据点核功。'
  }
  if(id==='answer'){
    const ongoing=m.negotiate
    f.response=pick
    if(pick==='talk'||pick==='delegate'){
      m.negotiate=pick==='talk'||!!(fx.cao||fx.lu)
      if(pick==='delegate')s.court.seal=Math.max(0,s.court.seal-4)
      return m.negotiate?'准推代表核账，粮饷达标方可放人。':(ongoing?'驻将接手，原交涉中止。':'')+'营中递出一句话，谁替我们验账？交涉尚无着落。'
    }
    if(pick==='coerce'){f.lost+=280;adjust(s,'morale',-8);return '仓门夺回，营中二百八十人死伤失散。欠饷仍在，军心减八。'}
    if(pick==='roll'){
      const gained=fx.lu===2?10:fx.lu||fx.check||fx.bi?8:2
      f.wall=Math.min(100,f.wall+gained)
      return (gained===10?'卢象升按乡递簿跨站点还占役。':gained===8?'两本实册相符，收回占役。':'旧册不全，只点到一小队。')+'城防加'+gained+'。'
    }
    if(pick==='sortie'){f.scouts+=fx.cao?2:1;adjust(s,'morale',-3);return '军心减三。'+(fx.cao?'曹变蛟前出，探得敌军两处营火。':'哨骑摸明一路敌情。')}
    adjust(s,'morale',6);return '守兵轮休，军心恢复六点。旧欠须另发，不以休沐抵饷。'
  }
  throw Error('无此边案')
}
export function guardLevel(s){
  const f=s.front
  return (f.escort>=s.turn?1:0)+(f.used.includes('relay')?1:0)
}
export function frontActions(s){
  const f=s.front
  return [
    ...(s.money.riot&&!s.money.negotiate&&s.turn<5?[{id:'parley',label:'即遣使赴宁远抚军',desc:'准营中推人对账，不必等到秋议。须另拨粮饷，乱后实领一月饷、营有十日粮才能安定。'}]:[]),
    {id:'relay',label:'借调驿马接车',desc:'支内帑 2 万。本季新开官道运单免等接应四日，海运免另雇护航。旧单不改。',disabled:s.money.inner<2?'内帑不足':''},
    {id:'post',label:'添设烽堠',desc:'太仓支 2 万，常设烽堠添一路，今后各季都能报信。与斥候合计，绕袭时两路可先报，三路可多派接应。',disabled:f.scouts>=4?'哨路已密':s.money.treasury<2?'太仓不足':''},
    {id:'join',label:'召四部同押',desc:'亲自追问供饷、备械、推人与选将的担保人。本季增加一重协力。',disabled:''}
  ].filter(a=>!f.used.includes(a.id))
}
export function frontExtra(s,id){
  const f=s.front
  f.used.push(id)
  if(id==='parley'){s.money.negotiate=true;return '准军中推代表受抚。皇帝允诺先核实领，仍须发银送粮。'}
  if(id==='relay'){s.money.inner-=2;return '内帑付二万。添马出京，已发的旧车仍走原路。'}
  if(id==='post'){s.money.treasury-=2;f.scouts++;f.posts++;return '太仓支二万，边墙外多了一处可以换马的哨站。'}
  return '四部各领一份同文底稿，仅本季承担共同办理的责任。'
}
function frontGuarantees(s,fx){
  const f=s.front
  return [
    ['户部',s.money.arrears<=1,'旧欠不逾一月'],
    ['工部',f.guns>=1,'有验过的炮队'],
    ['吏部',f.delay<=10||!!fx.lu,'如期交人或有人代办'],
    ['兵部',fx.support>=1&&warningCount(f,fx)>=1,'能调兵且有哨引路']
  ]
}

export function promiseProgress(s,fx){
  const f=s.front
  const guns='工部现有合格炮队'+f.guns+'支。'
  if(f.plan!=='promise')return guns+(f.plan?'秋议未许四部联署之约。':'四部进取之约尚未签订。')
  if(s.finished)return guns+'秋末实核，'+f.guarantees.map(([who,ok,why])=>who+(ok?'兑现':'未兑现')+'「'+why+'」').join('，')+'。'
  // Only advance a copy of the accounts. No battle or additional orders are assumed.
  const estimate=structuredClone(s)
  ledgerEnd(estimate,fx)
  const check=frontGuarantees(estimate,fx)
  const missing=check.filter(([,ok])=>!ok).map(([who])=>who)
  const details=[
    '户部今日欠饷'+Number(s.money.arrears.toFixed(2))+'月，按已批运单秋末预计欠'+Number(estimate.money.arrears.toFixed(2))+'月，限一月',
    '工部须验过至少一支炮队'+(f.guns?'':'，还差1支'),
    '吏部交印用'+f.delay+'日，限十日'+(fx.lu?'，另有卢象升代办':'，无人代办'),
    '兵部协力'+fx.support+'重、哨报'+warningCount(f,fx)+'路，须各有其一'
  ]
  return guns+'四部首期第'+estimate.money.day+'日据实查验。'+(missing.length?'照此预计未兑现的是'+missing.join('、')+'。':'照此预计四项均可兑现。')+details.join('。')+'。'
}

// Seasonal readiness is measured after disbursements. A report cannot turn
// approved funds into delivered rations, or transfer command retroactively.
export function frontEnd(s,fx){
  const f=s.front,m=s.money,n=[]
  const strength= Math.round(30*Math.max(0,1-f.lost/30000)*(0.5+m.morale/200)*
    (m.campGrain<=0?0.55:1)*(m.riot?0.58:1)*(1+f.wall*0.0035)*
    (1+Math.min(f.guns,2)*0.06)*(f.delay>10&&s.turn===4?0.85:1))
  const warning=warningCount(f,fx)
  f.watches.push({strength,warning})
  if(s.turn===4&&f.delay)n.push('第'+f.commandDay+'日敕命下达，王之臣照旧令守关。第'+f.handoverDay+'日'+captains[f.commander]+'接印，用去 '+f.delay+' 日。'+(f.delay>10?'两道换防令错开，本季可用兵力打了折扣。':'换防已合上。'))
  if(s.turn===5){
    // The opponent reacts to the preceding summer's disposition.
    const summer=f.watches[3]
    const flank=summer.strength>=25
    const standDown=summer.strength>=28&&summer.warning>=4&&warning>=4&&strength>=26
    const raiders=flank?22:28
    const benefit=f.commander==='sun'?2+fx.sun:f.commander==='yuan'?fx.support*2:1
    const effective=strength+benefit+(flank?Math.min(6,warning*2)-5:Math.min(2,warning))
      +(f.plan==='open'?(fx.support?3:-3):0)
    const margin=effective-raiders
    f.lost+=standDown?0:margin>=4?80:margin>=0?340:margin>=-5?1200:2800
    f.attack=standDown?'夏日各堡粮足、烽堠相望，秋哨又已提前示警。后金哨骑没有找到缺口，退回塞外。':
      (flank?'后金见夏防有备，绕边墙探粮道。':'后金见守备松动，压向前堡。')+
      (flank&&warning>=2?'哨骑先行示警。':'')+
      (margin>=4?'接应得及，敌骑退走。':margin>=0?'力战守住营门。':margin>=-5?'丢了沿途一处粮站。':'一座前堡失守，余众退回宁远。')
    f.line=standDown?'未战而退敌':margin>=4?'哨路无失':margin>=0?'守住营门':margin>=-5?'粮站被破':'前堡失守'
    f.test=(standDown?'未接战。':'秋防推演 · 防守折合 '+effective+' 千，对方 '+raiders+' 千。')+'全季死伤失散 '+f.lost+' 人。'
    n.push(f.attack+f.test)
    if(f.plan==='promise'){
      f.guarantees=frontGuarantees(s,fx)
      const ok=f.guarantees.filter(g=>g[1]).length
      s.trust+=ok===4?6:-(4-ok)*3
      n.push('四部首期办到 '+ok+' 项。'+f.guarantees.map(([who,pass,why])=>who+(pass?'做到':'未做到')+'「'+why+'」').join('，')+'。')
    }
  }
  f.used=[]
  return n
}
export function frontReport(s,fx){
  const f=s.front, command=frontCommand(s)
  return [
    {title:'关宁 · '+captains[command.current],text:command.text+(fx.sun?sunAuthority(s):'')+
      '城防 '+f.wall+' / 100，合格炮队 '+f.guns+' 支。'+scoutReport(s,fx)+(f.east?'东江船务 · '+f.east+'。':'')},
    {title:'护运与调兵',text:(fx.guard||fx.cao?'新单已有护运，官道免等接应，海运免另雇护航。':'新单尚无护运，官道须另等四日，海运须另雇护航。')+'四部协力 '+fx.support+' / 2。调人或加驿，宜先于开单。'},
    {title:'秋防推演',text:f.attack?f.attack+f.test:'后金会照夏天的守备选路。堡强则防其绕行，堡弱则防其攻坚。粮尽、军乱都会折损可用兵。'},
    ...(f.plan==='promise'?[{title:'四部首期履约',text:promiseProgress(s,fx)}]:[]),
  ]
}
