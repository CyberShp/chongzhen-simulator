import { isTerminal } from './personnel'
import { appendCourtMemory } from './actions'
import { getStationedArmies, applyCombatLosses } from './warfare'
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

const MIDGAME_TALENT_NOTICE_IDS: ReadonlyArray<string> = [
  'lu_xiangsheng',
  'hong_chengchou',
  'sun_chuanting',
  'song_yingxing',
  'zheng_zhilong',
  'yang_sichang',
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
 * 1) Frontier & central commander defection / mutiny under severe arrears + low loyalty + high chillingEffect
 * 2) Upright scholar / able pragmatist resignation under extreme terror & collapse
 * 3) Nobles passive boycott when clan stipend reform triggers severe noble backlash
 * 4) Saboteur corruption exposure when sabotageCount >= 3
 * 5) Natural passing / retirement of elder statesmen unless well-cared-for
 * 6) Mid-game historical talent availability notices
 */
export function tickMinisterLifecycle(state: GameState, events: string[]): void {
  let majorCrisisTriggered = false

  // 1a. Frontier commander defection risk (e.g., 祖大寿 / 洪承畴 / 吴三桂 under crushing arrears & distrust)
  const liaodongCmdId = state.offices.liaodong_commander
  const liaodongCmd = liaodongCmdId ? state.ministers[liaodongCmdId] : undefined
  const frontierUnpaid = getStationedArmies(state, 'liaodong').filter(
    a => a.strength > 0 && a.arrearsMonths >= 9,
  )
  if (
    liaodongCmd &&
    liaodongCmd.status === 'active' &&
    liaodongCmd.loyalty <= 26 &&
    frontierUnpaid.length > 0 &&
    state.chillingEffect >= 55 &&
    state.turn >= 12
  ) {
    liaodongCmd.status = 'defected'
    liaodongCmd.office = null
    vacateOfficeOfMinister(state, liaodongCmd.id)
    state.qingPressure = clamp(state.qingPressure + 12, 0, 100)
    state.regions.liaodong.control = clamp(state.regions.liaodong.control - 12, 0, 100)
    const losses = applyCombatLosses(frontierUnpaid, 14)
    state.emperor.prestige = clamp(state.emperor.prestige - 8, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 10, 0, 100)

    const msg = `【边将倒戈】辽东督师${liaodongCmd.name}久遭欠饷且惧朝廷猜忌，竟率部献堡降清！山海关外震动！${losses}`
    events.push(msg)
    appendCourtMemory(state, {
      kind: 'broken_promise',
      involvedIds: [liaodongCmd.id, 'pragmatists', 'donglin'],
      summary: `辽东督师${liaodongCmd.name}因久欠边饷与圣心多疑而叛降后金，满朝震骇、互相指责误国。`,
      weight: 10,
    })
    majorCrisisTriggered = true
  }

  // 1b. Central anti-rebel commander mutiny / defection risk under crushing arrears & chilling terror
  const rebelCmdId = state.offices.rebel_commander
  const rebelCmd = rebelCmdId ? state.ministers[rebelCmdId] : undefined
  const centralUnpaid = getStationedArmies(state, 'central').filter(
    a => a.strength > 0 && a.arrearsMonths >= 9,
  )
  if (
    !majorCrisisTriggered &&
    rebelCmd &&
    rebelCmd.status === 'active' &&
    rebelCmd.loyalty <= 28 &&
    centralUnpaid.length > 0 &&
    state.chillingEffect >= 52 &&
    state.turn >= 14
  ) {
    rebelCmd.status = 'defected'
    rebelCmd.office = null
    vacateOfficeOfMinister(state, rebelCmd.id)
    state.rebelStrength = clamp(state.rebelStrength + 10, 0, 100)
    state.regions.central.control = clamp(state.regions.central.control - 10, 0, 100)
    const losses = applyCombatLosses(centralUnpaid, 14)
    state.emperor.prestige = clamp(state.emperor.prestige - 7, 0, 100)

    const msg = `【中军兵变】五省剿匪督师${rebelCmd.name}久遭欠饷且寒心于朝廷严苛，麾下兵变溃散、竟倒戈附贼！中原防线大震！${losses}`
    events.push(msg)
    appendCourtMemory(state, {
      kind: 'broken_promise',
      involvedIds: [rebelCmd.id, rebelCmd.faction, 'pragmatists'],
      summary: `五省剿匪督师${rebelCmd.name}因久欠驻军粮饷与朝野寒心，麾下兵变溃散倒戈，中原战局骤恶。`,
      weight: 9,
    })
    majorCrisisTriggered = true
  }

  // 2a. Upright Donglin / scholar resignation under extreme royal terror
  if (
    !majorCrisisTriggered &&
    state.emperor.suspicion >= 82 &&
    state.factions.donglin.satisfaction <= 18 &&
    state.turn >= 8
  ) {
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
      majorCrisisTriggered = true
    }
  }

  // 2b. Able pragmatist resignation under extreme chilling terror
  if (!majorCrisisTriggered && state.chillingEffect >= 72 && state.turn >= 10) {
    const sittingPragmatist = (Object.values(state.offices) as Array<string | null>)
      .map((id) => (id ? state.ministers[id] : undefined))
      .find(
        (m): m is Minister =>
          Boolean(
            m &&
              m.status === 'active' &&
              m.faction === 'pragmatists' &&
              m.ability >= 78 &&
              m.loyalty <= 30,
          ),
      )

    if (sittingPragmatist) {
      sittingPragmatist.status = 'dismissed'
      sittingPragmatist.office = null
      vacateOfficeOfMinister(state, sittingPragmatist.id)
      events.push(
        `【能臣挂印】实干重臣${sittingPragmatist.name}见朝堂严苛寒心、任事愈多获咎愈重，黯然挂印辞官归田！`,
      )
      appendCourtMemory(state, {
        kind: 'factional_purge',
        involvedIds: [sittingPragmatist.id, 'pragmatists'],
        summary: `实干能臣${sittingPragmatist.name}因朝野寒心彻骨而挂印辞官，务实诸臣无不心灰意冷。`,
        weight: 8,
      })
      majorCrisisTriggered = true
    }
  }

  // 2c. Nobles passive boycott when clan stipend reform provokes furious noble backlash
  if (
    state.factions.nobles.satisfaction <= 20 &&
    state.reforms?.clan_stipend_cut &&
    state.reforms.clan_stipend_cut.status !== 'idle' &&
    !state.flags.nobles_strike_warned &&
    state.turn >= 10
  ) {
    state.flags.nobles_strike_warned = true
    state.armies.jingying.morale = clamp(state.armies.jingying.morale - 8, 0, 100)
    events.push(
      '【勋贵抵制】裁减宗禄触动勋贵根本，京师诸公侯闭门称病、怠慢京营操演，京师三大营士气受挫（-8）！',
    )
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

  // 4a. Natural passing of elder late-Ming statesmen (can be delayed +8 quarters if high loyalty >= 85 & low chillingEffect <= 35)
  for (const elder of ELDER_RETIRE_WINDOWS) {
    const m = state.ministers[elder.id]
    if (!m || isTerminal(m.status)) continue
    const extendedTurn = m.loyalty >= 85 && state.chillingEffect <= 35 ? elder.turn + 8 : elder.turn
    if (state.turn >= extendedTurn) {
      const lastStatus = m.status
      m.status = 'dead'
      m.office = null
      vacateOfficeOfMinister(state, m.id)
      const note = lastStatus === 'imprisoned' ? `${m.name}病逝诏狱。`
        : lastStatus !== 'active' ? `${m.name}在乡病逝。` : elder.note
      events.push(`【老臣凋零】${note}`)
      break
    }
  }

  // 4b. Elder Donglin statesman Han Kuang retires voluntarily at Turn 22 unless deeply loyal (>= 88)
  const hanKuang = state.ministers.han_kuang
  if (
    state.turn === 22 &&
    hanKuang &&
    hanKuang.status === 'active' &&
    hanKuang.loyalty < 88
  ) {
    hanKuang.status = 'dismissed'
    hanKuang.office = null
    vacateOfficeOfMinister(state, hanKuang.id)
    events.push(
      '【老臣致仕】东林宿老韩爌年迈体衰，上疏乞骸骨告老还乡，已辞去在任官职。',
    )
  }

  // 5. Mid-game historical talent availability notices (non-blocking)
  for (const talentId of MIDGAME_TALENT_NOTICE_IDS) {
    const m = state.ministers[talentId]
    if (!m) continue
    const noticeKey = `talent_notice_${m.id}`
    if (
      state.turn === m.availableFromTurn &&
      m.status === 'idle' &&
      !state.flags[noticeKey]
    ) {
      state.flags[noticeKey] = true
      events.push(
        `【才俊候补】${m.name}（${m.bio.slice(0, 22)}…）已可于【六部朝堂】简拔任用！`,
      )
    }
  }
}
