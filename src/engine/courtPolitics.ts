import { OFFICE_LABELS } from './dateUtils'
import { staleMemorialReason } from './personnel'
import type { CounterReport, GameState, Memorial, Minister } from './types'

export type CourtOrder =
  | { type: 'commission'; first: string; second: string; memorialId?: string }
  | { type: 'collate'; memorialId: string }
  | { type: 'hear' }

export function sitting(state: GameState, id: string) {
  const m = state.ministers[id]
  return m?.status === 'active' && m.office && state.offices[m.office] === id ? m : null
}

export function commissionMembers(state: GameState): [Minister, Minister] | null {
  const c = state.commission
  if (!c || c.first === c.second || !(state.turn >= c.start && state.turn < c.start + 2)) return null
  const a = sitting(state, c.first)
  const b = sitting(state, c.second)
  return a && b ? [a, b] : null
}

export function relationship(a: Minister, b: Minister) {
  if (a.allies?.includes(b.id) || b.allies?.includes(a.id)) return '同党'
  if (a.rivals?.includes(b.id) || b.rivals?.includes(a.id)) return '政敌'
  return a.faction === b.faction ? '同派' : '异派'
}

export function activeProtest(state: GameState) {
  const p = state.protest
  if (!p || p.turn !== state.turn || !state.ministers[p.subjectId]) return null
  return sitting(state, p.ministerId)
}

export function dismissInvalidSessions(state: GameState) {
  if (!commissionMembers(state)) delete state.commission
  if (!activeProtest(state)) delete state.protest
}

// Only sitting allies can obstruct business. Several petitions in one purge
// cannot stack an unlimited penalty on the same six offices.
export function petitionForAlly(state: GameState, subject: Minister) {
  if (!sitting(state, subject.id) || activeProtest(state)) return
  const pair = commissionMembers(state)
  const partner = pair?.includes(subject) && pair.find((other) => other !== subject)
  const m = partner || Object.values(state.ministers).find((other) =>
    other !== subject && sitting(state, other.id) && relationship(subject, other) === '同党')
  if (!m) return
  state.protest = { subjectId: subject.id, ministerId: m.id, turn: state.turn }
  return `${m.name}为${partner ? '会办同僚' : '故交'}${subject.name}抗疏，暂缓签发公文。本季通达率减 6 个百分点，可在六部朝堂召见。`
}

export function settleCourtPolitics(state: GameState, events: string[]) {
  dismissInvalidSessions(state)
  const m = activeProtest(state)
  if (m) {
    const f = state.factions[m.faction]
    const loss = Math.min(6, m.loyalty)
    const discontent = Math.min(4, f.satisfaction)
    m.loyalty -= loss
    f.satisfaction -= discontent
    events.push(`【抗疏留中】${m.name}为${state.ministers[state.protest!.subjectId].name}申辩未获召见，复署公文。忠诚 −${loss}，${f.shortName}满意 −${discontent}。`)
    delete state.protest
  }
  if (state.commission && state.turn >= state.commission.start + 1) {
    delete state.commission
    events.push('【两署会核】两季差满，复归各衙分办。')
  }
}

// The document is a clue. The Eastern Depot's report remains sealed and
// neither the hidden truth summary nor a recommended choice is copied here.
function evidence(state: GameState, mem: Memorial): [string, string] {
  const { region, army, distortion } = mem.groundTruth
  if (mem.id.startsWith('hist_wei_probe_')) {
    return ['司礼监收文簿已记辞呈，尚无交割印信的收条。', '京营值簿新添夜直，领令处只有兵部画押，未列所奉何旨。']
  }
  if (mem.id.startsWith('hist_shaanxi_post_')) {
    return ['驿站支销簿只列裁撤可省的银数，未列遣散口粮。', '陕地灾报与裁驿清单重合，失差驿卒还没有安置去处。']
  }
  const a = army && state.armies[army]
  const r = region && state.regions[region]
  const ledger = a ? `饷册记${a.shortName}积欠 ${a.arrearsMonths} 月，军心 ${a.morale}。`
    : r ? `${r.shortName}在册灾情 ${r.disaster}，地方掌控 ${r.control}。`
    : `太仓账面 ${state.fiscal.taicang} 万两，漕运通畅度 ${state.grainCanalHealth}。`
  switch (distortion) {
    case 'underreport_disaster': return [ledger, '赈册所列受粥户数，比州县上呈的灾户更多。']
    case 'inflate_victory': return [ledger, '报功人数已有总单，军前验功的逐名回执尚不齐全。']
    case 'embezzle_request': return [ledger, '请款总册已有用印，分项签领却缺经手人的回执。']
    case 'partisan_slander': return ['所述人事仅有本衙录供。', '卷内数份传抄出自同一底稿，尚少旁证。']
    case 'honest': return [ledger, '相应衙门另呈一份副本，所记事由与来疏相符。']
  }
}

export function counterOpinion(state: GameState, mem: Memorial, m: Minister, index: number): CounterReport {
  const signer = OFFICE_LABELS[m.office!] + ' · ' + m.name
  const origin = state.ministers[mem.senderId]
  const interest = origin && origin.name === mem.senderName ? relationship(m, origin)
    : m.faction === mem.senderFaction ? '同派' : '异派'
  if (m.id === mem.senderId || m.id === mem.groundTruth.involvedMinisterId) {
    return { signer, interest: '涉案', opinion: '回避', statement: '臣为本案当事人，请另取旁证。' }
  }
  const friendly = interest === '同党' || interest === '同派'
  const biased = (friendly || interest === '政敌') && m.integrity < 60
  const doubt = biased ? !friendly : mem.groundTruth.distortion !== 'honest'
  const statement = biased
    ? friendly ? '原衙印信齐备，经办各官也已具结，臣愿担保原奏。' : '原衙自报自验，臣不敢以一纸具结为凭，请先驳回。'
    : evidence(state, mem)[index]
  return { signer, interest: '与奏者' + interest, opinion: doubt ? '存疑' : '采信', statement }
}

export function collationBlocked(state: GameState, mem: Memorial, pair: Minister[]) {
  if (mem.resolved || mem.audited || mem.counterReports) return '本折已结案或已有查报。'
  const stale = staleMemorialReason(state, mem)
  if (stale) return stale
  if (state.lastCollationTurn === state.turn) return '本季已核过一折。'
  if (pair.every(m => m.id === mem.senderId || m.id === mem.groundTruth.involvedMinisterId)) {
    return '两人均须回避，请改派他人或另查一折。'
  }
  return ''
}

// Called on a draft. Validate both parts of a combined appointment + review before spending.
export function applyCourtOrder(state: GameState, order: CourtOrder): { error: string } | { text: string } {
  if (state.ending) return { error: '本局已封卷。' }
  if (order.type !== 'collate' && state.actionPoints < 1) return { error: '需要 1 点政令。' }
  if (order.type === 'hear') {
    const m = activeProtest(state)
    if (!m) return { error: '当前没有待处置的抗疏。' }
    delete state.protest
    state.actionPoints--
    return { text: `帝召见${m.name}听其申辩，抗疏撤回，六部复署如常。` }
  }
  let pair = commissionMembers(state)
  if (order.type === 'commission') {
    if (pair) return { error: '已有两署会办，任满方可另派。' }
    const a = sitting(state, order.first)
    const b = sitting(state, order.second)
    if (!a || !b || a === b) return { error: '请选两名不同的在任官员。' }
    pair = [a, b]
  }
  if (!pair) return { error: '会核差事已止，请重新点名。' }
  const [a, b] = pair
  const mem = state.memorials.find(m => m.id === order.memorialId)
  if (order.memorialId !== undefined) {
    if (!mem) return { error: '未找到该折。' }
    const error = collationBlocked(state, mem, pair)
    if (error) return { error }
  }
  let text = ''
  if (order.type === 'commission') {
    state.actionPoints--
    state.commission = { first: a.id, second: b.id, start: state.turn }
    text = `命${a.name}、${b.name}会办两季。`
    if (a.faction === b.faction) {
      const f = state.factions[a.faction]
      const gain = Math.min(4, 100 - f.influence)
      f.influence += gain
      text += `${f.shortName}势力 +${gain}。`
    }
  }
  if (mem) {
    mem.counterReports = pair.map((m, i) => counterOpinion(state, mem, m, i))
    const [x, y] = mem.counterReports
    text += `《${mem.title}》会核，${a.name}${x.opinion}，${b.name}${y.opinion}。`
    state.lastCollationTurn = state.turn
  }
  return { text }
}
