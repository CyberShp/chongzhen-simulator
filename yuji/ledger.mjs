// 五季试算。账面显示万两、万石，分别保留到钱、升。游戏第 1 日从八月廿四起算。
// 宁远三万名、陕北四万口均为局部样本。边赏在此合并走一条示范运路，不反推兵数。
const ledCash = n => Math.round(n * 1e5) / 1e5
const ledGrain = n => Math.round(n * 1e6) / 1e6
const ledLimit = n => Math.max(0, Math.min(100, Math.round(n)))
const ledNum = n => Number(n.toFixed(2))
const ledNames = { reward: '恩赏', wage: '营饷', food: '军粮', loan: '邻镇借粮', repay: '归还邻镇', relief: '赈粮', seed: '种粮' }
const ledMonths = ['七月旧欠', '八月旧欠', '天启七年九月', '十月', '十一月', '十二月', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '崇祯元年九月']
const ledSeasons = [0, 0.4 / 3, 0.25, 0.15, 0.2, 0.4]
const ledPay = 4.5
const ledReceiptDays = 8
const ledTruceGrain = 1 // 营粮每日耗 0.1 万石，余十日方能平息
const ledUnit = kind => ['reward', 'wage'].includes(kind) ? '万两' : '万石'
const ledSum = (items, value) => ledGrain(items.reduce((v, x) => v + value(x), 0))

export function newMoney() {
  return {
    day: 0, season: 0, treasury: 36, inner: 60, military: 22,
    special: { works: 20, banquet: 3, deeds: 1 }, civilDebt: 0, militaryDebt: 0,
    taxIn: 0, newTaxIn: 0, civilSpent: 0, militarySpent: 0, reminders: [],
    credit: 0, interest: 0, repaid: 0, civilDelay: 0, militaryDelay: 0,
    rewardPromised: 0, rewardPaid: 0, rewardIssued: 0, rewardStatus: '未议',
    wagesDue: 9, wagesPaid: 0, arrears: 2, morale: 68, campGrain: 12.6,
    rolls: ledMonths.slice(0, 2).map(month => ({ month, due: ledPay, paid: 0 })),
    hungry: 0, unfed: 0, petitions: 0, organizer: false, credible: false,
    rebuffed: false, riot: false, riotEver: false, riotCause: '', negotiate: false,
    riotPaid: 0, campEaten: 0, neighbour: 9, borrowed: 0, verified: 0,
    residents: 40000, displaced: 0, people: 66, village: 8, store: 6, seed: 1.5,
    sown: 0, irrigated: false, harvest: 0, taxGrain: 0, shortage: 0,
    need: 0, missing: 0, eaten: 0, markets: [0, 4, 4, 4, 4, 4],
    taxOrder: 'defer', orders: [], batches: [], journal: [], used: [],
  }
}

function ledLog(m, text, day = m.day, event) {
  m.journal.push(event ? { day, text, event } : { day, text })
}

// 复用收发簿的日期，不根据军报文字猜测何时再变。旧档重放时一并生成。
export function riotTimeline(m) {
  return m.journal.filter(row => row.event === 'riot' || row.event === 'settled')
    .map(({ day, event }, i) => `第${day}日${event === 'settled' ? '平息' : i ? '再变' : '初变'}`)
    .join(' → ')
}

export function riotProgress(m) {
  const paid = ledCash(m.wagesPaid - m.riotPaid)
  const grain = Math.floor(m.campGrain * 10)
  return `${m.negotiate ? '已准交涉' : '尚未准许交涉'}，本次哗变后实领${paid}万两（须满${ledPay}万两），营粮可支${grain}日（须余${ledTruceGrain * 10}日）。三项同时满足，营中才放人。`
}

function ledChoice(id, label, desc, disabled) {
  return disabled ? { id, label, desc, disabled } : { id, label, desc }
}

function ledCase(id, title, author, office, tag, body, question, voices, choices, history, source) {
  return { id, title, author, office, tag, body, question,
    voices: voices.map(([name, text]) => ({ name, text })), choices,
    ...(history && { history, source }) }
}

function ledOpen(m, kind) {
  return ledSum(m.orders.filter(o => o.kind === kind), o => o.left) +
    ledSum(m.batches.filter(b => b.kind === kind), b => b.amount - b.received)
}

function ledWageCap(s) {
  // 一季内准发本季及旧欠，未到月的部分在营库候领。已发未到者也占用额度。
  const m = s.money
  return Math.max(0, ledCash(m.wagesDue + (s.turn === 1 ? 1 : 3) * ledPay - ledOpen(m, 'wage')))
}

// 钱粮批法、回执和逐日结算共用同一份日程。当地开仓与邻镇急借走直递，不候阁票。
function ledSchedule(m, fx) {
  const draft = Math.max(1, Math.round(fx.days ?? 12))
  const ticket = m.day + draft
  const trip = (ready, days = 0, delay = 0) => ({ ready, days, delay })
  return {
    draft, ticket,
    road: trip(ticket, 36, fx.guard || fx.cao ? 0 : 4),
    sea: trip(ticket, 20),
    market: trip(ticket, 14),
    audit: trip(ticket + 8 + (fx.bi ? 2 : 6)),
    reject: trip(ticket + 8),
    works: trip(ticket + 40 - (fx.xu || 0) * 7),
    near: trip(m.day + 8, 9),
    local: trip(m.day + (fx.lu ? 3 : 7)),
  }
}

// 官道运力按旬分配。未装车前只能报最快日期，装车后按实际出发日计算。
function ledArrival(route, depart = route.ready) {
  return depart + route.days + route.delay
}

function ledNeedsAudit(m, order) {
  return !order.check && ['wage', 'reward'].includes(order.kind) &&
    !m.orders.some(other => other.kind === 'audit' && other.id > order.id)
}

// 按出票时能否随附独立验册判断。孙承宗奉命后可与各部联核新票，交印前仍由王之臣发军令。
export function hasPayReview(fx) {
  return Boolean(fx.check || fx.bi > 0 || (fx.commander === 'sun' && fx.sun > 0 && fx.support > 0))
}

function ledOffer(s, fx) {
  const m = s.money
  const schedule = ledSchedule(m, fx)
  const { draft, road, local } = schedule
  const roadNote = `拟票${draft}日，官道${road.days}日${road.delay ? '，另候接应' + road.delay + '日' : ''}。首车最快第${ledArrival(road)}日到，候车另计。`
  const wage = Math.min(13.5, ledWageCap(s))
  const aid = Math.min(4, m.store)
  const escort = (fx.guard || 0) + (fx.cao || 0)
  const seaCost = escort ? 8 : 10
  const ship = m.markets[s.turn]
  const price = ship ? Math.min(3, Math.max(0.6, ledCash(6 * m.residents / 40000 / ship))) : 0
  const cost = ledCash(price * ship)
  const repay = Math.min(6, ledCash(m.borrowed - ledOpen(m, 'repay')))
  const shortage = (cost, fund = 'military') => m[fund] < cost
    ? `${fund === 'military' ? '新饷' : '太仓'}少${ledNum(cost - m[fund])}万两` : ''
  const review = hasPayReview(fx)
  const credit = Math.floor(Math.min(27, 396 * ledSeasons[s.turn] * 0.9 * 0.3))
  const wageChoice = ledChoice('pay', `拨营饷${wage}万`, `新饷出银。旧欠先偿，${review ? '附独立验册' : '无对册，末四分之一须候勘'}。` + roadNote, !wage ? '本季应发已尽数列票' : shortage(wage))
  const both = ledChoice('both', `发饷${wage}万，运粮9万石`, `共支新饷${wage + 9}万。先装粮，银队可能顺延。` + roadNote, !wage ? '饷已列票，可另派粮车' : shortage(wage + 9))
  const land = ledChoice('land', '京仓购运九万石', '新饷支9万。' + roadNote, shortage(9))
  const sea = ledChoice('sea', '海运六万石', `新饷支${seaCost}万，含船价${escort ? '，已有护航' : '和另雇护航'}。拟票${draft}日，自天津航行${schedule.sea.days}日，第${ledArrival(schedule.sea)}日到营。`, shortage(seaCost))
  const near = ledChoice('near', '向邻镇借六万石', `飞递${schedule.near.ready - m.day}日，邻仓车行${schedule.near.days}日，第${ledArrival(schedule.near)}日到营。借粮须运还。`, m.neighbour < 6 ? '邻镇余粮不足' : '')
  const wait = ledChoice('wait', '暂缓，照旧案办', '旧令继续走，新款不拨，已欠的仍挂在账上。')
  const pending = m.orders.some(o => ledNeedsAudit(m, o))
  const audit = ledChoice('audit', '遣人赴营对册', pending
    ? `拟票${draft}日，递送和比勘共${schedule.audit.ready - schedule.ticket}日，第${schedule.audit.ready}日核旧票。银未到营仍须等候。`
    : '比对库票、原册和领状。', pending ? '' : '暂无缺册银票，或已遣人核对')
  const granary = ledChoice('store', `就地开仓${aid}万石`, `赈册先行，${local.ready - m.day}日送达，第${local.ready}日到户。县仓现存${m.store}万石。`, aid ? '' : '县仓已空')
  const market = ledChoice('market', '向邻县买粮', ship ? `太仓支${cost}万，按常价${ledNum(price)}倍买${ship}万石。拟票${draft}日，运粮${schedule.market.days}日，第${ledArrival(schedule.market)}日到户。` : '本季商粮已尽。', !ship ? '无粮可买' : shortage(cost, 'treasury'))
  return { schedule, roadNote, wage, aid, seaCost, ship, price, cost, repay, shortage, review, credit, wageChoice, both, land, sea, near, wait, audit, granary, market }
}

export function ledgerCases(s, fx = {}) {
  const m = s.money
  const a = ledOffer(s, fx)
  const { shortage, wait, both, wageChoice, audit, market, granary, land, sea, near } = a
  const reserve = `太仓${m.treasury}万，内帑${m.inner}万，新饷${m.military}万。`
  const camp = `宁远欠${ledNum(m.wagesDue)}万两，粮可支${Math.floor(m.campGrain * 10)}日。${reserve}`
  const village = `陕北样县尚有${m.residents}口，家粮${ledNum(m.village)}万石，县仓${m.store}万石。每万人每月吃半万石。`
  const verify = `边赏许${m.rewardPromised}万，已支${m.rewardIssued}万，实领${m.rewardPaid}万。营饷另欠${m.wagesDue}万。`
  const foodVoices = [['仓官', '京仓运价低，车若赶到，人早已饿了几日。'], ['邻镇守备', `此地只余${m.neighbour}万石，借粮须写还期。`]]
  if (s.turn === 1) return [ledCase('led-reward', '五十四万两，谁先让出库银', '户部堂官', '户部', '登极恩赏',
    `${reserve}下旬常项例支18万。工部修仓20万、光禄寺3万、顺天府税契1万可借。赏银与正饷分册，到营后须验领。${a.roadNote}`,
    '许不许每兵二两的恩赏？',
    [['工部', '二十万一动，修仓就得搁置。入冬每旬少两运位。'], ['经饷官', '恩赏可以示信，不能把宁远两个月旧饷抹掉。']],
    [ledChoice('full', '四处筹足五十四万', '太仓出30万，三处出24万。若只剩6万，下旬例支缺12万。', shortage(30, 'treasury')),
     ledChoice('split', '先拨四十二万', '太仓出18万，三处出24万。余12万限冬末补领，须另批。', shortage(18, 'treasury')),
     ledChoice('inner', '内帑垫十二万', '内帑先补太仓，太仓再出30万，三处出24万。照发54万。', shortage(18, 'treasury') || (m.inner < 12 && '内帑少于12万')),
     ledChoice('none', '不许新赏，仍欠旧饷', '保留修仓和旧用。没有新承诺，也没有赏银。')],
    '《崇祯长编》卷一壬戌条列四处拟银与每兵二两。此赏分给边军各镇，游戏合用一条运路试算。宁远三万名的正饷另册。',
    'https://zh.wikisource.org/zh-hans/崇禎長編/卷001')]
  if (s.turn === 2) return [
    ledCase('led-proof', '关门的收条，能作军士的领状吗', '兵科给事中', '兵科', '交割互证', `${verify}宁远粮可支${Math.floor(m.campGrain * 10)}日。${reserve}`, '这季先追哪一笔？',
      [['关吏', '进关的车数可以具结。营中谁领了钱，请查花名册。'], ['宁远把总', '冬粮将尽，来春的车要趁早派。']], [both, wageChoice, audit, wait]),
    ledCase('led-famine', '旱后入冬，先开谁的仓', '延安府知府', '陕西', '冬赈', village,
      '先救今冬，还是把仓粮留到青黄不接时？', [['县令', '仓近，粮少。开仓可救眼前。'], ['粮商', '本季可调四万石，须先付银。']], [granary, market, wait]),
  ]
  if (s.turn === 3) return [
    ledCase('led-seed', '种粮下地，还是入锅', '陕西布政使', '陕西', '春耕', `${village}另存种粮${m.seed}万石。`, '如何保住这一茬？',
      [['里长', '吃了种粮，秋天就无从交租。'], ['水利官', '修渠须赶在结穗前，已经失去的收成补不回。']],
      [ledChoice('works', '拨银修渠，留种下田', `太仓出4万。拟票${a.schedule.draft}日，第${a.schedule.works.ready}日完工，减轻三分之一旱损。`, shortage(4, 'treasury')),
       ledChoice('sow', '留种春播', '保住种粮，秋成看旱情和留下的农户。'),
       ledChoice('eat', '种粮开粥厂', `动用1.5万石救急，第${a.schedule.local.ready}日到户，样县此茬无种可播。`)]),
    ledCase('led-spring', '开春接济关外', '经饷主事', '户部', '军需', camp, '银粮跟着哪一队走？', foodVoices, [both, near, sea, wait]),
  ]
  if (s.turn === 4) return [
    ledCase('led-road', '关外续粮，车船孰先', '辽东巡抚衙门', '辽东', '借粮', camp, '怎样接上这一季口粮？', foodVoices, [land, near, sea, wait]),
    ledCase('led-roll', '守兵再请清饷', '兵部职方司', '兵部', '营册', `${verify}已递请饷书${m.petitions}次。`, '发、查，还是压下请饷书？',
      [['营中书手', '旧册新册对得上，才敢把押下的尾款放出去。'], ['掌印官', '压下具名呈文，军士便会自己找人出头。']],
      [wageChoice, audit, ledChoice('reject', '压下请饷书', `不出银。拟票${a.schedule.draft}日，第${a.schedule.reject.ready}日传到。两度请饷后仍欠满四月，可能聚哗。`, m.petitions < 2 ? '未曾两度请饷' : ''), wait]),
  ]
  return [
    ledCase('led-autumn', '秋收以后，拿什么入仓', '陕西巡按', '陕西', '秋成', `${village}春播${m.sown}万石种，${m.irrigated ? '渠已通' : '未见新渠'}。`, '收成到手后，先留给谁？',
      [['里长', '在乡的人少了，能割的田也少。'], ['仓吏', '旧仓若不补，下次只能远购。']],
      [ledChoice('defer', '免本茬仓粮', '收成全留在户，县仓不入新粮。'),
       ledChoice('levy', '收粮补县仓', '就本茬收成征至多1.5万石，入县仓，不能再折作太仓银。'), market]),
    ledCase('led-payday', '秋防之前再勾销银粮', '户部经饷官', '户部', '秋防', `${camp}邻镇尚待归粮${m.borrowed}万石。`, '最后这批运力用在哪里？',
      [['经饷官', '若又拖一季，军士仍须追问。'], ['管粮官', '邻镇拨来的粮，也得有人运回。']],
      [both, wageChoice, ledChoice('repay', `购还邻镇${a.repay}万石`, `新饷支${a.repay}万两购粮，抵仓才销借券。` + a.roadNote, a.repay ? shortage(a.repay) : '无未办借券'), wait]),
  ]
}

export function ledgerActions(s, fx = {}) {
  const m = s.money
  const a = ledOffer(s, fx)
  const left = m.rewardPromised - m.rewardIssued
  const items = [
    ledChoice('fund', '内帑济太仓', '把内帑12万两转入太仓。宫中备用同额减少。', m.inner < 12 && '内帑不足12万'),
    ledChoice('transfer', '常项挪给新饷', '太仓转9万到新饷。原定例支不减。', a.shortage(9, 'treasury')),
    ledChoice('credit', `借商银${a.credit}万济饷`, `以本季未收新饷作保，利五分。首批解银抵京即扣本息${ledCash(a.credit * 1.05)}万。`),
    a.wageChoice,
    ledChoice('food', '再运军粮六万石', '新饷支6万，与银队排班。' + a.roadNote, a.shortage(6)),
    a.audit,
    a.granary,
    a.market,
    ledChoice('collect', '催解两账旧欠', '本季末追收本季额征的五分，实收由九成提到九成五。差役挤占本季官道一运位。'),
  ]
  if (left > 0) items.unshift(ledChoice('balance', `补发恩赏${left}万`, '太仓出银，到营后须验领。' + a.roadNote, a.shortage(left, 'treasury')))
  return items.map(x => {
    const id = 'led-' + x.id
    if (!m.used.includes(`${s.turn}-${x.id}`)) return { ...x, id, disabled: x.disabled || '' }
    // 已办的差事显示当时的回执，换相或加驿后不以新条件重算旧令。
    const original = s.decisions?.find(d => d.kind === 'extra' && d.pick === id)
    return { id, label: original?.label ?? x.label, desc: original?.reply ?? '详见收发簿。', disabled: '本季已办' }
  })
}

// 按朱批锁下承办条件，署名、押运和核册不会随换人瞬间改写。先扣银或实物，候车款在订单内。
function ledIssue(s, fx, choice) {
  const m = s.money
  const a = ledOffer(s, fx)
  const order = (kind, amount, route, cost = 0) => {
    const id = m.orders.length + 1
    const { ready, days, delay } = a.schedule[route]
    const check = a.review
    const reviewDays = Math.max(1, 6 - (fx.bi || 0) - (fx.support || 0) - (fx.commander === 'yuan' ? 1 : 0))
    m.orders.push({ id, kind, amount, route, cost, left: amount, ready, issued: m.day, days, delay, check, reviewDays })
    return ledArrival(a.schedule[route])
  }
  const dispatch = (kind, amount, route, cost) => {
    m.military = ledCash(m.military - cost)
    const eta = order(kind, amount, route, cost)
    return `新饷支${cost}万，${ledNames[kind]}${amount}${ledUnit(kind)}，${route === 'road' ? '首车最快' : ''}第${eta}日抵达`
  }
  const release = (kind, amount) => {
    const date = order(kind, amount, 'local')
    return `先启本地仓${amount}万石，第${date}日到户`
  }
  switch (choice) {
    case 'none':
      m.rewardStatus = '未许赏'
      return '未许恩赏，三处银仍归原用。宁远旧欠另议'
    case 'full':
    case 'inner':
    case 'split': {
      if (choice === 'inner') {
        m.inner -= 12
        m.treasury = ledCash(m.treasury + 12)
      }
      const treasury = choice === 'split' ? 18 : 30
      const amount = treasury + 24
      m.treasury = ledCash(m.treasury - treasury)
      m.special = { works: 0, banquet: 0, deeds: 0 }
      m.rewardStatus = '限冬末领齐'
      m.rewardPromised = 54
      m.rewardIssued = amount
      const eta = order('reward', amount, 'road', amount)
      return `太仓出${treasury}万，工部、光禄、税契合出24万。${choice === 'inner' ? '内帑已垫12万。' : ''}余库${m.treasury}万，下旬例支尚缺${ledNum(Math.max(0, 18 - m.treasury))}万。赏银首车最快第${eta}日抵营，${amount === 42 ? '余12万须另拨，' : ''}旧饷未销`
    }
    case 'balance': {
      const amount = m.rewardPromised - m.rewardIssued
      m.treasury = ledCash(m.treasury - amount)
      m.rewardIssued += amount
      const eta = order('reward', amount, 'road', amount)
      return `太仓补出恩赏${amount}万，首车最快第${eta}日到营`
    }
    case 'pay': return dispatch('wage', a.wage, 'road', a.wage)
    case 'land': return dispatch('food', 9, 'road', 9)
    case 'food': return dispatch('food', 6, 'road', 6)
    case 'both': return [dispatch('food', 9, 'road', 9), dispatch('wage', a.wage, 'road', a.wage)].join('。')
    case 'sea': return dispatch('food', 6, 'sea', a.seaCost)
    case 'near': {
      m.neighbour -= 6
      const eta = order('loan', 6, 'near')
      return `邻镇封存六万石，借券待发，第${eta}日到营。邻仓可用余${m.neighbour}万石`
    }
    case 'repay': return dispatch('repay', a.repay, 'road', a.repay)
    case 'fund':
      m.inner -= 12
      m.treasury = ledCash(m.treasury + 12)
      return `内帑转出12万，内余${m.inner}万，太仓余${m.treasury}万`
    case 'transfer':
      m.treasury = ledCash(m.treasury - 9)
      m.military = ledCash(m.military + 9)
      return `常项转入新饷9万。太仓余${m.treasury}万，新饷余${m.military}万`
    case 'credit':
      m.military = ledCash(m.military + a.credit)
      m.credit += a.credit
      m.interest = ledCash(m.interest + a.credit * 0.05)
      return `商户先付${a.credit}万，本季解到新饷须先扣${ledCash(a.credit * 1.05)}万还商`
    case 'collect':
      m.reminders.push(s.turn)
      return '差役出京催征，本季官道每旬少一运位，季末核实后方入库'
    case 'audit': {
      const date = order('audit', 1, 'audit')
      return `复核使带走此前银票副本，第${date}日可在营中对旧册`
    }
    case 'reject': {
      const date = order('reject', 1, 'reject')
      return `请饷书发还，第${date}日传到营中。旧欠仍在`
    }
    case 'store':
      m.store = ledGrain(m.store - a.aid)
      return release('relief', a.aid)
    case 'market': {
      m.markets[s.turn] = 0
      m.treasury = ledCash(m.treasury - a.cost)
      const date = order('relief', a.ship, 'market', a.cost)
      return `太仓支${a.cost}万，商粮${a.ship}万石已封存，第${date}日可到户`
    }
    case 'works': {
      m.treasury = ledCash(m.treasury - 4)
      const date = order('works', 1, 'works', 4)
      return `太仓拨4万，留种春播，水渠第${date}日完工再核旱损`
    }
    case 'sow': return '留足种粮，二月下田。农户能留下多少，还看春夏口粮'
    case 'eat': {
      const seed = m.seed
      m.seed = 0
      return release('seed', seed) + '，此茬无种'
    }
    case 'levy':
    case 'defer':
      m.taxOrder = choice
      return choice === 'levy' ? '秋收后据实征粮，不足不追' : '秋粮全留农户，县仓不补'
    default: return '未加新令，旧批和积欠仍照册接续'
  }
}

function ledApply(s, fx, key, options, choice) {
  const m = s.money
  const option = options?.find(x => x.id === choice)
  if (!option || m.used.includes(key) || m.season >= s.turn) return '本案未开或已办。'
  if (option.disabled) return option.disabled
  m.used.push(key)
  const result = ledIssue(s, fx, choice.replace(/^led-/, '')) + '。'
  ledLog(m, result, m.day + 1)
  return result
}

export function ledgerAct(s, id, choiceId, fx = {}) {
  const item = ledgerCases(s, fx).find(x => x.id === id)
  return ledApply(s, fx, id, item?.choices, choiceId)
}

export function ledgerExtra(s, id, fx = {}) {
  return ledApply(s, fx, s.turn + '-' + id.replace(/^led-/, ''), ledgerActions(s, fx), id)
}

// 旬首重排车位，旧票依批复日期优先。每车保留过关、抵营和分次签领的实际日期。
function ledDepart(m, slots) {
  const orders = m.orders.filter(o => o.left && o.ready <= m.day)
    .sort((a, b) => a.ready - b.ready || a.id - b.id)
  for (const o of orders) {
    if (o.kind === 'audit' || o.kind === 'works' || o.kind === 'reject') {
      o.left = 0
      if (o.kind === 'audit') {
        m.verified = Math.max(m.verified, o.id - 1)
        ledLog(m, `第${o.id}号复核使抵营。此前银票均可比册。`)
      } else if (o.kind === 'works') {
        m.irrigated = true
        ledLog(m, '水渠竣工，尚未成熟的谷物可少受旱损。')
      } else {
        m.rebuffed = true
        ledLog(m, '具名请饷书退到营门。')
      }
      continue
    }
    const road = o.route === 'road'
    const load = ledUnit(o.kind) === '万两' ? 5 : 1
    const amount = road ? Math.min(o.left, ledCash(slots * load)) : o.left
    if (!amount) continue
    if (road) slots = ledGrain(slots - amount / load)
    o.left = ledGrain(o.left - amount)
    if (o.kind === 'loan') m.borrowed += amount
    const arrive = ledArrival(o, m.day)
    const b = { order: o.id, id: m.batches.length + 1, kind: o.kind, amount, depart: m.day,
      pass: road ? m.day + 27 : null, arrive,
      checkAt: arrive + o.reviewDays, received: 0, claims: [] }
    m.batches.push(b)
    ledLog(m, `第${b.id}批${ledNames[o.kind]}${amount}${ledUnit(o.kind)}启运，${o.delay ? '关外候护送' + o.delay + '日，' : ''}第${b.arrive}日抵达。`)
  }
  return slots
}

function ledArrears(m) {
  m.wagesDue = ledCash(ledSum(m.rolls, x => x.due - x.paid))
  m.arrears = m.wagesDue / ledPay
}

function ledReceipt(m, b) {
  const o = m.orders[b.order - 1]
  const proof = o.check || b.order <= m.verified
  const cap = proof ? b.amount : b.kind === 'wage' ? ledCash(b.amount * 0.75) : 0
  let amount = ledCash(cap - b.received)
  if (!amount) return
  if (b.kind === 'wage') {
    amount = Math.min(amount, m.wagesDue)
    if (!amount) return
    let balance = amount
    for (const roll of m.rolls) {
      const paid = Math.min(balance, ledCash(roll.due - roll.paid))
      roll.paid = ledCash(roll.paid + paid)
      balance = ledCash(balance - paid)
      if (!balance) break
    }
    m.wagesPaid = ledCash(m.wagesPaid + amount)
    ledArrears(m)
  } else {
    m.rewardPaid = ledCash(m.rewardPaid + amount)
    if (m.rewardPaid === m.rewardPromised) m.morale = ledLimit(m.morale + 5)
  }
  b.received = ledCash(b.received + amount)
  b.claims.push({ amount, day: m.day, report: m.day + ledReceiptDays })
  ledLog(m, `第${b.id}批${ledNames[b.kind]}实领${amount}万，回单第${m.day + ledReceiptDays}日到京。`)
}

function ledArrive(m) {
  for (const b of m.batches) {
    if (m.day === b.pass) ledLog(m, `第${b.id}批${ledNames[b.kind]}过山海关，尚未到营。`)
    if (b.arrive > m.day || b.received >= b.amount) continue
    if (ledUnit(b.kind) === '万两') {
      if (b.arrive === m.day) ledLog(m, `第${b.id}批${ledNames[b.kind]}${b.amount}万抵营，待勘。`)
      if (m.day >= b.checkAt) ledReceipt(m, b)
      continue
    }
    if (b.kind === 'repay') {
      m.neighbour += b.amount
      m.borrowed -= b.amount
    } else if (b.kind === 'relief' || b.kind === 'seed') {
      m.village = ledGrain(m.village + b.amount)
    } else {
      m.campGrain = ledGrain(m.campGrain + b.amount)
    }
    b.received = b.amount
    ledLog(m, `第${b.id}批${ledNames[b.kind]}${b.amount}万石交讫。`)
  }
}

function ledDue(m, civil, military) {
  for (const [fund, debt, spent, due, name] of [
    ['treasury', 'civilDebt', 'civilSpent', civil, '太仓例支'],
    ['military', 'militaryDebt', 'militarySpent', military, '新饷别镇及粮运'],
  ]) {
    const total = ledCash(m[debt] + due)
    if (!total) continue
    const paid = Math.min(m[fund], total)
    m[fund] = ledCash(m[fund] - paid)
    m[spent] = ledCash(m[spent] + paid)
    m[debt] = ledCash(total - paid)
    if (due || paid) ledLog(m, `${name}应付${total}万，实付${paid}万，欠${m[debt]}万。`)
  }
}

function ledRevenue(s, share) {
  const m = s.money
  const civil = ledCash(300 * ledSeasons[s.turn] * share)
  const military = ledCash(396 * ledSeasons[s.turn] * share)
  m.taxIn = ledCash(m.taxIn + civil)
  m.newTaxIn = ledCash(m.newTaxIn + military)
  m.treasury = ledCash(m.treasury + civil)
  const repayment = Math.min(military, ledCash(m.credit + m.interest - m.repaid))
  m.military = ledCash(m.military + military - repayment)
  m.repaid = ledCash(m.repaid + repayment)
  ledLog(m, `解银实到，太仓收${civil}万，新饷收${military}万。`)
  if (repayment) ledLog(m, `商户凭借券自新饷扣回本息${repayment}万。`)
  ledDue(m, 0, 0)
}

function ledVillage(m) {
  if (m.day === 166) {
    m.sown = m.seed
    m.seed = 0
    ledLog(m, `二月播种${m.sown}万石。`)
  }
  if (m.day === 336) {
    const loss = 0.35 * (m.irrigated ? 2 / 3 : 1)
    m.harvest = ledGrain(24 * (m.sown / 1.5) * (m.residents / 40000) * (1 - loss))
    m.taxGrain = m.taxOrder === 'levy' ? Math.min(m.harvest, 1.5) : 0
    m.village = ledGrain(m.village + m.harvest - m.taxGrain)
    m.store = ledGrain(m.store + m.taxGrain)
    ledLog(m, `秋收${ledNum(m.harvest)}万石，征入县仓${m.taxGrain}万石。`)
  }
  const day = (m.day + 23) % 30
  const monthly = m.residents / 20000
  const need = ledGrain(ledGrain(monthly * (day + 1) / 30) - ledGrain(monthly * day / 30))
  const eaten = Math.min(m.village, need)
  m.need = ledGrain(m.need + need)
  m.missing = ledGrain(m.missing + need - eaten)
  m.village = ledGrain(m.village - eaten)
  m.eaten = ledGrain(m.eaten + eaten)
  if (day !== 29) return
  m.shortage = m.need ? m.missing / m.need : 0
  const moved = Math.min(4000, Math.round(m.residents * m.shortage * 0.2))
  m.residents -= moved
  m.displaced += moved
  m.people = ledLimit(m.people + (m.missing ? -18 * m.shortage : 1))
  if (moved) ledLog(m, `月缺粮${ledNum(m.missing)}万石，${moved}人离乡。`)
  m.missing = m.need = 0
}

function ledObserve(m) {
  const eaten = Math.min(0.1, m.campGrain)
  m.campGrain = ledGrain(m.campGrain - eaten)
  m.campEaten = ledGrain(m.campEaten + eaten)
  m.hungry = eaten === 0.1 ? 0 : m.hungry + 1
  if (m.hungry) m.unfed++
  if (m.day >= 36 && (m.day - 6) % 30 === 0) {
    const received = ledCash(m.wagesPaid - (m.previousPaid || 0))
    const shortage = Math.max(0, 1 - received / ledPay)
    const change = (!shortage && !m.unfed ? 3 : 0) - 8 * shortage - 0.6 * m.unfed - (m.arrears >= 3 ? 2 : 0)
    m.morale = ledLimit(m.morale + Math.max(-20, change))
    m.unfed = 0
    m.previousPaid = m.wagesPaid
    if (m.arrears >= 3) {
      m.petitions++
      ledLog(m, `宁远第${m.petitions}次请饷，欠${ledNum(m.arrears)}月。`)
    } else {
      m.petitions = 0
      m.rebuffed = false
    }
  }
  m.organizer = m.petitions >= 2 && m.arrears >= 3
  // 口头许诺、尚未起运或无独立册据的银票不能安抚军心。
  const arriving = m.batches.filter(b => b.kind === 'wage' && b.checkAt <= m.day + 20 &&
    (b.order <= m.verified || m.orders[b.order - 1].check))
  m.credible = ledSum(arriving, b => b.amount - b.received) >= ledPay
  const famine = m.arrears >= 3 && m.hungry >= 10
  const refusal = m.arrears >= 4 && m.rebuffed
  if (!m.riot && m.organizer && !m.credible && (famine || refusal)) {
    m.riot = m.riotEver = true
    m.riotPaid = m.wagesPaid
    const reason = `第${m.day}日欠饷${ledNum(m.arrears)}个月，${famine ? '连续断粮' + m.hungry + '日' : '具名请饷被驳回'}，${m.petitions}次请饷后有人串联，二十日内无可核的一月饷`
    m.riotCause = reason
    ledLog(m, reason + '，聚众哗变。', m.day, 'riot')
  }
  if (m.riot && m.negotiate && m.wagesPaid - m.riotPaid >= ledPay && m.campGrain >= ledTruceGrain) {
    m.riot = false
    m.rebuffed = false
    m.petitions = 0
    m.organizer = false
    m.negotiate = false
    ledLog(m, '营中见到一月实饷，余粮可支十日以上，交涉放人。', m.day, 'settled')
  }
}

function ledPromise(s) {
  const m = s.money
  if (!m.rewardPromised || s.turn < 2) return
  if (s.turn === 2) {
    const kept = m.rewardPaid === m.rewardPromised
    m.rewardStatus = kept ? '如期' : '失期'
    s.trust = ledLimit(s.trust + (kept ? 3 : -5))
    ledLog(m, `冬末核赏${m.rewardStatus}，实领${m.rewardPaid}万，守约${kept ? '加三' : '减五'}。`)
  } else if (m.rewardStatus === '失期' && m.rewardPaid === m.rewardPromised) {
    m.rewardStatus = '迟补'
    s.trust = ledLimit(s.trust + 2)
    ledLog(m, '恩赏迟补，守约回升二。')
  }
}

export function ledgerEnd(s, _fx = {}) {
  const m = s.money
  if (m.season >= s.turn) return []
  const first = m.day
  const before = m.journal.length
  const last = 36 + (s.turn - 1) * 90
  const collect = m.reminders.includes(s.turn)
  const capacity = 10 - (s.turn === 2 && !m.special.works ? 2 : 0) - (collect ? 1 : 0)
  let slots = capacity
  while (m.day < last) {
    m.day++
    const d = m.day
    const close = d >= 36 && (d - 6) % 30 === 0
    // 常项拖欠时，两班承运车夫不到岗。解银补足后，下旬才能重新雇齐。
    if ((d - 7) % 10 === 0 || d === 1) slots = capacity - (m.civilDebt > 0 ? 2 : 0)
    if (d === 6) ledDue(m, 18, 0)
    if (d >= 26 && (d - 26) % 30 === 0) ledRevenue(s, s.turn === 1 ? 0.9 : 0.3)
    if (d === last && collect) ledRevenue(s, 0.05)
    if (close) {
      // 一个整月新饷应支30万。另镇与运费22.5万，宁远饷4.5万入册，口粮3万由玩家安排。
      ledDue(m, d === 36 ? 4.5 : 22.5, 22.5)
      m.rolls.push({ month: ledMonths[m.rolls.length], due: ledPay, paid: 0 })
      ledArrears(m)
    }
    if (m.civilDebt) m.civilDelay++
    if (m.militaryDebt) m.militaryDelay++
    slots = ledDepart(m, slots)
    ledArrive(m)
    ledVillage(m)
    ledObserve(m)
  }
  ledPromise(s)
  m.season = s.turn
  const journal = m.journal.slice(before)
  const lines = journal
    .filter(row => !/例支应付|别镇及粮运应付|解银实到|次请饷，欠/.test(row.text))
    .map(row => `第${row.day}日 · ${row.text}`)
  return [
    `第${first + 1}至${last}日，太仓余${m.treasury}万，常项欠${m.civilDebt}万。新饷余${m.military}万，别镇及粮运欠${m.militaryDebt}万。`,
    `宁远累计实领营饷${m.wagesPaid}万，仍欠${ledNum(m.arrears)}月。登极恩赏另领${m.rewardPaid}万。`,
    ...lines,
  ]
}

function ledPaper(m, kind) {
  const batches = m.batches.filter(b => b.kind === kind)
  const received = ledSum(batches, b => b.received)
  const issued = ledSum(m.orders.filter(o => o.kind === kind), o => o.amount)
  const shipped = ledSum(batches, b => b.amount)
  const delivered = ledSum(batches.filter(b => b.arrive <= m.day), b => b.amount)
  const confirmed = ledSum(batches.flatMap(b => b.claims).filter(c => c.report <= m.day), c => c.amount)
  return `支${issued}，候车${ledNum(issued - shipped)}，在途${ledNum(shipped - delivered)}，到营待领${ledNum(delivered - received)}，实领${received}（回京领状${confirmed}）`
}

// 启运时立借券，归粮抵仓后才销账。还在路上的粮仍计入所欠。
export function grainAccount(m) {
  const returning = m.batches.filter(b => b.kind === 'repay')
  const returned = ledSum(returning, b => b.received)
  return {
    grainLoan: ledGrain(m.borrowed + returned), grainReturned: returned,
    grainQueued: ledSum(m.orders.filter(o => o.kind === 'repay'), o => o.left),
    grainTransit: ledSum(returning, b => b.amount - b.received),
    grainDebt: ledGrain(m.borrowed),
  }
}

export function loanSummary(m) {
  const a = grainAccount(m)
  if (!a.grainLoan) return '未借邻镇粮。'
  return `向邻镇借粮${a.grainLoan}万石，已运还${a.grainReturned}万石。` +
    (a.grainQueued ? `归粮${a.grainQueued}万石候车。` : '') +
    (a.grainTransit ? `归粮${a.grainTransit}万石在途，抵仓才销券。` : '') +
    (a.grainDebt ? `尚欠邻镇${a.grainDebt}万石，借券未销。` : '已抵仓销券。')
}

function ledRoadDate(m, o) {
  return `第${o.ready}日起候车，最快第${ledArrival(o, Math.max(o.ready, m.day + 1))}日到`
}

function ledQueue(m, o) {
  const tasks = { audit: '核旧票', works: '水渠完工', reject: '驳回请饷书传到' }
  if (tasks[o.kind]) return `第${o.ready}日${tasks[o.kind]}`
  const cargo = `${ledNames[o.kind]}${o.left}${ledUnit(o.kind)}`
  if (o.route !== 'road') return `${cargo}，第${ledArrival(o)}日到`
  return cargo + '，' + ledRoadDate(m, o)
}

// 已发路单按开票当日的护送、拟票和车次回话，不能拿今天的新单日期倒推。
export function loanProgress(s, fx) {
  const m = s.money
  const paid = ledSum(m.orders.filter(o => o.kind === 'repay'), o => o.cost)
  const queue = m.orders.find(o => o.kind === 'repay' && o.left)
  const moving = m.batches.filter(b => b.kind === 'repay' && b.received < b.amount)
  const dates = moving.map(b => `第${b.id}批${b.amount}万石，第${b.arrive}日抵仓。`).join('')
  if (paid) return `购粮已支新饷${paid}万两，新饷现余${ledNum(m.military)}万两。` + loanSummary(m) +
    (queue ? ledRoadDate(m, queue) + '仓，候车耽搁另计。' : '') + dates
  if (!m.borrowed) {
    const loan = m.orders.find(o => o.kind === 'loan' && o.left)
    return loan ? '借粮已批，尚未启运立券。' + ledQueue(m, loan) + '营。' : loanSummary(m)
  }
  if (s.finished || s.decisions.some(d => d.id === 'led-payday')) return loanSummary(m) + '秋防末案已裁，未批购还。'
  const a = ledOffer(s, fx)
  const balance = a.shortage(a.repay) || `支后余${ledNum(m.military - a.repay)}万两`
  return loanSummary(m) + `秋防末案购还${a.repay}万石，须支新饷${a.repay}万两，不耗余暇。现有新饷${ledNum(m.military)}万两，${balance}。` +
    (s.turn === 5 && !a.shortage(a.repay) ? a.roadNote : '') + '抵仓才销券。'
}

export function wageReceipt(m, afterOrder = 0) {
  const batches = m.batches.filter(b => b.kind === 'wage' && b.order > afterOrder)
  const issued = batches.flatMap(b => b.claims).filter(c => c.report > m.day)
  if (issued.length) return `已有领状在途，首份第${Math.min(...issued.map(c => c.report))}日到京。`
  const queue = m.orders.filter(o => o.kind === 'wage' && o.id > afterOrder && o.left)
  const earliest = Math.min(...queue.map(o => ledArrival(o, Math.max(o.ready, m.day + 1)) + o.reviewDays),
    ...batches.filter(b => b.checkAt > m.day).map(b => b.checkAt))
  return Number.isFinite(earliest) ? `若按期验发，首份领状最快第${earliest + ledReceiptDays}日到京。` : ''
}

export function wageProgress(m) {
  const queue = m.orders.filter(o => o.left && ['wage', 'audit'].includes(o.kind))
  const next = m.batches.find(b => b.kind === 'wage' && b.arrive > m.day)
  return '营饷累计（万两）' + ledPaper(m, 'wage') + `，仍欠${ledNum(m.wagesDue)}万两。` +
    queue.map(o => ledQueue(m, o) + '。').join('') + (next ? `在途饷银首批第${next.arrive}日抵营。` : '') + wageReceipt(m)
}

export function rewardSummary(m) {
  return `登极恩赏（万两）· ${m.rewardStatus}。许${m.rewardPromised}，尚未拨${m.rewardPromised - m.rewardIssued}。${ledPaper(m, 'reward')}。`
}

export function ledgerReport(s, fx = {}) {
  const m = s.money
  const { draft, road } = ledSchedule(m, fx)
  const queue = m.orders.filter(o => o.left).map(o => ledQueue(m, o))
  const next = m.batches.filter(b => b.arrive > m.day).map(b => `第${b.id}批${ledNames[b.kind]}${b.amount}${ledUnit(b.kind)}，第${b.arrive}日到`)
  const last = m.batches.filter(b => b.arrive <= m.day).slice(-3).map(b =>
    `第${b.id}批${ledNames[b.kind]}，第${b.depart}日发${b.pass ? '、' + b.pass + '日过关' : ''}、${b.arrive}日到，已领${b.received}${ledUnit(b.kind)}`)
  const held = m.batches.filter(b => b.arrive <= m.day && b.received < b.amount && ledNeedsAudit(m, m.orders[b.order - 1]))
  const oldest = m.rolls.find(r => r.due > r.paid)
  const food = Math.floor(m.campGrain * 10)
  const distance = ledArrival(road) - m.day
  const advice = m.riot ? ''
    : m.organizer ? '有人串联。断粮十日，或欠满四月又驳回请饷，若无可信补发就会聚哗。'
    : m.arrears >= 3 ? '请饷两度不决，军中便有人出头。' : '尚无串联。'
  return [
    { title: '三库余银 · 万两', text: `太仓${m.treasury}，新饷${m.military}，内帑${m.inner}。常项积欠${m.civilDebt}，别镇及运费积欠${m.militaryDebt}。${m.day ? '两账每月各例支22.5，另办宁远饷粮。' : '下旬太仓须支18。'}已批的款已从库里扣除。` },
    { title: '税解与借银 · 万两', text: `登极后常项实收${m.taxIn}，新饷实收${m.newTaxIn}。借商银${m.credit}，应付息${m.interest}，已还本息${m.repaid}。例支延误累计${m.civilDelay}日，欠款未清每旬少两班车。别镇及运费延误${m.militaryDelay}日。` },
    { title: '登极恩赏 · ' + m.rewardStatus, text: `许${m.rewardPromised}，尚未拨${m.rewardPromised - m.rewardIssued}。${ledPaper(m, 'reward')}。${!m.special.works ? '工部停修仓，光禄寺与顺天府旧用暂缓。' : '三处未动支。'}` },
    { title: '宁远饷册 · 万两', text: `${ledPaper(m, 'wage')}。月饷4.5，尚欠${m.wagesDue}，折${ledNum(m.arrears)}个月。${oldest ? '最早一笔在' + oldest.month + '，未销' + ledCash(oldest.due - oldest.paid) + '。' : '旧欠已清。'}${held.length ? '请遣人赴营对册，旧票未核。' : ''}` },
    { title: '押运 · ' + (m.day ? '已过' + m.day + '日' : '即位日'), text: `新案拟票${draft}日，官道${road.days}日${road.delay ? '，另候接应' + road.delay + '日' : ''}，实领后回报另${ledReceiptDays}日。每旬官道通常10运位，一位可走5万两或1万石。${[...queue, ...next, ...last].join('。')}` },
    { title: m.riot ? '宁远聚哗' : '宁远守粮', text: `余${m.campGrain}万石，可支${food}日。连缺${m.hungry}日。${loanSummary(m)}${food < distance ? '新开京车恐不及，先查旧车或近仓。' : ''}${advice}` },
    ...(m.riotEver ? [{ title: '宁远兵变始末', text: riotTimeline(m) + '。' + m.riotCause + '。' }] : []),
    { title: '陕北样县 · 万石', text: `在乡${m.residents}口，已离乡${m.displaced}口。家粮${ledNum(m.village)}，月需${ledNum(m.residents / 20000)}，县仓${m.store}。留种${m.seed}，已播${m.sown}。${m.day >= 336 ? '秋收' + ledNum(m.harvest) + '，入仓' + m.taxGrain + '。' : '荒年减收三成半，渠通可减轻三分之一旱损。'}` },
  ]
}
