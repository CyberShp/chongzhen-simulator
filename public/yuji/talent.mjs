// History describes the record. Routes, replies, appointments and costs below it
// describe this playthrough. A commission never confers the person's later title.
import { frontCommand, sunAuthority } from './frontier.mjs'

const talPeople = [
  {
    id: 'lu', name: '卢象升', volume: 261, role: '文官出身，查户部旧籍',
    history: '天启二年进士，历户部主事、员外郎、大名知府。即位日实职待考。崇祯二年募兵入卫，次年才有天雄军。',
    route: '由户部履历追到大名一带，访经手书吏', wait: 1,
    offer: '愿核丁册，挑识路的乡民分段传信。州县怕误农，不肯交出整册。',
    trial: '借一乡试递急信', result: '乡递簿送到，同一户被两站轮点。改由邻保交接，列出每站接手人。',
    post: '分段轮递，兼办乡防', rival: '州县须按册轮换，免得一户连差',
    trialCost: 0, postCost: 1, pressure: 5, forced: 3,
  },
  {
    id: 'cao', name: '曹变蛟', volume: 272, role: '曹文诏的侄儿，军中寻访',
    history: '自幼随叔父曹文诏从军，天启七年官衔未详。传载积功至游击，崇祯四年随军收复河曲。',
    route: '循边营名簿，托曹文诏保荐其侄', wait: 1,
    offer: '愿借营中现有马匹，先探运道再护车。原将怕失了自家哨骑，要求逐骑点还。',
    trial: '借一哨骑兵探路护运', result: '护运路单已回，标出车队夜宿点、险隘和接应处，马匹照册交还。',
    post: '轮派前哨，全程护运', rival: '原营须签还马簿，沿途拨料换马',
    trialCost: 1, postCost: 0, pressure: 6, forced: 0,
  },
  {
    id: 'yuan', name: '袁崇焕', volume: 259, role: '前辽东巡抚，已准归',
    history: '天启七年七月获准归，王之臣接替。十一月起用，崇祯元年四月授督师，七月抵京召对。本局可提前召来议差。',
    route: '循南归驿路，先寄宁锦旧案问策', wait: 1,
    offer: '书策先到，袁请分清调兵、给饷、处置将吏三权。回使已认得路，可携正式召书折返。',
  },
  {
    id: 'sun', name: '孙承宗', volume: 250, role: '前督师，在籍',
    history: '天启年间经略关门，后罢归。崇祯二年京师戒严才复召，四年再退。提前请议只取旧日守边经验。',
    route: '往高阳送上关外旧图，请老臣批注', wait: 1,
    offer: '愿按堡分列守费和出兵费。兵、工两部怕守费一发便有人借机出塞。',
    trial: '核一堡守费与援路', result: '堡图分了两色，守费与出援费用已分列。',
    post: '联核各堡守备', rival: '兵、工两部须分押守城与出兵两册',
    trialCost: 0, postCost: 1, pressure: 3, forced: 0,
  },
  {
    id: 'bi', name: '毕自严', volume: 256, role: '前南京户部尚书，引疾归',
    history: '曾督辽饷，后任南京户部尚书，引疾归。崇祯元年起掌北京户部，不能提前领郭允厚的部印。',
    route: '把辽饷旧簿抄本送往淄川，请他复核', wait: 1,
    offer: '愿比对起运册和营收单。户部只肯交副本，兵部怕核出旧年重支。',
    trial: '以副本勾稽一笔辽饷', result: '送回两联样册。起运关文只有解送人，须再拿营中实领者画押才能销账。',
    post: '两部对册，专核重支', rival: '户兵两部各出经手人，不动尚书印',
    trialCost: 0, postCost: 0, pressure: 3, forced: 0,
  },
  {
    id: 'xu', name: '徐光启', volume: 251, role: '前礼部右侍郎，落职闲住',
    history: '天启五年被劾落职，崇祯元年召还。曾议练兵、火炮、屯田及修历，至五年才入阁。',
    route: '往上海访求农书、炮样，再请人携样北上', wait: 2,
    offer: '愿办试田与试炮。工部怕匠作出错追赔，地方怕试种失败仍按熟田征粮。',
    trial: '拨料试种、校验炮样', result: '试簿已到，田里分记种耗与收成，炮场把药量和裂痕按炉编号。',
    post: '带匠传习，推试田炮法', rival: '地方留对照田，工部按炉验收',
    trialCost: 1, postCost: 0, pressure: 4, forced: 0,
  },
]

const talDates = ['', '天启七年秋', '天启七年冬', '崇祯元年春', '崇祯元年夏', '崇祯元年秋']
const talStages = {
  idle: '可寻访', looking: '候复', reply: '已答复', trial: '试差中', proof: '回执已到',
  direct: '破格任事', posted: '正式任事', called: '召书已发', travel: '赴京途中', here: '已抵京',
}

export function newTalent() {
  return Object.fromEntries(talPeople.map(p => [p.id, { phase: 'idle', due: 0, signed: false }]))
}

export function leisureTip(s) {
  if (!s.ap) {
    const wait = s.turn === 5 ? '本卷已到末季。' : '其余差事可留待下季。'
    return '本季余暇已尽。' + (s.night ? '今夜已加批一次。' : '可秉烛夜批一次，多办一差，龙体减十五。') + wait
  }
  if (s.turn !== 1) return '额外差事每件用一次余暇，裁折不扣。'
  const waiting = ['lu', 'cao'].filter(id => s.talent[id].phase === 'idle')
  if (!waiting.length) return '卢象升、曹变蛟的访书都已发出，入冬候复。'
  if (waiting.length === 1) return '一封访书已发。再用一次余暇可访' + (waiting[0] === 'lu' ? '卢象升' : '曹变蛟') + '，入冬候复。'
  if (s.ap === 1) return '余暇只剩一次，卢象升、曹变蛟先择一人发书。' +
    (s.night ? '今夜已加批，另一人留待下季。' : '发书后可秉烛夜批再访一人，龙体减十五。')
  return '想让二将冬天就办差，今秋先发两封访书，需两次余暇。'
}

function talSet(rec, phase, due = 0) {
  rec.phase = phase
  rec.due = due
}

function talGrade(rec) {
  if (rec.phase === 'posted' || rec.phase === 'direct') return 2
  return rec.phase === 'trial' || rec.phase === 'proof' ? 1 : 0
}

export function talentEffects(s) {
  const effects = {}
  for (const { id } of talPeople) {
    const rec = s.talent[id]
    effects[id] = id === 'yuan'
      ? rec.phase === 'here' || s.front?.commander === 'yuan'
      : talGrade(rec)
  }
  return effects
}

// A court unable to make the old supervisor cooperate can still secure a
// signature by spending another audience. Local runners depend on public trust.
function talObstacle(s, p) {
  if (s.talent[p.id].signed) return ''
  if (p.id === 'lu') return s.trust < 40 ? '百姓信任不足40，乡里不肯联保' : ''
  return s.court.seal < 40 ? '皇命不足40，原管衙门不肯联署' : ''
}

function talDetail(s, p, rec) {
  switch (rec.phase) {
    case 'idle': return p.id === 'yuan' ? '可径发召书，也可先索方略。元年夏议定辽事，须在此之前或当季赶到京城。' : p.route + '。答复后可试差或破格。'
    case 'looking': return p.route + '，预计' + talDates[rec.due] + '有回音。'
    case 'reply': return p.offer
    case 'trial': return '本季已能办差。季末验看回执。'
    case 'proof':
      if (s.finished) return p.result
      if (p.id === 'sun') return p.result + '核册暂限一堡。'
      return p.result + (talObstacle(s, p) || '已有凭据，可以转任') + '。未转任仍按试差办。'
    case 'direct': return '已越过原管官，季末验看首批回执。'
    case 'posted': return p.rival + '。'
    case 'called': return '召使已南下，预计' + talDates[rec.due] + '抵京。尚未接掌关宁。'
    case 'travel': return '已答召，预计' + talDates[rec.due] + '抵京。兵马仍听现任节制。'
    case 'here': return '袁已抵京，持宁锦方略候见。须另议督师差遣，尚无调兵权。'
  }
}

function talOptions(s, p, rec) {
  const options = []
  const add = (id, label, fee, desc, run, blocked = '') => {
    const cost = fee ? '太仓' + fee + '万两' : '不支银'
    const disabled = blocked || (s.money.treasury < fee ? '太仓不足' + fee + '万两' : '')
    options.push({ id, label, desc: cost + '。' + desc, disabled, fee, run })
  }
  const after = due => {
    if (p.id === 'yuan' && due > 4) return '赶不上崇祯元年夏的辽事会推'
    return due >= talDates.length ? '本次五季内赶不及' : ''
  }
  const date = due => talDates[due] || '试玩结束后'
  if (rec.phase === 'idle') {
    const due = s.turn + p.wait
    add('seek', p.id === 'yuan' ? '先索书面方略' : '按册寻访', 0,
      date(due) + '答复。' + (p.id === 'yuan' ? '回使带路，再发召书一季可到。' : p.trial + '或破格专委。'),
      () => {
        talSet(rec, 'looking', due)
        return p.route + '，' + date(due) + '等候回音。'
      }, after(p.id === 'yuan' ? due + 1 : due))
  }
  if (p.id === 'yuan') {
    const summon = (id, label, due, fee) => {
      add(id, label, fee, date(due) + '可到京议差，未授督师。', () => {
        talSet(rec, 'called', due)
        return '召书已发，' + date(due) + '可到京。王之臣手中兵权照旧。'
      }, after(due))
    }
    if (rec.phase === 'idle') {
      summon('invite', '径发召书', Math.max(4, s.turn + 2), 0)
      summon('express', '添驿迎召', Math.max(3, s.turn + 1), 1)
    } else if (rec.phase === 'reply') {
      summon('invite', '随回使发召', s.turn + 1, 0)
    }
    return options
  }
  if (rec.phase === 'reply') {
    add('trial', '先试一差', p.trialCost, '本季' + p.trial + '，季末出回执。', () => {
      talSet(rec, 'trial')
      return '本季先' + p.trial + '，只准动用已有的人手。'
    })
    const fee = p.trialCost + p.postCost + 1
    const loss = '皇命减' + p.pressure + (p.forced ? '，百姓信任减' + p.forced : '')
    add('warrant', '破格专委', fee, '本季即' + p.post + '。跳过联署，' + loss + '。', () => {
      s.court.seal -= p.pressure
      s.trust -= p.forced
      talSet(rec, 'direct')
      return '特旨准其' + p.post + '。原管官抗疏，' + loss + '。'
    }, s.court.seal < 45 ? '皇命不足45，特旨难越原管衙门' : s.trust < p.forced ? '乡里已无力出役' : '')
  }
  if (rec.phase === 'proof') {
    const obstacle = talObstacle(s, p)
    if (obstacle) {
      add('mediate', '召原管官会勘', 0, '再用一次余暇，凭回执当季取得联署，转任另议。', () => {
        rec.signed = true
        return '核过原簿，联署已齐。' + p.rival + '。'
      })
    }
    const extend = p.id === 'sun'
    add('promote', extend ? '凭回执联核各堡' : '凭回执转任', p.postCost,
      extend ? '将核册从一堡扩至各堡，由兵、工两部分押守费与出援两册。统兵权照旧。若兼掌守辽，秋防折合兵力多一千。' : '本季即' + p.post + '。' + p.rival + '。', () => {
      talSet(rec, 'posted')
      if (extend) return '准将核册从一堡扩至各堡，统兵权照旧。'
      return '凭回执转任，' + p.post + '。' + p.rival + '。'
    }, obstacle)
  }
  return options
}

export function talentList(s) {
  return talPeople.map(p => {
    const rec = s.talent[p.id]
    const commander = p.id === 'yuan' && s.front?.commander === 'yuan'
    const passedOver = p.id === 'yuan' && !commander &&
      (s.turn > 4 || s.decisions?.some(d => d.id === 'command'))
    const card = {
      id: p.id, name: p.name, history: p.history, sourceName: '《明史》卷' + p.volume,
      source: 'https://zh.wikisource.org/zh-hans/明史/卷' + p.volume,
    }
    if (passedOver) {
      const here = rec.phase === 'here'
      const authority = s.front.commander === 'sun' ? frontCommand(s).text + '袁无调兵权。' : '王之臣领辽事，袁无调兵权。'
      return {
        ...card, stage: here ? '抵京未任' : '会推已毕', role: '前辽东巡抚',
        detail: (here ? '袁已抵京。' : '') + '夏议已定，' + authority,
        actions: [],
      }
    }
    if (commander) {
      const { left, text } = frontCommand(s)
      return {
        ...card, role: '已奉督师差遣', stage: !left && s.front.handoverDay ? '已接印' : '已受命',
        detail: text, actions: [],
      }
    }
    const options = talOptions(s, p, rec)
    const grade = talGrade(rec)
    let role = grade === 2 ? p.post : grade === 1 ? p.trial : p.role
    let stage = talStages[rec.phase]
    let detail = talDetail(s, p, rec)
    if (p.id === 'sun' && grade) {
      if (s.front.commander === 'sun') {
        const command = frontCommand(s)
        stage = command.left ? '守辽候印' : '守辽已接印'
        role = '主持守辽，另' + role
        const timing = command.left ? '交印尚需 ' + command.left + ' 日，军令仍出王之臣。' : '第' + s.front.handoverDay + '日接印。'
        detail = timing + sunAuthority(s) + detail
      } else detail = sunAuthority(s) + detail
    }
    return {
      ...card, role, stage, detail,
      actions: options.map(({ id, label, desc, disabled }) => ({ id, label, desc, disabled })),
    }
  })
}

export function sunReviewCost(s) {
  const p = talPeople.find(p => p.id === 'sun')
  const rec = s.talent.sun
  const fee = p.postCost
  if (talGrade(rec) === 2) return '孙承宗已联核各堡，毋须再支银或另用余暇。' + sunAuthority(s)
  const price = '孙承宗凭回执从一堡扩核至各堡，须支太仓' + fee + '万两，用余暇1次。'
  if (rec.phase !== 'proof' || s.finished) return price + '眼下' + talDetail(s, p, rec) +
    (s.finished ? '已封卷。' : '未凭回执，暂不能扩核。')
  const missing = talObstacle(s, p)
  const balance = Number((s.money.treasury - fee).toFixed(2))
  const cost = balance < 0 ? '还差' + -balance + '万两' : '支后余' + balance + '万两'
  const ap = missing ? 2 : 1
  return price + '太仓现有' + Number(s.money.treasury.toFixed(2)) + '万两，' + cost + '。' +
    (missing ? missing + '，须先会勘，合计用余暇2次。' : '') +
    (s.ap < ap ? '余暇还差' + (ap - s.ap) + '次。' : '') +
    '统兵权照旧。' + (s.front.commander === 'sun' ? '秋防折合兵力多一千。' : '') + sunAuthority(s)
}

export function talentAct(s, personId, actionId) {
  const p = talPeople.find(item => item.id === personId)
  if (!p || (personId === 'yuan' && s.front?.commander === 'yuan')) return '此事已不可办。'
  const option = talOptions(s, p, s.talent[personId]).find(a => a.id === actionId)
  if (!option) return '当前进度不能这样差遣。'
  if (option.disabled) return option.disabled + '。'
  s.money.treasury -= option.fee
  return p.name + ' · ' + option.run() + (option.fee ? '太仓支' + option.fee + '万两。' : '')
}

export function talentEnd(s) {
  const notes = []
  const next = s.turn + 1
  for (const p of talPeople) {
    const rec = s.talent[p.id]
    if (p.id === 'yuan' && s.front?.commander === 'yuan') continue
    let text
    if (rec.phase === 'looking' && rec.due <= next) {
      talSet(rec, 'reply')
      text = p.offer
    } else if (rec.phase === 'called' || rec.phase === 'travel') {
      if (rec.due <= next) {
        talSet(rec, 'here')
        text = '已答召抵京，现可议督师差遣。原有兵权未动。'
      } else if (rec.phase === 'called') {
        talSet(rec, 'travel', rec.due)
        text = '已答召，持宁锦旧稿北上，预计' + talDates[rec.due] + '抵京。'
      }
    } else if (rec.phase === 'trial' || rec.phase === 'direct') {
      const direct = rec.phase === 'direct'
      talSet(rec, direct ? 'posted' : 'proof')
      text = p.result
      if (!direct && next < talDates.length) text += (talObstacle(s, p) ||
        (p.id === 'sun' ? '下季可将核册从一堡扩至各堡，统兵权照旧' : '下季可凭回执转任')) + '。'
    }
    if (text) notes.push(p.name + ' · ' + text)
  }
  return notes
}
