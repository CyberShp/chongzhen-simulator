import { computeRegionGarrisonPower } from './warfare'
import { appendCourtMemory, executeActions, orderBlockReason } from './actions'
import { canServe, staleMemorialReason } from './personnel'
export { staleMemorialReason } from './personnel'
import { clamp } from './dateUtils'
import type {
  DistortionType,
  GameState,
  Memorial,
  MemorialChoice,
  Minister,
  PendingRemonstrance,
  WhitelistedAction,
} from './types'

export interface CabinetDraftAdvice {
  secretaryName: string
  secretaryId: string | null
  recommendedChoiceId: string | null
  draftNote: string
  /** Choice IDs that risk 六科封驳 (Office of Scrutiny impeachment/remonstrance) */
  remonstranceChoiceIds: string[]
  isStrongSecretary: boolean
  /** Warns when the sitting Grand Secretary has personal rivalry/alliance bias on this memorial */
  personalBiasNote?: string
}

export interface AuditVerdict {
  code: DistortionType
  label: string
  tone: 'jade' | 'crimson' | 'gold'
  detail: string
}

const AUDIT_VERDICT_TABLE: Record<DistortionType, Omit<AuditVerdict, 'code'>> = {
  honest: {
    label: '查明属实',
    tone: 'jade',
    detail: '东厂暗访核验无虚，奏报大体属实',
  },
  underreport_disaster: {
    label: '查获匿灾欺君',
    tone: 'crimson',
    detail: '实情远重于奏报，地方有瞒灾贪赈之嫌',
  },
  inflate_victory: {
    label: '查获虚报冒功',
    tone: 'crimson',
    detail: '战果严重注水，实有杀良冒功掩败之弊',
  },
  embezzle_request: {
    label: '查获侵冒虚领',
    tone: 'crimson',
    detail: '请款水分极大，有官吏中饱私囊之实',
  },
  partisan_slander: {
    label: '查获党同诬陷',
    tone: 'gold',
    detail: '此疏夹带门户私怨，借公事排挤政敌',
  },
}

/**
 * Returns the structured Eastern Depot audit verdict badge & summary for a memorial.
 */
export function getAuditVerdict(memorial: Memorial): AuditVerdict {
  const code: DistortionType = memorial.groundTruth?.distortion ?? 'honest'
  const entry = AUDIT_VERDICT_TABLE[code] ?? AUDIT_VERDICT_TABLE.honest
  return {
    code,
    ...entry,
  }
}

type HarshDisciplineMeasure = 'reprimand' | 'dismiss' | 'imprison' | 'execute' | 'confiscate'

function isHarshDisciplineMeasure(measure: string): measure is HarshDisciplineMeasure {
  return (
    measure === 'reprimand' ||
    measure === 'dismiss' ||
    measure === 'imprison' ||
    measure === 'execute' ||
    measure === 'confiscate'
  )
}

function isRivalRelation(secretary: Minister, targetId: string | undefined, state: GameState): boolean {
  if (!targetId || targetId === secretary.id) return false
  const target = state.ministers[targetId]
  return Boolean(secretary.rivals?.includes(targetId) || target?.rivals?.includes(secretary.id))
}

function isAllyRelation(secretary: Minister, targetId: string | undefined, state: GameState): boolean {
  if (!targetId || targetId === secretary.id) return false
  const target = state.ministers[targetId]
  return Boolean(secretary.allies?.includes(targetId) || target?.allies?.includes(secretary.id))
}

function resolveActionMinisterId(
  act: Extract<WhitelistedAction, { type: 'DISCIPLINE_MINISTER' }>,
  state: GameState,
): string | undefined {
  if (act.ministerId) return act.ministerId
  if (act.office) return state.offices[act.office] ?? undefined
  return undefined
}

function punishesMinister(choice: MemorialChoice, targetId: string, state: GameState): boolean {
  return choice.actions.some(
    (act) =>
      act.type === 'DISCIPLINE_MINISTER' &&
      isHarshDisciplineMeasure(act.measure) &&
      resolveActionMinisterId(act, state) === targetId,
  )
}

function favorsMinister(choice: MemorialChoice, targetId: string, state: GameState): boolean {
  return choice.actions.some((act) => {
    if (act.type === 'DISCIPLINE_MINISTER') {
      return (
        (act.measure === 'praise' || act.measure === 'pardon') &&
        resolveActionMinisterId(act, state) === targetId
      )
    }
    if (act.type === 'APPOINT_MINISTER') {
      return act.ministerId === targetId
    }
    return false
  })
}

const HARSH_REJECT_REGEX =
  /(苛责|斥责|切责|申饬|驳回|驳斥|峻拒|严拒|拒绝|严惩|严办|惩处|拿问|下狱|抄家|抄没|处斩|立斩|核减|仅核准|追缴|罚没|罢官|降级|不准|查办|驱逐)/

const LENIENT_SUPPORT_REGEX =
  /(宽宥|宽容|顺从|照拨|全额|准奏|准请|嘉奖|嘉勉|慰勉|封赏|赏功|姑且信|姑准|安抚|豁免|缓行|暂缓|妥善|留中|从权|照单|准免|支持|起复|照旧)/

function isHarshOrRejectChoice(choice: MemorialChoice, text: string): boolean {
  if (choice.tone === 'harsh' || choice.tone === 'impulsive') return true
  if (
    choice.actions.some(
      (act) => act.type === 'DISCIPLINE_MINISTER' && isHarshDisciplineMeasure(act.measure),
    )
  ) {
    return true
  }
  return HARSH_REJECT_REGEX.test(text)
}

function isLenientOrSupportChoice(choice: MemorialChoice, text: string): boolean {
  if (choice.tone === 'compromise') return true
  if (
    choice.actions.some(
      (act) =>
        (act.type === 'DISCIPLINE_MINISTER' &&
          (act.measure === 'praise' || act.measure === 'pardon')) ||
        act.type === 'APPOINT_MINISTER',
    )
  ) {
    return true
  }
  return LENIENT_SUPPORT_REGEX.test(text)
}

interface SecretaryPersonalBias {
  targetKind: 'sender' | 'involved'
  targetId: string
  relation: 'rival' | 'ally'
  note: string
}

function resolveSecretaryPersonalBias(
  secretary: Minister,
  memorial: Memorial,
  state: GameState,
): SecretaryPersonalBias | null {
  if (isRivalRelation(secretary, memorial.senderId, state)) {
    return {
      targetKind: 'sender',
      targetId: memorial.senderId,
      relation: 'rival',
      note: `首辅${secretary.name}与具奏人${memorial.senderName}素为政敌，票拟暗藏排挤打压之意`,
    }
  }
  if (isAllyRelation(secretary, memorial.senderId, state)) {
    return {
      targetKind: 'sender',
      targetId: memorial.senderId,
      relation: 'ally',
      note: `首辅${secretary.name}与具奏人${memorial.senderName}素为同党，拟票颇有回护之意`,
    }
  }

  const involvedId = memorial.groundTruth?.involvedMinisterId
  if (involvedId && involvedId !== memorial.senderId) {
    const involvedName = state.ministers[involvedId]?.name ?? '涉案大臣'
    if (isRivalRelation(secretary, involvedId, state)) {
      return {
        targetKind: 'involved',
        targetId: involvedId,
        relation: 'rival',
        note: `首辅${secretary.name}与涉案大臣${involvedName}素为政敌，票拟暗藏排挤打压之意`,
      }
    }
    if (isAllyRelation(secretary, involvedId, state)) {
      return {
        targetKind: 'involved',
        targetId: involvedId,
        relation: 'ally',
        note: `首辅${secretary.name}与涉案大臣${involvedName}素为同党，拟票颇有回护之意`,
      }
    }
  }

  return null
}

function scoreChoiceForSecretary(
  secretary: Minister,
  choice: MemorialChoice,
  memorial: Memorial,
  state: GameState,
): number {
  let score = 0
  const text = `${choice.label} ${choice.description} ${choice.stampText}`

  if (choice.requiresAudited) score -= 4

  // Faction ideological leanings (Wen Tiren is historically anti-Donglin Zhe-faction despite civil-official enum)
  if (secretary.faction === 'donglin' && secretary.id !== 'wen_tiren') {
    if (choice.tone === 'rational' || choice.tone === 'compromise') score += 4
    if (choice.tone === 'harsh' || choice.tone === 'impulsive') score -= 4
    if (/(清议|东林|士绅|减税|止战|安抚|赈灾)/.test(text)) score += 6
    if (/(商税|加派|议和|南迁|东厂|锦衣卫|抄家)/.test(text)) score -= 6
  } else if (secretary.faction === 'eunuch') {
    if (choice.tone === 'harsh' || choice.tone === 'compromise') score += 4
    if (/(内帑|东厂|抄没|加派|严惩|拿问)/.test(text)) score += 6
    if (/(清议|裁撤太监|抑阉|东林)/.test(text)) score -= 7
  } else if (secretary.faction === 'nobles') {
    if (choice.tone === 'compromise') score += 5
    if (/(宗禄|勋贵|抄家|清丈|京营)/.test(text)) score -= 8
    if (/(三饷|缓行|暂缓|赏赐)/.test(text)) score += 5
  } else if (secretary.id !== 'wen_tiren') {
    // pragmatists (徐光启 / 孙承宗 / 杨嗣昌 等)
    if (choice.tone === 'rational') score += 6
    if (/(火器|西学|开海|变法|练兵|补饷|赈灾|清丈|固守|进剿)/.test(text)) score += 7
    if (/(姑且信|置之不理|敷衍)/.test(text)) score -= 6
  }

  // Personal quirks for iconic Grand Secretaries
  if (secretary.id === 'wen_tiren') {
    if (choice.tone === 'harsh' || /(推诿|严办|申饬|不问|加派|加征)/.test(text)) score += 8
    if (/(东林|宽宥)/.test(text)) score -= 6
  } else if (secretary.id === 'xu_guangqi') {
    if (/(西学|火器|开海|农政|红夷)/.test(text)) score += 10
  } else if (secretary.id === 'zhou_yanru') {
    if (choice.tone === 'compromise') score += 5
  } else if (secretary.id === 'liu_zongzhou' || secretary.id === 'fan_jingwen') {
    if (choice.tone === 'rational' && !/(加派|秘和)/.test(text)) score += 5
  }

  // Personal rivalry / alliance bias with memorial sender or involved minister
  const bias = resolveSecretaryPersonalBias(secretary, memorial, state)
  if (bias) {
    const targetsHarsh = punishesMinister(choice, bias.targetId, state)
    const targetsFavor = favorsMinister(choice, bias.targetId, state)
    const isHarsh = targetsHarsh || (!targetsFavor && isHarshOrRejectChoice(choice, text))
    const isLenient = targetsFavor || (!targetsHarsh && isLenientOrSupportChoice(choice, text))

    if (bias.targetKind === 'sender') {
      if (bias.relation === 'rival') {
        if (isHarsh) score += 6
        else if (isLenient) score -= 5
      } else {
        if (isLenient) score += 6
        else if (isHarsh) score -= 5
      }
    } else {
      if (bias.relation === 'rival') {
        if (isHarsh) score += 4
        else if (isLenient) score -= 4
      } else {
        if (isLenient) score += 4
        else if (isHarsh) score -= 4
      }
    }
  }

  // Inspect concrete actions for deeper accuracy
  for (const act of choice.actions) {
    if (act.type === 'FACTION_SHIFT' && act.faction === secretary.faction && secretary.id !== 'wen_tiren') {
      score += act.sign > 0 ? 7 : -8
    }
    if (act.type === 'ADVANCE_REFORM' && secretary.faction === 'pragmatists' && act.stance !== 'suspend') {
      score += 6
    }
    if (
      act.type === 'POLICY_TOGGLE' &&
      act.policy === 'commercial_tax' &&
      act.value &&
      secretary.faction === 'donglin' &&
      secretary.id !== 'wen_tiren'
    ) {
      score -= 8
    }
    if (act.type === 'DISCIPLINE_MINISTER' && act.measure === 'execute' && secretary.integrity >= 70) {
      score -= 4
    }
  }

  return score
}

interface RemonstranceTriggerInfo {
  censorTitle: string
  censorSpeech: string
  shortReason: string
}

function detectRemonstranceTrigger(actions: WhitelistedAction[]): RemonstranceTriggerInfo | null {
  let hasSanxiang = false
  let hasCommercialTax = false
  let hasSecretPeace = false
  let hasSevereDiscipline = false
  let hasDonglinSuppression = false

  for (const act of actions) {
    if (act.type === 'ADJUST_SANXIANG' && act.delta > 0) {
      hasSanxiang = true
    } else if (act.type === 'POLICY_TOGGLE' && act.policy === 'commercial_tax' && act.value) {
      hasCommercialTax = true
    } else if (act.type === 'POLICY_TOGGLE' && act.policy === 'secret_peace' && act.value) {
      hasSecretPeace = true
    } else if (
      act.type === 'DISCIPLINE_MINISTER' &&
      (act.measure === 'execute' || act.measure === 'confiscate')
    ) {
      hasSevereDiscipline = true
    } else if (
      act.type === 'FACTION_SHIFT' &&
      act.faction === 'donglin' &&
      act.sign < 0 &&
      (act.tier === 'medium' || act.tier === 'large')
    ) {
      hasDonglinSuppression = true
    }
  }

  if (hasSanxiang || hasCommercialTax) {
    const detail =
      hasSanxiang && hasCommercialTax
        ? '复加派三饷并骤开江南商税，显系聚敛病民、与民争利'
        : hasSanxiang
          ? '海内灾荒未息而复加派三饷，显系聚敛病民'
          : '骤开江南商税骚动东南，显系与民争利'
    return {
      censorTitle: '户科都给事中',
      censorSpeech: `臣职司户科抄参，不敢阿谀苟从！今${detail}，恐致民穷财尽、邦本动摇，臣依祖制封还诏书，伏乞陛下收回成命！`,
      shortReason: hasSanxiang ? '聚敛病民' : '与民争利',
    }
  }

  if (hasSecretPeace) {
    return {
      censorTitle: '兵科都给事中',
      censorSpeech:
        '臣奉旨抄参，骇然失色！堂堂天朝岂可与建奴私议款和？此诏若出，忠烈寒心、九边解体，臣不敢奉诏，谨封还御前！',
      shortReason: '私议款和',
    }
  }

  if (hasSevereDiscipline) {
    return {
      censorTitle: '刑科都给事中',
      censorSpeech:
        '臣职掌刑名封驳，凡重臣罪状例须三法司会审确凿！今法司未鞠、骤行抄斩，恐寒天下士大夫之心，臣等谨依祖制封还诏书！',
      shortReason: '骤行抄斩',
    }
  }

  if (hasDonglinSuppression) {
    return {
      censorTitle: '吏科都给事中',
      censorSpeech:
        '臣按太祖旧制，言路乃国之元气。此诏轻斥清流、毁坏祖宗言路，臣等忝居六科不敢缄默，谨封还诏书伏候改票！',
      shortReason: '轻斥清流',
    }
  }

  return null
}

function risksSixOfficeRemonstrance(state: GameState, choice: MemorialChoice): boolean {
  const donglinStrong = state.factions.donglin.influence >= 58
  if (!donglinStrong) return false
  return detectRemonstranceTrigger(choice.actions) !== null
}

function buildDraftNote(secretary: Minister, recChoice: MemorialChoice | null): string {
  const label = recChoice ? `「${recChoice.stampText}」` : '请旨圣裁'
  if (secretary.id === 'wen_tiren') {
    return `首辅温体仁拟票：此案关涉门户，臣拟${label}，余者皆可推与有司，免招怨谤。`
  }
  if (secretary.id === 'xu_guangqi') {
    return `首辅徐光启拟票：国势维艰，务求实效，伏乞圣上采用${label}以兴实政。`
  }
  if (secretary.id === 'zhou_yanru') {
    return `首辅周延儒拟票：臣察朝局轻重，拟${label}以圆融各方、暂安清议。`
  }
  if (secretary.faction === 'donglin') {
    return `首辅${secretary.name}拟票：祖制清议不可轻违，臣谨拟${label}，伏乞圣鉴。`
  }
  if (secretary.faction === 'eunuch') {
    return `首辅${secretary.name}拟票：外廷多空谈，臣体圣意谨拟${label}，速断为宜。`
  }
  return `首辅${secretary.name}拟票：臣参酌军国实情，谨拟${label}呈请御览。`
}

// Ticket eligibility is shared by the desk, the cabinet and handwritten approvals.
const returnPetition: MemorialChoice = {
  id: 'return_unworkable_petition',
  label: '驳回原议，责成经办衙门复核',
  stampText: '原拟各款均难施行，着驳回复核',
  description: '本折不拨款、不发兵，威望受损。连环案保留本回，待后续再奏。',
  tone: 'compromise',
  actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 }],
  responseText: '通政司领回原折，所请各项暂不施行。',
  chronicleText: '原拟各款无从施行，帝驳回原议，命有司复核。',
  chainBranch: 'return_for_review',
}

export const withdrawObsoletePetition: MemorialChoice = {
  id: 'withdraw_obsolete_petition',
  label: '撤下失效旧折，交原衙门另核',
  stampText: '人事已变，原议作罢',
  description: '不执行原议，不耗政令点，不增减威望。连环案留待下季复核。',
  tone: 'rational',
  actions: [],
  responseText: '通政司收回旧折，已有的人事处分照旧。',
  chronicleText: '人事有变，通政司撤回旧折，未行原议。',
  chainBranch: 'return_for_review',
}

// An earlier memorial may have spent the last silver or moved the last garrison.
export function deskChoices(state: GameState, memorial: Memorial): MemorialChoice[] {
  if (!memorial.resolved && staleMemorialReason(state, memorial)) return [withdrawObsoletePetition]
  return memorial.resolved || memorial.choices.some(c => !choiceBlockReason(state, memorial, c))
    ? memorial.choices : [...memorial.choices, returnPetition]
}

export function memorialOrderBlockReason(state: GameState, memorial: Memorial, actions: WhitelistedAction[]): string {
  for (const a of actions) {
    // Appointments in pre-written decrees are not orders to release a prisoner.
    if (a.type === 'APPOINT_MINISTER') {
      if (!canServe(state.ministers[a.ministerId], state.turn)) return '原拟人选已不能到任，请另拟人事安排。'
      if (memorial.id.startsWith('hist_wei_downfall_')) {
        const incumbent = state.offices[a.office]
        if (incumbent && incumbent !== (a.office === 'director_ceremonial' ? 'wei_zhongxian' : 'huang_liji')) {
          return '阁臣或掌印已另授，原拟任命不再适用。'
        }
      }
    }
  }
  return orderBlockReason(state, actions)
}

export function choiceBlockReason(state: GameState, memorial: Memorial, choice: MemorialChoice, ticketAt = 0): string {
  const stale = staleMemorialReason(state, memorial)
  if (choice.id === withdrawObsoletePetition.id) return stale ? '' : '原折尚可办理，无须撤回。'
  if (stale) return stale
  if (choice.id === returnPetition.id && memorial.choices.some(c => c.id !== returnPetition.id && !choiceBlockReason(state, memorial, c))) {
    return '已有可行批法，请重新阅折。'
  }
  if (choice.requiresAudited && !memorial.audited) return '请先遣东厂密查。'
  if (choice.requiresHighSuspicion && state.emperor.suspicion < 62) return '猜忌尚未达到 62。'
  if (choice.blockedByHighSuspicion && state.emperor.suspicion >= 75) {
    return '【圣心多疑锁定】当前猜忌值 ≥ 75，你已难以相信此般宽容之策。'
  }
  if (['wu_hold_liaodong', 'wu_recall_to_jingji', 'wu_audit_bind_loyalty'].includes(choice.id) &&
      (state.armies.guanning.region !== 'liaodong' || state.armies.guanning.inTransitTo ||
        state.armies.guanning.strength <= 0 || !canServe(state.ministers.wu_sangui, state.turn))) {
    return '关宁军或主将已异于来报，请依现况重新处置。'
  }
  if (choice.id.endsWith('_liaodong_empty') && computeRegionGarrisonPower(state, 'liaodong') > 0) {
    return '辽东尚有守军，另议迎敌之策。'
  }
  const available = ticketAt ? executeActions(state, choice.actions.slice(0, ticketAt)).state.fiscal.taicang : state.fiscal.taicang
  if (choice.actions.some(a => a.type === 'SET_FLAG' && a.flag === 'dongjiang_stabilized' && a.value) &&
      available < 28) return '东江专饷须备足太仓 28 万两。'
  // The post-station memorial grants campaign-wide benefits only if grain can be sent.
  if (choice.id === 'post_relief_shaanxi' && available < 1) {
    return '太仓无银，无法赈陕。可先拨内帑贴补太仓，或密查后改筹驿银。'
  }
  if (memorial.id.startsWith('hist_wei_downfall_') &&
      (state.ministers.wei_zhongxian.confiscated || state.flags.confiscated_wei_zhongxian) &&
      (choice.id === 'wei_execute_taicang' || choice.actions.some(a =>
        a.type === 'DISCIPLINE_MINISTER' && a.ministerId === 'wei_zhongxian' && a.measure === 'confiscate'))) {
    return '魏宅已抄没，原拟追赃不可再行。'
  }
  return memorialOrderBlockReason(state, memorial, choice.actions)
}

/**
 * Evaluates the sitting Grand Secretary's Cabinet Draft ("内阁票拟") recommendation
 * and Six-Office Scrutiny ("六科封驳") risk for a memorial.
 */
export function evaluateCabinetDraft(state: GameState, memorial: Memorial): CabinetDraftAdvice {
  const stale = staleMemorialReason(state, memorial)
  if (stale) return {
    secretaryName: '通政司复核', secretaryId: null, recommendedChoiceId: null,
    draftNote: stale, remonstranceChoiceIds: [], isStrongSecretary: false,
  }
  const gsId = state.offices.grand_secretary
  const secretary = gsId ? state.ministers[gsId] : undefined

  const visibleChoices = deskChoices(state, memorial).filter((c) => !choiceBlockReason(state, memorial, c))

  const remonstranceChoiceIds = visibleChoices
    .filter((c) => risksSixOfficeRemonstrance(state, c))
    .map((c) => c.id)

  if (!secretary || secretary.status !== 'active') {
    return {
      secretaryName: '内阁中书暂代',
      secretaryId: null,
      recommendedChoiceId: null,
      draftNote: '内阁首辅悬缺，中书舍人不敢擅拟票签，悉候陛下乾纲独断。',
      remonstranceChoiceIds,
      isStrongSecretary: false,
    }
  }

  let bestChoice: MemorialChoice | null = null
  let bestScore = -Infinity
  for (const c of visibleChoices) {
    const s = scoreChoiceForSecretary(secretary, c, memorial, state)
    if (s > bestScore) {
      bestScore = s
      bestChoice = c
    }
  }

  const factionInf = state.factions[secretary.faction]?.influence ?? 45
  const isStrongSecretary = factionInf >= 56 || secretary.ability >= 82
  const personalBias = resolveSecretaryPersonalBias(secretary, memorial, state)

  return {
    secretaryName: secretary.name,
    secretaryId: secretary.id,
    recommendedChoiceId: bestChoice?.id ?? null,
    draftNote: buildDraftNote(secretary, bestChoice),
    remonstranceChoiceIds,
    isStrongSecretary,
    ...(personalBias ? { personalBiasNote: personalBias.note } : {}),
  }
}

/**
 * Builds an interactive Six-Office Scrutiny remonstrance ("六科封还诏书") challenge
 * when the chosen draft slip triggers remonstrance and is not backed by an Eastern Depot audit.
 */
export function buildPendingRemonstrance(
  state: GameState,
  memorial: Memorial,
  advice: CabinetDraftAdvice,
  choice: MemorialChoice,
): PendingRemonstrance | null {
  if (!advice.remonstranceChoiceIds.includes(choice.id) || choice.requiresAudited) {
    return null
  }

  const trigger = detectRemonstranceTrigger(choice.actions) ?? {
    censorTitle: '吏科都给事中',
    censorSpeech:
      '臣按太祖旧制，言路乃国之元气。此诏轻斥清流、毁坏祖宗言路，臣等忝居六科不敢缄默，谨封还诏书伏候改票！',
    shortReason: '轻斥清流',
  }

  return {
    memorialId: memorial.id,
    memorialTitle: memorial.title,
    choice,
    secretaryName: advice.secretaryName,
    secretarySupportsChoice: advice.recommendedChoiceId === choice.id,
    censorTitle: trigger.censorTitle,
    censorSpeech: trigger.censorSpeech,
    donglinInfluence: state.factions.donglin.influence,
  }
}

/**
 * Resolves the Emperor's response to a Six-Office Scrutiny remonstrance confrontation.
 */
export function applyRemonstranceOutcome(
  state: GameState,
  pending: PendingRemonstrance,
  mode: 'force' | 'cane' | 'revise',
): { summary: string; shouldExecuteChoice: boolean } {
  if (mode === 'force') {
    const prestigeDrop = pending.secretarySupportsChoice ? 2 : 4
    state.emperor.prestige = clamp(state.emperor.prestige - prestigeDrop, 0, 100)
    state.emperor.stubbornness = clamp(state.emperor.stubbornness + 5, 0, 100)
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 6, 0, 100)
    state.chillingEffect = clamp(state.chillingEffect + 4, 0, 100)
    return {
      shouldExecuteChoice: true,
      summary: `陛下发中旨强压六科封驳，诏书照行（威望 -${prestigeDrop}、刚愎 +5、东林满意 -6、寒心 +4）`,
    }
  }

  if (mode === 'cane') {
    state.factions.donglin.influence = clamp(state.factions.donglin.influence - 6, 0, 100)
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 12, 0, 100)
    state.emperor.prestige = clamp(state.emperor.prestige + 3, 0, 100)
    state.emperor.suspicion = clamp(state.emperor.suspicion + 4, 0, 100)
    state.chillingEffect = clamp(state.chillingEffect + 12, 0, 100)
    appendCourtMemory(state, {
      kind: 'factional_purge',
      involvedIds: ['donglin'],
      summary: `因《${pending.memorialTitle}》一案于午门廷杖封驳${pending.censorTitle}，言路震慑、士林寒心。`,
      weight: 8,
    })
    return {
      shouldExecuteChoice: true,
      summary: '锦衣卫于午门廷杖封驳言官！言路震慑、圣旨强行（东林势力 -6、威望 +3、寒心 +12）',
    }
  }

  // mode === 'revise'
  const reviseKey = `remonstrance_revised_${pending.memorialId}`
  if (state.flags[reviseKey]) {
    state.emperor.prestige = clamp(state.emperor.prestige - 1, 0, 100)
    return {
      shouldExecuteChoice: false,
      summary: '同折屡次发还改票，言官只觉圣意摇摆，不再另加嘉誉（威望 -1）',
    }
  }
  state.flags[reviseKey] = true
  state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction + 5, 0, 100)
  state.emperor.prestige = clamp(state.emperor.prestige - 2, 0, 100)
  state.chillingEffect = clamp(state.chillingEffect - 3, 0, 100)
  return {
    shouldExecuteChoice: false,
    summary: '陛下准六科所请发还内阁改票，留待另择他策（东林满意 +5、寒心 -3、威望 -2）',
  }
}

/**
 * Applies lightweight political feedback when the Emperor follows or overrides the Grand Secretary's draft
 * or triggers Six-Office Scrutiny remonstrance ("六科封驳").
 */
export function applyCabinetDraftReaction(
  state: GameState,
  advice: CabinetDraftAdvice,
  chosen: MemorialChoice,
  options?: { skipRemonstrancePenalty?: boolean },
): string | null {
  if (chosen.id === withdrawObsoletePetition.id) return null
  const gs = advice.secretaryId ? state.ministers[advice.secretaryId] : undefined

  const notes: string[] = []

  if (gs && gs.status === 'active' && advice.recommendedChoiceId) {
    if (chosen.id === advice.recommendedChoiceId) {
      gs.loyalty = clamp(gs.loyalty + 2, 0, 100)
      notes.push(`顺采首辅${gs.name}票拟（忠诚 +2）`)
    } else if (advice.isStrongSecretary && !chosen.requiresAudited) {
      gs.loyalty = clamp(gs.loyalty - 3, 0, 100)
      notes.push(`未采首辅${gs.name}票拟，阁臣暗生龃龉（首辅忠诚 -3）`)
    }
  }

  if (
    !options?.skipRemonstrancePenalty &&
    advice.remonstranceChoiceIds.includes(chosen.id) &&
    !chosen.requiresAudited
  ) {
    state.emperor.prestige = clamp(state.emperor.prestige - 2, 0, 100)
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 3, 0, 100)
    notes.push('遭六科言官封驳上疏抗议（威望 -2、东林满意 -3）')
  }

  return notes.length > 0 ? notes.join('；') : null
}

function scoreActionsForSecretary(
  secretary: Minister,
  actions: WhitelistedAction[],
  state: GameState,
  text = '',
): number {
  let score = 0
  const isTrueDonglin = secretary.faction === 'donglin' && secretary.id !== 'wen_tiren'

  for (const act of actions) {
    switch (act.type) {
      case 'FACTION_SHIFT': {
        if (secretary.id === 'wen_tiren') {
          if (act.faction === 'donglin') score += act.sign < 0 ? 5 : -6
          else if (act.faction === 'eunuch' && act.sign > 0) score += 3
        } else if (act.faction === secretary.faction) {
          score += act.sign > 0 ? 6 : -7
        } else if (isTrueDonglin && act.faction === 'eunuch') {
          score += act.sign > 0 ? -5 : 4
        } else if (secretary.faction === 'eunuch' && act.faction === 'donglin') {
          score += act.sign > 0 ? -5 : 4
        }
        break
      }

      case 'ADJUST_SANXIANG': {
        if (act.delta > 0) {
          if (isTrueDonglin) score -= 6
          else if (
            secretary.id === 'wen_tiren' ||
            secretary.faction === 'eunuch' ||
            secretary.faction === 'nobles'
          ) {
            score += 4
          }
        } else if (act.delta < 0) {
          if (isTrueDonglin) score += 5
          else if (secretary.faction === 'eunuch') score -= 3
        }
        break
      }

      case 'POLICY_TOGGLE': {
        if (act.policy === 'commercial_tax' && act.value) {
          if (isTrueDonglin) score -= 7
          else if (secretary.faction === 'pragmatists' || secretary.faction === 'eunuch') score += 5
        } else if ((act.policy === 'maritime_trade' || act.policy === 'western_firearms') && act.value) {
          if (secretary.faction === 'pragmatists') score += 6
          if (secretary.id === 'xu_guangqi') score += 4
          if (isTrueDonglin) score -= 2
        } else if (act.policy === 'secret_peace' && act.value) {
          if (isTrueDonglin) score -= 8
          else if (secretary.id === 'yang_sichang' || secretary.id === 'chen_xinjia') score += 5
          else if (secretary.id === 'zhou_yanru') score += 3
          else if (secretary.faction === 'pragmatists') score -= 4
        } else if (act.policy === 'issue_paper_money' && act.value) {
          if (isTrueDonglin) score -= 4
          else if (secretary.faction === 'eunuch') score += 3
        }
        break
      }

      case 'ADVANCE_REFORM': {
        if (act.stance === 'push') {
          if (secretary.faction === 'pragmatists') score += 6
          if (
            secretary.id === 'xu_guangqi' &&
            (act.reform === 'western_firearms' || act.reform === 'maritime_trade')
          ) {
            score += 4
          }
          if (
            secretary.faction === 'nobles' &&
            (act.reform === 'clan_stipend_cut' || act.reform === 'jingying_overhaul')
          ) {
            score -= 7
          }
          if (
            isTrueDonglin &&
            (act.reform === 'commercial_tax' || act.reform === 'maritime_trade')
          ) {
            score -= 6
          }
        } else if (act.stance === 'compromise') {
          if (secretary.id === 'zhou_yanru' || secretary.faction === 'nobles' || isTrueDonglin) {
            score += 4
          }
        } else if (act.stance === 'suspend') {
          if (secretary.faction === 'pragmatists') score -= 6
          if (
            secretary.faction === 'nobles' &&
            (act.reform === 'clan_stipend_cut' || act.reform === 'jingying_overhaul')
          ) {
            score += 6
          }
          if (
            isTrueDonglin &&
            (act.reform === 'commercial_tax' || act.reform === 'maritime_trade')
          ) {
            score += 5
          }
        }
        break
      }

      case 'DISCIPLINE_MINISTER': {
        const targetId = resolveActionMinisterId(act, state)
        const harsh = isHarshDisciplineMeasure(act.measure)
        const favorable = act.measure === 'praise' || act.measure === 'pardon'
        if (targetId === secretary.id) {
          score += favorable ? 8 : harsh ? -10 : 0
        } else if (isRivalRelation(secretary, targetId, state)) {
          score += harsh ? 6 : favorable ? -6 : 0
        } else if (isAllyRelation(secretary, targetId, state)) {
          score += harsh ? -7 : favorable ? 6 : 0
        }

        if (act.measure === 'execute' || act.measure === 'confiscate') {
          if (secretary.faction === 'eunuch' || secretary.id === 'wen_tiren') score += 4
          else if (isTrueDonglin || secretary.integrity >= 70) score -= 5
        } else if (favorable && isTrueDonglin) {
          score += 3
        }
        break
      }

      case 'APPOINT_MINISTER': {
        const appointed = state.ministers[act.ministerId]
        if (
          isAllyRelation(secretary, act.ministerId, state) ||
          (appointed && appointed.faction === secretary.faction && secretary.id !== 'wen_tiren')
        ) {
          score += 5
        } else if (isRivalRelation(secretary, act.ministerId, state)) {
          score -= 6
        }
        break
      }

      case 'RELIEF_DISASTER': {
        if (isTrueDonglin) score += 3
        else if (secretary.faction === 'pragmatists') score += 4
        break
      }

      case 'FUND_ARMY':
      case 'MILITARY_OPERATION': {
        if (secretary.faction === 'pragmatists') score += 4
        break
      }

      case 'TRANSFER_NEITANG_TO_TAICANG': {
        if (isTrueDonglin) score += 4
        else if (secretary.faction === 'pragmatists') score += 3
        else if (secretary.faction === 'eunuch') score -= 5
        break
      }

      case 'LAUNCH_SECRET_AUDIT': {
        if (secretary.faction === 'eunuch' || secretary.id === 'wen_tiren') score += 4
        else if (isTrueDonglin) score -= 5
        break
      }

      case 'ADJUST_GLOBAL': {
        if (act.stat === 'chillingEffect' && act.sign > 0) {
          if (isTrueDonglin) score -= 3
          else if (secretary.faction === 'eunuch') score += 2
        } else if (act.stat === 'peopleMorale' && act.sign > 0) {
          if (isTrueDonglin) score += 3
          else if (secretary.faction === 'pragmatists') score += 2
        } else if (act.stat === 'westernTech' && act.sign > 0) {
          if (secretary.faction === 'pragmatists') score += 4
          if (secretary.id === 'xu_guangqi') score += 4
        }
        break
      }

      default:
        break
    }
  }

  if (text) {
    if (secretary.id === 'wen_tiren') {
      if (/(严办|申饬|不问|推诿|加派|严惩|切责)/.test(text)) score += 3
      if (/(东林|清议|宽宥)/.test(text)) score -= 3
    } else if (isTrueDonglin) {
      if (/(赈灾|安抚|减税|清议|休养|止战|仁政|停征)/.test(text)) score += 3
      if (/(商税|加派|议和|东厂|锦衣卫|抄家|廷杖)/.test(text)) score -= 4
    } else if (secretary.faction === 'eunuch') {
      if (/(东厂|锦衣卫|抄没|严惩|拿问|内帑)/.test(text)) score += 3
      if (/(裁撤太监|抑阉|东林|清议)/.test(text)) score -= 4
    } else if (secretary.faction === 'nobles') {
      if (/(宗禄|勋贵|抄家|清丈|京营)/.test(text)) score -= 5
      if (/(赏赐|缓行|暂缓|体恤)/.test(text)) score += 3
    } else {
      if (/(火器|西学|开海|变法|练兵|补饷|赈灾|清丈|固守|进剿|实政)/.test(text)) score += 3
      if (/(敷衍|置之不理|暂缓|停办)/.test(text)) score -= 3
    }

    if (secretary.id === 'xu_guangqi' && /(西学|火器|开海|农政|红夷)/.test(text)) score += 5
    if (secretary.id === 'zhou_yanru' && /(折中|暂缓|安抚|兼顾|从权)/.test(text)) score += 3
  }

  return score
}

/**
 * Evaluates Grand Secretary & Six-Office Scrutiny reaction when the Emperor writes a free-form vermilion rescript.
 */
export function applyCustomRescriptCabinetReaction(
  state: GameState,
  advice: CabinetDraftAdvice,
  rescriptText: string,
  actions: WhitelistedAction[],
  choiceId?: string,
): string | null {
  const gs = advice.secretaryId ? state.ministers[advice.secretaryId] : undefined
  const notes: string[] = []

  if (gs && gs.status === 'active') {
    const followed = choiceId && choiceId === advice.recommendedChoiceId
    const declined = choiceId && advice.recommendedChoiceId && !followed
    const alignment = followed ? 3 : scoreActionsForSecretary(gs, actions, state, rescriptText)
    if (declined) notes.push('原折未采纳首辅' + gs.name + '的票拟，奉御笔另办')
    if (!declined && alignment >= 3) {
      gs.loyalty = clamp(gs.loyalty + 2, 0, 100)
      notes.push(`${followed ? '御笔采纳首辅票拟' : '首辅赞同御笔所定处置'}，${gs.name}欣然领旨（首辅忠诚 +2）`)
    } else if (alignment <= -3 && advice.isStrongSecretary) {
      gs.loyalty = clamp(gs.loyalty - 2, 0, 100)
      notes.push(`御笔径行独断，首辅颇感失权（${gs.name}忠诚 -2）`)
    }
  }

  const trigger = detectRemonstranceTrigger(actions)
  if (trigger && state.factions.donglin.influence >= 62) {
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 2, 0, 100)
    notes.push(
      `清议警讯：${trigger.censorTitle}微词此番御笔触及「${trigger.shortReason}」，外廷颇有非议（东林满意 -2）`,
    )
  }

  return notes.length > 0 ? notes.join('；') : null
}

/**
 * Evaluates Grand Secretary alignment feedback when a memorial is concluded via Court Audience ("平台廷议圣裁").
 */
export function applyAudienceCabinetReaction(
  state: GameState,
  advice: CabinetDraftAdvice,
  actions: WhitelistedAction[],
): string | null {
  const gs = advice.secretaryId ? state.ministers[advice.secretaryId] : undefined
  if (!gs || gs.status !== 'active') return null

  const alignment = scoreActionsForSecretary(gs, actions, state)
  if (alignment >= 3) {
    gs.loyalty = clamp(gs.loyalty + 2, 0, 100)
    return `廷议圣裁正合首辅之意，${gs.name}稽首称善（首辅忠诚 +2）`
  }
  if (alignment <= -3 && advice.isStrongSecretary) {
    gs.loyalty = clamp(gs.loyalty - 2, 0, 100)
    return `廷议圣裁径行独断，首辅颇感失权（${gs.name}忠诚 -2）`
  }
  return null
}

