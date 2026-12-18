import type { GameState, Minister, MinisterStatus, OfficeId } from './types'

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
