import { clamp } from './dateUtils'
import type { GameState, Memorial, MemorialChoice, Minister } from './types'

export interface CabinetDraftAdvice {
  secretaryName: string
  secretaryId: string | null
  recommendedChoiceId: string | null
  draftNote: string
  /** Choice IDs that risk 六科封驳 (Office of Scrutiny impeachment/remonstrance) */
  remonstranceChoiceIds: string[]
  isStrongSecretary: boolean
}

function scoreChoiceForSecretary(secretary: Minister, choice: MemorialChoice): number {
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

function risksSixOfficeRemonstrance(state: GameState, choice: MemorialChoice): boolean {
  const donglinStrong = state.factions.donglin.influence >= 58
  if (!donglinStrong) return false

  for (const act of choice.actions) {
    if (act.type === 'ADJUST_SANXIANG' && act.delta > 0) return true
    if (act.type === 'POLICY_TOGGLE' && (act.policy === 'secret_peace' || act.policy === 'commercial_tax') && act.value) {
      return true
    }
    if (act.type === 'DISCIPLINE_MINISTER' && (act.measure === 'execute' || act.measure === 'confiscate')) {
      return true
    }
    if (act.type === 'FACTION_SHIFT' && act.faction === 'donglin' && act.sign < 0 && (act.tier === 'medium' || act.tier === 'large')) {
      return true
    }
  }
  return false
}

function buildDraftNote(secretary: Minister, recChoice: MemorialChoice | null): string {
  const label = recChoice ? `「${recChoice.stampText.slice(0, 14)}」` : '请旨圣裁'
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

/**
 * Evaluates the sitting Grand Secretary's Cabinet Draft ("内阁票拟") recommendation
 * and Six-Office Scrutiny ("六科封驳") risk for a memorial.
 */
export function evaluateCabinetDraft(state: GameState, memorial: Memorial): CabinetDraftAdvice {
  const gsId = state.offices.grand_secretary
  const secretary = gsId ? state.ministers[gsId] : undefined

  const visibleChoices = memorial.choices.filter((c) => {
    if (c.requiresAudited && !memorial.audited) return false
    if (c.requiresHighSuspicion && state.emperor.suspicion < 62) return false
    return true
  })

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
    const s = scoreChoiceForSecretary(secretary, c)
    if (s > bestScore) {
      bestScore = s
      bestChoice = c
    }
  }

  const factionInf = state.factions[secretary.faction]?.influence ?? 45
  const isStrongSecretary = factionInf >= 56 || secretary.ability >= 82

  return {
    secretaryName: secretary.name,
    secretaryId: secretary.id,
    recommendedChoiceId: bestChoice?.id ?? null,
    draftNote: buildDraftNote(secretary, bestChoice),
    remonstranceChoiceIds,
    isStrongSecretary,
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
): string | null {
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

  if (advice.remonstranceChoiceIds.includes(chosen.id) && !chosen.requiresAudited) {
    state.emperor.prestige = clamp(state.emperor.prestige - 2, 0, 100)
    state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 3, 0, 100)
    notes.push('遭六科言官封驳上疏抗议（威望 -2、东林满意 -3）')
  }

  return notes.length > 0 ? notes.join('；') : null
}
