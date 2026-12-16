import { OFFICE_LABELS } from '../engine/dateUtils'
import type { FactionId, GameState, MemoryRecord, Minister } from '../engine/types'

export const MEMORY_KIND_LABELS: Record<MemoryRecord['kind'], string> = {
  execution: '诛杀重臣',
  broken_promise: '君王失信',
  scapegoat: '替罪顶缸',
  reform_clash: '变法旧怨',
  heroic_save: '危难力保',
  custom_rescript: '御笔狂言',
  secret_peace: '秘密款议',
  factional_purge: '党争清算',
}

const MEMORY_KIND_SALIENCE: Record<MemoryRecord['kind'], number> = {
  execution: 3.2,
  scapegoat: 3.0,
  broken_promise: 2.8,
  secret_peace: 2.5,
  factional_purge: 2.2,
  reform_clash: 2.0,
  heroic_save: 1.8,
  custom_rescript: 1.6,
}

const FACTION_LABELS: Record<FactionId, string> = {
  donglin: '东林清流',
  eunuch: '司礼厂卫',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

export interface RelationshipPair {
  a: Minister
  b: Minister
}

export interface FallenAllyBond {
  minister: Minister
  fallen: Minister
}

export interface ParticipantRelationshipAnalysis {
  participants: Minister[]
  rivalPairs: RelationshipPair[]
  allyPairs: RelationshipPair[]
  fallenAllyBonds: FallenAllyBond[]
}

/**
 * Selects the most narratively relevant long-term court memories for the current scene.
 * Combines direct/indirect character & faction matching, historical weight (1-10),
 * narrative salience by memory kind, and gentle recency decay so major atrocities
 * (e.g., executing Yuan Chonghuan or scapegoating Chen Xinjia) still resurface years later.
 */
export function selectRelevantMemories(
  state: GameState,
  focusIds: string[],
  limit = 6,
): MemoryRecord[] {
  const records = state.courtMemories ?? []
  if (records.length === 0 || limit <= 0) return []

  const focusSet = new Set(focusIds.filter((id) => Boolean(id)))
  const focusRelatedMinisters = new Set<string>()
  const focusFactions = new Set<string>()

  for (const id of focusSet) {
    const minister = state.ministers[id]
    if (!minister) continue
    focusFactions.add(minister.faction)
    for (const rivalId of minister.rivals ?? []) {
      if (!focusSet.has(rivalId)) focusRelatedMinisters.add(rivalId)
    }
    for (const allyId of minister.allies ?? []) {
      if (!focusSet.has(allyId)) focusRelatedMinisters.add(allyId)
    }
  }

  const scored = records.map((mem) => {
    let directMatches = 0
    let relatedMinisterMatches = 0
    let factionMatch = false

    for (const involved of mem.involvedIds) {
      if (focusSet.has(involved)) {
        directMatches += 1
      } else if (focusRelatedMinisters.has(involved)) {
        relatedMinisterMatches += 1
      } else if (focusFactions.has(involved)) {
        factionMatch = true
      }
    }

    const focusScore =
      (directMatches > 0 ? 11 + (directMatches - 1) * 4.5 : 0) +
      Math.min(8, relatedMinisterMatches * 5) +
      (factionMatch ? 3 : 0)

    const weightScore = Math.max(1, Math.min(10, mem.weight)) * 2.5
    const kindBonus = MEMORY_KIND_SALIENCE[mem.kind] ?? 1.5
    const age = Math.max(0, state.turn - mem.turn)
    const recencyScore = 5.5 / (1 + age * 0.12)

    return {
      mem,
      score: focusScore + weightScore + kindBonus + recencyScore,
    }
  })

  scored.sort((x, y) => {
    if (Math.abs(y.score - x.score) > 0.01) return y.score - x.score
    if (y.mem.weight !== x.mem.weight) return y.mem.weight - x.mem.weight
    return y.mem.turn - x.mem.turn
  })

  const seen = new Set<string>()
  const result: MemoryRecord[] = []
  for (const item of scored) {
    if (seen.has(item.mem.id)) continue
    seen.add(item.mem.id)
    result.push(item.mem)
    if (result.length >= limit) break
  }

  return result
}

/**
 * Formats selected long-term memories into a compact, high-drama prompt section
 * titled 【君臣旧账与朝野长期记忆】.
 */
export function formatMemoriesForPrompt(memories: MemoryRecord[]): string {
  if (!memories || memories.length === 0) {
    return '【君臣旧账与朝野长期记忆】\n（新朝初立或尚无重大积怨旧账，群臣仍在观望圣意深浅。）'
  }

  const lines = memories.map((m) => {
    const kindLabel = MEMORY_KIND_LABELS[m.kind] ?? '朝野旧闻'
    return `- [${m.dateLabel}｜${kindLabel}｜铭记度${m.weight}/10] ${m.summary}`
  })

  return `【君臣旧账与朝野长期记忆】\n${lines.join('\n')}`
}

/**
 * Inspects rivals, allies, and fallen-ally bonds among attending court participants.
 * Reusable by both LLM prompt builders and offline fallback audience dialogue.
 */
export function analyzeParticipantRelationships(
  state: GameState,
  participantIds: string[],
): ParticipantRelationshipAnalysis {
  const uniqueIds = Array.from(new Set(participantIds))
  const participants = uniqueIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))

  const rivalPairs: RelationshipPair[] = []
  const allyPairs: RelationshipPair[] = []

  for (let i = 0; i < participants.length; i += 1) {
    const a = participants[i]
    for (let j = i + 1; j < participants.length; j += 1) {
      const b = participants[j]
      const isRival =
        Boolean(a.rivals?.includes(b.id)) || Boolean(b.rivals?.includes(a.id))
      const isAlly =
        Boolean(a.allies?.includes(b.id)) || Boolean(b.allies?.includes(a.id))

      if (isRival) {
        rivalPairs.push({ a, b })
      } else if (isAlly) {
        allyPairs.push({ a, b })
      }
    }
  }

  const fallenAllyBonds: FallenAllyBond[] = []
  for (const m of participants) {
    for (const allyId of m.allies ?? []) {
      const ally = state.ministers[allyId]
      if (!ally) continue
      if (ally.status === 'executed' || ally.status === 'imprisoned') {
        fallenAllyBonds.push({ minister: m, fallen: ally })
      }
    }
  }

  return {
    participants,
    rivalPairs,
    allyPairs,
    fallenAllyBonds,
  }
}

/**
 * Formats rivalries, alliances, fallen-ally grievances, and faction chemistry
 * among attending ministers into a director's guide for multi-agent court scenes.
 */
export function formatRelationshipsForPrompt(
  state: GameState,
  participantIds: string[],
): string {
  const { participants, rivalPairs, allyPairs, fallenAllyBonds } =
    analyzeParticipantRelationships(state, participantIds)

  if (participants.length === 0) {
    return '【在场重臣政敌与同党关系网】\n（殿中尚无特定重臣列班。）'
  }

  const lines: string[] = []

  if (rivalPairs.length > 0) {
    lines.push('▸ 政敌宿怨（殿上一见面必暗中下绊子、冷嘲热讽、互相拆台甩锅）：')
    for (const { a, b } of rivalPairs) {
      const aTitle = a.office ? OFFICE_LABELS[a.office] : FACTION_LABELS[a.faction]
      const bTitle = b.office ? OFFICE_LABELS[b.office] : FACTION_LABELS[b.faction]
      lines.push(
        `  - ${a.name}（${aTitle}）↔ ${b.name}（${bTitle}）：宿怨甚深，彼此拆台、借题发挥、绝不让对方揽功。`,
      )
    }
  }

  if (allyPairs.length > 0) {
    lines.push('▸ 同党渊源（殿上必互相帮腔、递台阶、合力游说或替彼此遮掩）：')
    for (const { a, b } of allyPairs) {
      const aTitle = a.office ? OFFICE_LABELS[a.office] : FACTION_LABELS[a.faction]
      const bTitle = b.office ? OFFICE_LABELS[b.office] : FACTION_LABELS[b.faction]
      lines.push(
        `  - ${a.name}（${aTitle}）↔ ${b.name}（${bTitle}）：同气连枝，一方遭圣上斥责时另一方会适时圆场或声援。`,
      )
    }
  }

  if (fallenAllyBonds.length > 0) {
    lines.push('▸ 故友蒙难心结（兔死狐悲，易借机隐晦翻旧账）：')
    for (const { minister, fallen } of fallenAllyBonds) {
      const fate = fallen.status === 'executed' ? '惨遭诛杀' : '系狱下诏狱'
      lines.push(
        `  - ${minister.name} 与昔日同袍 ${fallen.name} 素有深交，然 ${fallen.name} 已${fate}，${minister.name} 心底难平、对圣上戒心暗生。`,
      )
    }
  }

  if (lines.length === 0) {
    const byFaction = new Map<FactionId, string[]>()
    for (const m of participants) {
      const group = byFaction.get(m.faction) ?? []
      group.push(m.name)
      byFaction.set(m.faction, group)
    }
    const factionSegments = Array.from(byFaction.entries()).map(
      ([fId, names]) => `${FACTION_LABELS[fId]}：${names.join('、')}`,
    )
    const hasDonglinAndEunuch = byFaction.has('donglin') && byFaction.has('eunuch')
    const chemistryNote = hasDonglinAndEunuch
      ? '东林清流与司礼厂卫同列殿前，天然水火不容，言辞易互相攻讦。'
      : byFaction.size > 1
        ? '诸臣分属不同派系，各怀本派私利，易在钱粮权责上互相推诿。'
        : '诸臣同属一脉，往往口径相通、彼此护短。'
    lines.push(`▸ 派系格局：${factionSegments.join('；')}。${chemistryNote}`)
  }

  return `【在场重臣政敌与同党关系网】\n${lines.join('\n')}`
}
