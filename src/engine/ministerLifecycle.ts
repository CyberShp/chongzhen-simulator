import { appendCourtMemory } from './actions'
import { clamp } from './dateUtils'
import type { GameState, Minister, OfficeId } from './types'

const ELDER_RETIRE_WINDOWS: ReadonlyArray<{ id: string; turn: number; note: string }> = [
  {
    id: 'xu_guangqi',
    turn: 26,
    note: '礼部尚书兼文渊阁大学士徐光启积劳成疾，病逝于任上，遗疏犹嘱陛下毋废红夷火器与《农政全书》！',
  },
  {
    id: 'bi_ziyan',
    turn: 28,
    note: '户部尚书毕自严连年焦劳度支、呕血案牍，终因积劳病逝，太仓理财失一砥柱！',
  },
  {
    id: 'sun_chengzong',
    turn: 42,
    note: '老督师孙承宗年迈体衰，终归道山，九边将士闻讯无不恸哭失声！',
  },
]

function vacateOfficeOfMinister(state: GameState, ministerId: string): OfficeId | null {
  for (const officeId of Object.keys(state.offices) as OfficeId[]) {
    if (state.offices[officeId] === ministerId) {
      state.offices[officeId] = null
      return officeId
    }
  }
  return null
}

/**
 * Evaluates living minister lifecycle arcs every quarter:
 * 1) Frontier commander defection / mutiny under severe arrears + low loyalty + high chillingEffect
 * 2) Upright scholar resignation / dead-remonstrance under extreme suspicion & Donglin collapse
 * 3) Saboteur corruption exposure when sabotageCount >= 3
 * 4) Natural passing of elder statesmen unless well-cared-for (high loyalty & gentle court)
 */
export function tickMinisterLifecycle(state: GameState, events: string[]): void {
  // 1. Frontier commander defection risk (e.g., 祖大寿 / 洪承畴 / 吴三桂 under crushing arrears & distrust)
  const liaodongCmdId = state.offices.liaodong_commander
  const liaodongCmd = liaodongCmdId ? state.ministers[liaodongCmdId] : undefined
  const guanning = state.armies.guanning
  if (
    liaodongCmd &&
    liaodongCmd.status === 'active' &&
    liaodongCmd.loyalty <= 26 &&
    guanning.arrearsMonths >= 9 &&
    state.chillingEffect >= 55 &&
    state.turn >= 12
  ) {
    liaodongCmd.status = 'defected'
    liaodongCmd.office = null
    vacateOfficeOfMinister(state, liaodongCmd.id)
    state.qingPressure = clamp(state.qingPressure + 12, 0, 100)
    state.regions.liaodong.control = clamp(state.regions.liaodong.control - 12, 0, 100)
    guanning.strength = clamp(guanning.strength - 14, 10, 100)
    state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 10, 0, 100)

    const msg = `【边将倒戈】辽东督师${liaodongCmd.name}久遭欠饷且惧朝廷猜忌，竟率部献堡降清！山海关外震动！`
    events.push(msg)
    appendCourtMemory(state, {
      kind: 'broken_promise',
      involvedIds: [liaodongCmd.id, 'pragmatists', 'donglin'],
      summary: `辽东督师${liaodongCmd.name}因久欠边饷与圣心多疑而叛降后金，满朝震骇、互相指责误国。`,
      weight: 10,
    })
    return
  }

  // 2. Upright Donglin / scholar resignation under extreme royal terror
  if (state.emperor.suspicion >= 82 && state.factions.donglin.satisfaction <= 18 && state.turn >= 8) {
    const sittingUpright = (Object.values(state.offices) as Array<string | null>)
      .map((id) => (id ? state.ministers[id] : undefined))
      .find(
        (m): m is Minister =>
          Boolean(
            m &&
              m.status === 'active' &&
              m.faction === 'donglin' &&
              m.integrity >= 82 &&
              m.loyalty <= 45,
          ),
      )

    if (sittingUpright) {
      sittingUpright.status = 'dismissed'
      sittingUpright.office = null
      vacateOfficeOfMinister(state, sittingUpright.id)
      state.chillingEffect = clamp(state.chillingEffect + 5, 0, 100)
      state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
      events.push(
        `【清流挂印】${sittingUpright.name}见圣心多疑苛察、清议扫地，愤然撞柱死谏后挂印致仕归乡！`,
      )
      appendCourtMemory(state, {
        kind: 'factional_purge',
        involvedIds: [sittingUpright.id, 'donglin'],
        summary: `直臣${sittingUpright.name}痛陈圣上苛察寡恩，挂印辞官而去，士林为之寒心。`,
        weight: 8,
      })
      return
    }
  }

  // 3. Chronic saboteur exposure (triggers once per culprit when sabotageCount reaches 3)
  for (const officeId of Object.keys(state.offices) as OfficeId[]) {
    const mid = state.offices[officeId]
    if (!mid) continue
    const m = state.ministers[mid]
    if (m && m.status === 'active' && (m.sabotageCount ?? 0) >= 3 && m.integrity < 55) {
      const flagKey = `saboteur_exposed_${m.id}`
      if (!state.flags[flagKey]) {
        state.flags[flagKey] = true
        events.push(
          `【厂卫暗报】${m.name}连季阳奉阴违敷衍圣旨，东厂已暗查其贪墨把柄，可在【六部朝堂】抄家拿问！`,
        )
        break
      }
    }
  }

  // 4. Natural passing of elder late-Ming statesmen (can be delayed +8 quarters if high loyalty >= 85 & low chillingEffect <= 35)
  for (const elder of ELDER_RETIRE_WINDOWS) {
    const m = state.ministers[elder.id]
    if (!m || m.status === 'dead' || m.status === 'executed') continue
    const extendedTurn = m.loyalty >= 85 && state.chillingEffect <= 35 ? elder.turn + 8 : elder.turn
    if (state.turn === extendedTurn) {
      m.status = 'dead'
      m.office = null
      vacateOfficeOfMinister(state, m.id)
      events.push(`【老臣凋零】${elder.note}`)
      break
    }
  }
}
