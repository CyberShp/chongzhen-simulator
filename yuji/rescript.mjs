import { business, pending, play } from './game.mjs'
import { talentList } from './talent.mjs'

// Both clerks (rules and optional model) see the same live set. There is no
// command here for ending a season, buying an audience, or changing a stat.
export function catalogue(s) {
  if (s.finished) return []
  const rows = []
  const append = (kind, group, topic, choices) => {
    for (const { id, label, desc, disabled } of choices) {
      rows.push({
        cmd: [kind, group, id], topic, label, desc,
        disabled: disabled || (kind === 'extra' && s.ap <= 0 ? '本季余暇已尽' : ''),
      })
    }
  }
  const file = pending(s)
  if (file) append('decide', file.id, file.title, file.choices)
  for (const [id, name] of [['court', '朝局'], ['finance', '钱粮'], ['defense', '边防']]) {
    append('extra', id, name, business(s, id))
  }
  for (const person of talentList(s)) append('extra', person.id, person.name, person.actions)
  return rows
}

function resStop(note, blocked = true) {
  return { cmds: [], notes: [note], blocked }
}

function resClean(text) {
  return text.normalize('NFKC').replace(/\s+/g, '').replace(/[!。;]+$/, '')
    .replace(/[盧卢]象[昇升]/g, '卢象升').replace(/曹變蛟/g, '曹变蛟')
    .replace(/袁崇煥/g, '袁崇焕').replace(/孫承宗/g, '孙承宗')
    .replace(/畢自嚴/g, '毕自严').replace(/徐光啟/g, '徐光启')
    .replace(/曹文詔/g, '曹文诏')
    .replace(/(^|[,;。])(?:朕命|责令|着令|着|令|命|由|托|请)?(?:户部|吏部)(?:循旧籍|循履历|按册)?(?:查访|查|核|访查|查核)卢象升(?:之|的)?(?:履历|旧籍|下落)(?=[,;。]|$)/g, '$1寻访卢象升')
    .replace(/(^|[,;。])(?:朕命|责令|着令|着|令|命|由|托|请)?(?:兵部(?:请|托|令)?)?曹文诏(?:按册|按营册)?(?:保荐|举荐|荐|寻找|访求)(?:其侄|侄儿)?曹变蛟(?=[,;。]|$)/g, '$1寻访曹变蛟')
    .replace(/徵召/g, '征召').replace(/尋訪/g, '寻访').replace(/試差/g, '试差').replace(/與/g, '与')
}

function resOrder(line) {
  return line.replace(/^(?:传朕旨意|朕(?:意已决|要|欲|命|令|决定|准许|准|想)?|我要|传旨|下旨|奉旨|请|着令|即刻下令|下令)[:,]?/, '')
    .replace(/^(?:先行|先|即刻|马上|现在|立即|再行|再|并请|并|然后)/, '')
    .replace(/[,。]?钦此$/, '')
}

// Only whole requests match. A named subject cannot lend a verb to a
// different clause, and a discussion of a number cannot change a preset sum.
const resCases = {
  palaceGate: {
    retain: /^(?:保留|留用|留任|仍用|继续用|继续任用|继续重用|暂留|留)魏(?:忠贤)?(?:照旧递报|督东厂)?$/,
    parallel: /^(?:留用?|暂留|保留|仍用|继续用)魏(?:忠贤)?,?(?:另|并|同时)?(?:令|命|让|派)?科臣(?:另行|另|独立)?(?:取证|查证|核查|核册|调查)$/,
    transfer: /^(?:收|收回|交出)(?:魏忠贤的?)?(?:东)?厂印(?:,?留(?:下)?书手(?:交(?:出)?原底)?)?$/,
    seal: /^封(?:存|闭)?(?:东)?厂库,?撤(?:换|去)?魏(?:忠贤)?(?:与|及|和)旧值房$/,
  },
  palaceDesk: {
    stay: /^(?:保留|留任|留|仍用|继续用)黄立极(?:为首辅)?$/,
    replace: /^(?:(?:罢免|撤换|换掉|罢|撤)黄立极,?)?(?:改用|改由|任命|任|用|让|换成)?施凤来(?:为首辅|当首辅|居首|接任首辅)$/,
    prepare: /^(?:让|命)?黄(?:立极)?先交(?:接|割|清|三项),?再(?:由|让|用)?施(?:凤来)?接(?:手|任)$/,
  },
  gate: { guard: /^(?:派马队)?(?:迎接?饷车|护送饷车|护饷)$/, wall: /^(?:归建)?(?:回营)?守堡$/, scout: /^(?:派马队)?(?:向北探路|北上侦察)$/ },
  'led-reward': {
    full: /^四处(?:筹足|凑齐|照发)(54|五十四)万(?:两)?$/,
    split: /^拨(?:付)?(?:42|四十二)万(?:两)?(?:恩赏)?$/,
    inner: /^(?:用|动用)?内帑(?:垫付|垫支|垫)(?:12|十二)万(?:两)?(?:,?照发(?:54|五十四)万(?:两)?)?$/,
  },
  palaceCui: {
    keep: /^崔呈秀(?:暂)?留两印$/, recuse: /^(?:命|让)?崔呈秀交(?:出|还)?都察院印(?:,?留兵部)?$/,
    remove: /^(?:撤换|解任|罢免|撤职)崔呈秀(?:,?两印俱交)?$/,
  },
  palaceWei: { employ: /^(?:仍令|仍由|继续任用)魏忠贤督厂$/, hold: /^(?:停魏诸差|停魏忠贤诸差|魏忠贤留京候讯)$/, pursue: /^(?:将)?魏忠贤安置凤阳,?再(?:发令)?追逮$/ },
  island: { ship: /^给东江留船$/, audit: /^(?:先)?对册后给船$/, requisition: /^截船护辽$/ },
  palaceRegister: { protect: /^(?:保护书手|照抄免坐)$/, seize: /^(?:先)?拘(?:押)?全房$/, defer: /^军报先行,?缓问旧案$/ },
  spring: { repair: /^修(?:补|缮)?(?:关外)?堡垒$/, riders: /^两路并探$/, gun: /^修旧炮(?:,?择地试放)?$/ },
  'led-seed': { works: /^(?:拨银)?修渠(?:,?留种下田)?$/, sow: /^留种(?:春播|下田)$/, eat: /^种粮开粥厂$/ },
  palaceGuarantee: { bond: /^首辅具(?:结|保)$/, split: /^新旧分卷$/, direct: /^只发内旨$/ },
  command: {
    wang: /^(?:仍用|仍由|留任|继续用)?王之臣(?:继续)?守(?:辽|宁远)$/,
    yuan: /^(?:任命|起用|任用|命|令|让|以)?袁崇焕(?:为|任|主持|出任)?(?:辽东督师|督师(?:蓟辽|辽东)?|守辽|合督数镇)$/,
    sun: /^(?:起用|任用|命|让|请|任命)?孙承宗(?:主持|出镇)?守辽$/,
  },
  palaceReckon: { correct: /^改回功次$/, sweep: /^按旧署名一并停差$/, shelve: /^封卷待查$/ },
  answer: { roll: /^逐营实点$/, sortie: /^放轻骑出关追踪$/, rest: /^(?:合营|全营)轮休$/, talk: /^护住出面的人$/, coerce: /^以兵夺门$/, delegate: /^交驻将便宜处置$/ },
  accord: { hold: /^(?:只约|约|定)?(?:两|二|2)年守关$/, open: /^边将临机调兵$/ },
  'led-autumn': { levy: /^收粮补县仓$/, defer: /^免本茬仓粮$/ },
}

const resBusiness = [
  ['finance', 'led-pay', /^(?:给宁远|给边军|给将士|向宁远)?(?:补发|发放|拨付|发|拨|补|清偿|清理)(?:旧欠的?)?(?:宁远|关宁|辽东)?(?:军饷|营饷|辽饷|欠饷|饷银|饷)(?:给宁远)?$/],
  ['finance', 'led-food', /^(?:给宁远|向宁远)?(?:再|增)?(?:发运|运送|运|调运|补)(?:军粮|粮草|粮)(?:六万石|6万石)?$/],
  ['finance', 'led-fund', /^(?:从|用|动用|调用)?内帑(?:调|转|拨银?|出)?(?:(?:十二|12)万(?:两)?)?(?:入|到|给|充|补充|接济|补|济|拨入|转入|支援|补贴|垫付)太仓$/],
  ['finance', 'led-transfer', /^(?:从)?太仓(?:挪|转|调|拨)(?:(?:九|9)万(?:两)?)?(?:入|到|给|充)?新饷$/],
  ['finance', 'led-credit', /^(?:借|举借|向商人借)(?:商银|商款)(?:济饷)?$/],
  ['finance', 'led-store', /^(?:陕西|陕北|就地)?(?:开仓|开县仓)(?:赈灾|赈饥|放粮|赈济|救民|赈民)?$/],
  ['finance', 'led-market', /^(?:向|从|去)?邻县(?:买|购)粮$/],
  ['finance', 'led-audit', /^(?:遣人|派人)?赴营(?:对册|查账|核账)$/],
  ['finance', 'led-balance', /^补发(?:所欠|余下)?(?:恩赏|赏银)$/],
  ['finance', 'led-collect', /^催(?:征|解)(?:两账)?旧欠$/],
  ['defense', 'post', /^(?:增|添|加)(?:设|建)?(?:烽火台|烽堠|哨站)$/],
  ['defense', 'relay', /^(?:调|借调|借)驿马(?:护运|接车|迎饷车)$/],
  ['defense', 'join', /^(?:召|令|命)?四部(?:联署|会签|同押)$/],
  ['defense', 'parley', /^(?:从边防|令兵部)?(?:即)?(?:遣使|派使者|派人)(?:(?:赴|去|到|往)?宁远)?(?:抚军|安抚军士|交涉)$/],
  ['court', 'palCheck', /^(?:另命|派|命|令)?科臣(?:另行|另|独立)?(?:取证|查证|调取军前副册|查军前副册)$/],
  ['court', 'palRecall', /^收回(?:魏忠贤的?)?(?:东)?厂印(?:,?另派内官)?$/],
  ['court', 'palDeskHand', /^(?:召|命|令)?两房(?:当面)?交(?:割|接)$/],
  ['court', 'palRush', /^(?:加急|优先)(?:票拟|拟办|拟)?军务$/],
  ['court', 'palPetition', /^(?:让|命)?王体乾回避(?:阅疏)?$/],
]

// Match a grammatical list of *named* people sharing one order. Never treat
// 曹文诏, a rank mentioned in a question, or an unrecognised name as 曹变蛟.
function resPeople(s, line, rows) {
  const people = talentList(s)
  const selected = []
  const names = new RegExp(people.map(x => x.name).join('|'), 'g')
  const phrase = line.replace(/卢[、和与]?曹(?:两人|二人|二将|$)/, '卢象升、曹变蛟')
    .replace(names, name => {
      const person = people.find(x => x.name === name)
      if (!selected.includes(person)) selected.push(person)
      return '#'
    })
  if (!selected.length) return
  let verb = phrase.replace(/#(?:(?:、|,|和|与|及|以及|并)?#)*(?:两人|二人|二将)?/, '')
    .replace(/^(?:给朕|给|将|请人|请|让|命|令|派人|着人|着|传旨|下旨|派|把|准予|准|遣使|遣人|去|,|一并|一起|都|各|二人|同时|分别|即刻|先行|先|提前|即|立即|马上|尽快)+/, '')
  if (selected.length === 1 && selected[0].id === 'lu') verb = verb.replace(/^户部(?:派人)?(?=查访|寻|访|征召)/, '')
  if (selected.length === 1 && selected[0].id === 'cao') verb = verb.replace(/^兵部(?:派人)?(?=查访|寻|访|征召)/, '')
  // 区分召人、寻访和问策。只能发访书的人不会因此立即到京。
  const request = verb.replace(/(?:进京|入京|来京|到京|返京|赴京|入朝)$/, '')
  const toCourt = request !== verb
  let action
  if (/^(?:征召|征|召见|召回|召还|召请|召用|召来|召|传召|征辟|征调|请出山|下诏征召|寻访征召|出山|径发召书|发召书|随回使发召)$/.test(request) || toCourt && !request) action = 'invite'
  else if (/^(?:访求|访|寻访|寻|找|找来|访查|查访|按册寻访)$/.test(request)) action = toCourt ? 'invite' : 'seek'
  else if (/^(?:试差|试办|试用|试一差|试任|领一件试差|各试一差|试办一差|试办差事|试着办差|试办乡递|试递急信|试领一哨)$/.test(verb)) action = 'trial'
  else if (/^破格(?:任用|授差|任命|专委|委任|委派|授任|用)$/.test(verb)) action = 'warrant'
  else if (/^(?:凭回执)?(?:正式)?(?:转任|转正|授任|留任|任事|任用|任命|委任)$/.test(verb)) action = 'promote'
  else if (selected.length === 1 && selected[0].id === 'sun' && /^(?:凭回执)?联核各堡$/.test(verb)) action = 'promote'
  else if (/^(?:召原管官|请原管官)?会勘$/.test(verb)) action = 'mediate'
  else if (selected.length === 1 && selected[0].id === 'yuan') {
    if (/^(?:加急|添驿|快马|驰驿|急)(?:征召|迎召|召回|召|召来)$/.test(request)) action = 'express'
    if (/^(?:只|仅|单)?(?:向|请|让|命)?(?:问策|索书面方略|征询方略|索方略|问方略|索策|求策|书面问策|呈上方略)$/.test(verb)) action = 'seek'
  }
  if (!action) {
    if (/总督|总兵|督师|尚书|首辅|掌印|封侯|提拔|拔擢|大将军|统领|统兵|调兵|领兵|授官|升任/.test(verb)) {
      return resStop('此官缺不能凭点名授予。' + selected.map(p => p.name + ' · ' + p.detail).join(' '))
    }
    return
  }
  if (selected.length !== 1 && /试办乡递|试递急信|试领一哨|书面|召原管官/.test(verb)) return resStop('两人的差事不同，请分开写明各自试办哪一差。')
  const notes = [], cmds = [], skipped = []
  for (const p of selected) {
    if (request === '随回使发召' && (p.id !== 'yuan' || s.talent[p.id].phase !== 'reply')) return resStop('尚无回使可随，请先核对问策书的回音。')
    if ((/乡递|急信/.test(verb) && p.id !== 'lu') || (verb === '试领一哨' && p.id !== 'cao')) {
      return resStop(p.name + '不领这项差事。' + p.detail)
    }
    const id = p.id !== 'yuan' && action === 'invite' ? 'seek' : action
    const row = rows.find(r => r.cmd[1] === p.id && r.cmd[2] === id)
    if (row) {
      cmds.push(row.cmd)
      if (p.id !== 'yuan' && id === 'seek' && (toCourt || verb === '召见')) {
        notes.push(p.name + '只能先查访候复，不能当日到京。')
      }
    } else if (['seek', 'invite', 'express'].includes(id) && s.talent[p.id].phase !== 'idle') {
      skipped.push(p)
      notes.push(p.name + '已在册，免重复发召。' + p.detail)
    } else {
      const available = p.actions.map(x => x.label).join('、')
      return resStop(p.name + '现为「' + p.stage + '」。' + p.detail + (available ? '眼下可办「' + available + '」。' : ''))
    }
  }
  return { cmds, notes, skipped, blocked: false }
}

function resRestricted(line) {
  return /[不没勿毋莫甭]|别(?!人|镇)|未准|尚未|暂缓|先缓|缓办|停止|暂停|暂且|罢了|算了|作罢|作废|禁止|严禁|休要|拒绝|反对|驳回|撤回|撤销|取消|收回成命|搁置|等一等|改日|下季再|以后再/.test(line.replaceAll('分别', ''))
}

function resOne(s, raw, rows) {
  const line = resOrder(raw)
  const here = rows.filter(r => r.cmd[0] === 'decide')
  const file = here[0]?.cmd[1]
  const found = row => ({ cmds: [row.cmd], notes: [], blocked: false })
  // Shared actions (e.g. issuing pay) may appear as both the current case
  // and an extra. Resolve the case first unless the player explicitly says 另.
  const direct = rows.find(r => {
    if (r.cmd[0] === 'extra' && s.talent[r.cmd[1]]) return false
    const label = resClean(r.label)
    return label === raw || label === line
  })
  if (direct) return found(direct)
  // A complete signed option may itself be a limit (e.g. 不定死期).
  // Only a named request for written advice can narrow a ban on recall.
  const request = line.replace(/^另/, '')
  const limit = request.match(/,?(?:先|暂时|暂且|暂)?不(?:给官|授官|封官|授予官职|给官职)$/)
  if (limit?.index > 0) {
    const search = resPeople(s, request.slice(0, limit.index), rows)
    if (search?.cmds.length && search.cmds.every(cmd => ['seek', 'invite', 'express'].includes(cmd[2]))) {
      search.notes.push('仅发寻访或征召文书，未授官职。')
      return search
    }
  }
  if (/^(?:(?:只|仅)?(?:向|请)?袁崇焕,?(?:只|仅|先)?(?:书面问策|索书面方略|问策|索策|索方略)|(?:只|仅)?索袁崇焕(?:书面)?方略),?(?:暂且|暂|先)?(?:勿|不|不要)(?:召还|召回|征召|召见)$/.test(request)) {
    if (['called', 'travel', 'here'].includes(s.talent.yuan.phase)) return resStop('给袁崇焕的召书已发，不能改成问策书。请先从御档核对前旨。')
    const advice = resPeople(s, '只向袁崇焕索方略', rows)
    if (advice.cmds.length) advice.notes.push('给袁崇焕的书仅索书面方略，不发召书。')
    return advice
  }
  if (resRestricted(line)) return resStop('旨中有否定、缓办或撤回之意，本次不发新令。已办的事可从御档回看。')
  const ordinal = line.match(/^(?:照|按|采用|准|选|依|用|采纳)?第?([一二三四五六1-6甲乙丙丁])(?:案|项|策|条|个|道|议|种方案)(?:办|办理|执行)?$/)
  if (ordinal) {
    const n = ordinal[1]
    const i = Math.max('123456'.indexOf(n), '一二三四五六'.indexOf(n), '甲乙丙丁'.indexOf(n))
    return here[i] ? found(here[i]) : resStop('当前奏疏没有这一项。')
  }
  const matched = here.find(r => resCases[file]?.[r.cmd[2]]?.test(line))
  if (matched) return found(matched)
  if (file === 'accord' && /^(?:许|准|定)?(?:五|5)年复辽(?:,?四部联署)?$/.test(line)) {
    const promise = here.find(r => r.cmd[2] === 'promise' && r.label.includes('五年'))
    return promise ? found(promise) : resStop('本局并非袁崇焕领事，不能代他许下五年复辽。')
  }
  const people = resPeople(s, request, rows)
  if (people) return people
  const task = resBusiness.find(([, , pattern]) => pattern.test(request))
  if (task) {
    const [group, key] = task
    if (group === 'finance' && file?.startsWith('led-') && !line.startsWith('另')) {
      const current = here.find(r => r.cmd[2] === key.slice(4))
      if (current) return found(current)
    }
    const extra = rows.find(r => r.cmd[1] === group && r.cmd[2] === key)
    return extra ? found(extra) : resStop('此差当前未开，或本季已经办过。请先核看「' + (here[0]?.topic || '起居注') + '」。')
  }
  if (/^(?:撤换|换|罢免|撤|换掉|罢)(?:首辅|黄立极)$/.test(line)) {
    return resStop(file === 'palaceDesk' ? '请明示是即日改由施凤来居首，还是黄立极先交接再由施凤来接手。' : '请等到首辅请去一案，再定即换还是先交接。')
  }
  if (line.includes('饷') && /^(?:拨|发|补发|发放|拨付)(?:军饷|营饷|辽饷|饷银|饷|银)?[\d.零一二三四五六七八九十百千万亿]+(?:两|石)?(?:军饷|营饷|辽饷)?$/.test(line)) {
    const pay = rows.find(r => r.cmd[2] === 'led-pay')
    const amount = line.match(/[\d.零一二三四五六七八九十百千万亿]+/)?.[0]
    if (pay && amount === pay.label.match(/[\d.]+万/)?.[0] && !line.includes('石')) {
      return found(here.find(r => r.cmd[2] === 'pay') || pay)
    }
    return resStop('不能擅改指定数额。当前可办「' + pay?.label + '」，请核数后另批。')
  }
}

export function interpret(s, text) {
  if (s.finished) return resStop('本卷已结，请另开一局或回到此前一季。')
  if (typeof text !== 'string' || !text.trim()) return resStop('请写明要谁办哪件事。')
  if (text.length > 360) return resStop('一道朱批限三百六十字，请分开写。')
  // Keep a subordinate limit with its own request even after a strong pause.
  const line = resClean(text).replace(/[;。](?=(?:暂时|暂且|暂|先)?(?:勿|不|不要)(?:召还|召回|征召|召见|给官|授官|封官|授予官职|给官职)(?:[,;。]|$))/g, ',')
  const rows = catalogue(s)
  const exact = rows.some(r => r.cmd[0] === 'decide' && [line, resOrder(line)].includes(resClean(r.label)))
  if (!exact) {
    if (/[?吗呢么嘛]|是否|可否|能否|何[时以处如日]|如何|为何|哪[个位天]|谁|可行|可好|几[时日次万两何支队]|请问|朕问|有何|商议|廷议|议一议|说说|讨论|听听|分析|再议|多少|够不够|如果|倘若|假如|要是|若|或|还是|二选一|[「」“”"『』]/.test(line)) {
      return resStop('此处像是问话、引述或几案待选，暂不拟旨。请另写明确要办的一项。')
    }
    if (/曹文诏/.test(line) && !line.includes('曹变蛟')) return resStop('曹文诏与曹变蛟是叔侄。五季可访的是曹变蛟，不能把叔父的征书改发给侄儿。')
    if (/^(?:朕)?(?:准|同意|照办|依议|准奏|按原议办)$/.test(line)) return resStop('尚未指明哪一案。请写出选项或第几条。')
  }
  const notes = [], cmds = [], items = []
  let preview = s, menu = rows
  const fail = why => resStop('第' + (cmds.length + 1) + '条 · ' + why.replace(/。$/, '') + '。整道旨未发。')
  // A comma can be part of one court option (e.g. 许五年复辽，四部联署).
  // Match the longest complete phrase before advancing the working copy.
  for (const clause of line.split(/[;。]|然后|随后|接着/)) {
    const words = clause.split(',').filter(Boolean)
    while (words.length) {
      let part, count = Math.min(words.length, 6)
      for (; count > 0; count--) {
        part = resOne(preview, words.slice(0, count).join(','), menu)
        if (part && !part.blocked) break
      }
      if ((!part || part.blocked) && /(?:勿|不|不要)(?:召还|召回|征召|召见)/.test(clause) &&
          /袁崇焕|索方略|问策/.test(clause) && (!part || resRestricted(words[0]))) {
        return fail('召还与问策须分清。只问策可写「只向袁崇焕索方略，暂勿召还」，如要召至京师则另写「征袁崇焕到京」')
      }
      if (part?.blocked) return fail(part.notes.join(''))
      // An unparsed clause must never let a model discard a later prohibition.
      if (!part) return resStop('第' + (cmds.length + 1) + '条未能对上当季差事，整道旨未发。请点明人名、差事或案号。', resRestricted(line))
      const duplicate = part.skipped?.find(p => cmds.some(cmd => cmd[1] === p.id))
      if (duplicate) return fail(duplicate.name + '已在本旨内，不能重复发召')
      words.splice(0, count)
      notes.push(...part.notes)
      for (const cmd of part.cmds) {
        if (cmds.length >= 5) return fail('一道朱批至多拟办五件，请分开写')
        if (cmd[0] === 'decide' && cmds.some(c => c[0] === 'decide')) return fail('一道旨只能批一案，请另旨再批')
        if (cmds.some(c => c.every((v, i) => v === cmd[i]))) return fail('同一道旨不能重复办理这件差事')
        const item = menu.find(r => r.cmd.every((v, i) => v === cmd[i]))
        if (!item || item.disabled) return fail(item ? item.topic + ' · ' + item.disabled : '此前的批法已不可用')
        try {
          preview = play(preview, cmd)
        } catch (error) {
          return fail(error.message)
        }
        cmds.push(cmd)
        items.push(item)
        menu = catalogue(preview)
      }
    }
  }
  if (!cmds.length) return notes.length ? { cmds, notes, blocked: true } : resStop('请写明要办的差事。')
  return { cmds, notes, items, blocked: false }
}
