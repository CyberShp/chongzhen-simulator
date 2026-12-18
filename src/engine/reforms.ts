import { clamp, formatImperialDate, OFFICE_LABELS } from './dateUtils'
import type {
  ActionTier,
  FactionId,
  GameState,
  MemoryRecord,
  Minister,
  OfficeId,
  ReformCrisis,
  ReformCrisisMode,
  ReformId,
  ReformState,
} from './types'

export const REFORM_IDS: readonly ReformId[] = [
  'maritime_trade',
  'commercial_tax',
  'western_firearms',
  'clan_stipend_cut',
  'jingying_overhaul',
] as const

export const REFORM_LABELS: Record<ReformId, string> = {
  maritime_trade: '东南开海征商',
  commercial_tax: '江南商税清丈',
  western_firearms: '西学火器农政',
  clan_stipend_cut: '裁减宗室禄米',
  jingying_overhaul: '整顿京师三大营',
}

export interface ReformSponsorInfo {
  officeId: OfficeId
  officeLabel: string
  ministerId: string | null
  ministerName: string
  speedMultiplier: number // e.g. 0.80 ~ 1.28
  resistanceDelta: number // e.g. -5 ~ +5 per push/quarter
  bonusLabel: string
  tone: 'positive' | 'neutral' | 'negative'
}

const PROGRESS_BY_TIER: Record<ActionTier, number> = {
  tiny: 10,
  small: 16,
  medium: 24,
  large: 34,
}

const RESISTANCE_BY_TIER: Record<ActionTier, number> = {
  tiny: 8,
  small: 14,
  medium: 22,
  large: 33,
}

const SILVER_COST_BY_TIER: Record<ActionTier, number> = {
  tiny: 4,
  small: 8,
  medium: 14,
  large: 22,
}

const MARITIME_SPECIALISTS = ['zheng_zhilong', 'xu_guangqi', 'song_yingxing', 'bi_ziyan'] as const
const WESTERN_SPECIALISTS = ['xu_guangqi', 'song_yingxing'] as const
const COMMERCIAL_SPECIALISTS = new Set<string>(['bi_ziyan', 'ni_yuanlu'])
const COMMERCIAL_DRAGS = new Set<string>(['qian_qianyi', 'zhou_kui'])
const WESTERN_CONSERVATIVES = new Set<string>(['liu_zongzhou', 'qian_qianyi'])
const JINGYING_SPECIALISTS = new Set<string>([
  'li_guozhen',
  'lu_xiangsheng',
  'sun_chuanting',
  'yuan_chonghuan',
  'sun_chengzong',
])
const JINGYING_DRAGS = new Set<string>(['zhu_chunchen', 'gao_qiqian', 'cui_chengxiu'])

const REFORM_CRISIS_TEMPLATES: Record<ReformId, { title: string; summary: string }> = {
  commercial_tax: {
    title: '苏松罢市风潮',
    summary: '苏松缙绅暗唆商贾闭门罢市、围殴清丈书吏，江南税课受阻，亟待圣裁破局。',
  },
  maritime_trade: {
    title: '言官联名死谏',
    summary: '科道言官伏阙联名死谏，斥开海“坏祖宗海禁、勾连海盗”，沿海有司借机观望停办。',
  },
  clan_stipend_cut: {
    title: '诸藩宗室哭庙',
    summary: '诸藩亲王遣使诣太庙泣诉祖制，勋贵称病不朝以相逼迫，裁禄新政一时停顿。',
  },
  jingying_overhaul: {
    title: '京营空饷藏册',
    summary: '提督勋贵与监军太监联手藏匿兵籍空饷名册、暗煽营卒喧哗，三大营核查受阻。',
  },
  western_firearms: {
    title: '工部断供铜铁',
    summary: '守旧清流弹劾火器局糜费巨万，工部胥吏趁机克扣断供熟铁精铜，铸炮农政停摆。',
  },
}

function isUsableOfficeMinister(minister: Minister | undefined): minister is Minister {
  return Boolean(minister && (minister.status === 'active' || minister.status === 'idle'))
}

function getOfficeMinister(state: GameState, officeId: OfficeId): Minister | null {
  const mid = state.offices?.[officeId]
  if (!mid) return null
  const minister = state.ministers?.[mid]
  return isUsableOfficeMinister(minister) ? minister : null
}

function findActiveSpecialist(
  state: GameState,
  candidateIds: readonly string[],
): { officeId: OfficeId; minister: Minister } | null {
  const offices = state.offices
  if (!offices) return null
  const activeById = new Map<string, { officeId: OfficeId; minister: Minister }>()
  for (const officeId of Object.keys(offices) as OfficeId[]) {
    const minister = getOfficeMinister(state, officeId)
    if (minister) {
      activeById.set(minister.id, { officeId, minister })
    }
  }
  for (const cid of candidateIds) {
    const hit = activeById.get(cid)
    if (hit) return hit
  }
  return null
}

function makeSponsorInfo(
  officeId: OfficeId,
  minister: Minister | null,
  speedMultiplier: number,
  resistanceDelta: number,
  bonusLabel: string,
  tone: ReformSponsorInfo['tone'],
): ReformSponsorInfo {
  return {
    officeId,
    officeLabel: OFFICE_LABELS[officeId],
    ministerId: minister ? minister.id : null,
    ministerName: minister ? minister.name : '悬缺',
    speedMultiplier,
    resistanceDelta,
    bonusLabel,
    tone,
  }
}

export function evaluateReformSponsor(state: GameState, reformId: ReformId): ReformSponsorInfo {
  switch (reformId) {
    case 'maritime_trade': {
      const specialist = findActiveSpecialist(state, MARITIME_SPECIALISTS)
      if (specialist) {
        return makeSponsorInfo(
          specialist.officeId,
          specialist.minister,
          1.2,
          -4,
          '专才主理：加速 +20%、阻力 -4',
          'positive',
        )
      }
      const rev = getOfficeMinister(state, 'revenue')
      if (!rev) {
        return makeSponsorInfo('revenue', null, 0.85, 3, '户部悬缺：降速 -15%、阻力 +3', 'negative')
      }
      if (rev.faction === 'donglin' && rev.id !== 'ni_yuanlu') {
        return makeSponsorInfo('revenue', rev, 0.86, 4, '清流掣肘：降速 -14%、阻力 +4', 'negative')
      }
      if (rev.ability >= 80 || rev.faction === 'pragmatists') {
        return makeSponsorInfo('revenue', rev, 1.12, -2, '干臣协理：加速 +12%、阻力 -2', 'positive')
      }
      return makeSponsorInfo('revenue', rev, 1.0, 0, '循例承办：常规推进', 'neutral')
    }

    case 'commercial_tax': {
      const rev = getOfficeMinister(state, 'revenue')
      if (!rev) {
        return makeSponsorInfo('revenue', null, 0.85, 3, '户部悬缺：降速 -15%、阻力 +3', 'negative')
      }
      if (COMMERCIAL_SPECIALISTS.has(rev.id)) {
        return makeSponsorInfo('revenue', rev, 1.22, -4, '专才主理：加速 +22%、阻力 -4', 'positive')
      }
      if (COMMERCIAL_DRAGS.has(rev.id) || rev.faction === 'donglin') {
        return makeSponsorInfo('revenue', rev, 0.82, 5, '既得利益掣肘：降速 -18%、阻力 +5', 'negative')
      }
      if (rev.ability >= 80 || rev.faction === 'pragmatists') {
        return makeSponsorInfo('revenue', rev, 1.12, -2, '干臣理税：加速 +12%、阻力 -2', 'positive')
      }
      if (rev.ability < 60) {
        return makeSponsorInfo('revenue', rev, 0.9, 2, '才力不足：降速 -10%、阻力 +2', 'negative')
      }
      return makeSponsorInfo('revenue', rev, 1.0, 0, '循例承办：常规推进', 'neutral')
    }

    case 'western_firearms': {
      const specialist = findActiveSpecialist(state, WESTERN_SPECIALISTS)
      if (specialist) {
        return makeSponsorInfo(
          specialist.officeId,
          specialist.minister,
          1.25,
          -5,
          '专才主理：加速 +25%、阻力 -5',
          'positive',
        )
      }
      const gs = getOfficeMinister(state, 'grand_secretary')
      const war = getOfficeMinister(state, 'war')
      if (gs && (gs.faction === 'pragmatists' || gs.ability >= 80)) {
        return makeSponsorInfo(
          'grand_secretary',
          gs,
          1.12,
          -2,
          '首辅协理：加速 +12%、阻力 -2',
          'positive',
        )
      }
      if (gs && WESTERN_CONSERVATIVES.has(gs.id)) {
        return makeSponsorInfo(
          'grand_secretary',
          gs,
          0.85,
          4,
          '守旧掣肘：降速 -15%、阻力 +4',
          'negative',
        )
      }
      if (war && (war.faction === 'pragmatists' || war.ability >= 80)) {
        return makeSponsorInfo('war', war, 1.12, -2, '兵部协理：加速 +12%、阻力 -2', 'positive')
      }
      if (!gs) {
        return makeSponsorInfo(
          'grand_secretary',
          null,
          0.85,
          3,
          '首辅悬缺：降速 -15%、阻力 +3',
          'negative',
        )
      }
      return makeSponsorInfo('grand_secretary', gs, 1.0, 0, '循例承办：常规推进', 'neutral')
    }

    case 'clan_stipend_cut': {
      const gs = getOfficeMinister(state, 'grand_secretary')
      if (!gs) {
        return makeSponsorInfo(
          'grand_secretary',
          null,
          0.84,
          4,
          '首辅悬缺：降速 -16%、阻力 +4',
          'negative',
        )
      }
      if (gs.faction === 'nobles') {
        return makeSponsorInfo(
          'grand_secretary',
          gs,
          0.84,
          4,
          '勋贵掣肘：降速 -16%、阻力 +4',
          'negative',
        )
      }
      if (gs.integrity >= 80 || gs.faction === 'pragmatists') {
        return makeSponsorInfo(
          'grand_secretary',
          gs,
          1.15,
          -3,
          '清正主政：加速 +15%、阻力 -3',
          'positive',
        )
      }
      return makeSponsorInfo('grand_secretary', gs, 1.0, 0, '循例承办：常规推进', 'neutral')
    }

    case 'jingying_overhaul': {
      const war = getOfficeMinister(state, 'war')
      if (!war) {
        return makeSponsorInfo('war', null, 0.85, 3, '兵部悬缺：降速 -15%、阻力 +3', 'negative')
      }
      if (JINGYING_SPECIALISTS.has(war.id)) {
        return makeSponsorInfo('war', war, 1.22, -5, '专才主理：加速 +22%、阻力 -5', 'positive')
      }
      if (JINGYING_DRAGS.has(war.id)) {
        return makeSponsorInfo('war', war, 0.8, 5, '贪将掣肘：降速 -20%、阻力 +5', 'negative')
      }
      if (war.ability >= 80 || war.faction === 'pragmatists') {
        return makeSponsorInfo('war', war, 1.1, -2, '干臣整军：加速 +10%、阻力 -2', 'positive')
      }
      if (war.faction === 'nobles') {
        return makeSponsorInfo('war', war, 0.86, 4, '勋贵护短：降速 -14%、阻力 +4', 'negative')
      }
      return makeSponsorInfo('war', war, 1.0, 0, '循例承办：常规推进', 'neutral')
    }
  }
}

function formatSponsorSummarySuffix(sponsor: ReformSponsorInfo): string {
  const actor = sponsor.ministerId
    ? `${sponsor.officeLabel}${sponsor.ministerName}`
    : `${sponsor.officeLabel}悬缺`
  if (sponsor.tone === 'positive') {
    return ` · ${actor}主理助推`
  }
  if (sponsor.tone === 'negative') {
    return ` · ${actor}掣肘拖累`
  }
  return ` · ${actor}循例承办`
}

function buildReformCrisis(reformId: ReformId, turn: number): ReformCrisis {
  const tpl = REFORM_CRISIS_TEMPLATES[reformId]
  return {
    title: tpl.title,
    summary: tpl.summary,
    triggeredTurn: turn,
  }
}

export function getEnactedReformLedger(state: GameState, reformId: ReformId): string {
  const jiangnanControl = Math.round(state.regions?.jiangnan?.control ?? 80)
  const revId = state.offices?.revenue
  const revAbility = revId && state.ministers?.[revId] ? state.ministers[revId].ability : 50
  const efficiency = clamp(state.executionEfficiency || 0.85, 0.45, 1.05)
  const adminFactor =
    (0.82 + (revAbility / 100) * 0.36) * clamp(0.76 + efficiency * 0.26, 0.84, 1.05)
  const corruption = clamp(state.fiscal?.corruptionRate ?? 0.25, 0.05, 0.55)
  const inflationDrag = 1 - (state.fiscal?.paperMoneyInflation ?? 0) * 0.003
  const netYieldFactor = adminFactor * Math.max(0.2, inflationDrag - corruption)

  switch (reformId) {
    case 'maritime_trade': {
      const quarterlyNet = Math.max(
        1,
        Math.round(18 * (jiangnanControl / 100) * netYieldFactor),
      )
      return `市舶关税当前每季实入约 +${quarterlyNet} 万两（江南掌控 ${jiangnanControl}%）· 漕运 +7`
    }

    case 'commercial_tax': {
      const quarterlyNet = Math.max(
        1,
        Math.round(22 * (jiangnanControl / 100) * netYieldFactor),
      )
      return `江南商税当前每季实入约 +${quarterlyNet} 万两（江南掌控 ${jiangnanControl}%，扣贪腐漏银后净入）`
    }

    case 'western_firearms': {
      const tech = Math.round(state.westernTech ?? 0)
      const drillNote = tech >= 45 ? '整训 +15%' : '满 45 启整训加成'
      return `西学科技 ${tech}/100（每季 +4 · 关宁战力 +2 · 灾荒减免 25% · ${drillNote} · 季耗 10 万两）`
    }

    case 'clan_stipend_cut': {
      const res = state.reforms?.clan_stipend_cut?.resistance ?? 0
      return `宗室禄米常例裁减：每季稳省太仓 +12 万两（岁省 48 万两 · 残余阻力 ${res}）`
    }

    case 'jingying_overhaul': {
      const jy = state.armies.jingying
      const saved = Math.max(0, 18 - jy.quarterlyCost)
      const moraleNote =
        jy.arrearsMonths <= 3
          ? '每季士气 +2'
          : `欠饷 ${jy.arrearsMonths} 月（≤3 月恢复每季士气加成）`
      return `京营季饷降至 ${jy.quarterlyCost} 万两（季省 ${saved} 万两）· 战力 ${jy.strength} · 整训 +20% · ${moraleNote}`
    }
  }
}

function pushReformMemory(
  state: GameState,
  involvedIds: string[],
  summary: string,
  weight: number,
): void {
  const dateLabel = formatImperialDate(state.turn)
  const record: MemoryRecord = {
    id: `mem_ref_${state.turn}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    turn: state.turn,
    dateLabel,
    kind: 'reform_clash',
    involvedIds: Array.from(new Set(involvedIds)),
    summary,
    weight: clamp(Math.round(weight), 1, 10),
  }
  state.courtMemories = [record, ...state.courtMemories].slice(0, 60)
}

function pushReformChronicle(state: GameState, text: string): void {
  state.chronicle = [
    {
      id: `ref_${state.turn}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      turn: state.turn,
      dateLabel: formatImperialDate(state.turn),
      category: 'reform' as const,
      text,
    },
    ...state.chronicle,
  ].slice(0, 160)
}

export function createInitialReforms(): Record<ReformId, ReformState> {
  return {
    maritime_trade: {
      id: 'maritime_trade',
      name: '东南开海征商',
      shortName: '东南开海',
      description: '弛海禁、设市舶司征南洋商税，成则每季大增关税并助西学东渐，然礼教清流侧目。',
      status: 'idle',
      progress: 0,
      resistance: 12,
      quartersActive: 0,
      quarterlyCost: 4,
      opposingFaction: 'donglin',
      pendingCrisis: null,
    },
    commercial_tax: {
      id: 'commercial_tax',
      name: '江南商税清丈',
      shortName: '商税清丈',
      description: '清查江南缙绅隐田投献、开征盐茶织造商税，成则岁入巨增，然东林与勋贵必拼死反扑。',
      status: 'idle',
      progress: 0,
      resistance: 18,
      quartersActive: 0,
      quarterlyCost: 5,
      opposingFaction: 'donglin',
      pendingCrisis: null,
    },
    western_firearms: {
      id: 'western_firearms',
      name: '西学火器农政',
      shortName: '西学火器',
      description: '任用徐光启一脉铸红夷巨炮、兴甘薯水利农政，成则战力抗灾双升，然守旧言官斥为奇技淫巧。',
      status: 'idle',
      progress: 0,
      resistance: 10,
      quartersActive: 0,
      quarterlyCost: 8,
      opposingFaction: 'donglin',
      pendingCrisis: null,
    },
    clan_stipend_cut: {
      id: 'clan_stipend_cut',
      name: '裁减宗室禄米',
      shortName: '裁减宗禄',
      description: '清核宗室冒领禄米、许宗室科举自谋生路，成则每季立省国库 12 万两，然亲王勋贵哭庙相逼。',
      status: 'idle',
      progress: 0,
      resistance: 20,
      quartersActive: 0,
      quarterlyCost: 3,
      opposingFaction: 'nobles',
      pendingCrisis: null,
    },
    jingying_overhaul: {
      id: 'jingying_overhaul',
      name: '整顿京师三大营',
      shortName: '整顿京营',
      description: '核查勋贵太监吃空饷积弊、汰弱充实兵伍，成则京营战力大振且每季大省军饷，然动摇权贵肥缺。',
      status: 'idle',
      progress: 0,
      resistance: 16,
      quartersActive: 0,
      quarterlyCost: 6,
      opposingFaction: 'nobles',
      pendingCrisis: null,
    },
  }
}

export function countEnactedReforms(state: GameState): number {
  let count = 0
  for (const id of REFORM_IDS) {
    if (state.reforms[id]?.status === 'enacted') {
      count++
    }
  }
  return count
}

export function getActiveReformQuarterlyCost(state: GameState): number {
  let total = 0
  for (const id of REFORM_IDS) {
    const reform = state.reforms[id]
    if (reform && reform.status === 'pushing') {
      total += reform.quarterlyCost
    }
  }
  return total
}

export function activateReformBenefits(state: GameState, reformId: ReformId): string {
  const reform = state.reforms[reformId]
  reform.progress = 100
  reform.status = 'enacted'
  reform.resistance = clamp(reform.resistance - 25, 0, 100)
  reform.pendingCrisis = null

  switch (reformId) {
    case 'maritime_trade': {
      const firstTime = !state.fiscal.maritimeTradeOpen
      state.fiscal.maritimeTradeOpen = true
      if (firstTime) {
        state.westernTech = clamp(state.westernTech + 8, 0, 100)
        state.emperor.prestige = clamp(state.emperor.prestige + 4, 0, 100)
        pushReformChronicle(state, '「东南开海征商」变法终告成法，市舶关税滚滚入库，海商辐辏。')
        pushReformMemory(
          state,
          ['donglin', 'pragmatists'],
          '陛下力排清议完成「东南开海征商」变法，朝野震动而海贸财源大开。',
          8,
        )
      }
      return '「东南开海征商」大功告成！永久激活市舶关税与西学增益'
    }

    case 'commercial_tax': {
      const firstTime = !state.fiscal.commercialTaxActive
      state.fiscal.commercialTaxActive = true
      if (firstTime) {
        state.emperor.prestige = clamp(state.emperor.prestige + 5, 0, 100)
        state.factions.pragmatists.satisfaction = clamp(
          state.factions.pragmatists.satisfaction + 6,
          0,
          100,
        )
        pushReformChronicle(state, '「江南商税清丈」冲破重重阻力终成定例，士绅隐田商贾皆纳入课税。')
        pushReformMemory(
          state,
          ['donglin', 'nobles'],
          '陛下铁腕完成「江南商税清丈」，江南缙绅与勋贵失利切齿，国库岁入大增。',
          9,
        )
      }
      return '「江南商税清丈」大功告成！永久激活江南巨额商税岁入'
    }

    case 'western_firearms': {
      const firstTime = !state.fiscal.westernFirearmsActive
      state.fiscal.westernFirearmsActive = true
      if (firstTime) {
        state.westernTech = clamp(state.westernTech + 14, 0, 100)
        state.armies.guanning.strength = clamp(state.armies.guanning.strength + 6, 0, 100)
        state.emperor.prestige = clamp(state.emperor.prestige + 4, 0, 100)
        pushReformChronicle(state, '「西学火器农政」新法落成，红夷大炮局与甘薯新农并举。')
        pushReformMemory(
          state,
          ['pragmatists', 'donglin'],
          '陛下力挺徐光启一脉建成「西学火器农政」，开启大明火器维新之路。',
          8,
        )
      }
      return '「西学火器农政」大功告成！永久激活火器研发、关宁强化与农政抗灾'
    }

    case 'clan_stipend_cut': {
      const firstTime = !state.fiscal.clanStipendCutActive
      state.fiscal.clanStipendCutActive = true
      if (firstTime) {
        state.emperor.prestige = clamp(state.emperor.prestige + 5, 0, 100)
        state.peopleMorale = clamp(state.peopleMorale + 5, 0, 100)
        pushReformChronicle(state, '「裁减宗室禄米」定鼎成制，许宗室科举自食其力，每季省库银十二万两。')
        pushReformMemory(
          state,
          ['nobles'],
          '陛下痛下决心完成「裁减宗室禄米」，诸藩勋贵虽怨怼万分，而国库大减沉疴。',
          8,
        )
      }
      return '「裁减宗室禄米」大功告成！每季永久节省国库支出 12 万两'
    }

    case 'jingying_overhaul': {
      const firstTime = !state.fiscal.jingyingOverhaulActive
      state.fiscal.jingyingOverhaulActive = true
      if (firstTime) {
        state.armies.jingying.strength = clamp(state.armies.jingying.strength + 22, 0, 100)
        state.armies.jingying.morale = clamp(state.armies.jingying.morale + 16, 0, 100)
        state.armies.jingying.loyalty = clamp(state.armies.jingying.loyalty + 12, 0, 100)
        state.armies.jingying.quarterlyCost = Math.min(state.armies.jingying.quarterlyCost, 11)
        state.emperor.prestige = clamp(state.emperor.prestige + 5, 0, 100)
        pushReformChronicle(state, '「整顿京师三大营」肃清空饷积弊，京营焕然一新、军饷反减。')
        pushReformMemory(
          state,
          ['nobles', 'eunuch'],
          '陛下清核京营空饷完成「整顿京师三大营」，断了勋贵太监肥缺而京师防务大固。',
          8,
        )
      }
      return '「整顿京师三大营」大功告成！京营战力 +22、士气 +16、每季军饷降至 11 万两'
    }
  }
}

function deactivateReformBenefits(state: GameState, reformId: ReformId): void {
  switch (reformId) {
    case 'maritime_trade':
      state.fiscal.maritimeTradeOpen = false
      break
    case 'commercial_tax':
      state.fiscal.commercialTaxActive = false
      break
    case 'western_firearms':
      state.fiscal.westernFirearmsActive = false
      break
    case 'clan_stipend_cut':
      state.fiscal.clanStipendCutActive = false
      break
    case 'jingying_overhaul':
      state.fiscal.jingyingOverhaulActive = false
      state.armies.jingying.quarterlyCost = Math.max(state.armies.jingying.quarterlyCost, 18)
      break
  }
}

export const REFORM_INTERESTS: Record<ReformId, { loss: string; ally?: FactionId }> = {
  maritime_trade: { loss: '开海动摇东林守禁派的祖制主张' },
  commercial_tax: { loss: '清丈追缴隐田商税，东林乡绅与勋贵失去避税之利', ally: 'nobles' },
  western_firearms: { loss: '火器局分走工部钱粮，东林守旧派丧失议政主导权' },
  clan_stipend_cut: { loss: '核减宗禄，勋贵宗亲失去冒领的禄米' },
  jingying_overhaul: { loss: '核对兵籍，勋贵与监军太监失去空饷', ally: 'eunuch' },
}

type FundedStance = 'push' | 'compromise' | 'concede'

export function previewReformFunding(
  state: GameState,
  id: ReformId,
  stance: FundedStance,
  tier: ActionTier = 'small',
) {
  const reform = state.reforms[id]
  const opponent = state.factions[reform.opposingFaction]
  const ally = REFORM_INTERESTS[id].ally
  const sponsor = evaluateReformSponsor(state, id)
  const push = stance === 'push'
  const crisis = stance === 'concede'
  const cost = crisis ? 10 : push ? SILVER_COST_BY_TIER[tier] : Math.round(SILVER_COST_BY_TIER[tier] * 0.55)
  const paid = clamp(Math.floor(state.fiscal.taicang), 0, cost)
  const ratio = paid / cost
  const scale = (value: number) => Math.round(value * ratio)
  const speed = clamp(state.executionEfficiency || 0.85, 0.45, 1.05) * sponsor.speedMultiplier
  const base = PROGRESS_BY_TIER[tier] * speed
  const fullProgress = crisis ? 5 : push ? Math.max(6, Math.round(base)) : Math.max(4, Math.round(base * 0.45))
  const progress = Math.min(100, reform.progress + scale(fullProgress))
  const enacted = progress >= 100 && paid > 0

  // Discontent among those losing privileges makes the next push harder.
  const backlash = (opponent.influence >= 60 ? 6 : 0) + (opponent.satisfaction < 35 ? 4 : 0)
    + (ally && state.factions[ally].satisfaction < 35 ? 2 : 0)
  const pressure = Math.max(2, RESISTANCE_BY_TIER[tier] + backlash + sponsor.resistanceDelta)
  const relief = crisis ? 26 : Math.round(RESISTANCE_BY_TIER[tier] * 1.15)
  const resistance = clamp(reform.resistance + (push ? scale(pressure) : -scale(relief)), 0, 100)
  const stalled = reform.status === 'stalled' && !enacted && resistance >= 65 && !(crisis && paid === cost)
  const prestigeLoss = stance === 'compromise' && (tier === 'medium' || tier === 'large') ? scale(2) : 0
  const satisfaction: [FactionId, number][] = []
  const affect = (faction: FactionId, delta: number) => {
    const before = state.factions[faction].satisfaction
    satisfaction.push([faction, clamp(before + delta, 0, 100) - before])
  }
  const loss = Math.max(3, Math.round(pressure * 0.42))
  affect(reform.opposingFaction, push ? -scale(loss) : scale(crisis ? 8 : Math.round(relief * 0.35)))
  if (push) {
    if (ally) affect(ally, -scale(loss / 2))
    affect('pragmatists', scale(3))
  }
  const signed = (n: number) => n > 0 ? '+' + n : String(n)
  const funding = `太仓应拨 ${cost} 万，实拨 ${paid} 万`
  const details = [
    `进度 +${progress - reform.progress}%`, `阻力 ${signed(resistance - reform.resistance)}`,
    ...satisfaction.map(([key, delta]) => `${state.factions[key].shortName}满意 ${signed(delta)}`),
    prestigeLoss ? `威望 -${Math.min(state.emperor.prestige, prestigeLoss)}` : '',
    enacted ? '随后颁行成法，另计成法奖益与降阻' : stalled ? '仍停滞' : resistance >= 65 ? '有受阻风险' : '',
  ].filter(Boolean).join(' · ')
  const summary = funding + ' · ' + (paid ? details : '经费不足，无法办理')
  return { cost, paid, progress, resistance, stalled, prestigeLoss, satisfaction, summary }
}

function fundReform(state: GameState, id: ReformId, stance: FundedStance, tier?: ActionTier) {
  const reform = state.reforms[id]
  const plan = previewReformFunding(state, id, stance, tier)
  const warnings: string[] = []
  const effectSummaries: string[] = []
  const label = { push: '强力推进', compromise: '缓进妥协', concede: '让利疏通' }[stance]
  const summary = `${label}「${reform.name}」${plan.summary}`
  if (!plan.paid) return { effectSummaries, warnings: [summary] }
  if (plan.paid < plan.cost) warnings.push(`太仓银不足，「${reform.shortName}」按实拨比例折减`)

  state.fiscal.taicang -= plan.paid
  reform.progress = plan.progress
  reform.resistance = plan.resistance
  reform.status = plan.stalled ? 'stalled' : 'pushing'
  if (!plan.stalled) reform.pendingCrisis = null
  for (const [key, delta] of plan.satisfaction) state.factions[key].satisfaction += delta
  state.emperor.prestige = clamp(state.emperor.prestige - plan.prestigeLoss, 0, 100)
  effectSummaries.push(summary + (stance === 'concede' ? '' : formatSponsorSummarySuffix(evaluateReformSponsor(state, id))))
  if (reform.progress >= 100) {
    effectSummaries.push(activateReformBenefits(state, id))
  } else if (stance === 'push' && reform.resistance >= 75) {
    warnings.push(`「${reform.shortName}」阻力飙升至 ${reform.resistance}！${REFORM_CRISIS_TEMPLATES[id].title}恐将爆发。`)
    pushReformMemory(state, plan.satisfaction.filter(([, delta]) => delta < 0).map(([key]) => key),
      `陛下强推「${reform.name}」，${REFORM_INTERESTS[id].loss}，阻力达 ${reform.resistance}。`, 6)
  }
  return { effectSummaries, warnings }
}

export function advanceReform(
  state: GameState,
  reformId: ReformId,
  stance: 'push' | 'compromise' | 'suspend',
  tier: ActionTier,
): { effectSummaries: string[]; warnings: string[] } {
  const effectSummaries: string[] = []
  const warnings: string[] = []
  const reform = state.reforms[reformId]
  if (!reform) {
    warnings.push('所指变法条目不存在')
    return { effectSummaries, warnings }
  }

  const opposingFaction = state.factions[reform.opposingFaction]

  // Handle already enacted reform
  if (reform.status === 'enacted') {
    reform.pendingCrisis = null
    if (stance === 'suspend') {
      reform.status = 'aborted'
      reform.progress = 50
      reform.resistance = clamp(reform.resistance - 30, 0, 100)
      deactivateReformBenefits(state, reformId)
      opposingFaction.satisfaction = clamp(opposingFaction.satisfaction + 12, 0, 100)
      state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
      effectSummaries.push(`敕令废止「${reform.name}」，${opposingFaction.shortName}大悦，国朝失此长利`)
      pushReformMemory(
        state,
        [reform.opposingFaction, 'pragmatists'],
        `陛下自废已成之法「${reform.name}」，实干之臣叹息而保守派弹冠相庆。`,
        7,
      )
    } else {
      reform.resistance = clamp(reform.resistance - 10, 0, 100)
      effectSummaries.push(`「${reform.name}」业已成法行世，再降御旨巩固成例（残余阻力余 ${reform.resistance}）`)
    }
    return { effectSummaries, warnings }
  }

  if (stance === 'suspend') {
    reform.status = reform.progress >= 25 ? 'stalled' : 'aborted'
    reform.progress = Math.max(0, reform.progress - 10)
    reform.resistance = clamp(reform.resistance - 30, 0, 100)
    reform.pendingCrisis = null
    opposingFaction.satisfaction = clamp(opposingFaction.satisfaction + 10, 0, 100)
    state.factions.pragmatists.satisfaction = clamp(
      state.factions.pragmatists.satisfaction - 6,
      0,
      100,
    )
    state.emperor.prestige = clamp(state.emperor.prestige - 3, 0, 100)
    effectSummaries.push(
      `暂缓「${reform.name}」变法（进度退至 ${reform.progress}%，阻力大降 30），${opposingFaction.shortName}暂息怒火`,
    )
    return { effectSummaries, warnings }
  }

  return fundReform(state, reformId, stance, tier)
}

/**
 * Resolves an interactive high-resistance crisis (`pendingCrisis`) on a stalled reform.
 */
export function resolveReformCrisis(
  state: GameState,
  reformId: ReformId,
  mode: ReformCrisisMode,
): { effectSummaries: string[]; warnings: string[] } {
  const effectSummaries: string[] = []
  const warnings: string[] = []
  const reform = state.reforms?.[reformId]
  if (!reform) {
    warnings.push('所指变法条目不存在')
    return { effectSummaries, warnings }
  }

  if (reform.status === 'enacted') {
    reform.pendingCrisis = null
    warnings.push(`「${reform.shortName}」业已颁行成法，无须再处置危机`)
    return { effectSummaries, warnings }
  }

  if (!reform.pendingCrisis && reform.status !== 'stalled') {
    warnings.push(`「${reform.shortName}」当前并无待处置之停滞危机`)
    return { effectSummaries, warnings }
  }

  const opposingFaction = state.factions[reform.opposingFaction]
  const crisisTitle = reform.pendingCrisis?.title ?? `${reform.shortName}受阻危机`

  if (mode === 'crackdown') {
    reform.pendingCrisis = null
    reform.status = 'pushing'
    reform.progress = clamp(reform.progress + 12, 0, 100)
    reform.resistance = clamp(reform.resistance - 14, 0, 100)
    opposingFaction.satisfaction = clamp(opposingFaction.satisfaction - 10, 0, 100)
    state.chillingEffect = clamp(state.chillingEffect + 6, 0, 100)
    state.emperor.prestige = clamp(state.emperor.prestige + 3, 0, 100)
    pushReformMemory(
      state,
      [reform.opposingFaction],
      `陛下严办「${crisisTitle}」为首阻挠之人，强行重启「${reform.name}」，${opposingFaction.shortName}慑服而怨积。`,
      7,
    )

    if (reform.progress >= 100) {
      effectSummaries.push(activateReformBenefits(state, reformId))
    } else {
      effectSummaries.push(
        `铁腕严办「${crisisTitle}」：解除停滞、进度 +12%（达 ${reform.progress}%）、阻力 -14（余 ${reform.resistance}），寒心 +6、威望 +3`,
      )
    }
    return { effectSummaries, warnings }
  }

  if (mode === 'concede') return fundReform(state, reformId, 'concede')

  // mode === 'audit_escort' (厂卫督办)
  const neitangCost = 8
  if (state.fiscal.neitang < neitangCost) {
    warnings.push(
      `内帑不足 ${neitangCost} 万两（现余 ${Math.round(state.fiscal.neitang)} 万两），无法遣厂卫督办「${crisisTitle}」`,
    )
    return { effectSummaries, warnings }
  }

  state.fiscal.neitang = Math.round(state.fiscal.neitang - neitangCost)
  reform.pendingCrisis = null
  reform.status = 'pushing'
  reform.progress = clamp(reform.progress + 14, 0, 100)
  reform.resistance = clamp(reform.resistance - 18, 0, 100)
  state.emperor.suspicion = clamp(state.emperor.suspicion + 5, 0, 100)
  state.factions.eunuch.influence = clamp(state.factions.eunuch.influence + 4, 0, 100)
  state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 6, 0, 100)

  if (reform.progress >= 100) {
    effectSummaries.push(activateReformBenefits(state, reformId))
  } else {
    effectSummaries.push(
      `遣厂卫督办「${crisisTitle}」（内帑支出 ${neitangCost} 万两）：解除停滞、进度 +14%（达 ${reform.progress}%）、阻力 -18（余 ${reform.resistance}），猜忌 +5、厂卫势力 +4`,
    )
  }
  return { effectSummaries, warnings }
}

/**
 * Backward-compatibility bridge for legacy POLICY_TOGGLE actions in historical/side memorials.
 * Pushing a legacy policy advances the corresponding multi-stage reform by +45 progress
 * (enacting immediately if >= 100) while granting a thematic immediate spark so flagship events feel rewarding.
 */
export function applyLegacyPolicyToggleToReform(
  state: GameState,
  reformId: 'maritime_trade' | 'commercial_tax' | 'western_firearms',
  value: boolean,
): { effectSummaries: string[]; warnings: string[] } {
  const effectSummaries: string[] = []
  const warnings: string[] = []
  const reform = state.reforms[reformId]
  const opposingFaction = state.factions[reform.opposingFaction]

  if (!value) {
    reform.status = 'aborted'
    reform.resistance = clamp(reform.resistance - 28, 0, 100)
    reform.pendingCrisis = null
    deactivateReformBenefits(state, reformId)
    opposingFaction.satisfaction = clamp(opposingFaction.satisfaction + 8, 0, 100)
    if (reformId === 'maritime_trade') {
      effectSummaries.push('重申海禁，东南开海变法中止，东南商税骤减')
    } else if (reformId === 'commercial_tax') {
      effectSummaries.push('暂缓江南商税清丈改制，江南士绅松了一口气')
    } else {
      effectSummaries.push('暂停西学火器局经费与改制')
    }
    return { effectSummaries, warnings }
  }

  if (reform.status === 'enacted') {
    effectSummaries.push(activateReformBenefits(state, reformId))
    return { effectSummaries, warnings }
  }

  reform.progress = clamp(reform.progress + 45, 0, 100)
  reform.resistance = clamp(reform.resistance + 16, 0, 100)
  reform.status = 'pushing'

  if (reformId === 'maritime_trade') {
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 8, 0, 100)
    state.westernTech = clamp(state.westernTech + 6, 0, 100)
  } else if (reformId === 'commercial_tax') {
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 12, 0, 100)
    state.factions.nobles.satisfaction = clamp(state.factions.nobles.satisfaction - 8, 0, 100)
    state.fiscal.taicang = Math.round(state.fiscal.taicang + 12)
  } else if (reformId === 'western_firearms') {
    state.westernTech = clamp(state.westernTech + 10, 0, 100)
  }

  if (reform.progress >= 100) {
    effectSummaries.push(activateReformBenefits(state, reformId))
  } else {
    effectSummaries.push(
      `御批开启「${reform.name}」变法，进度跃升至 ${reform.progress}%（阻力 ${reform.resistance}，满 100% 永久生效）`,
    )
  }

  return { effectSummaries, warnings }
}

/**
 * Quarterly resolution for all active multi-stage reforms.
 * Active pushing reforms advance smoothly when resistance < 65,
 * but risk strikes, dead-remonstrance, imperial-clan weeping, or bureaucratic sabotage when resistance >= 65.
 */
export function tickReformsQuarterly(state: GameState, events: string[]): void {
  const efficiency = clamp(state.executionEfficiency || 0.85, 0.45, 1.05)

  for (const id of REFORM_IDS) {
    const reform = state.reforms[id]
    if (!reform) continue

    if (reform.status === 'enacted') {
      // Gentle post-enactment normalization & ongoing bonus for Jingying overhaul
      if (reform.resistance > 15) {
        reform.resistance = clamp(reform.resistance - 4, 0, 100)
      }
      if (id === 'jingying_overhaul' && state.armies.jingying.arrearsMonths <= 3) {
        state.armies.jingying.morale = clamp(state.armies.jingying.morale + 2, 0, 100)
      }
      continue
    }

    if (reform.status === 'stalled') {
      reform.quartersActive += 1
      reform.resistance = clamp(reform.resistance - 6, 0, 100)
      if (reform.resistance < 50) {
        reform.status = 'pushing'
        reform.pendingCrisis = null
        events.push(`「${reform.name}」阻力渐平，有司重新恢复推进（当前进度 ${reform.progress}%）。`)
      }
      continue
    }

    if (reform.status !== 'pushing') continue

    reform.quartersActive += 1
    const opposingFaction = state.factions[reform.opposingFaction]
    const sponsor = evaluateReformSponsor(state, id)
    const sponsorTickSpeed = 1 + (sponsor.speedMultiplier - 1) * 0.5
    const sponsorTickResist = Math.round(sponsor.resistanceDelta * 0.4)

    // Natural friction drift from political balance
    const oppDrag = opposingFaction.influence >= 60 ? 5 : opposingFaction.influence >= 45 ? 3 : 1
    const pragRelief = state.factions.pragmatists.influence >= 58 ? 3 : 0
    reform.resistance = clamp(reform.resistance + oppDrag - pragRelief, 0, 100)

    // High resistance crisis check (>= 65)
    if (reform.resistance >= 65) {
      const roll =
        (state.turn * 23 + reform.progress * 7 + reform.resistance * 3 + id.length * 11) % 100
      const crisisThreshold = Math.min(82, reform.resistance - 15)

      if (roll < crisisThreshold) {
        reform.status = 'stalled'
        reform.progress = Math.max(0, reform.progress - 6)
        reform.resistance = clamp(reform.resistance - 8, 0, 100)
        reform.pendingCrisis = buildReformCrisis(id, state.turn)

        switch (id) {
          case 'commercial_tax':
            state.regions.jiangnan.control = clamp(state.regions.jiangnan.control - 5, 0, 100)
            state.factions.donglin.satisfaction = clamp(
              state.factions.donglin.satisfaction - 6,
              0,
              100,
            )
            events.push('江南商税阻力爆表！苏松士绅暗唆商贾罢市、围殴清丈书吏，商税变法被迫停滞！')
            pushReformMemory(
              state,
              ['donglin', 'nobles'],
              '因强推「江南商税清丈」，苏州松江爆发士绅商贾罢市风潮，清丈一度停摆。',
              7,
            )
            break

          case 'maritime_trade':
            state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
            state.factions.donglin.satisfaction = clamp(
              state.factions.donglin.satisfaction - 5,
              0,
              100,
            )
            events.push(
              '东南开海阻力过高！科道言官联名死谏斥其“坏祖宗海禁、勾连海盗”，市舶筹办陷入停滞！',
            )
            pushReformMemory(
              state,
              ['donglin'],
              '言官拼死反对「东南开海征商」，沿海有司借机拖延，开海大计受阻。',
              6,
            )
            break

          case 'clan_stipend_cut':
            state.factions.nobles.satisfaction = clamp(
              state.factions.nobles.satisfaction - 8,
              0,
              100,
            )
            state.emperor.prestige = clamp(state.emperor.prestige - 5, 0, 100)
            events.push('裁减宗禄引发轩然大波！诸藩宗室联名遣使哭庙、勋贵称病不朝，变法被迫停顿！')
            pushReformMemory(
              state,
              ['nobles'],
              '裁减宗室禄米激起亲王宗室联名哭庙抗议，勋贵集团与朝廷裂痕深重。',
              7,
            )
            break

          case 'jingying_overhaul':
            state.armies.jingying.morale = clamp(state.armies.jingying.morale - 6, 0, 100)
            state.factions.nobles.satisfaction = clamp(
              state.factions.nobles.satisfaction - 6,
              0,
              100,
            )
            state.factions.eunuch.satisfaction = clamp(
              state.factions.eunuch.satisfaction - 5,
              0,
              100,
            )
            events.push(
              '京营清核遭猛烈反噬！勋贵与监军藏匿空饷名册、暗煽营卒喧哗，三大营整顿陷入停滞！',
            )
            pushReformMemory(
              state,
              ['nobles', 'eunuch'],
              '整顿京师三大营触动勋贵与太监吃空饷命门，遭联手掣肘藏匿账册。',
              7,
            )
            break

          case 'western_firearms':
            state.westernTech = clamp(state.westernTech - 2, 0, 100)
            state.factions.donglin.satisfaction = clamp(
              state.factions.donglin.satisfaction - 4,
              0,
              100,
            )
            events.push(
              '守旧清流借端弹劾火器局“耗银糜费”，工部胥吏趁机拖延铜铁供给，西学改制受阻！',
            )
            break
        }
        continue
      } else {
        // Crawls slowly under heavy resistance
        const crawl = Math.max(2, Math.round(5 * efficiency * sponsorTickSpeed))
        reform.progress = clamp(reform.progress + crawl, 0, 100)
        events.push(
          `「${reform.name}」阻力高企（${reform.resistance}），有司敷衍拖延，本季仅缓进 +${crawl}%（宜妥协降阻或铁腕破局）。`,
        )
      }
    } else {
      // Healthy quarterly momentum: takes ~4-5 quarters combined with decrees
      const activePushingCount = Object.values(state.reforms).filter(
        (r) => r.status === 'pushing',
      ).length
      const multiReformDrag = Math.max(0, activePushingCount - 1) * 3
      const gain = Math.max(4, Math.round(8 * efficiency * sponsorTickSpeed))
      reform.progress = clamp(reform.progress + gain, 0, 100)
      reform.resistance = clamp(
        reform.resistance + Math.max(0, 3 + multiReformDrag + sponsorTickResist),
        0,
        100,
      )
    }

    if (reform.progress >= 100) {
      const doneMsg = activateReformBenefits(state, id)
      events.push(`【变法告成】${doneMsg}！`)
    }
  }
}
