// 这是一组本局拟答。远在军中、乡里的当事人由当朝臣工讨论，不能隔空入殿。
import { effects, pending, play } from './game.mjs'
import { talentList, sunReviewCost, leisureTip } from './talent.mjs'
import { frontCommand, scoutReport, sunAuthority, promiseProgress } from './frontier.mjs'
import { hasPayReview, loanProgress, wageProgress, wageReceipt } from './ledger.mjs'
import { interpret } from './rescript.mjs'

export function roster(s) {
  const c = s.court
  const entries = []
  const add = (id, name, role, profile) => entries.push({ id, name, role, profile })
  if (c.chief === '黄立极') add('huang', '黄立极', '内阁首辅', '能续签旧稿，也要保住原来联署的人。')
  if (c.chief === '阁臣代署') add('acting', '署阁大学士', '暂领阁务', '先收交单，旧署名请原任答辩。')
  else add('shi', '施凤来', c.chief === '施凤来' ? '内阁首辅' : '内阁大学士', '熟悉旧章，肯催新票，怕兼负前任旧账。')
  if (c.secretary === '王体乾') add('wangti', '王体乾', '司礼监掌印', '管章奏出入。肯守宫门，未必肯交出经手人。')
  if (['秉笔兼督东厂', '只督东厂', '只留秉笔'].includes(c.wei)) {
    add('wei', '魏忠贤', c.wei === '只留秉笔' ? '司礼监秉笔' : c.wei, c.factory === '魏忠贤'
      ? '恃君命和旧人催办，力保值房旧属。' : '已交厂印。可以递话，无权发厂令。')
  }
  if (['兼掌两署', '仅掌兵部'].includes(c.cui)) {
    add('cui', '崔呈秀', c.cui === '兼掌两署' ? '兵部尚书兼左都御史' : '兵部尚书', '肯替部将争兵马，怕旧册改笔牵出经手官。')
  }
  // 只用开局能确定的堂官，过了所知任期交给在署经办。征询毕自严不等于把部印给他。
  if (s.turn <= 2) add('guo', '郭允厚', '户部尚书', '护太仓常项，不肯拿关库的收单替营兵销账。')
  add('revenue', '户部郎中', '经饷司官', '太仓、内帑和新饷分账，经手人要对实领负责。')
  add('war', '兵部郎中', '职方司', '顾原营防守，索兵额、还马簿和明确的辖界。')
  add('personnel', '吏部郎中', '文选司', '按履历核人，愿办试差，不肯无保越授。')
  add('works', '工部主事', '营缮司', '关心仓房、火器、工费与役夫。')
  add('censor', '兵科给事中', '科道', '敢问谁保举、谁复核，重视原卷和回执。')
  add('attendant', '御前近侍', '内廷传宣', '先保御前安危，可另递一件密报，不能凭口信调银。')
  if (s.talent.yuan.phase === 'here' && (s.front.commander === 'yuan' || !s.decisions.some(d => d.id === 'command') && s.turn <= 4)) {
    const role = s.front.commander !== 'yuan' ? '奉召抵京，候议辽事' : frontCommand(s).left ? '奉命督师，尚未接印' : '督师已接印，候对'
    add('yuan', '袁崇焕', role, '谈守边须一同议饷械、举人和调兵。' + frontCommand(s).text)
  }
  return entries
}

const cnDates = ['', '天启七年秋', '天启七年冬', '崇祯元年春', '崇祯元年夏', '崇祯元年秋']
const cnNames = { lu: '卢象升', cao: '曹变蛟', yuan: '袁崇焕', bi: '毕自严', xu: '徐光启', sun: '孙承宗' }
const cnRules = [
  ['lu', /[卢盧]象[升昇]|卢卿|卢大人|卢曹|卢、曹|天雄军/],
  ['cao', /曹[变變]蛟|曹文[诏詔]|曹卿|曹将军|卢曹|卢、曹/],
  ['case', /改笔|改名|功次|军功册|书手|连坐|功名|照抄|受审|免坐/],
  ['cui', /崔呈秀|崔尚书|两印|都察院|兼掌/],
  ['wei', /魏忠贤|魏珰|九千岁|追逮|安置|钱嘉征|凤阳|阜城/],
  ['seal', /王体乾|魏公公|太监|阉党|掌印|内官|秉笔|宦官|厂卫|厂印|司礼监|宫门|东厂|护驾|密报/],
  ['desk', /换相|首辅|内阁|施凤来|黄立极|票拟|拟票|交接|交割|插队/],
  ['pact', /四部|会签|联保|具保|担保|五年|复辽|守期|联署/],
  ['village', /赈|百姓|种粮|修渠|秋收|陕北|陕西|旱|灾|饥民|流民|民生|农时|春耕/],
  ['riot', /兵变|聚哗|哗变|营门|抚军|人质/],
  ['reward', /边赏|赏银|恩赏|登极|五十四万|四十二万|犒赏/],
  ['island', /东江|皮岛|毛文龙|登莱/],
  ['bi', /毕自严/], ['xu', /徐光启/], ['sun', /孙承宗/], ['yuan', /袁崇焕|袁督师|王之臣|督辽|督师|关宁|辽东/],
  ['transport', /运道|粮车|军粮|海运|邻镇|借粮|漕运|粮草|粮道|船|仓粮/],
  ['pay', /欠饷|军饷|营饷|太仓|内帑|新饷|国库|库银|领状|收单|借商|民欠|欠银|银两|钱粮|核饷|对册/],
  ['front', /关外|秋防|边防|骑兵|探马|堡|兵力|哨骑|战守|出兵|火炮|驻防|军情|远哨|哨线|哨路|烽堠|斥候/],
]
const cnCases = {
  palaceGate: 'seal', palaceDesk: 'desk', palaceCui: 'cui', palaceWei: 'wei', palaceRegister: 'case',
  palaceGuarantee: 'pact', palaceReckon: 'case', gate: 'front', island: 'island', spring: 'front', command: 'yuan',
  accord: 'pact', answer: 'riot', 'led-reward': 'reward', 'led-proof': 'pay', 'led-famine': 'village',
  'led-seed': 'village', 'led-spring': 'transport', 'led-road': 'transport', 'led-roll': 'pay',
  'led-autumn': 'village', 'led-payday': 'pay',
}
const cnNum = n => Number(n.toFixed(2))

function cnRecognize(text) {
  if (/太仓|内帑|新饷|国库|库银/.test(text) && /多少|几两|几万|几何|余银|余额|尚余|还剩|可支/.test(text)) return 'pay'
  if (/孙承宗/.test(text) && /接援|出堡|交印|接印|节制/.test(text)) return 'sun'
  if (/远哨|哨线|哨路|烽堠|斥候/.test(text)) return 'front'
  if (/关宁听谁节制/.test(text) || /交印|接印/.test(text) && !/厂|卫|魏|崔|司礼/.test(text)) return 'yuan'
  if (/袁崇[焕煥]|袁督师|袁卿/.test(text) && /到京|抵京|来京|进京|入朝|发召|召回|征召|召见|问策|方略/.test(text)) return 'arrival'
  // “这两人谁肯担保”中的担保并非另议四部联保。
  text = text.replace(/谁[来肯作]?担保/g, '')
  const topics = cnRules.filter(([, match]) => match.test(text)).map(([key]) => key)
  return topics.includes('lu') && topics.includes('cao') ? 'pair' : topics[0]
}

function cnQuestion(text) {
  text = text.replace(/[盧卢]象[昇升]/g, '卢象升').replace(/曹變蛟/g, '曹变蛟').replace(/袁崇煥/g, '袁崇焕')
    .replace(/孫承宗/g, '孙承宗').replace(/畢自嚴/g, '毕自严').replace(/徐光啟/g, '徐光启')
  const subject = cnRecognize(text)
  if (!subject) return
  const named = Object.keys(cnNames).filter(id => text.includes(cnNames[id]))
    .sort((a, b) => text.indexOf(cnNames[a]) - text.indexOf(cnNames[b]))
  return { subject, named, text }
}

function cnSubject(s, ctx) {
  const text = ctx.text || ''
  const current = cnQuestion(text)
  if (current) return current
  const history = (ctx.history || []).filter(row => row.id === 'emperor')
  const prior = history.map(row => cnQuestion(row.text)).filter(Boolean).at(-1)
  const orders = (ctx.orders || []).map(cnQuestion).filter(Boolean)
  const follow = /二人|二位|两人|他俩|他们|此人|此议|昨日|之前|接着|上次|然后|再议|旧旨|前旨|接下来|谁[来肯作]?担保|试差|转任|破格|回执/.test(text)
  if (follow && (prior || orders.length)) return prior || orders.at(-1)
  const commands = (ctx.cmds || []).map(cmd => cmd[1])
  const named = commands.filter(id => Object.hasOwn(cnNames, id))
  if (named.length) return { subject: named.includes('lu') && named.includes('cao') ? 'pair' : named[0], named, text }
  if (prior) return prior
  const draft = ctx.draft && cnQuestion(ctx.draft)
  if (draft) return draft
  if (ctx.target === 'wei' || ctx.target === 'cui' || ctx.target === 'yuan') return { subject: ctx.target }
  const id = commands.find(a => Object.hasOwn(cnCases, a)) || pending(s)?.id
  return { subject: cnCases[id] || 'pay' }
}

function cnLead(s) {
  return s.court.chief === '黄立极' ? 'huang' : s.court.chief === '施凤来' ? 'shi' : 'acting'
}

// 从当前访贤阶段取答。指到远任官时仍由查履历、管借马的官员入对。
function cnPair(s, who, next = false) {
  const isLu = who === 'lu'
  const r = s.talent[who]
  const name = cnNames[who]
  const person = talentList(s).find(p => p.id === who)
  const planned = person.actions.find(a => a.id === 'promote')
  const job = isLu ? '分段轮递、兼办乡防' : '轮派前哨、全程护运'
  if (r.phase === 'idle') {
    if (s.turn === 5) return name + '尚未寻访。今秋才发文，回信最快也在入冬，赶不上眼前这一仗。'
    const where = isLu ? '请循户部旧籍，到大名一带访卢象升。待他回书，再拿一乡的丁册试排急递。' :
      '请曹文诏按营册保荐其侄曹变蛟。待原营应允，先借一哨马探路护车。'
    const limit = isLu ? '会查丁册，尚不能凭这点履历授他统军。' : '荐书能验明身份，拨马仍要原将签字。'
    return (next ? limit + where : where + limit) + (s.ap ? '今日发文，' + cnDates[s.turn + 1] + '才有回音。' : '今日余暇已尽，尚未发访书。')
  }
  if (r.phase === 'looking') return name + '的访书已经发了，' + cnDates[r.due] + '才有回音。' +
    (isLu ? '这几日可先查一户是否在两站重当徭役，不能把他算作在任。' : '原营还没交马，眼下的粮车须另派接应。')
  if (r.phase === 'reply') {
    const trial = isLu ? '卢象升已回书。一乡试递不另支银，季末查交接簿。' : '曹变蛟有了回书。试借一哨探路，' + (s.money.treasury >= 1 ? '太仓支一万两，季末查还马簿。' : '太仓不足一万两，眼下办不成。')
    const blocked = person.actions.find(a => a.id === 'warrant')?.disabled
    const direct = blocked ? '破格专委办不到，' + blocked + '。' :
      '若破格专委，太仓支二万两，' + (isLu ? '皇命减五，乡里守约也要损三分。' : '原营上疏争马，皇命减六。')
    return (next ? direct + trial : trial + direct)
  }
  if (r.phase === 'trial') return name + '正在试差。' + (isLu ? '只借一乡传递军报，逐站留名。' : '借的是一哨骑兵，逐匹有号。') +
    '季末才交回执。今日不能拿尚未到手的凭据请转任。'
  if (r.phase === 'proof') {
    const result = isLu ? '卢象升的回执查出一户被两站重派。' : '曹变蛟已报出车队宿处、险隘，借马照册归还。'
    if (planned?.disabled) return result + planned.disabled + '。' + (person.actions.some(a => a.id === 'mediate') ? '可召原管官来会勘，联署后再议转任。' : '仍照试差办。')
    return result + (r.signed ? '原管官已经会签。' : '') + '可凭回执转任，' + (isLu ? '太仓另支一万两。' : '不另支银。') + '限他' + job + '。'
  }
  return name + (r.phase === 'direct' ? '已奉特旨，原管官的异议还在，季末验回执。' : '已正式任事。') +
    '所领是' + job + '。' + (isLu ? '可按册轮役，不能调走一镇兵。' : '有险先报，马匹仍须逐骑交还。')
}

function cnTalent(s, id) {
  const person = talentList(s).find(item => item.id === id)
  const moves = person.actions.filter(a => !a.disabled).map(a => a.label)
  const future = person.actions.length && !moves.length ? '眼下受阻，' + person.actions[0].disabled + '。' : ''
  return person.name + '，' + person.role + '。' + person.detail +
    (moves.length ? '可议' + moves.join('、') + '。' : future)
}

function cnBalances(m) {
  return '太仓' + cnNum(m.treasury) + '万，内帑' + cnNum(m.inner) + '万，新饷' + cnNum(m.military) + '万。'
}

// 只把问价前的完整办差语句送去试算。余暇不足仍可问价，核旨时照常逐条验收。
function cnQuote(s, text) {
  const end = text.search(/多少|几次|几两|几万|几何|余暇|费用|开销|成本|耗银|够不够/)
  if (end <= 0) return
  const order = text.slice(0, end).replace(/^(?:请问|朕问|若要|若|如果|假如|想要|朕想)/, '')
    .replace(/(?:动用|扣|用|支|花)(?:新饷|内帑|太仓)(?:银两?)?$/, '')
    .replace(/(?:一共|总共|合计|共计|总计|共|总)?(?:(?:还|尚)(?:差|缺)?|缺)?(?:需要|需|须|要|得)?(?:花费|用去|花|耗|用|动用|支出|扣|支)?$/, '')
    .replace(/[,;。]$/, '')
    .replace(/发((?:军|营)?饷)(?:之后|以后|后|再)(?=再|对册|核册|派人|遣人|赴营)/, '发$1,')
    .replace(/(^|,)(再)?(?:对册|核册)$/, '$1$2赴营对册')
  if (!order || order.length > 360) return
  const scratch = { ...s, ap: 5 }
  const result = interpret(scratch, order)
  if (!result.cmds.length) {
    if (!result.blocked || !/发(?:军|营)?饷|对册|赴营/.test(order)) return
    if (/本季应发已尽数列票|本季已经办过/.test(result.notes.join(''))) return wageProgress(s.money)
    return result.notes.join('') + cnBalances(s.money)
  }
  return cnEstimate(s, scratch, result.cmds)
}

function cnEstimate(s, scratch, cmds) {
  const funds = [['military', '新饷'], ['treasury', '太仓'], ['inner', '内帑']]
  const payments = []
  let preview = scratch
  for (const cmd of cmds) {
    const before = preview.money
    preview = play(preview, cmd)
    for (const [key, name] of funds) {
      const amount = cnNum(before[key] - preview.money[key])
      if (amount > 0) payments.push(name + '支' + amount + '万两')
    }
  }
  const ap = scratch.ap - preview.ap
  const left = s.ap < ap ? '余暇还差' + (ap - s.ap) + '次' : '尚余' + (s.ap - ap) + '次'
  const balance = funds.filter(([key]) => preview.money[key] !== s.money[key])
    .map(([key, name]) => name + cnNum(s.money[key]) + '万→' + cnNum(preview.money[key]) + '万')
  const receipts = preview.decisions.slice(s.decisions.length)
  const actions = receipts.map(d => (s.talent[d.id] ? d.title : '') + d.label).join('、')
  const dates = receipts.filter(d => /第\d+日/.test(d.reply)).map(d => d.reply.replace(/^新饷支[^，]+，/, '')).join('')
  const accord = receipts.find(d => d.id === 'accord')
  const choice = ap > s.ap && s.turn === 1 && /卢象升/.test(actions) && /曹变蛟/.test(actions) ? leisureTip(s) : ''
  return '若办「' + actions + '」，' + (payments.join('、') || '不另支银') + '，需余暇' + ap + '次，' + left + '。' +
    (balance.length ? balance.join('，') + '。' : '') + dates + wageReceipt(preview.money, s.money.orders.length) +
    (dates ? '此为拟办日期，未据此销账。' : '') + (accord ? accord.reply : '') + choice
}

// 追问只承接上一次明确问话，新题不能被旧旨或先前答复抢走。
export function accountAnswer(s, ctx) {
  const tidy = str => (str || '').normalize('NFKC').replace(/\s/g, '').replace(/孫承宗/g, '孙承宗')
  const question = tidy(ctx.text)
  const follow = /^(?:那|这事|这笔|此事|再问|到底|现在|如今|究竟)*(?:还差|尚缺|还缺|还要|还需|还得|还欠|差|缺|需|还剩|要|用|花|得花)?(?:多少|几万|几两|几次|几支|几何)(?:银两|银子|银|钱|两|次|余暇|万石|粮|支)?[?。呢]*$/
  const prior = (ctx.history || []).findLast(row => row.id === 'emperor' && !follow.test(tidy(row.text)))
  const topic = follow.test(question) ? tidy(prior?.text || ctx.draft || ctx.orders?.at(-1)) : ''
  const text = topic ? topic.replace(/[?。]+$/, '') + ',' + question : question
  const fact = (id, stance, text) => text && { id, stance, text }
  const cmds = ctx.cmds || []
  if (cmds.some(c => c[1] === 'finance') && cmds.some(c => c[1] === 'accord')) {
    return fact('revenue', '合核两案', cnEstimate(s, s, cmds))
  }
  if (/合格炮|炮队|试炮|火炮/.test(text) && /几支|几队|多少|有无|有几|合格|缺|验过/.test(text) ||
      /四部|五年之约|三年之约|联署|工部/.test(text) && /兑现|履约|失约|缺|办到|办成|办妥|进度|达标|还差|做到了|交付|验收/.test(text)) {
    return fact('works', '核四部', promiseProgress(s, effects(s)))
  }
  if (/邻镇|借粮|归粮|还粮|借券|购还/.test(text) && /多少|几万|几何|还差|几时|何日|哪天|到仓|抵仓|在途|候车|销券|启运|还了|还清|还上|欠|进度|钱|余银|银两|用银|几日/.test(text)) {
    return fact('revenue', '核借券', loanProgress(s, effects(s)))
  }
  const cost = /多少|几万|几两|几次|几何|费用|耗银|开销|成本|余暇|还差|够不够/.test(text)
  if (cost && /孙承宗|孙阁老|孙卿/.test(text) && /核册|联核|各堡|扩核|一堡|转任/.test(text)) {
    return fact('personnel', '核差费', sunReviewCost(s))
  }
  if (/饷车|营饷|军饷|发饷|对册/.test(text) && /到营|抵营|候车|在途|到了|何日|哪天|几时|实领|已发|发了|领了|领到|进度|还欠|领状|回单/.test(text) && !/需|须|开销|余暇/.test(text)) {
    return fact('revenue', '据路单', wageProgress(s.money))
  }
  if (cost) {
    const estimate = cnQuote(s, text)
    if (/守费|扩核|联核各堡/.test(text) && effects(s).sun) return fact('revenue', '分核两案', (estimate || '') + sunReviewCost(s))
    return fact('revenue', '先核开销', estimate)
  }
}

function cnOpinions(s, ctx, subject, repeated) {
  const lines = []
  const add = (id, stance, text) => lines.push({ id, stance, text })
  const c = s.court, m = s.money, f = s.front, fx = effects(s)
  const lead = cnLead(s)
  const command = frontCommand(s)
  const food = Math.floor(m.campGrain * 10)
  const checked = hasPayReview(fx)
  const delayed = c.handover < 4
  const villagers = '县仓余' + cnNum(m.store) + '万石，尚有' + m.residents + '口在乡。'
  switch (subject) {
    case 'lu':
    case 'cao':
    case 'pair': {
      const both = subject === 'pair'
      const title = both ? '卢象升、曹变蛟' : cnNames[subject]
      const idle = ['lu', 'cao'].filter(id => (both || subject === id) && s.talent[id].phase === 'idle').length
      const ask = ctx.text || ''
      const worry = /谁[来肯作]?担保|反对|隐忧|利害|牵制|阻挠|掣肘|何弊|谁不肯/.test(ask)
      const levy = /军饷|费用|几两|花钱|多少银|破格/.test(ask)
      if (subject === 'cao' && /曹文[诏詔]/.test(ask) && !/曹[变變]蛟/.test(ask)) {
        add('war', '辨叔侄', '曹文诏是曹变蛟的叔父。托叔父保荐其侄，与征叔父为将是两件事。手里这封访书只为寻曹变蛟。')
        add('personnel', '请指名', '若要用的是曹文诏，请别把侄儿的差遣开在叔父名下。')
        break
      }
      if (worry || repeated) {
        add('censor', '追问荐主', subject === 'lu'
          ? '卢象升递来的簿子，最好由邻保核一遍。若让派差的里长自己具结，挨两回差的仍是穷户。'
          : '曹文诏可以担保曹变蛟的来历，却不能替原营画押交马。若教叔侄自己点还，臣不肯签。')
      }
      if (both || subject === 'lu') add('personnel', '核履历', cnPair(s, 'lu', repeated || levy))
      if (both || subject === 'cao') add('war', '核营册', cnPair(s, 'cao', repeated || levy))
      const objection = both ? '卢若把递送的人点走，曹又把接车的马借尽，下一封塘报谁送？请把两人的交接处写在同一张路单上。'
        : subject === 'lu' ? '卢象升排役，最怕里长把富户从丁册上抹去。请抽问两站之间的脚夫，看一户到底走了几趟。'
          : '曹变蛟的保举若只凭叔父，万一还马少了两匹，也由他叔父来验么？请原将另派一人点数。'
      if (!worry && !repeated) add('censor', '请留反证', objection)
      const timing = idle && s.turn < 5 ? '尚有' + (idle === 2 ? '两' : '一') + '人待访，每人须费一次余暇。' + (s.ap < idle ? '今日余暇不足，须分先后。' : '可发访书，不能当日授职。')
        : '请逐件验过来文。未持兵符，不能据一纸荐书改换主将。'
      add(lead, '分差', title + (both ? '可各就所长。' : '须明列职分。') + timing)
      add('cui', '保原营', '职方司肯借路引。' + (subject === 'lu' ? '卢象升只能查谁当役，不能借此点兵。' : '曹变蛟若借哨马，先写明何日交还，否则原营遇警，仍要臣领罪。'))
      add('revenue', '核费用', '太仓余' + cnNum(m.treasury) + '万两。' + (idle ? '访书不另支银。' : '') +
        '试差与破格是两项办法，勿为同一人支两道钱。')
      break
    }
    case 'desk':
      add(lead, '先定次序', '眼下新票约' + fx.days + '日拟成。' + (delayed ? '四项只交了' + c.handover + '项。催臣落笔容易，谁在旧稿上画过押，还要两房对单。' : '旧稿齐全，若急件居首，排在前头的旧案就得让路。'))
      add('revenue', '不代销账', '阁中谁执笔，臣都照旨接票。太仓只有' + cnNum(m.treasury) + '万两，已发走的车也不能倒回京来重换印。')
      add('censor', '追旧签', c.oldBond ? '陛下许过黄立极先申辩。倘若只凭署名停差，往后谁还肯先交底稿？' : '黄立极与施凤来同在旧阁办过事。只看新稿的署名，便查不出旧案的经手人。')
      if (lead !== 'shi') add('shi', '请交卷', '臣可替一时之急，印信、底册、旧稿、书手仍须依次交割。')
      break
    case 'seal':
    case 'wei':
      add('wei', '自陈', (c.factory === '魏忠贤' ? '奴婢催得动厂里的人，全凭陛下这颗印。若要臣今日交印，明日再去提人，谁肯奉命？' :
        '厂印既交，奴婢只能递话，不能提人。') + '旧日值房里也有奉命照抄的，请许他们分说。')
      add('wangti', '请分印', '奴婢掌司礼监印。厂中换了人，章奏仍过这双手。要验奴婢有无漏读，便将原疏同节略当面一比。')
      add('attendant', '请验符', '宫门认陛下的符牌，夜里来取密报，牌不合，奴婢就不放人。原报少了哪一页，得另找缮写的书手。')
      add('censor', '另取旁证', '魏忠贤' + c.wei + '，东厂' + (c.factory === '封存' ? '的印已封存。' : '由' + c.factory + '办差。') +
        (c.wei === '已故' ? '死者不能再问。请查旧卷与经手人。' : '旧人还可传话。查他的旧案，怎好让同一班人收证又写勘结？'))
      add(lead, '先问消息', c.wei === '发往凤阳' ? (c.guards ? '已另遣人护送。须等沿途收管的回文。' : c.tip ? '有人先见了逮令，若要留待对质，须赶快另派护送。' : '两处值房都换了人，先等追逮回报。') : '先看奉命办差的印在谁手里，再看谁能在发文前一刻把消息递出去。')
      break
    case 'cui':
      add('cui', '请留部务', '臣愿答所劾。若兵部也须今日交印，今夜三道急报，敢问由谁署发？')
      add('censor', '请回避', '崔呈秀' + c.cui + '。' + (c.cui === '兼掌两署' ? '兵部呈册，都察院会勘，两印俱归一人，两份供词只抵一份。' : '部与院既已分署，还要找当日改笔的人。'))
      add('war', '请交旧稿', '侍郎能先发急件，往年核下的军功却须旧经手人交出底稿。若人已不在，更不可拿抄件代签。')
      add(lead, '分办', '调兵、覆核本可两人分任。让参劾者列出哪一笔有疑，不能因一页涂改将满部军令压住。')
      break
    case 'case':
      add('censor', '核原卷', '眼下军功册' + c.register + '，书手' + c.witness + '。' +
        (c.register === '原底' && c.separate ? '已有两路可验功次。即使名次确曾挪动，何人授意还须另查。' : '照同一张节略抄十份，也没有第二名证人。请取原底和关外另报。'))
      add(lead, '分罪', (c.pledged ? '陛下亲许过照抄免坐。' : '若认出笔迹就得坐罪，谁还肯开口？') + '照抄、动笔、授意须分开讯问。')
      add('war', '为军士请', c.finding ? '案上所记是“' + c.finding + '”。未见实领，不能替营兵销账。' : '军士候一回核功，误一回归营。请先办册上可核的，问罪另留一卷。')
      break
    case 'pact':
      add('yuan', '请四部应承', '若问臣复辽之期，请户部先定饷，工部定械，吏、兵二部定用人与调兵。四件缺一，臣到了关外也只能写催文。')
      add(lead, '量力担保', '眼下' + ['各部尚各自为政', '只有部分衙门肯联署', '已有联保'][fx.support] + '。' + (c.joint === '首辅具保' ? '具结在臣名下，若旧册有误，臣须撤保待问。' : '四部各认一件，日后才能按名追问。'))
      add('revenue', '先计首期', '太仓' + cnNum(m.treasury) + '万两。' + (s.turn === 5 && f.plan === '' ? '若许进取，先要四万筹备。' : '') + '宁远旧饷尚欠' + cnNum(m.wagesDue) + '万，不能算在新约里一笔勾销。')
      add('war', '请限调兵', '抽一营补前线，原堡便少一营人。请把谁准调兵、谁补缺口，分写两行。')
      break
    case 'bi':
    case 'xu':
    case 'sun':
    case 'yuan':
      if (subject === 'yuan') add('yuan', '分清节制', f.commander !== 'yuan'
        ? '臣已奉召到京，尚无调兵权。关宁仍听王之臣节制。'
        : command.left ? '臣已奉命，尚需 ' + command.left + ' 日接印。今日军令仍出王之臣。'
          : '臣已于第' + f.handoverDay + '日接印，关宁军令由臣署发。饷械还须各部接济。')
      add('personnel', '据履历', cnTalent(s, subject))
      add(subject === 'xu' ? 'works' : subject === 'bi' ? 'revenue' : 'war', '请限差遣', {
        bi: '请毕自严对两联旧簿，不必先交尚书印。知晓辽饷旧事的人，也要找领银的军士作证。',
        xu: '请徐光启按炉验炮，试田另列种耗。试炮若不合用，得许匠人说出哪道工序有误。',
        sun: command.text + sunAuthority(s) + '守费与出援费要分册核销。',
        yuan: command.text + (command.left ? '旧关文须逐号封存，免得两令相冲。' : '各营换防，须以掌印人的关文为凭。'),
      }[subject])
      if (subject === 'sun' && fx.sun) add('censor', '分验两册', '请把核过的守费册和带兵出堡的军令分开查，免得把一笔钱算作两件功劳。')
      else if (subject === 'yuan' && f.commander === 'yuan') add('censor', '请查交单', '请按交印的日子分查两任主将的军令。旧账仍在，不能只叫后任具结。')
      else add('censor', '请验实绩', '举人者既称其能，便请写下头一件该办的事。等回执到了，臣愿按原议验看。')
      break
    case 'village':
      add('revenue', '先核仓粮', villagers + '乡里缺粮，若从邻县调，银要先付，百姓须等粮车到。')
      add('works', '保农时', s.turn <= 3 ? '留作种的粮还有' + m.seed + '万石，今日煮了粥，明日便少了下种的地。修渠要赶在结穗以前，误期无补。' :
        '春播用了' + m.sown + '万石种粮。' + (m.irrigated ? '渠水可减旱损。' : '新渠未通。') + '秋收还要看多少人留在田里。')
      add('censor', '请访到户', '在册流离已有' + m.displaced + '口。县里说仓门开过，臣还要问谁得了粮，错过今日的能否赶回来。')
      break
    case 'reward':
      add(s.turn <= 2 ? 'guo' : 'revenue', '请分账', (m.rewardStatus === '未议'
        ? '若许五十四万，太仓须拿三十万，另三处合二十四万。太仓眼下只有' + cnNum(m.treasury) + '万。'
        : '边赏许' + m.rewardPromised + '万、已支' + m.rewardIssued + '万、实领' + m.rewardPaid + '万。') +
        '宁远营饷另欠' + cnNum(m.wagesDue) + '万，不能拿新赏抵旧欠。')
      add('works', '惜修仓款', '工部修仓的二十万若让给恩赏，入冬每旬便少两处车位。赏银和军粮同走官道，陛下要哪一队先到？')
      add('censor', '请对领状', checked ? '新票已有复核之路。此前未核的旧票须另勾，关门收车不能算军士领银。' : '关上只认车，军营才知道谁领了银。请另取军前名册，否则到了关上还得等。')
      break
    case 'transport':
      add('war', '算路程', '营粮只够' + food + '日。官道行车三十六日，另候拟票和装车。' + (fx.cao || fx.guard ? '新派的车有马队可护。' : '若无人接应，路上还要耽搁。'))
      add('revenue', '请列借券', '邻镇现有' + m.neighbour + '万石，尚欠它' + m.borrowed + '万石。借粮能救一时，隔壁城守要问哪一日补还。')
      add('censor', '须追旧运', '新派一哨马，只能保新车。旧粮走到哪一站，须循原来的路单逐站追问。')
      break
    case 'island':
      add('war', '保海哨', '东江名册与登州口粮不合，先问船里是否还有家口。扣下向导的船，下次谁肯带路？')
      add('revenue', '请核船户', fx.check || fx.bi ? '另有一路册子能查，把随营家口单列再放船。' : '眼下缺一路独立副册。若卡在这一步，海上封冻以前未必能办完。')
      add('censor', '请明往来', '船若改调关宁，军粮有人接，皮岛的烽号就少人报。两处不能同时把一条船算在自己名下。')
      break
    case 'riot':
      add('war', m.riot ? '请先抚军' : '请核营情', m.riot
        ? '军士已经聚哗。' + m.riotCause + '。' + (m.negotiate ? '既许交涉，先保出面的人。' : '若一开门就拿人，下回谁敢再出面？')
        : (m.riotEver ? '上回兵变已息，失散的人还得补。' : '尚未聚哗。') + '营粮可支' + food + '日，先查守门的人有没有被抽去当差。')
      add('revenue', '请验实领', '宁远尚欠' + cnNum(m.wagesDue) + '万两。' + (m.riot ? '许军士对账尚不够，乱后领足一月饷、营内有十天粮，才可望安定。' : '秋防点名，须把未领的钱一并标出来。'))
      add('censor', '问占役', fx.lu ? '卢象升能交来轮递簿，请对照营册勾出重复差役。' : '军官说少了守兵，未必尽是逃亡。请先查被占去服役的有多少。')
      break
    case 'front':
      add('war', '议分兵', command.text + scoutReport(s, fx))
      add('works', '请留守费', '修堡须人，修炮须匠。' + (fx.lu ? '卢象升已有役簿，可按户轮换。' : '若强留流户筑墙，谁替他们赶春播？') + (fx.xu ? '徐光启可另验药料。' : '未验过的炮，不敢列作可战。'))
      add('revenue', '请验仓', '军粮可支' + food + '日，积欠' + cnNum(m.arrears) + '月。主张出塞的先写明，谁押运、谁接替守门。')
      break
    default:
      add('revenue', '核款源', cnBalances(m) + '三份账各有用处，借哪一笔，就得说哪一件缓办。')
      add('war', '催饷', '宁远营饷还欠' + cnNum(m.wagesDue) + '万两。粮可支' + food + '日。车队未至，臣不敢把许下的银填进实领册。')
      add('censor', '验旧票', checked
        ? (fx.check || fx.bi ? '新票可附独立验册。' : '孙承宗奉命与各部联核，新票可附独立验册。') + '旧票开出时无人覆验的，须另派人赴营勾稽。'
        : '两张回单若都是一个书手抄的，如何证明军士实领？请另派科臣，或请毕自严对册。')
  }
  return lines
}

// 为点名、手选时未直接经办这件事的官员保留自己的立场。
function cnOther(s, id, subject, topic) {
  const lines = {
    huang: '臣愿把此事排到前面。可旧稿联署的人也会来问，先前允他们的事何日办？',
    shi: '臣请写清从何日接办。前一任许下的事，请他仍在原稿上认一回字。',
    acting: '臣只奉命代署。请先把前任留下的底稿交到值房。',
    guo: '朝廷可先行文。若有动支，须明说从哪一库出，不许认作关外已经领讫。',
    revenue: '太仓眼下尚余' + cnNum(s.money.treasury) + '万两。臣只敢认今日经手的款，前拨仍须验单。',
    wei: s.court.factory === '魏忠贤' ? '皇爷若许奴婢催，厂里有熟人。只是查谁便要先找谁的旧属，难保他不先知道。' : '奴婢已交厂印。传一句话尚可，要人交册得另有明旨。',
    wangti: '奴婢负责勘合。若皇爷存疑，准把原疏与节略都呈上，不许一人兼誊两份。',
    attendant: '奴婢能将密旨交到指定的人手里。若要过关领银，还得库官见印认票。',
    personnel: '请把任事者与荐主分开写。经手的是谁，日后便向谁索回执。',
    works: '若兼要车马匠役，须给臣一张期限。昨日许给边关的料，不能今日再许出去。',
    cui: '军中的人是臣差出去的。若连交割的时日也不给，遇警还要臣拿谁应援？',
    war: '请敕明归谁节制，哪一营出人，哪一日归还。原营还得有人值夜。',
    censor: '臣请将举荐人、经手人分开。若他一手开账，又一手勘结，写得再齐也是孤证。',
    yuan: '臣愿陈关外见闻。若要调兵，请连同转饷与军械，一并问过部中。',
  }
  const angle = subject === 'pair' ? '卢象升' + cnProgress(s, 'lu') + '，曹变蛟' + cnProgress(s, 'cao') + '。'
    : ['lu', 'cao'].includes(subject) ? cnPair(s, subject) : topic
  return { id, stance: '请明责成', text: angle + lines[id] }
}

function cnProgress(s, id) {
  const phases = {
    idle: '尚待访求', looking: '尚未回音', reply: '已答复、未领差',
    trial: '正试差', proof: '有回执，未转任', direct: '奉特旨任事',
    posted: id === 'lu' ? '已办乡防' : '已领前哨',
  }
  return phases[s.talent[id].phase]
}

const cnTopics = {
  case: '军功改笔一案，', cui: '崔呈秀经手的旧件，', wei: '魏忠贤的案卷，',
  seal: '论宫中传报，', desk: '阁中的新旧交接，', pact: '说到四部联保，',
  transport: '议这一路粮车，', reward: '登极赏银之事，', pay: '说到军饷，',
  riot: '宁远营中之事，', village: '陕北的仓粮，', front: '边防分兵，', island: '皮岛船粮，',
  bi: '议用毕自严，', sun: '议用孙承宗，', xu: '议用徐光启，', yuan: '议定辽事，',
}

// 覆命由经办人记。这里让接旨的人说清他肯保什么，怕连累谁。
function cnRecruit(id, action, actor) {
  if (id === 'lu') {
    if (action === 'seek') {
      if (actor === 'huang') return ['只保寻人', '卢象升，臣愿在访书上署名。只是地方官一见阁里的字，便会抢着替他报功。请留一封空白回牍，让当差的里长自己写。']
      if (actor === 'shi') return ['请封原簿', '访卢象升的文书一到，州县就知道朝廷要查徭役。请把旧丁册先封一份，免得送到臣手里的户户都已均平。']
      if (actor === 'guo') return ['请留部档', '卢象升的旧籍可借吏部核验。只请把户部存底留下，日后若有人拿阁中荐书冒认资历，臣有凭据可驳。']
      return ['防饰履历', '卢象升的访书请直送经手人。若教州县先替他备一篇颂词，来日问谁肯保他，怕是一个也找不到。']
    }
    return ({
      trial: ['请听民言', '卢象升试递一乡，最怕里长叫一家父子轮流顶差，簿上却写作两户。请准臣抽问末站接信的人。'],
      warrant: ['为乡里请', '卢象升奉了特旨，州县再不敢驳。若连误农也不许报，来年少了田赋，又要向这一乡追比。请留他们申诉的门。'],
      mediate: ['请存异议', '卢象升这份轮役簿，原管官肯押字最好。若他只因畏罪点头，臣请把他不肯认的那几户仍列在旁。'],
      promote: ['请限轮役', '卢象升查出一户被重派，臣服他这份细心。往后乡防、递信若各立一册，那一家子还得当两回差。请合在一处点名。'],
    })[action]
  }
  if (action === 'seek') {
    if (actor === 'cui') return ['不肯预拨', '曹变蛟有叔父曹文诏作保，原营未必敢说一个不字。可少一匹马，边将就拿兵部的勘合来问臣。请恕臣先不在借马簿上画押。']
    if (actor === 'yuan') return ['请验哨路', '曹变蛟家中有人识得边路。臣更想问他，车陷在隘口时，哪一路能把粮先驮过去。答得出，再借马不迟。']
    return ['索原营保结', '曹变蛟的叔父能保他骑射，不能替原营担失守的罪。请让守营的将官自己圈出可借的马，留足夜哨。']
  }
  return ({
    trial: ['要还马簿', '曹变蛟带一哨出去，原将便少一哨值夜。请把归营的时辰也写上，免得车到已久，马还留在驿上。'],
    warrant: ['为原将争', '曹变蛟越过原将领差，今后再有人持内旨来借骑，营门敢不敢拦？请把这次准借的马号逐匹写明。'],
    mediate: ['请两面画押', '曹变蛟与原将若只对过马数，瘦马换了壮马也看不出。请把毛色、烙记一同验明。'],
    promote: ['请定交班', '曹变蛟还马有据，臣肯替他说话。往后全程护车，须许他分段换骑，不能叫同一匹马跑完官道又去出哨。'],
  })[action]
}

function cnReactionBench(s, id) {
  const chief = cnLead(s)
  if (id === 'lu') return [chief, 'guo', 'personnel', 'works', 'censor']
  if (id === 'cao') return ['cui', 'yuan', 'war', 'censor']
  if (id === 'finance' || id.startsWith('led-') || id === 'bi') return ['guo', 'revenue', 'works', chief]
  if (id.startsWith('palace') || id === 'court') return [chief, 'wangti', 'censor']
  if (id === 'xu') return ['works', chief, 'personnel']
  return ['cui', 'yuan', 'war', chief]
}

function cnReceive(id, action, actor) {
  if (id === 'lu' || id === 'cao') return cnRecruit(id, action, actor)
  if (id === 'yuan' && action === 'seek') return ['只索方略', '给袁崇焕的书中只问方略，未发召书。回使若带回军前旧图，臣请兵部另取关防册校验。']
  if (id === 'yuan') return ['请明统属', '袁崇焕的旧部一听风声，难免先来探问。请给关外一封明文，旧帅未交印前，仍照谁的调令出兵。']
  if (id === 'sun') return ['别列守费', '孙承宗若将守堡、出援两笔银分列，兵部和工部便可各自签押。切勿教一张守费的票成了出关凭据。']
  if (id === 'bi') return ['请分核销', '毕自严熟悉旧账，户部只怕新查出一笔重支，便要今人代赔。请把前后经手的名字分开。']
  if (id === 'xu') return ['请容据实', '徐光启若要试炮，请准匠人把坏的也呈上。只验场上那一门好炮，不能保关外的炮都经得住。']
  if (id === 'palaceGate' || id === 'court') {
    if (action === 'palRush' || action === 'palDeskHand') return ['请留旧签', '臣肯为急件改次序。若旧票已经发走，请把追回的日子另记，免得两份旨意一同到了库里。']
    if (action === 'palGuard') return ['请隔旧人', '沿途请勿先告知接应的旧属。倘若人还未到，口供已替他写好，押回京来也问不出真情。']
    return ['留一副本', '往后有人说奉了密旨，臣要拿什么验？请准阁中留一张收发单，只记时辰和经手人，不抄御前密语。']
  }
  if (id === 'palaceDesk') return ['请留旧稿', '请把前一张先搁在案边。若各部翻出旧票来，说朝廷前后两样话，臣总得指得出从哪一笔改的。']
  if (id.startsWith('palace')) return ['保留申辩', '臣愿在议稿上具名。案里也有替人誊写的，日后查到旧署名，请容他们各交一份亲笔答辩。']
  if (id === 'led-reward') return action === 'none'
    ? ['请先解释', '请明告边营，未许新赏，旧欠仍认。只发前半句，军士恐怕连往年的领票也不肯交来。']
    : ['为工部请', '修仓的款一借，今冬车位便要少两处。届时若银车和粮车挤在同一关口，请别独问押运官迟误之罪。']
  if (['led-famine', 'led-autumn', 'led-seed'].includes(id) || ['led-store', 'led-market'].includes(action)) return ['请留户册', '离乡的名字若从赈册勾掉，明年回来，便要拿别人家的口粮养他们。请先留原户一栏。']
  if (id === 'led-payday' && action === 'repay') return ['候仓收单', '购粮银已从新饷支出。臣请向邻镇索取仓收单，粮未到仓，原借券仍须留档。']
  if (id === 'finance' && action === 'led-fund') return ['核内帑', '臣请两库各存收支簿。内帑移入太仓的这一笔，不可再给宫中支用。']
  if (id.startsWith('led-') || id === 'finance') return ['请验实领', '臣敢在支出簿上具名，军前的领状却万不敢代签。请准留一联给士卒，万一欠数不合，容他们持来分说。']
  if (id === 'accord' && action === 'open') return ['请存军令', '既不定死期，准边将临机调兵，臣请逐营留存调令，事后凭册查核。']
  if (id === 'accord') return ['请列到期', '前线等不起一纸空约。臣请把头一批军需的期限写明，迟误时也好知道该催哪一部。']
  if (id === 'command') return ['请明交割', '军中最怕两道调令同到。请将原将最后一道关文编号封存，过了哪一号便只认一人。']
  return ['请补原防', '前线一动，原守处便有人来讨接替。请把马队交接、守兵轮换写在同一张单上，免得两头都说缺人。']
}

function cnReaction(s, ctx, people) {
  let next = s
  const matters = []
  for (const cmd of ctx.cmds || []) {
    if (!['decide', 'extra'].includes(cmd[0])) continue
    try {
      // 只在副本上依次试行。前一条命令耗掉的余暇和银也要算在下一条之前。
      next = play(next, cmd)
    } catch {
      return [{ id: people[0].id, stance: '请复核', text: '这道旨尚有一项办不到。请先核在任者、余暇与账上余银，不能把已拟的几件事先当作办毕。' }]
    }
    matters.push(cmd)
  }
  // 新旨撤下的人不再代表原署应承。仅从召入的臣班中取仍在任者。
  const active = new Set(roster(next).map(p => p.id))
  const here = people.filter(p => active.has(p.id))
  const speakers = []
  if (!here.length) return [{ id: people[0].id, stance: '候交卸', text: '臣请将手中旧稿逐件点交。此后如何催办，请陛下另问接手之人。' }]
  for (const [, id, action] of matters) {
    const available = here.filter(p => !speakers.some(a => a.id === p.id))
    const actor = cnReactionBench(next, id).find(key => available.some(a => a.id === key)) || available[0]?.id
    if (!actor) break
    const [stance, text] = cnReceive(id, action, actor)
    speakers.push({ id: actor, stance, text })
    if (speakers.length === 2) break
  }
  return speakers
}

// 点名追问时再交代利害，不能因声色俱厉就凭空增加证据。
const cnPressure = {
  huang: '臣有私虑，旧稿上头一笔便是臣的名字。',
  shi: '前任留下的空白若由臣填了，改日追问，臣如何自证？',
  acting: '臣是代署，旧案不敢冒认亲见。',
  wangti: '卷从奴婢手里过，倘有漏读，先问奴婢便是。',
  wei: '奴婢确有旧人要保，但保不得改笔之人。',
  attendant: '若误递了口谕，御前第一个要问的便是奴婢。',
  cui: '臣不敢说旧属个个清白，请将经手人的名字另封呈上。',
  personnel: '谁把名字填在荐牍上，来日便要向谁问失察之罪。',
  war: '若借走的马不归营，原将持文来讨，先找的就是职方司。',
  guo: '填了这笔支出，下旬的常项，仍得由臣筹。',
  revenue: '若在领状上代画一押，日后少了的银子就得臣来赔。',
  works: '催急了，匠人最怕的便是据实报损也要赔料。',
  censor: '臣肯具名复查，不能替没见过的原件具结。',
  yuan: '若只许臣定个期限，请将部中不肯联署的各款一同存案。',
}

function cnExpress(line, ctx, index) {
  const servant = ['wangti', 'wei', 'attendant'].includes(line.id) ? '奴婢' : '臣'
  const tones = {
    '平问': '', '申斥': servant + '不敢讳。', '诘问': '请容' + servant + '据簿回话。', '密询': '此言只敢密陈。', '抚慰': '蒙陛下宽宥，容' + servant + '直陈。',
  }
  const pressed = ctx.phase !== 'reaction' && ctx.pressure?.[line.id] >= 60
  const preface = ctx.phase === 'reaction' || index ? '' : tones[ctx.tone] || ''
  const words = preface + (pressed && !line.text.startsWith(cnPressure[line.id]) ? cnPressure[line.id] : '') + line.text
  const end = words.lastIndexOf('。', 259)
  const text = words.length <= 260 ? words : words.slice(0, end > 0 ? end + 1 : 259) + (end > 0 ? '' : '…')
  return { id: line.id, stance: pressed ? '具名自陈' : line.stance, text }
}

// 发召、回书和本人抵京是三份不同的消息。只从现有回执或本季签条取日期。
function cnItinerary(s, id, action, question) {
  const person = talentList(s).find(p => p.id === id)
  const phase = s.talent[id].phase
  let progress = person.name
  if (id === 'yuan') {
    if (phase === 'here') return progress + '已抵京。' + person.detail.replace(/^袁已抵京[，。]/, '')
    if (['called', 'travel'].includes(phase)) return progress + '，' + person.detail
    progress += '尚未发召，抵京之日未定。'
    if (phase === 'looking') return progress + '只发了问策书。' + person.detail
    if (phase === 'reply') progress += '书面方略已经送到。'
    if (!action) action = phase === 'idle' && /方略|问策/.test(question) ? 'seek' : 'invite'
  } else {
    progress += phase === 'idle' ? '尚未寻访。' : '，' + person.stage + '。' + person.detail
    if (phase === 'idle') action = 'seek'
  }
  const offer = person.actions.find(a => a.id === action)
  if (!offer) return progress + (id === 'yuan' ? person.detail : '')
  if (offer.disabled) return progress + offer.disabled + '。'
  if (!s.ap) return progress + '本季余暇已尽，今日不能另办。'
  return progress + '若今日' + offer.label + '，' + offer.desc
}

function cnJoint(s, ctx, people, named, question) {
  const offices = { yuan: 'war', sun: 'war', bi: 'revenue', lu: 'personnel', cao: 'war', xu: 'works' }
  const lines = []
  for (const [i, id] of named.entries()) {
    const spare = people.filter(p => !lines.some(line => line.id === p.id))
    const actor = spare.find(p => p.id === offices[id]) || spare[0]
    if (actor && lines.length < 4) lines.push({ id: actor.id, stance: '据册回话', text: '' })
    const action = ctx.cmds?.find(cmd => cmd[1] === id)?.[2]
    const line = lines[i % lines.length]
    line.text += named.length > 2 * Math.min(people.length, 4)
      ? cnNames[id] + '，' + talentList(s).find(p => p.id === id).stage + '。'
      : cnItinerary(s, id, action, question)
  }
  return lines.map((line, i) => cnExpress(line, ctx, i))
}

export function debate(s, ctx = {}) {
  const members = ctx.members || []
  const people = roster(s).filter(p => ctx.target ? ctx.target === p.id : !members.length || members.includes(p.id))
  if (!people.length) return []
  if (ctx.phase === 'reaction') {
    const result = cnReaction(s, ctx, people)
    if (result.length) return result.map((line, i) => cnExpress(line, ctx, i))
  }
  const answer = ctx.phase !== 'reaction' && (ctx.account || accountAnswer(s, ctx))
  if (answer) {
    const speaker = people.find(p => p.id === answer.id) || people[0]
    return [cnExpress({ ...answer, id: speaker.id }, ctx, 0)]
  }
  const { subject, named = [], text } = cnSubject(s, ctx)
  if (named.length > 1 && !(named.length === 2 && subject === 'pair')) return cnJoint(s, ctx, people, named, text)
  const past = (ctx.history || []).filter(item => item.id !== 'emperor')
  const known = past.some(item => cnRecognize(item.text) === subject) || (ctx.history || []).some(item => item.id === 'emperor' && cnRecognize(item.text) === subject)
  const lines = cnOpinions(s, ctx, subject === 'arrival' ? 'yuan' : subject, known)
  if (subject === 'arrival') {
    const progress = cnItinerary(s, 'yuan', ctx.cmds?.find(cmd => cmd[1] === 'yuan')?.[2], text)
    const id = people.find(p => p.id === 'personnel')?.id || people[0].id
    const index = lines.findIndex(line => line.id === id)
    if (index >= 0) lines.splice(index, 1)
    lines.unshift({ id, stance: '据召牍', text: progress })
  }
  const allowed = line => people.some(p => p.id === line.id)
  const candidates = lines.filter(allowed)
  for (const person of people) {
    if (candidates.some(line => line.id === person.id)) continue
    candidates.push(cnOther(s, person.id, subject, cnTopics[subject] || ''))
  }
  const max = ctx.target ? 1 : ctx.phase === 'reaction' ? 2 : members.length ? 4 : Math.min(4, Math.max(lines.filter(allowed).length, 2))
  const prior = (ctx.orders || []).some(order => cnRecognize(order) === subject)
  return candidates.slice(0, max).map((line, i) => {
    if (!i && subject === 'pay' && line.id !== 'revenue') line.text = cnBalances(s.money) + line.text
    if (!i && named.length === 1 && line.id !== subject && ['sun', 'bi', 'xu', 'yuan'].includes(subject) && !line.text.includes(cnNames[subject])) {
      line.text = cnTalent(s, subject) + line.text
    }
    if (!i && prior) line.text = '前旨曾提此事。' + line.text
    if (past.some(old => old.id === line.id && old.text === line.text) && (i || !['pay', 'arrival'].includes(subject))) {
      line.text = cnPressure[line.id] + line.text
      line.stance = '再陈利害'
    }
    return cnExpress(line, ctx, i)
  })
}
