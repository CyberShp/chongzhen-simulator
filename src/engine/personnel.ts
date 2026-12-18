import { historicalPersonnelReason, weiHoldsSeal } from '../data/historicalEvents'
import type { GameState, Memorial, Minister, MinisterStatus, OfficeId, WhitelistedAction } from './types'

const outcomes = [
  ['sun_chuanting_fell', 'sun_chuanting', 'dead', '帝促孙传庭冒雨出潼关，粮绝师溃，传庭战死，秦中尽陷。'],
  ['lu_xiangsheng_fell', 'lu_xiangsheng', 'dead', '高起潜拥兵不救，卢象升血战巨鹿殉国，大明遂失干城。'],
  ['hong_chengchou_defected', 'hong_chengchou', 'defected', '朝廷催战甚急，松锦十三万大军尽没，洪承畴降清，辽事遂不可为。'],
  ['yang_sichang_fell', 'yang_sichang', 'dead', '襄阳陷，襄王遇害，帝责杨嗣昌失职，嗣昌忧愤绝食死，楚豫愈糜烂。'],
  ['yuan_executed', 'yuan_chonghuan', 'executed', null],
] as const

export function isTerminal(status: MinisterStatus): status is 'dead' | 'executed' | 'defected' {
  return status === 'executed' || status === 'dead' || status === 'defected'
}

export function canServe(m: Minister | undefined, turn: number): m is Minister {
  return !!m && m.availableFromTurn <= turn && (m.status === 'active' || m.status === 'idle')
}

export function staleMemorialReason(state: GameState, memorial: Memorial): string {
  const reason = historicalPersonnelReason(state, memorial)
  if (reason) return reason
  // A report signed by an office (e.g. 兵部急报) survives a change of minister.
  const signer = state.ministers[memorial.senderId]
  if (signer && memorial.senderName.includes(signer.name) &&
      signer.status !== 'active' && signer.status !== 'idle') {
    return `${signer.name}已不能具奏，原折须另核。`
  }
  const id = memorial.groundTruth.involvedMinisterId
  const subject = id && state.ministers[id]
  if (subject && subject.status !== 'active' && subject.status !== 'idle') {
    // 钱嘉征的弹劾正可追究已去职或下狱的魏忠贤，辞呈与弹劾不可混用。
    if (memorial.id.startsWith('hist_wei_downfall_') && id === 'wei_zhongxian' && !isTerminal(subject.status)) return ''
    return '涉案臣工的处境已有变动，原折须另核。'
  }
  return ''
}

export function personnelBlockReason(state: GameState, action: WhitelistedAction): string {
  if (action.type === 'SET_FLAG' && action.value) {
    if ((action.flag === 'wei_lulled' || action.flag === 'wei_struck_early') && !weiHoldsSeal(state)) {
      return '魏忠贤已不掌印，不能再议去留。'
    }
    const fate = outcomes.find(([flag]) => flag === action.flag)
    // The Yuan execution marker follows the actual execution in the same order.
    if (fate && fate[2] !== 'executed' && !canServe(state.ministers[fate[1]], state.turn)) {
      return '原任将臣已不能领兵，旧案所拟处置失效。'
    }
  }
  if (action.type !== 'DISCIPLINE_MINISTER' && action.type !== 'APPOINT_MINISTER') return ''
  const id = action.ministerId || (action.office && state.offices[action.office])
  const m = id && state.ministers[id]
  if (!m) return '所指官职空缺，无法办理。'
  if (isTerminal(m.status)) return m.name + ({ dead: '已故', executed: '已处决', defected: '已叛逃' })[m.status] + '，无法办理。'
  if (action.type === 'APPOINT_MINISTER') {
    return m.status === 'active' && state.offices[action.office] === m.id ? m.name + '已在此任，无须重授。' : ''
  }
  if (m.status === 'imprisoned' && !['pardon', 'execute', 'confiscate'].includes(action.measure)) {
    return m.name + '已在诏狱，须另议释狱或定罪。'
  }
  if (action.measure === 'dismiss' && m.status === 'dismissed') return m.name + '已被罢免。'
  if (action.measure === 'pardon' && m.status !== 'imprisoned') return m.name + '并非诏狱在押之身，无须平反释狱。'
  return ''
}

function clearOffices(state: GameState, m: Minister) {
  for (const key of Object.keys(state.offices) as OfficeId[]) {
    if (state.offices[key] === m.id) state.offices[key] = null
  }
  m.office = null
  delete state.flags[`saboteur_exposed_${m.id}`]
  if (m.status === 'executed' && !state.executedMinisterNames.includes(m.name)) {
    state.executedMinisterNames.push(m.name)
  }
}

export function applyMinisterFate(state: GameState, flag: string): string | undefined {
  const outcome = outcomes.find(([key]) => key === flag)
  if (!outcome) return
  const [, id, status] = outcome
  const m = state.ministers[id]
  if (!m || isTerminal(m.status)) return
  m.status = status
  clearOffices(state, m)
  return m.name + (status === 'defected' ? '降清' : status === 'executed' ? '伏诛' : '身故')
}

// 旧版只记罢免。仅以既定剧情或明确的标记为据，不能从玩家的自由批红推断生死。
export function restoreMinisterFates(state: GameState): void {
  for (const [flag, , , text] of outcomes) {
    if (text && state.chronicle.some(e => !e.isCustomRescript &&
        (e.text === text || e.text.startsWith(text + ' （')))) state.flags[flag] = true
    if (state.flags[flag]) applyMinisterFate(state, flag)
  }
  for (const m of Object.values(state.ministers)) {
    if (isTerminal(m.status)) clearOffices(state, m)
  }
  const battle = state.activeBattle
  if (battle) {
    const ids = battle.candidateCommanderIds.filter(id => canServe(state.ministers[id], state.turn))
    battle.candidateCommanderIds = ids
    if (!ids.includes(battle.defaultCommanderId ?? '')) battle.defaultCommanderId = ids[0] ?? null
  }
}
