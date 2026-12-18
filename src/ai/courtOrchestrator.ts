import { fundingPreview } from '../engine/fundingPreview'
import { storyFundingAnswer } from './storyFundingAnswer'
import { arrearsTotal } from '../engine/payroll'
import { clamp, OFFICE_LABELS } from '../engine/dateUtils'
import type {
  ActiveAudience,
  AIConfig,
  AudienceBreakthroughDecree,
  AudienceMessage,
  FactionId,
  GameState,
  InterjectionTone,
  MemoryRecord,
  Minister,
  MinisterDebateStance,
  ReformState,
  WhitelistedAction,
} from '../engine/types'
import {
  affirmativeClauses,
  ambiguousDiscipline,
  conflictingOrders,
  decreeKey,
  detectReformCommands,
  disciplinaryMeasure,
  militaryAndRelief,
  requestsAudit,
  requestsDeferral,
} from './decreeIntent'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import { judgeCustomRescript, judgeTicket, rescriptActions, unrequestedAction } from './rescriptJudge'
import { writtenPlan } from './writtenOrders'
import { reviewRescript, type RescriptReview } from './rescriptReview'
import {
  analyzeParticipantRelationships,
  formatMemoriesForPrompt,
  formatRelationshipsForPrompt,
  MEMORY_KIND_LABELS,
  selectRelevantMemories,
} from './memory'
import {
  ACTION_CATALOG_PROMPT,
  ARMY_LABELS,
  AudienceDecreeSchema,
  AudienceRoundSchema,
  REFORM_LABELS,
  REGION_LABELS,
  sanitizePlayerDecreeActions,
  SHARED_MAGIC_CHEAT_PATTERN,
  summarizeStateForPrompt,
} from './schemas'

const FACTION_LABELS: Record<FactionId, string> = {
  donglin: '东林清流',
  eunuch: '司礼厂卫',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

export const INTERJECTION_TONE_META: Record<
  InterjectionTone,
  {
    label: string
    shortLabel: string
    hint: string
    tensionDelta: number
    pressureDelta: number
    promptDirective: string
  }
> = {
  normal: {
    label: '沉声垂询',
    shortLabel: '垂询',
    hint: '端坐垂询，令诸臣依序奏对',
    tensionDelta: 4,
    pressureDelta: 6,
    promptDirective: '陛下沉声垂询，诸臣应试探圣意、各陈利弊并暗中维护派系利益。',
  },
  slam_table: {
    label: '拍案震怒',
    shortLabel: '拍案',
    hint: '骤然拍案施压！殿堂张力大涨，胆怯之臣易当场失态让步',
    tensionDelta: 18,
    pressureDelta: 22,
    promptDirective:
      '陛下勃然大怒、重拍龙案！殿中气氛骤冷，胆怯贪腐之臣须汗流浃背叩头推责或松口服软，唯极刚直者仍敢顶撞抗辩。',
  },
  provoke: {
    label: '挑拨互咬',
    shortLabel: '挑拨',
    hint: '借力打力，故意点破矛盾激怒政敌互相揭老底',
    tensionDelta: 14,
    pressureDelta: 14,
    promptDirective:
      '陛下故意挑拨殿中派系与政敌矛盾！在场政敌必须立刻互相攻讦、互相揭短甩锅、甚至爆出对方私心把柄！',
  },
  soothe: {
    label: '温言套话',
    shortLabel: '温言',
    hint: '暂收天威温言抚慰，降低殿堂戾气以套取实情',
    tensionDelta: -10,
    pressureDelta: -8,
    promptDirective:
      '陛下放缓语气、温言安抚诸臣。紧张气氛稍缓，忠直实干之臣会吐露几分真心实情，奸猾者则借机圆滑邀宠。',
  },
  whisper_probe: {
    label: '冷笑试探',
    shortLabel: '冷笑',
    hint: '绵里藏针步步紧逼，直戳破绽与旧账令奸臣心慌露怯',
    tensionDelta: 12,
    pressureDelta: 18,
    promptDirective:
      '陛下嘴角冷笑、绵里藏针地步步紧逼试探！涉事或心虚之臣须如坐针毡、语无伦次或急于找同党圆场。',
  },
  observe: {
    label: '纵臣互辩',
    shortLabel: '旁听',
    hint: '天子默然冷眼旁观，任诸臣自相争锋，随时可拍案打断',
    tensionDelta: 8,
    pressureDelta: 6,
    promptDirective:
      '陛下端坐御案一言不发、冷眼旁观！请安排 2-3 位在场重臣彼此直接对话争辩（不要只对着皇帝背书，要直接反驳彼此的上一句发言，展开真刀真枪的朝堂激辩）！',
  },
}

export interface AudienceRoundOptions {
  tone?: InterjectionTone
  targetMinisterId?: string | null
  interruptedMinisterName?: string | null
  autonomousClash?: boolean
}

export interface AudienceRoundResult {
  newMessages: AudienceMessage[]
  usedAI: boolean
  errorNote?: string
  stanceUpdates: Record<string, MinisterDebateStance>
  tensionDelta: number
  debateNote?: string
}

export function buildInitialMinisterStances(
  state: GameState,
  participantIds: string[],
): Record<string, MinisterDebateStance> {
  const stances: Record<string, MinisterDebateStance> = {}
  const baseFear = Math.round(state.chillingEffect * 0.3 + state.emperor.suspicion * 0.25)

  for (const id of participantIds) {
    const m = state.ministers[id]
    if (!m) continue
    const hasRivalPresent = participantIds.some(
      (other) => other !== id && (m.rivals?.includes(other) || state.ministers[other]?.rivals?.includes(id)),
    )
    const initialPressure = clamp(
      baseFear + (hasRivalPresent ? 12 : 0) + Math.round((100 - m.loyalty) * 0.22) - Math.round(m.integrity * 0.14),
      14,
      68,
    )

    let label = '观望圣意'
    let side: MinisterDebateStance['side'] = 'neutral'
    if (m.faction === 'pragmatists' && m.loyalty >= 65) {
      label = '实务建言'
      side = 'support'
    } else if (m.faction === 'donglin' && m.integrity >= 75) {
      label = '清议直谏'
      side = state.factions.donglin.satisfaction < 42 ? 'oppose' : 'neutral'
    } else if (m.faction === 'eunuch') {
      label = '揣摩圣心'
      side = 'evade'
    } else if (m.integrity < 45) {
      label = '明哲推诿'
      side = 'evade'
    } else if (m.faction === 'nobles') {
      label = '护持宗勋'
      side = 'oppose'
    }

    stances[id] = { label, pressure: initialPressure, side }
  }
  return stances
}

function evolveMinisterStance(
  minister: Minister,
  prev: MinisterDebateStance | undefined,
  pressureDelta: number,
  explicitLabel?: string,
  explicitSide?: MinisterDebateStance['side'],
): MinisterDebateStance {
  const nextPressure = clamp((prev?.pressure ?? 30) + pressureDelta, 5, 100)
  const bold = minister.integrity >= 78 || minister.loyalty >= 82

  let label = explicitLabel?.trim() || prev?.label || '观望圣意'
  let side: MinisterDebateStance['side'] = explicitSide ?? prev?.side ?? 'neutral'

  if (!explicitLabel) {
    if (nextPressure >= 78) {
      if (bold) {
        label = '犯颜死谏'
        side = 'oppose'
      } else {
        label = '额汗松口'
        side = 'support'
      }
    } else if (nextPressure >= 58) {
      label = bold ? '慷慨抗辩' : '急于甩锅'
      side = bold ? 'neutral' : 'evade'
    } else if (nextPressure <= 24) {
      label = minister.loyalty >= 70 ? '竭诚献策' : '从容试探'
      side = minister.loyalty >= 70 ? 'support' : 'neutral'
    }
  }

  return { label, pressure: nextPressure, side }
}

export type AudienceDecreeValidity = 'valid' | 'overreach_fiscal' | 'absurd_magic'

const AUDIENCE_FISCAL_SPEND_PATTERN =
  /(大额拨银|大举拨银|大肆拨银|拨银|拨款|拨饷|发饷|补饷|加饷|发银|赏银|赐银|重赏|厚赏|大赏|犒赏|赏赐|大举赈|赈济|赈灾|大兴土木|拨付|拨给|数十万两|百万两|五十万两|十万两)/

const AUDIENCE_FISCAL_COLLECT_OR_CUT_PATTERN =
  /(停拨|不拨|停发|不发|核减|削减|减半|追缴|追赃|抄家|籍没|捐银|捐饷|募捐|征税)/

const BREAKTHROUGH_PRIORITY: Record<AudienceBreakthroughDecree['kind'], number> = {
  confess_seize: 0,
  yield_reform: 1,
  forced_donation: 2,
  sworn_loyalty: 3,
}

function collectAudienceFocusIds(state: GameState, audience: ActiveAudience): string[] {
  const focus = new Set<string>(audience.participantIds)
  for (const id of audience.participantIds) {
    const m = state.ministers[id]
    if (m) focus.add(m.faction)
  }
  if (audience.sourceMemorialId) {
    const src = state.memorials.find((m) => m.id === audience.sourceMemorialId)
    if (src) {
      focus.add(src.senderId)
      focus.add(src.senderFaction)
      if (src.groundTruth.involvedMinisterId) {
        focus.add(src.groundTruth.involvedMinisterId)
      }
    }
  }
  return Array.from(focus)
}

function getActiveTroubledReforms(state: GameState): ReformState[] {
  if (!state.reforms) return []
  return (Object.values(state.reforms) as ReformState[])
    .filter((r) => r.status === 'pushing' || r.status === 'stalled')
    .sort((a, b) => b.resistance - a.resistance)
}

/** A flag alone may originate in several unrelated cases. Only present a known charge. */
export function audienceEvidence(state: GameState, audience: ActiveAudience, id: string) {
  const m = state.ministers[id]
  if (!m || !audience.participantIds.includes(id) || m.confiscated || state.flags[`confiscated_${id}`]) return
  const source = state.memorials.find(mem => mem.id === audience.sourceMemorialId)
  if (source?.audited && !source.resolved && source.turn === state.turn &&
      source.id.startsWith('hist_wei_probe_') && id === 'wei_zhongxian' && source.senderId === id) {
    return { key: source.id, exhibit: '王承恩密报', charge: '指使崔呈秀暗调京营心腹候命' }
  }
  if (state.flags[`saboteur_exposed_${id}`] && (m.sabotageCount ?? 0) >= 3 && m.integrity < 55) {
    return { key: `sabotage_${id}_${state.turn}`, exhibit: '东厂历季稽查簿', charge: '连季敷衍圣旨、从中贪墨' }
  }
}

function heardConfession(state: GameState, audience: ActiveAudience, id: string) {
  const evidence = audienceEvidence(state, audience, id)
  if (evidence && audience.messages.some(msg => msg.role === 'minister' && msg.speakerId === id &&
      !msg.interrupted && msg.confessionFor === evidence.key)) return evidence
}

export function computeAudienceBreakthroughs(
  state: GameState,
  audience: ActiveAudience,
): AudienceBreakthroughDecree[] {
  const stances = audience.ministerStances
  if (!stances) return []

  const troubledReforms = getActiveTroubledReforms(state)
  const seenMinisterIds = new Set<string>()
  const candidates: Array<{
    decree: AudienceBreakthroughDecree
    pressure: number
    dedupeKey: string
  }> = []

  for (const id of audience.participantIds) {
    if (seenMinisterIds.has(id)) continue
    seenMinisterIds.add(id)

    const stance = stances[id]
    if (!stance || stance.pressure < 75) continue

    const m = state.ministers[id]
    if (!m || (m.status !== 'active' && m.status !== 'idle')) continue

    const perMinister: Array<{
      decree: AudienceBreakthroughDecree
      pressure: number
      dedupeKey: string
    }> = []

    const evidence = heardConfession(state, audience, id)
    if (evidence) {
      perMinister.push({
        pressure: stance.pressure,
        dedupeKey: `confess_seize:${m.id}`,
        decree: {
          id: `brk_confess_seize_${m.id}`,
          resolvesPetition: evidence.key === audience.sourceMemorialId,
          ministerId: m.id,
          ministerName: m.name,
          kind: 'confess_seize',
          label: `御前逼供画押 · 铁证抄没${m.name}`,
          description: `${m.name}已当庭招认${evidence.charge}，与${evidence.exhibit}相合。画押后抄没下狱，追赃归内帑（寒心 +4、威望 +3）。`,
          actions: [
            { type: 'SET_FLAG', flag: `saboteur_exposed_${m.id}`, value: true },
            { type: 'DISCIPLINE_MINISTER', ministerId: m.id, measure: 'confiscate' },
          ],
          outcomeText: `御前出示${evidence.exhibit}，${m.name}供认${evidence.charge}，画押后抄家下狱。`,
        },
      })
    }

    const opposedReform = troubledReforms.find((r) => r.opposingFaction === m.faction)
    if (opposedReform) {
      perMinister.push({
        pressure: stance.pressure,
        dedupeKey: `yield_reform:${opposedReform.id}`,
        decree: {
          id: `brk_yield_reform_${m.id}_${opposedReform.id}`,
          ministerId: m.id,
          ministerName: m.name,
          kind: 'yield_reform',
          label: `迫${m.name}撤回异议 · 顺推「${opposedReform.shortName}」`,
          description: `${m.name}（${FACTION_LABELS[m.faction]}）在殿前气势尽挫（承压 ${stance.pressure}%），迫其撤回异议护航新政，顺推「${opposedReform.shortName}」并化减阻力。`,
          actions: [
            { type: 'ADVANCE_REFORM', reform: opposedReform.id, stance: 'push', tier: 'small' },
            {
              type: 'ADVANCE_REFORM',
              reform: opposedReform.id,
              stance: 'compromise',
              tier: 'tiny',
            },
          ],
          outcomeText: `见圣意已决、威压难挡，${m.name}只得叩首改口，当庭撤回对「${opposedReform.shortName}」之异议！${FACTION_LABELS[m.faction]}一时噤声，新政进度顺势前推、阻力大松。`,
        },
      })
    }

    if (m.faction === 'nobles' || m.integrity < 65) {
      perMinister.push({
        pressure: stance.pressure,
        dedupeKey: `forced_donation:${m.id}`,
        decree: {
          id: `brk_forced_donation_${m.id}`,
          ministerId: m.id,
          ministerName: m.name,
          kind: 'forced_donation',
          label: `趁势勒令${m.name}捐银助饷`,
          description: `趁${m.name}心虚露怯（承压 ${stance.pressure}%），免其下狱而迫令认捐银两入太仓（太仓收银小额、威望 +3、${FACTION_LABELS[m.faction]}满意微降）。`,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            {
              type: 'FACTION_SHIFT',
              faction: m.faction,
              stat: 'satisfaction',
              sign: -1,
              tier: 'tiny',
            },
          ],
          outcomeText: `${m.name}被御前天威震得面色发白，深恐祸及身家，只得咬牙伏地认捐家财助饷！户部随即领旨点收银两归入太仓，诸臣见圣上恩威并用莫敢敷衍。`,
        },
      })
    }

    if (m.integrity >= 78 && m.loyalty >= 68) {
      perMinister.push({
        pressure: stance.pressure,
        dedupeKey: `sworn_loyalty:${m.id}`,
        decree: {
          id: `brk_sworn_loyalty_${m.id}`,
          ministerId: m.id,
          ministerName: m.name,
          kind: 'sworn_loyalty',
          label: `直臣见诚 · 赐御墨抚慰${m.name}`,
          description: `${m.name}虽受御前重压（${stance.pressure}%）仍不改清正赤诚，趁势赐御墨嘉奖抚慰（忠心 +14、朝野寒心 -5、威望 +3）。`,
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: m.id, measure: 'praise' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
          ],
          outcomeText: `${m.name}顶着雷霆重压仍沥胆直言、毫无私心，陛下霁颜动容，亲赐御墨嘉奖抚慰！${m.name}叩首泣谢誓死效忠，满殿文武寒意稍解。`,
        },
      })
    }

    // Cap per minister to the 2 most representative breakthroughs to avoid clutter
    perMinister.sort(
      (a, b) => BREAKTHROUGH_PRIORITY[a.decree.kind] - BREAKTHROUGH_PRIORITY[b.decree.kind],
    )
    candidates.push(...perMinister.filter(item => state.audienceRewardTurns?.[item.decree.id] !== state.turn).slice(0, 2))
  }

  candidates.sort((a, b) => {
    const prioDiff = BREAKTHROUGH_PRIORITY[a.decree.kind] - BREAKTHROUGH_PRIORITY[b.decree.kind]
    if (prioDiff !== 0) return prioDiff
    return b.pressure - a.pressure
  })

  const deduped: AudienceBreakthroughDecree[] = []
  const seenKeys = new Set<string>()
  for (const item of candidates) {
    if (seenKeys.has(item.dedupeKey)) continue
    seenKeys.add(item.dedupeKey)
    deduped.push(item.decree)
    if (deduped.length >= 3) break
  }

  return deduped
}

function formatParticipants(state: GameState, participantIds: string[]): string {
  const presentSet = new Set(participantIds)
  return participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
    .map((m) => {
      const title = m.office ? OFFICE_LABELS[m.office] : '入值重臣'
      const fearLevel = Math.round(
        state.emperor.suspicion * 0.5 + state.chillingEffect * 0.5 - m.loyalty * 0.3,
      )
      const fearDesc =
        fearLevel > 40
          ? '极高（战战兢兢，惯于明哲保身/甩锅，唯刚烈者仍敢死谏）'
          : fearLevel > 24
            ? '偏高（谨言慎行，暗自试探圣意）'
            : '尚稳'

      const presentRivals = (m.rivals ?? [])
        .filter((rid) => presentSet.has(rid))
        .map((rid) => state.ministers[rid]?.name)
        .filter(Boolean)
      const presentAllies = (m.allies ?? [])
        .filter((aid) => presentSet.has(aid))
        .map((aid) => state.ministers[aid]?.name)
        .filter(Boolean)
      const fallenAllies = (m.allies ?? [])
        .map((aid) => state.ministers[aid])
        .filter((am): am is Minister => Boolean(am && (am.status === 'executed' || am.status === 'imprisoned')))
        .map((am) => `${am.name}(${am.status === 'executed' ? '已斩' : '下狱'})`)

      const relParts: string[] = []
      if (presentRivals.length > 0) relParts.push(`在场政敌：${presentRivals.join('、')}`)
      if (presentAllies.length > 0) relParts.push(`在场同党：${presentAllies.join('、')}`)
      if (fallenAllies.length > 0) relParts.push(`蒙难故友：${fallenAllies.join('、')}`)
      if ((m.sabotageCount ?? 0) > 0) relParts.push(`曾暗中掣肘/阳奉阴违 ${m.sabotageCount} 次`)

      const lines = [
        `- ${m.name}（id:${m.id}，${title}，派系:${FACTION_LABELS[m.faction]}/${m.faction}，能力:${m.ability}，廉洁:${m.integrity}，忠诚:${m.loyalty}，畏罪戒心:${fearDesc}）`,
        `  性格：${m.personality}`,
        `  隐藏私心/议程（仅供判断立场，严禁复述为台词）：${m.agenda}`,
      ]
      if (m.historicalQuote) {
        lines.push(`  惯用口吻参考：「${m.historicalQuote}」`)
      }
      if (relParts.length > 0) {
        lines.push(`  殿上人脉与心结：${relParts.join('；')}`)
      }
      return lines.join('\n')
    })
    .join('\n')
}

function clipText(text: string, maxLen: number): string {
  const clean = text.trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen).replace(/[，。、；：！？]+$/, '')}…`
}

function buildGrudgeHook(
  minister: Minister,
  state: GameState,
  topGrudge: MemoryRecord | undefined,
  fallenAlly: Minister | undefined,
  scared: boolean,
): string | null {
  const bold = minister.integrity >= 78 || minister.loyalty >= 82

  if (fallenAlly) {
    const fate = fallenAlly.status === 'executed' ? '喋血菜市口' : '身陷诏狱'
    if (bold) {
      return `陛下既问至此，臣斗胆翻一句旧账：昔日${fallenAlly.name}何等忠勤，尚且落得${fate}！如今朝堂之上，谁还敢贸然替社稷担责？`
    }
    return `（眼角微抽，压低声音）臣不敢妄议……只是想起昔年${fallenAlly.name}${fate}之惨状，臣等至今心有余悸，凡事总得多留几分余地。`
  }

  if (topGrudge) {
    const snippet = clipText(topGrudge.summary, 28)
    const kindLabel = MEMORY_KIND_LABELS[topGrudge.kind]
    if (topGrudge.kind === 'execution' || topGrudge.kind === 'scapegoat') {
      if (bold) {
        return `陛下莫怪诸臣吞吞吐吐！${topGrudge.dateLabel}「${snippet}」一案墨迹未干，满朝文武皆有兔死狐悲之寒，若不先安臣心，政令安能畅行？`
      }
      return `（额头渗汗，话中有话）${topGrudge.dateLabel}那桩${kindLabel}旧事（「${snippet}」），百官谁人不知、谁人不惧？臣微末之躯，万死不敢擅专！`
    }
    if (topGrudge.kind === 'reform_clash') {
      return bold
        ? `自${topGrudge.dateLabel}「${snippet}」以来，朝野怨气早积，陛下若不权衡缓急，恐激出更大变故！`
        : `（借题叹息）前番${topGrudge.dateLabel}「${snippet}」已令四方震动，如今岂可再添新怨？`
    }
    if (topGrudge.kind === 'broken_promise' || topGrudge.kind === 'secret_peace') {
      return bold
        ? `臣直言犯颜：${topGrudge.dateLabel}「${snippet}」犹在人耳，君无戏言，今若再出尔反尔，天下士心散矣！`
        : `（偷瞥龙颜，欲言又止）${topGrudge.dateLabel}「${snippet}」之后，外廷议论纷纷，臣实在不知圣意究竟何向。`
    }
    if (scared) {
      return `（伏地连叩）臣犹记${topGrudge.dateLabel}「${snippet}」之旧事，今日唯听圣裁，绝不敢多生枝节！`
    }
  }

  if (state.executedMinisterNames.length > 0 && (scared || bold)) {
    const victim = state.executedMinisterNames[state.executedMinisterNames.length - 1]
    return bold
      ? `自${victim}伏法以来，九卿皆以明哲保身为能事！陛下今日纵然急切，试问满殿还有几人敢替陛下啃这硬骨头？`
      : `（偷瞄殿外锦衣卫，喉结滚动）前车之鉴不远，${victim}的下场历历在目……此事还是请阁部公议，臣万不敢独断！`
  }

  return null
}

function buildOfflineAudienceRound(
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
): AudienceMessage[] {
  const focusIds = collectAudienceFocusIds(state, audience)
  const relationships = analyzeParticipantRelationships(state, audience.participantIds)
  const { participants, rivalPairs, allyPairs, fallenAllyBonds } = relationships

  if (participants.length === 0) {
    return [
      {
        id: `fb_aud_${Date.now()}_0`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: '乾清宫内一时鸦雀无声，值班内侍低头屏息，静候陛下圣裁。',
      },
    ]
  }

  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const grudgeMemories = relevantMemories.filter(
    (m) =>
      m.kind === 'execution' ||
      m.kind === 'scapegoat' ||
      m.kind === 'broken_promise' ||
      m.kind === 'reform_clash' ||
      m.kind === 'secret_peace' ||
      m.kind === 'factional_purge',
  )
  const topGrudge = grudgeMemories[audience.round % Math.max(1, grudgeMemories.length)] ?? relevantMemories[0]
  const troubledReforms = getActiveTroubledReforms(state)
  const topReform = troubledReforms[0]
  const scared = state.chillingEffect >= 55 || state.emperor.suspicion >= 65
  const lowEfficiency = (state.executionEfficiency ?? 1) < 0.72
  const speechTag = emperorSpeech.slice(0, 14)

  const fallenByMinisterId = new Map<string, Minister>()
  for (const bond of fallenAllyBonds) {
    if (!fallenByMinisterId.has(bond.minister.id)) {
      fallenByMinisterId.set(bond.minister.id, bond.fallen)
    }
  }

  const messages: AudienceMessage[] = []
  const usedIds = new Set<string>()
  const baseTs = Date.now()
  let grudgeUsed = false

  const makeMinisterMsg = (m: Minister, idx: number, mood: string, content: string): AudienceMessage => ({
    id: `fb_aud_${baseTs}_${idx}`,
    role: 'minister',
    speakerId: m.id,
    speakerName: m.name,
    speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
    faction: m.faction,
    mood,
    content,
  })

  if (rivalPairs.length > 0) {
    const pair = rivalPairs[audience.round % rivalPairs.length]
    const first = audience.round % 2 === 0 ? pair.a : pair.b
    const second = audience.round % 2 === 0 ? pair.b : pair.a
    usedIds.add(first.id)
    usedIds.add(second.id)

    // Speaker 1: pushes agenda / brings up grudge + stabs rival
    const firstGrudge = buildGrudgeHook(
      first,
      state,
      topGrudge,
      fallenByMinisterId.get(first.id),
      scared,
    )
    const firstReformNote =
      topReform && topReform.opposingFaction === first.faction
        ? `眼下强推「${topReform.shortName}」（阻力已达${topReform.resistance}），四方骚动，正是${second.name}辈操切误国！`
        : ''
    let firstContent: string
    if (firstGrudge && audience.round % 2 === 0) {
      grudgeUsed = true
      firstContent = `${firstGrudge} 偏生${second.name}还在陛下面前粉饰巧言，臣请陛下先问清他这笔糊涂账！`
    } else if (firstReformNote) {
      firstContent = `回禀陛下，就「${speechTag}」一节，${firstReformNote} 臣以为当务之急乃${publicDuty(first)}，切莫被${second.name}蒙蔽圣听！`
    } else {
      firstContent = `回禀陛下，陛下问及「${speechTag}」，臣不敢隐瞒：当务之急实乃${publicDuty(first)}！至于${second.name}一味推诿空谈，误了国事却想让别人背锅，臣实不服！`
    }
    messages.push(
      makeMinisterMsg(
        first,
        0,
        scared ? '眼角紧绷，借势甩锅政敌' : '抱笏出班，直刺政敌要害',
        firstContent,
      ),
    )

    // Speaker 2: rival bites back sharply, bringing up grudge or exposing hypocrisy
    const secondGrudge = !grudgeUsed
      ? buildGrudgeHook(second, state, topGrudge, fallenByMinisterId.get(second.id), scared)
      : null
    let secondContent: string
    if (secondGrudge) {
      grudgeUsed = true
      secondContent = `（冷笑一声，斜睨${first.name}）${first.name}好一张利口，倒会往同僚身上泼脏水！${secondGrudge}`
    } else if (lowEfficiency) {
      secondContent = `（面色铁青，截口抢白）${first.name}张口闭口指责他人，却不看看如今太仓仅余 ${Math.round(state.fiscal.taicang)} 万两、政令出宫便打折扣！依臣所见，此事还是由${first.name}自家立下军令状去办，免得事败又往臣头上推！`
    } else {
      secondContent = `（拂袖出列，字字藏针）陛下切莫偏听${first.name}一面之词！他口称公心，实则不过为${FACTION_LABELS[first.faction]}谋私罢了！眼下太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，臣以为须行${publicDuty(second)}，方不致步步踏空！`
    }
    messages.push(
      makeMinisterMsg(
        second,
        1,
        '冷笑反唇，与政敌当庭互咬',
        secondContent,
      ),
    )

    // Optional Speaker 3: ally chimes in to back one of them, OR a blunt third minister drops a grudge bomb
    const remaining = participants.filter((p) => !usedIds.has(p.id))
    const allyHelper = remaining.find(
      (p) =>
        p.allies?.includes(first.id) ||
        p.allies?.includes(second.id) ||
        first.allies?.includes(p.id) ||
        second.allies?.includes(p.id),
    )
    const third = allyHelper ?? remaining[0]
    if (third) {
      usedIds.add(third.id)
      const backed =
        third.allies?.includes(first.id) || first.allies?.includes(third.id)
          ? first
          : third.allies?.includes(second.id) || second.allies?.includes(third.id)
            ? second
            : null
      if (backed) {
        messages.push(
          makeMinisterMsg(
            third,
            2,
            '轻咳出班，暗中替同党递台阶',
            `（缓步趋前替${backed.name}圆场）陛下息怒！${backed.name}虽言辞急切，实乃一片苦心，所陈亦非无据。眼下国步维艰，若再内耗互攻，只怕正中关外与流寇下怀，伏乞陛下折中裁夺！`,
          ),
        )
      } else {
        const thirdFallen = fallenByMinisterId.get(third.id)
        const thirdGrudge =
          !grudgeUsed || Boolean(thirdFallen)
            ? buildGrudgeHook(third, state, topGrudge, thirdFallen, scared)
            : null
        messages.push(
          makeMinisterMsg(
            third,
            2,
            thirdGrudge ? '长叹叩首，借旧账警醒圣心' : '冷眼旁观，各打五十大板',
            thirdGrudge ??
              `（沉声奏道）二位大人在御前相争，于国何益？如今政令通达仅 ${Math.round((state.executionEfficiency ?? 1) * 100)}%，臣唯求陛下明断方略，勿令空议误了战机！`,
          ),
        )
      }
    }

    const hintParts: string[] = [`${first.name}与${second.name}素为政敌，当庭互相拆台甩锅`]
    if (topGrudge) {
      hintParts.push(`「${clipText(topGrudge.summary, 20)}」之旧账余波犹在，殿中暗流汹涌`)
    } else if (lowEfficiency) {
      hintParts.push('朝堂阳奉阴违成风，诸臣皆存推责之心')
    }
    messages.push({
      id: `fb_hint_${baseTs}`,
      role: 'narrator',
      speakerName: '殿前见闻',
      content: `${hintParts.join('；')}。`,
    })
  } else if (allyPairs.length > 0) {
    const pair = allyPairs[audience.round % allyPairs.length]
    const first = pair.a
    const second = pair.b
    usedIds.add(first.id)
    usedIds.add(second.id)

    const firstGrudge = buildGrudgeHook(
      first,
      state,
      topGrudge,
      fallenByMinisterId.get(first.id),
      scared,
    )
    if (firstGrudge) grudgeUsed = true
    messages.push(
      makeMinisterMsg(
        first,
        0,
        firstGrudge ? '神色凝重，借旧事隐晦进言' : '从容陈词，试探圣意',
        firstGrudge ??
          `回禀陛下，就「${speechTag}」一事，臣以为当以${publicDuty(first)}为要。太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，不可轻举妄动。`,
      ),
    )

    messages.push(
      makeMinisterMsg(
        second,
        1,
        '连忙出班附议，与同党一唱一和',
        `（趋前拱手，顺势帮腔）臣附议${first.name}之言！${first.name}老成谋国，所忧正是臣等肺腑之虑。${
          topReform
            ? `况且「${topReform.shortName}」新政阻力高达 ${topReform.resistance}，正宜审慎权衡，免寒天下士心！`
            : `伏乞陛下采纳良言，体恤臣下办差之难！`
        }`,
      ),
    )

    const outsider = participants.find((p) => !usedIds.has(p.id))
    if (outsider) {
      const outsiderFallen = fallenByMinisterId.get(outsider.id)
      const outGrudge =
        !grudgeUsed || Boolean(outsiderFallen)
          ? buildGrudgeHook(outsider, state, topGrudge, outsiderFallen, scared)
          : null
      messages.push(
        makeMinisterMsg(
          outsider,
          2,
          outGrudge ? '长叹出班，暗翻昔年旧账' : '微微皱眉，暗防二臣抱团',
          outGrudge ??
            `（冷眼瞥向二人）二位同声相和倒是齐心，只是事急从权，若一味因循拖延，谁来替陛下收拾残局？`,
        ),
      )
    }

    messages.push({
      id: `fb_hint_${baseTs}`,
      role: 'narrator',
      speakerName: '殿前见闻',
      content: `${first.name}与${second.name}同气连枝，殿上一唱一和互相递台阶${
        topGrudge ? `，言辞间亦暗藏对往年旧案的忌惮` : ''
      }。`,
    })
  } else {
    // No explicit rival/ally pair: still surface grudges, reform friction, efficiency & faction tension
    const speakers = participants.slice(0, 2)
    speakers.forEach((m, idx) => {
      const fallen = fallenByMinisterId.get(m.id)
      const grudge =
        (!grudgeUsed && (idx === 0 || scared)) || Boolean(fallen)
          ? buildGrudgeHook(m, state, topGrudge, fallen, scared)
          : null
      if (grudge) grudgeUsed = true

      let content: string
      if (grudge) {
        content = grudge
      } else if (topReform && topReform.opposingFaction === m.faction) {
        content = `（蹙眉伏奏）陛下问及「${speechTag}」，臣不敢欺君：今朝强推「${topReform.shortName}」阻力已至 ${topReform.resistance}，${FACTION_LABELS[m.faction]}怨声载道，若不稍作安抚，恐百事掣肘！`
      } else if (scared || lowEfficiency) {
        content = `（冷汗直流，连忙伏地）陛下圣明！臣万死不敢妄议，此事干系重大，还请发交内阁六部会同核议，只是${publicDuty(m)}，望陛下体恤下情！`
      } else if (idx === 0) {
        content = `回禀陛下，就「${speechTag}」一节，臣以为当务之急乃${publicDuty(m)}，不可听信他派浮言！`
      } else {
        content = `（斜睨同僚一眼，出班奏道）陛下切莫偏听偏信！眼下太仓仅余 ${Math.round(state.fiscal.taicang)} 万两、漕运命脉 ${Math.round(state.grainCanalHealth ?? 70)}/100，若只顾空谈，恐误国事！臣愿再听圣谕。`
      }

      messages.push(
        makeMinisterMsg(
          m,
          idx,
          grudge
            ? '神色凛然，言辞暗翻旧账'
            : scared
              ? '噤若寒蝉，频频叩首'
              : idx === 0
                ? '慨然陈词，暗藏机锋'
                : '皱眉反驳，互推干系',
          content,
        ),
      )
    })

    if (topGrudge || lowEfficiency) {
      messages.push({
        id: `fb_hint_${baseTs}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: topGrudge
          ? `殿中虽未明言，然「${clipText(topGrudge.summary, 20)}」之旧账如芒在背，诸臣各有保留。`
          : `如今政令通达率仅 ${Math.round((state.executionEfficiency ?? 1) * 100)}%，殿中多有观望敷衍之意。`,
      })
    }
  }

  return messages
}

function buildOfflineAudienceDecree(
  state: GameState,
  audience: ActiveAudience,
  finalDecreeText: string,
): {
  validity: AudienceDecreeValidity
  needsRevision?: string
  outcomeSummary: string
  actions: WhitelistedAction[]
  chronicleNote: string
  usedAI: boolean
} {
  const original = finalDecreeText.trim()

  if (SHARED_MAGIC_CHEAT_PATTERN.test(original)) {
    return {
      validity: 'absurd_magic',
      outcomeSummary:
        '乾清宫一时死寂，诸臣面面相觑，半晌方战战兢兢齐声叩首：“陛下此谕惊世骇俗，非臣等凡胎所能奉行！太仓如洗，神兵天银无处可寻，伏乞陛下保重龙体、另颁可行方略！”',
      actions: [
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
      ],
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝出奇诡之谕，群臣惊愕莫能行。`,
      usedAI: false,
    }
  }

  const revise = (needsRevision: string) => ({
    validity: 'valid' as const, needsRevision, outcomeSummary: '', actions: [], chronicleNote: '', usedAI: false,
  })
  const presets = audience.fallbackDecrees.filter((d) => decreeKey(original) === decreeKey(d.label))
  if (presets.length > 1) return revise('同名圣裁有数道，请直接点选其一。')
  const preset = presets[0]
  if (preset) {
    return {
      validity: 'valid', outcomeSummary: preset.outcomeText, actions: preset.actions,
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝裁「${preset.label}」。`, usedAI: false,
    }
  }
  if (conflictingOrders(original)) return revise('旨意有歧义，请明确一项处置后再发。')
  if (requestsDeferral(original)) return revise('此议暂留，尚未落旨。可继续问话或暂离暖阁。')
  const txt = affirmativeClauses(original)
  if (!txt) return revise('此议未行。请写明要办的事，或改选上方圣裁。')

  if (requestsAudit(txt)) return revise('请先单独密查本折，待呈报后再行裁决。')
  const source = state.memorials.find(m => m.id === audience.sourceMemorialId)
  const order = militaryAndRelief(txt, source?.groundTruth)
  if (!order) return revise('请分旨写清所调、所饷的一军或受赈的一地。')
  const { redeploy, fund, relieve } = order
  const totalTreasury = state.fiscal.taicang + state.fiscal.neitang
  const isFiscalOverreach =
    totalTreasury < 25 &&
    (!!fund || !!relieve || AUDIENCE_FISCAL_SPEND_PATTERN.test(txt)) &&
    !AUDIENCE_FISCAL_COLLECT_OR_CUT_PATTERN.test(txt)

  const relationships = analyzeParticipantRelationships(state, audience.participantIds)
  const { participants, rivalPairs, allyPairs } = relationships
  const focusIds = collectAudienceFocusIds(state, audience)
  const topMemory = selectRelevantMemories(state, focusIds, 1)[0]

  const parsedActions: WhitelistedAction[] = []
  const reactionNotes: string[] = []

  // Detect named attending minister discipline
  const named = Object.values(state.ministers).filter((m) => txt.includes(m.name))
  const measure = disciplinaryMeasure(txt)
  const namedMinister = participants.find((m) => txt.includes(m.name))
  if (measure && (!namedMinister || ambiguousDiscipline(original, named.length))) {
    return revise('请明示要处分的一名在场臣工，待查的罪名可先回御案密查。')
  }
  if (namedMinister) {
    if (measure === 'execute') {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'execute',
      })
      const rival = rivalPairs.find((p) => p.a.id === namedMinister.id || p.b.id === namedMinister.id)
      const rivalName = rival ? (rival.a.id === namedMinister.id ? rival.b.name : rival.a.name) : null
      reactionNotes.push(
        `锦衣卫当殿摘去${namedMinister.name}乌纱拖出午门！${
          rivalName ? `${rivalName}垂眸掩住嘴角一丝冷笑，` : ''
        }其余诸臣无不股栗变色。`,
      )
    } else if (measure === 'imprison') {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'imprison',
      })
      reactionNotes.push(`圣旨一下，${namedMinister.name}脸色惨白被押赴诏狱，同党皆不敢仰视。`)
    } else if (measure === 'dismiss') {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'dismiss',
      })
      reactionNotes.push(`${namedMinister.name}叩首谢恩摘帽退班，殿中政敌暗松一口气。`)
    } else if (measure === 'confiscate') {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'confiscate',
      })
      reactionNotes.push(`厂卫火速奉旨查封${namedMinister.name}府邸，满朝勋贵文官人人自危。`)
    } else if (/(嘉奖|重用|升赏|慰勉|倚重)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'praise',
      })
      reactionNotes.push(`${namedMinister.name}受宠若惊，叩首泣谢圣恩；其政敌则在班列中暗自咬牙。`)
    }
  }

  // Detect scapegoat / grudge intent
  if (/(顶缸|背锅|替罪|推罪)/.test(txt)) {
    const victim = namedMinister ?? participants[0]
    parsedActions.push({
      type: 'RECORD_GRUDGE',
      kind: 'scapegoat',
      involvedIds: victim ? [victim.id, victim.faction] : focusIds.slice(0, 2),
      summary: `乾清宫廷议「${audience.topic.slice(0, 14)}」中，陛下决意令臣下顶缸背锅，朝野寒心。`,
      weight: 8,
    })
    parsedActions.push({ type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' })
    reactionNotes.push('此谕一出，殿下诸臣眼神骤冷，各自暗记这笔君臣旧账。')
  }

  if (redeploy) {
    parsedActions.push({ type: 'REDEPLOY_ARMY', ...redeploy })
    reactionNotes.push(`兵部领令，着${ARMY_LABELS[redeploy.army]}移师${REGION_LABELS[redeploy.destination]}（行军需时一季）。`)
  }

  for (const { reform: reformId, stance, tier } of detectReformCommands(txt, Boolean(redeploy || fund))) {
    parsedActions.push({ type: 'ADVANCE_REFORM', reform: reformId, stance, tier })
    reactionNotes.push(
      stance === 'suspend'
        ? `「${REFORM_LABELS[reformId]}」敕令暂缓，反对派暗中吁出一口长气。`
        : stance === 'compromise'
          ? `「${REFORM_LABELS[reformId]}」改以折中安抚缓推，殿中剑拔弩张之势略缓。`
          : `陛下当庭拍板力推「${REFORM_LABELS[reformId]}」，既得利益诸臣脸色齐变！`,
    )
  }

  if (/(漕运|运河|疏浚|护漕|粮船|河道)/.test(txt)) {
    const tier = /全力|大举|火速|严护/.test(txt) ? 'large' : 'medium'
    parsedActions.push({ type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small', reason: '疏浚护漕' })
    parsedActions.push({ type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier })
    reactionNotes.push('漕运总督火速领旨疏浚运道、增兵护卫粮船。')
  }

  if (relieve) {
    parsedActions.push({ type: 'RELIEF_DISASTER', region: relieve, tier: 'medium' })
    reactionNotes.push(`户部领旨赈济${REGION_LABELS[relieve]}。`)
  }
  if (fund) {
    parsedActions.push({ type: 'FUND_ARMY', army: fund, tier: 'medium' })
    reactionNotes.push(`户部领旨给${ARMY_LABELS[fund]}发饷。`)
  }

  if (isFiscalOverreach && parsedActions.length === 0) {
    return {
      validity: 'overreach_fiscal',
      outcomeSummary: `户部尚书捧着空荡荡的库册伏地痛哭：“陛下明鉴！如今太仓仅余 ${Math.round(state.fiscal.taicang)} 万两、内帑亦不过 ${Math.round(state.fiscal.neitang)} 万两，两库合计不足二十五万两，实乃巧妇难为无米之炊，臣万死亦凑不出此番大额拨赏！”满殿重臣默然叹息。`,
      actions: [
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
        { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
      ],
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝欲大额拨赏，然两库空虚莫能行。`,
      usedAI: false,
    }
  }

  if (parsedActions.length > 0) {
    if (isFiscalOverreach) {
      reactionNotes.push(
        `户部叩首泣告：太仓与内帑合计仅余 ${Math.round(totalTreasury)} 万两，巧妇难为无米之炊，大额拨赏实难足额兑现。`,
      )
    }
    const courtTail =
      allyPairs.length > 0
        ? `退班之际，${allyPairs[0].a.name}与${allyPairs[0].b.name}交换了一个讳莫如深的眼神。`
        : topMemory
          ? `满殿重臣犹记${topMemory.dateLabel}旧事，领旨退班时步履格外沉重。`
          : '诸臣齐声山呼领旨，各自怀着心事退出乾清宫。'
    return {
      validity: isFiscalOverreach ? 'overreach_fiscal' : 'valid',
      outcomeSummary: `${reactionNotes.join(' ')} ${courtTail}`,
      actions: parsedActions.slice(0, 6),
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝亲断「${txt.slice(0, 22)}」。`,
      usedAI: false,
    }
  }

  return revise('司礼监未能辨明旨意。请改拟，或直接点选上方圣裁。')
}

function courtFacts(state: GameState, audience: ActiveAudience, text: string) {
  const current = state.memorials.find(m => m.id === audience.sourceMemorialId && !m.resolved)
  const balance = '现有太仓 ' + state.fiscal.taicang + ' 万两，内帑 ' + state.fiscal.neitang + ' 万两。'
  const last = audience.messages.filter(m => m.role === 'emperor').at(-2)?.content ?? ''
  const follow = /^(?:那|再问|此事|那么|到底|眼下)?(?:还|尚|又)?(?:差|缺|欠|需|要|余|剩|实领)(?:多少|几何|几万|几个月)/.test(decreeKey(text))
  const topic = follow ? last + text : text
  const account = storyFundingAnswer(state, current, topic)
  if (account) return account
  if (/捐饷|暗捐|勋贵|十万.*饷|关宁.*(?:实领|收到|欠|发到|领到)|私商.*边饷/.test(topic)) {
    const receipt = state.memorials.filter(m => m.resolved)
      .flatMap(m => m.resolutionEffects ?? []).find(line => line.includes('勋贵直送关宁军'))
    const army = state.armies.guanning
    return (receipt ? '本季军前已经具领。' + receipt : '本季尚未见勋贵直送关宁军的具领回执，不能凭口头认捐报作实收。') +
      '现账上关宁军欠饷 ' + army.arrearsMonths + ' 个月，计 ' + arrearsTotal(army) + ' 万两。'
  }
  if (current?.id.startsWith('hist_capital_plague_') && /隔离|施药|汤药|鼠疫|救疫|赈灾|赈济|九门|还差|尚缺/.test(topic)) {
    const rescue = current.choices.find(c => c.id === 'plague_quarantine_relief')
    if (rescue) return balance + '若先照本折隔离施药，' + fundingPreview(state, rescue.actions).join('')
  }
  if (current?.id.startsWith('hist_wei_probe_') && /接掌|接印|掌印|接任|掌管东厂/.test(topic)) {
    const appointed = current.choices.find(c => c.id === 'wei_strike_now')?.actions.find(a =>
      a.type === 'APPOINT_MINISTER' && a.office === 'director_ceremonial')
    if (appointed?.type === 'APPOINT_MINISTER') return '若准魏忠贤交印，拟由' + state.ministers[appointed.ministerId].name + '接掌，尚待陛下落印。'
  }
  if (isBalanceQuestion(text)) return balance + '两库分列，动用内帑须另奉旨。'
}

function publicDuty(m: Minister): string {
  switch (m.office ?? m.preferredOffices[0]) {
    case 'revenue': return '核对两库实收与应付钱粮'
    case 'war': return '查验军报、接济前线'
    case 'liaodong_commander': return '保全辽东粮道与关宁防务'
    case 'rebel_commander': return '守住州县、安抚流民'
    case 'director_ceremonial': return '查清经手人和原始凭据'
    default: return '责成经办衙门具结复奏'
  }
}


function isBalanceQuestion(text: string): boolean {
  return /太仓|内帑|库银|国库|余银|银两|存银|银钱|钱粮|多少钱/.test(text) &&
    /多少|几何|几万|几两|几成|还剩|还余|尚余|结余|余银|余额|报数|存银|余款/.test(text)
}

function buildOfflineDebateRoundResult(
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
  options?: AudienceRoundOptions,
): AudienceRoundResult {
  const tone: InterjectionTone = options?.autonomousClash
    ? 'observe'
    : (options?.tone ?? 'normal')
  const toneMeta = INTERJECTION_TONE_META[tone]
  const participants = audience.participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
  const existingStances =
    audience.ministerStances ?? buildInitialMinisterStances(state, audience.participantIds)
  const stanceUpdates: Record<string, MinisterDebateStance> = { ...existingStances }

  const targetMinister = options?.targetMinisterId
    ? participants.find((p) => p.id === options.targetMinisterId) ?? null
    : null
  const interruptedName = options?.interruptedMinisterName ?? null
  const baseTs = Date.now()

  const makeMsg = (m: Minister, idx: number, mood: string, content: string): AudienceMessage => ({
    id: `fb_aud_v32_${baseTs}_${idx}`,
    role: 'minister',
    speakerId: m.id,
    speakerName: m.name,
    speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
    faction: m.faction,
    mood,
    content,
  })

  // Only the engine can issue a confession. The exhibit is read first. The accused's
  // answer and pressure remain queued, so the emperor can still interrupt them.
  const evidence = targetMinister && audienceEvidence(state, audience, targetMinister.id)
  const question = decreeKey(emperorSpeech)
  if (targetMinister && evidence && (question === `出示${evidence.exhibit}当面质证` ||
      /^(?:出示(?:证物|证据|密报))?(?:当面|当庭)?质证$/.test(question))) {
    const stance = evolveMinisterStance(targetMinister, existingStances[targetMinister.id], 36)
    const confesses = stance.pressure >= 75
    const answer = makeMsg(targetMinister, 1, confesses ? '伏地招认' : '低头辩解', confesses
      ? `臣${targetMinister.name}认罪。${evidence.charge}，确有其事，臣愿画押。`
      : '臣不敢欺君，只是案中另有隐情，恳请陛下容臣细禀。')
    if (confesses) {
      answer.confessionFor = evidence.key
      stance.label = '当庭招认'
    }
    answer.stanceAfter = stance
    return {
      newMessages: [{
        id: `exhibit_${baseTs}`, role: 'narrator', speakerName: '御前质证',
        content: `当庭宣读${evidence.exhibit}，指${targetMinister.name}${evidence.charge}。请本人答辩。`,
      }, answer],
      usedAI: false,
      stanceUpdates: { ...stanceUpdates, [targetMinister.id]: stance },
      tensionDelta: 12,
      debateNote: '当面质证，须听完本人答话。承压不足七成五时，可据证再问。',
    }
  }

  const facts = courtFacts(state, audience, emperorSpeech)
  const record = targetMinister && heardConfession(state, audience, targetMinister.id)
  if (targetMinister && record && !facts) {
    const stance = existingStances[targetMinister.id]
    const answer = makeMsg(targetMinister, 0, '伏地复供',
      '臣不敢翻供。' + record.exhibit + '所载臣' + record.charge + '一节，臣已当庭招认。其余未有实据，不敢妄指旁人。')
    answer.stanceAfter = stance
    return { newMessages: [answer], usedAI: false, stanceUpdates, tensionDelta: 0,
      debateNote: '原供已录案，仍可命本人画押。' }
  }
  // Handle targeted interrogation, mid-debate interruption, or autonomous clash with bespoke vivid drama
  if (participants.length > 0 && (facts || targetMinister || interruptedName || options?.autonomousClash || tone !== 'normal')) {
    const messages: AudienceMessage[] = []
    const primary =
      targetMinister ??
      (interruptedName ? participants.find((p) => p.name === interruptedName) : undefined) ??
      participants[audience.round % participants.length]
    const secondary =
      participants.find(
        (p) =>
          p.id !== primary.id &&
          (primary.rivals?.includes(p.id) || p.rivals?.includes(primary.id)),
      ) ?? participants.find((p) => p.id !== primary.id)
    const tertiary = participants.find((p) => p.id !== primary.id && p.id !== secondary?.id)

    const primaryBold = primary.integrity >= 78 || primary.loyalty >= 82
    const speechSnippet = clipText(emperorSpeech || audience.topic, 18)

    if (facts) {
      messages.push(makeMsg(primary, 0, '查验簿册', '回陛下，' + facts))
      if (secondary) messages.push(makeMsg(secondary, 1, '拱手补奏', '臣请将拟办与实收分册列明，回执附案。'))
    } else if (options?.autonomousClash && secondary) {
      // Ministers clash directly with each other while Emperor observes silently
      const isRival =
        Boolean(primary.rivals?.includes(secondary.id)) ||
        Boolean(secondary.rivals?.includes(primary.id))
      messages.push(
        makeMsg(
          primary,
          0,
          isRival ? '拂袖转向政敌，声色俱厉' : '侧身质询同僚，暗藏机锋',
          `（见圣上默坐不语，忽转头盯向${secondary.name}）${secondary.name}大人！方才所议「${clipText(audience.topic, 12)}」，满殿谁不知你${FACTION_LABELS[secondary.faction]}处处掣肘？如今太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，你倒说说这窟窿该由谁填！`,
        ),
      )
      messages.push(
        makeMsg(
          secondary,
          1,
          '冷笑抢白，寸步不让',
          `（冷哼一声，竟不看龙椅直斥${primary.name}）好个倒打一耙！${primary.name}你口口声声以${publicDuty(primary)}自诩，可曾问过天下士民受不受得起？若今日贸然行险误了国事，莫非要拉满朝文武替你陪葬不成！`,
        ),
      )
      if (tertiary) {
        const backsPrimary =
          Boolean(tertiary.allies?.includes(primary.id)) ||
          Boolean(primary.allies?.includes(tertiary.id))
        messages.push(
          makeMsg(
            tertiary,
            2,
            backsPrimary ? '急忙出班替同党解围' : '抱笏叹息，偷窥天子脸色',
            backsPrimary
              ? `（趋步插言）${secondary.name}此言未免太苛！${primary.name}亦是为国分忧，二位在御前如此争执成何体统，还请静听圣裁！`
              : `（斜睨龙颜低声提醒）二位大人莫再声高！陛下正冷眼听着呢……眼下政令通达仅 ${Math.round((state.executionEfficiency ?? 1) * 100)}%，再吵下去只怕都要吃挂落！`,
          ),
        )
      }
      messages.push({
        id: `fb_hint_obs_${baseTs}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: `陛下端坐冷眼旁观，${primary.name}与${secondary.name}果然当庭短兵相接；此刻拍案插话可直击要害！`,
      })
    } else if (interruptedName) {
      // Mid-debate interruption shock!
      messages.push(
        makeMsg(
          primary,
          0,
          primaryBold ? '话音戛然而止，俯首肃然' : '面如土色，扑通跪伏金砖',
          primaryBold
            ? `（话音骤停，整衣重叩）陛下息雷霆之怒！臣方才言未尽意，闻陛下「${speechSnippet}」一喝，臣敢沥胆直言：实情确非纸上那般轻巧，愿以项上人头保奏实策！`
            : `（被惊堂拍案震得浑身一颤，额汗滚落）臣、臣失言！万死不敢在陛下面前巧辩！陛下既已点破「${speechSnippet}」，臣……臣愿听圣裁，绝不敢再行推诿！`,
        ),
      )
      if (secondary) {
        const isRival =
          Boolean(primary.rivals?.includes(secondary.id)) ||
          Boolean(secondary.rivals?.includes(primary.id))
        messages.push(
          makeMsg(
            secondary,
            1,
            isRival ? '眼中闪过喜色，落井下石' : '连忙伏地帮腔打圆场',
            isRival
              ? `（顺势出班补刀）陛下圣明如镜！臣早料${primary.name}支吾其词另有隐情，幸蒙陛下当殿喝断，否则险些又被其蒙混过关！`
              : `（急忙叩首替${primary.name}缓颊）陛下息怒！${primary.name}仓促受惊词不达意，实非有意欺君，伏乞陛下容其细陈始末！`,
          ),
        )
      }
      messages.push({
        id: `fb_hint_int_${baseTs}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: `陛下骤然插话喝断${interruptedName}之词，满殿文武噤若寒蝉，${primary.name}气势顿挫。`,
      })
    } else {
      // Targeted or toned interjection
      const targetPrefix = targetMinister ? `（遭陛下点名直视，急忙出班叩首）` : ''
      if (tone === 'slam_table') {
        messages.push(
          makeMsg(
            primary,
            0,
            primaryBold ? '迎着天威昂首死谏' : '浑身发抖，连连叩首求饶',
            primaryBold
              ? `${targetPrefix}陛下纵然拍案震怒，臣仍不敢顺旨欺君！就「${speechSnippet}」而言，太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，若不从${publicDuty(primary)}着手，纵斩臣首亦无济于事！`
              : `${targetPrefix}陛下息怒！龙体为重！臣万死不敢怠慢「${speechSnippet}」，只是下边州县阳奉阴违……若陛下执意严办，臣这就画押领命，绝不敢再推脱！`,
          ),
        )
      } else if (tone === 'provoke' && secondary) {
        messages.push(
          makeMsg(
            primary,
            0,
            '顺着圣意反咬同僚',
            `${targetPrefix}陛下既问到此节，臣便不再替同僚遮掩！此事延宕至今，全因${secondary.name}暗中阻挠推诿、只顾${FACTION_LABELS[secondary.faction]}私利，陛下尽可当殿对质！`,
          ),
        )
      } else if (tone === 'soothe') {
        messages.push(
          makeMsg(
            primary,
            0,
            '神色稍霁，吐露几分实情',
            `${targetPrefix}感蒙陛下宽仁垂询，臣敢说一句肺腑实话：「${speechSnippet}」看似棘手，实则症结在${publicDuty(primary)}。若陛下肯保臣不受言官诬劾，臣愿放手一搏！`,
          ),
        )
      } else if (tone === 'whisper_probe') {
        messages.push(
          makeMsg(
            primary,
            0,
            '喉结滚动，眼神闪躲',
            `${targetPrefix}（听出天子话中带刺，冷汗涔涔）陛下此言……臣、臣岂敢怀有二心？前番虽有微瑕，实系部中经手胥吏玩忽，臣愿立刻复核清查，断不敢欺瞒圣听！`,
          ),
        )
      } else {
        messages.push(
          makeMsg(
            primary,
            0,
            '抱笏出班，切题奏对',
            `${targetPrefix}回禀陛下，就「${speechSnippet}」一节，臣以为当务之急乃${publicDuty(primary)}，不可因循坐误战机。`,
          ),
        )
      }

      if (secondary) {
        messages.push(
          makeMsg(
            secondary,
            1,
            tone === 'provoke' ? '面色铁青，当庭反噬' : '侧目审视，顺势补言',
            tone === 'provoke'
              ? `（怒极反笑，抢步出班）${primary.name}好一张毒口！你在御前借圣问泼臣脏水，却不提你自家门生侵吞银粮的旧账！请陛下遣厂卫一并严查！`
              : `（微躬身补奏）陛下明鉴，${primary.name}所言固然有理，然眼下清压 ${state.qingPressure}、寇势 ${state.rebelStrength}，臣以为仍须兼顾${publicDuty(secondary)}，方免顾此失彼！`,
          ),
        )
      }
    }

    // Evolve live minister stances & pressures
    const extraTargetBoost = targetMinister ? 14 : 0
    const interruptBoost = interruptedName ? 16 : 0
    for (const msg of messages) {
      if (msg.role !== 'minister' || !msg.speakerId) continue
      const m = state.ministers[msg.speakerId]
      if (!m) continue
      const isPrimary = m.id === primary.id
      const delta = isPrimary
        ? toneMeta.pressureDelta + extraTargetBoost + interruptBoost
        : Math.round(toneMeta.pressureDelta * 0.45)
      stanceUpdates[m.id] = evolveMinisterStance(m, stanceUpdates[m.id], delta)
      msg.stanceAfter = stanceUpdates[m.id]
    }

    const debateNote = interruptedName
      ? `天子中途喝断${interruptedName}，殿中气压骤升，${primary.name}已显动摇。`
      : targetMinister
        ? `点名逼问${targetMinister.name}（当前承压 ${stanceUpdates[targetMinister.id]?.pressure ?? 50}/100），诸臣反应尽露端倪。`
        : options?.autonomousClash
          ? `诸臣在御前自行激辩，派系裂痕与各自算盘已暴露无遗。`
          : `经此轮「${toneMeta.label}」，殿中立场分化愈发明朗。`

    return {
      newMessages: messages,
      usedAI: false,
      stanceUpdates,
      tensionDelta: toneMeta.tensionDelta + (interruptedName ? 12 : 0),
      debateNote,
    }
  }

  // Standard fallback with full rival/ally/grudge rich generator
  const baseMessages = buildOfflineAudienceRound(state, audience, emperorSpeech)
  for (const msg of baseMessages) {
    if (msg.role !== 'minister' || !msg.speakerId) continue
    const m = state.ministers[msg.speakerId]
    if (!m) continue
    stanceUpdates[m.id] = evolveMinisterStance(m, stanceUpdates[m.id], toneMeta.pressureDelta)
    msg.stanceAfter = stanceUpdates[m.id]
  }
  return {
    newMessages: baseMessages,
    usedAI: false,
    stanceUpdates,
    tensionDelta: toneMeta.tensionDelta,
    debateNote: `第 ${audience.round} 轮廷议完毕，诸臣各执一词，静候陛下追问或拍板。`,
  }
}

export async function runAudienceRound(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
  options?: AudienceRoundOptions,
): Promise<AudienceRoundResult> {
  const participants = audience.participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
  const tone: InterjectionTone = options?.autonomousClash
    ? 'observe'
    : (options?.tone ?? 'normal')
  const toneMeta = INTERJECTION_TONE_META[tone]
  const existingStances =
    audience.ministerStances ?? buildInitialMinisterStances(state, audience.participantIds)

  const named = participants.find(m => emperorSpeech.includes(m.name))
  const targetId = named?.id ?? options?.targetMinisterId ?? audience.targetMinisterId
  const accused = participants.find(m => (!targetId || m.id === targetId) && heardConfession(state, audience, m.id))
  if (courtFacts(state, audience, emperorSpeech) || (accused && !options?.autonomousClash)) {
    return buildOfflineDebateRoundResult(state, audience, emperorSpeech, {
      ...options, targetMinisterId: targetId ?? accused?.id,
    })
  }
  if (!isAIConfigured(config) || !config.layers.audience || decreeKey(emperorSpeech).endsWith('质证')) {
    return buildOfflineDebateRoundResult(state, audience, emperorSpeech, options)
  }

  const focusIds = collectAudienceFocusIds(state, audience)
  const relevantMemories = selectRelevantMemories(state, focusIds, 6)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const relationshipsSection = formatRelationshipsForPrompt(state, audience.participantIds)

  const transcript = audience.messages
    .slice(-12)
    .map(
      (m) =>
        `${m.speakerName}${m.mood ? `（${m.mood}）` : ''}${m.interrupted ? '【遭陛下拍案打断】' : ''}：${m.content}`,
    )
    .join('\n')

  const targetMinister = options?.targetMinisterId
    ? state.ministers[options.targetMinisterId]
    : null
  const currentTension = audience.courtTension ?? 40

  const stanceLines = participants
    .map((m) => {
      const st = existingStances[m.id]
      return `- ${m.name}(id:${m.id})：当前姿态「${st?.label ?? '观望圣意'}」，承压 ${st?.pressure ?? 30}/100`
    })
    .join('\n')

  const stageDirectives: string[] = [`【陛下本轮插话姿态】：${toneMeta.label} — ${toneMeta.promptDirective}`]
  if (options?.interruptedMinisterName) {
    stageDirectives.push(
      `【⚡ 中途拍案打断事件】：陛下刚刚不等 ${options.interruptedMinisterName} 说完便骤然拍案插话喝断！第一位发言者必须直接对“被天子中途打断”做出震惊、慌乱或刚烈反击的即时反应！`,
    )
  }
  if (targetMinister) {
    stageDirectives.push(
      `【🎯 靶向点名质询】：陛下此刻目光如炬直指 ${targetMinister.name}（id:${targetMinister.id}）！必须由 ${targetMinister.name} 率先出班接招，其余大臣可趁机补刀或圆场。`,
    )
  }
  if (options?.autonomousClash) {
    stageDirectives.push(
      `【纵臣互辩模式】：陛下本轮未发一言、冷眼旁观，请让 2–3 位大臣直接互相点名辩驳、揭短甩锅、针锋相对，呈现真实明末朝堂“群臣互咬”名场面！`,
    )
  }

  const systemPrompt = `你是《崇祯模拟器》的【乾清宫御前廷议多角色自由辩论导演】。
你要同时精准扮演在场的 2–4 位明末历史重臣，在陛下（玩家）随时插话质询、打断或纵臣互辩后，安排 2–3 位大臣轮番出班交锋、互相甩锅、暗中帮腔或犯颜直谏。

【扮演与戏剧冲突铁律】：
1. 文风：半文言白话，有明末朝堂窒息感与刀光剑影，但不拗口；可适度穿插官场冷幽默。
2. **即时响应插话与打断**：严格执行【陛下本轮插话姿态】、【中途拍案打断事件】、【靶向点名质询】与【纵臣互辩模式】；对话要紧扣前一句辩论内容针锋相对，绝不自说自话！
3. **必须翻旧账（长期记忆联动）**：若【君臣旧账与朝野长期记忆】或【故友蒙难心结】存在诛杀良将、替罪顶缸、毁约或变法激变，在场大臣须隐晦或尖锐地翻旧账。
4. **政敌互咬 & 同党帮腔**：互为政敌（rivals）者必互相拆台甩锅；互为同党（allies）者必适时圆场递台阶。
5. **动态评估立场与承压**：为每位发言大臣返回简短的 stanceLabel（4字立场标签，如“汗流松口”“死谏不屈”“借势甩锅”“竭诚建言”）、stanceSide（support|oppose|evade|neutral）与 pressureDelta（-25 到 35）。
6. 严禁替皇帝说话；speakerId 必须严格选自当前在场重臣的 id 列表。

输出单个 JSON 对象：
{
  "speeches": [
    {
      "speakerId": "在场某位大臣的id",
      "mood": "4-14字神态动作描写，如：额头渗汗，偷瞥首辅",
      "content": "35-150字极具个性的半文言白话朝堂发言",
      "stanceLabel": "4字当前廷议姿态",
      "stanceSide": "support" | "oppose" | "evade" | "neutral",
      "pressureDelta": 10
    }
  ],
  "narratorHint": "可选：一句话点破殿中政敌暗流、同党默契或旧账余波",
  "tensionDelta": 8,
  "debateNote": "一句话总结当前辩论焦灼点供陛下裁断参考"
}`

  const userPrompt = `【廷议议题】：${audience.topic}
【背景】：${audience.context}
【当前殿堂张力】：${currentTension}/100（第 ${audience.round} 轮交锋）
【当前大明朝局】：
${summarizeStateForPrompt(state)}

${memoriesSection}

${relationshipsSection}

【在场重臣档案】：
${formatParticipants(state, audience.participantIds)}

【诸臣当前辩论承压】：
${stanceLines}

【此前殿中对话】：
${transcript || '（廷议甫开，群臣静候圣问）'}

${stageDirectives.join('\n')}

${
  options?.autonomousClash
    ? '【陛下举动】：端坐御案冷眼旁观，示意诸臣继续争辩。'
    : `【陛下刚刚开口发问/插话】：\n「${emperorSpeech}」`
}

请导演本轮 2–3 位重臣的精彩交锋，严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.84, maxTokens: 1200 },
    )
    const parsed = AudienceRoundSchema.parse(extractJsonObject(raw))
    const stanceUpdates: Record<string, MinisterDebateStance> = { ...existingStances }
    const newMessages: AudienceMessage[] = parsed.speeches
      .map((sp, i): AudienceMessage | null => {
        const m =
          state.ministers[sp.speakerId] ??
          (participants.length > 0 ? participants[i % participants.length] : undefined)
        if (!m) return null
        const delta = targetMinister && m.id !== targetMinister.id
          ? Math.round((sp.pressureDelta ?? toneMeta.pressureDelta) * 0.45)
          : sp.pressureDelta ?? toneMeta.pressureDelta
        stanceUpdates[m.id] = evolveMinisterStance(
          m,
          stanceUpdates[m.id],
          delta,
          sp.stanceLabel,
          sp.stanceSide,
        )
        return {
          id: `ai_aud_${Date.now()}_${i}`,
          role: 'minister',
          speakerId: m.id,
          speakerName: m.name,
          speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
          faction: m.faction,
          mood: sp.mood,
          content: sp.content,
          stanceAfter: stanceUpdates[m.id],
        }
      })
      .filter((msg): msg is AudienceMessage => Boolean(msg))
    if (parsed.narratorHint) {
      newMessages.push({
        id: `ai_hint_${Date.now()}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: parsed.narratorHint,
      })
    }
    return {
      newMessages,
      usedAI: true,
      stanceUpdates,
      tensionDelta: parsed.tensionDelta ?? toneMeta.tensionDelta,
      debateNote: parsed.debateNote ?? parsed.narratorHint,
    }
  } catch (err) {
    const fallback = buildOfflineDebateRoundResult(state, audience, emperorSpeech, options)
    return {
      ...fallback,
      errorNote: err instanceof Error ? err.message : 'AI 廷议调用失败，已切换本地对话',
    }
  }
}

export function previewAudienceTicket(
  state: GameState, audience: ActiveAudience, text: string, runId = 0,
): RescriptReview | string | undefined {
  const clean = text.trim().slice(0, 180)
  if (!clean || !audience.sourceMemorialId) return
  const source = state.memorials.find(m => m.id === audience.sourceMemorialId)
  if (!source || source.resolved) return '本折已不在御案，请重新阅折。'
  const result = judgeTicket(state, source, clean)
  if (!result) return
  const review = reviewRescript(state, runId, source, clean, result)
  if (typeof review === 'string') return review
  if (state.actionPoints < 1) return '本季政令点已尽，仍可点选内阁签条或遣东厂密查。'
  return review
}

export async function concludeAudienceByDecree(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  finalDecreeText: string,
  runId = 0,
): Promise<{
  validity: AudienceDecreeValidity
  needsRevision?: string
  outcomeSummary: string
  actions: WhitelistedAction[]
  chronicleNote: string
  usedAI: boolean
  review?: RescriptReview
}> {
  const text = finalDecreeText.trim()
  const source = state.memorials.find(m => m.id === audience.sourceMemorialId)
  const preset = audience.fallbackDecrees.some(d => decreeKey(d.label) === decreeKey(text))
  let review = previewAudienceTicket(state, audience, text, runId)
  if (review === undefined && source && !preset) {
    // A handwritten ruling always uses the desk's interpreter, even if a model
    // is enabled. A stored draft must not be translated a second time.
    const result = await judgeCustomRescript(config, state, source, text)
    review = reviewRescript(state, runId, source, text, result)
    if (typeof review !== 'string' && !review.auditOnly && state.actionPoints < 1) review = '本季政令点已尽，原折保留。'
  }
  if (typeof review === 'string') {
    return { validity: 'valid', needsRevision: review, actions: [], outcomeSummary: '', chronicleNote: '', usedAI: false }
  }
  if (review) {
    const { judgment } = review.result
    return {
      validity: judgment.validity, actions: rescriptActions(review.result),
      outcomeSummary: judgment.ministerResponse, chronicleNote: judgment.chronicleNote, usedAI: review.result.usedAI, review,
    }
  }
  if (!source && !preset && !SHARED_MAGIC_CHEAT_PATTERN.test(text)) {
    const plan = writtenPlan(text)
    if (plan) return {
      validity: 'valid', usedAI: false,
      ...(typeof plan === 'string' ? { needsRevision: plan, actions: [] } : { actions: plan.orders }),
      outcomeSummary: '户部已按旨核办，详见收支。', chronicleNote: `帝于廷议下旨「${text}」。`,
    }
  }
  if (!isAIConfigured(config) || !config.layers.audience || requestsDeferral(finalDecreeText) ||
      audience.fallbackDecrees.some((d) => decreeKey(d.label) === decreeKey(finalDecreeText))) {
    return buildOfflineAudienceDecree(state, audience, finalDecreeText)
  }

  const focusIds = collectAudienceFocusIds(state, audience)
  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const relationshipsSection = formatRelationshipsForPrompt(state, audience.participantIds)

  const transcript = audience.messages
    .map((m) => `${m.speakerName}：${m.content}`)
    .join('\n')

  const systemPrompt = `你是《崇祯模拟器》的【御前廷议裁决官】。
根据整场乾清宫廷议的辩论脉络、君臣旧账记忆与在场重臣的政敌/同党关系，将皇帝的【最终圣裁】转译为严格合法的白名单指令 JSON，并撰写殿堂落幕结果与史官记述。

【裁决铁律】：
1. 防作弊：严禁凭空生银或现代外挂；若圣裁荒诞则设 validity="absurd_magic" 且只扣威望/加刚愎；若太仓与内帑皆空仍大肆拨银，设 validity="overreach_fiscal"。
2. 精准转译高阶政令：涉五大变法推阻用 ADVANCE_REFORM，跨战区调兵用 REDEPLOY_ARMY，疏浚护漕用 ADJUST_GLOBAL(grainCanalHealth)，惩赏重臣用 DISCIPLINE_MINISTER。
3. 铭记新旧账：若陛下在廷议圣裁中令大臣替罪顶缸、食言毁约、强推高阻力变法结下深仇或说出震撼朝野的严苛狂言，请追加 1 条 RECORD_GRUDGE（注：DISCIPLINE_MINISTER 诛杀/下狱/抄家时引擎会自动记账，无需重复 RECORD_GRUDGE）。
4. 落幕众生相：outcomeSummary 须生动呼应【在场重臣政敌与同党关系网】及【君臣旧账与朝野长期记忆】——写出得势政敌的暗喜、落败同党的兔死狐悲，或旧案重演令百官心寒的震撼瞬间。

${ACTION_CATALOG_PROMPT}

输出单个 JSON 对象：
{
  "validity": "valid" | "overreach_fiscal" | "absurd_magic",
  "outcomeSummary": "70-200字半文言白话，描写圣旨下达后诸臣众生相与即时政局震动",
  "actions": [ ...最多5条合法指令 ],
  "chronicleNote": "15-50字史官起居注"
}`

  const userPrompt = `【议题】：${audience.topic}
【当前大明朝局】：
${summarizeStateForPrompt(state)}

${memoriesSection}

${relationshipsSection}

【在场重臣档案】：
${formatParticipants(state, audience.participantIds)}

【廷议全程记录】：
${transcript}

【陛下最终拍板圣裁】：
「${finalDecreeText}」

请输出裁决 JSON。`

  const cleanFinal = finalDecreeText.trim().slice(0, 180)
  if (SHARED_MAGIC_CHEAT_PATTERN.test(cleanFinal)) {
    return buildOfflineAudienceDecree(state, audience, cleanFinal)
  }

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.65, maxTokens: 980 },
    )
    const parsed = AudienceDecreeSchema.parse(extractJsonObject(raw))
    const reason = unrequestedAction(state, cleanFinal, parsed.actions)
    if (reason) return { validity: 'valid', needsRevision: reason, actions: [], outcomeSummary: '', chronicleNote: '', usedAI: false }
    return {
      validity: parsed.validity,
      outcomeSummary: parsed.outcomeSummary,
      actions: sanitizePlayerDecreeActions(parsed.validity, parsed.actions),
      chronicleNote: parsed.chronicleNote,
      usedAI: true,
    }
  } catch {
    return buildOfflineAudienceDecree(state, audience, cleanFinal)
  }
}
