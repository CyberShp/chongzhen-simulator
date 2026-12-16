import { clamp, formatImperialDate } from './dateUtils'
import type {
  ActionTier,
  GameState,
  MemoryRecord,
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
  large: 30,
}

const SILVER_COST_BY_TIER: Record<ActionTier, number> = {
  tiny: 4,
  small: 8,
  medium: 14,
  large: 22,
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
        pushReformChronicle(state, '「裁减宗室禄米」定鼎成制，许宗室科举自食其力，每季省库银十六万两。')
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
  const efficiency = clamp(state.executionEfficiency || 0.85, 0.45, 1.05)

  // Handle already enacted reform
  if (reform.status === 'enacted') {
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
      effectSummaries.push(`「${reform.name}」业已成法行世，再降御旨巩固成例`)
    }
    return { effectSummaries, warnings }
  }

  if (stance === 'suspend') {
    reform.status = reform.progress >= 25 ? 'stalled' : 'aborted'
    reform.progress = Math.max(0, reform.progress - 10)
    reform.resistance = clamp(reform.resistance - 30, 0, 100)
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

  if (stance === 'compromise') {
    const cost = Math.max(2, Math.round(SILVER_COST_BY_TIER[tier] * 0.55))
    const paid = Math.min(cost, Math.round(state.fiscal.taicang))
    state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)

    const resistDrop = Math.round(RESISTANCE_BY_TIER[tier] * 1.15)
    const progGain = Math.max(4, Math.round(PROGRESS_BY_TIER[tier] * 0.45 * efficiency))
    reform.resistance = clamp(reform.resistance - resistDrop, 0, 100)
    reform.progress = clamp(reform.progress + progGain, 0, 100)
    if (reform.status === 'idle' || reform.status === 'aborted' || (reform.status === 'stalled' && reform.resistance < 65)) {
      reform.status = 'pushing'
    }
    opposingFaction.satisfaction = clamp(opposingFaction.satisfaction + Math.round(resistDrop * 0.35), 0, 100)
    if (tier === 'medium' || tier === 'large') {
      state.emperor.prestige = clamp(state.emperor.prestige - 2, 0, 100)
    }

    if (reform.progress >= 100) {
      effectSummaries.push(activateReformBenefits(state, reformId))
    } else {
      effectSummaries.push(
        `怀柔疏通「${reform.name}」（耗银 ${paid} 万两）：进度 +${progGain}%（达 ${reform.progress}%），阻力 -${resistDrop}（余 ${reform.resistance}）`,
      )
    }
    return { effectSummaries, warnings }
  }

  // stance === 'push' (强推硬闯)
  const cost = SILVER_COST_BY_TIER[tier]
  const paid = Math.min(cost, Math.round(state.fiscal.taicang))
  state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)
  const fundingRatio = cost > 0 ? Math.max(0.45, paid / cost) : 1
  if (paid < cost) {
    warnings.push(`太仓银不足，推进「${reform.shortName}」经费短缺，成效受限`)
  }

  const progGain = Math.max(6, Math.round(PROGRESS_BY_TIER[tier] * fundingRatio * efficiency))
  const factionPushback = opposingFaction.influence >= 60 ? 6 : 0
  const resistGain = RESISTANCE_BY_TIER[tier] + factionPushback

  reform.progress = clamp(reform.progress + progGain, 0, 100)
  reform.resistance = clamp(reform.resistance + resistGain, 0, 100)
  reform.status = 'pushing'

  const satLoss = Math.max(3, Math.round(resistGain * 0.42))
  opposingFaction.satisfaction = clamp(opposingFaction.satisfaction - satLoss, 0, 100)
  state.factions.pragmatists.satisfaction = clamp(state.factions.pragmatists.satisfaction + 3, 0, 100)

  if (reform.resistance >= 75) {
    warnings.push(`「${reform.shortName}」阻力飙升至 ${reform.resistance}！朝野暗潮汹涌，随时恐爆发罢市死谏！`)
    pushReformMemory(
      state,
      [reform.opposingFaction],
      `陛下不顾激烈反对强推「${reform.name}」（阻力达 ${reform.resistance}），${opposingFaction.shortName}怨气沸腾。`,
      6,
    )
  }

  if (reform.progress >= 100) {
    effectSummaries.push(activateReformBenefits(state, reformId))
  } else {
    effectSummaries.push(
      `强力推进「${reform.name}」（耗银 ${paid} 万两）：进度 +${progGain}%（达 ${reform.progress}%），阻力 +${resistGain}（达 ${reform.resistance}）`,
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
        events.push(`「${reform.name}」阻力渐平，有司重新恢复推进（当前进度 ${reform.progress}%）。`)
      }
      continue
    }

    if (reform.status !== 'pushing') continue

    reform.quartersActive += 1
    const opposingFaction = state.factions[reform.opposingFaction]

    // Natural friction drift from political balance
    const oppDrag = opposingFaction.influence >= 60 ? 5 : opposingFaction.influence >= 45 ? 3 : 1
    const pragRelief = state.factions.pragmatists.influence >= 58 ? 3 : 0
    reform.resistance = clamp(reform.resistance + oppDrag - pragRelief, 0, 100)

    // High resistance crisis check (>= 65)
    if (reform.resistance >= 65) {
      const roll = (state.turn * 23 + reform.progress * 7 + reform.resistance * 3 + id.length * 11) % 100
      const crisisThreshold = Math.min(82, reform.resistance - 15)

      if (roll < crisisThreshold) {
        reform.status = 'stalled'
        reform.progress = Math.max(0, reform.progress - 6)
        reform.resistance = clamp(reform.resistance - 8, 0, 100)

        switch (id) {
          case 'commercial_tax':
            state.regions.jiangnan.control = clamp(state.regions.jiangnan.control - 5, 0, 100)
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 6, 0, 100)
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
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 5, 0, 100)
            events.push('东南开海阻力过高！科道言官联名死谏斥其“坏祖宗海禁、勾连海盗”，市舶筹办陷入停滞！')
            pushReformMemory(
              state,
              ['donglin'],
              '言官拼死反对「东南开海征商」，沿海有司借机拖延，开海大计受阻。',
              6,
            )
            break

          case 'clan_stipend_cut':
            state.factions.nobles.satisfaction = clamp(state.factions.nobles.satisfaction - 8, 0, 100)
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
            state.factions.nobles.satisfaction = clamp(state.factions.nobles.satisfaction - 6, 0, 100)
            state.factions.eunuch.satisfaction = clamp(state.factions.eunuch.satisfaction - 5, 0, 100)
            events.push('京营清核遭猛烈反噬！勋贵与监军藏匿空饷名册、暗煽营卒喧哗，三大营整顿陷入停滞！')
            pushReformMemory(
              state,
              ['nobles', 'eunuch'],
              '整顿京师三大营触动勋贵与太监吃空饷命门，遭联手掣肘藏匿账册。',
              7,
            )
            break

          case 'western_firearms':
            state.westernTech = clamp(state.westernTech - 2, 0, 100)
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 4, 0, 100)
            events.push('守旧清流借端弹劾火器局“耗银糜费”，工部胥吏趁机拖延铜铁供给，西学改制受阻！')
            break
        }
        continue
      } else {
        // Crawls slowly under heavy resistance
        const crawl = Math.max(2, Math.round(5 * efficiency))
        reform.progress = clamp(reform.progress + crawl, 0, 100)
        events.push(
          `「${reform.name}」阻力高企（${reform.resistance}），有司敷衍拖延，本季仅缓进 +${crawl}%（宜妥协降阻或铁腕破局）。`,
        )
      }
    } else {
      // Healthy quarterly momentum: takes ~4-5 quarters combined with decrees
      const activePushingCount = Object.values(state.reforms).filter((r) => r.status === 'pushing').length
      const multiReformDrag = Math.max(0, activePushingCount - 1) * 3
      const gain = Math.max(4, Math.round(8 * efficiency))
      reform.progress = clamp(reform.progress + gain, 0, 100)
      reform.resistance = clamp(reform.resistance + 3 + multiReformDrag, 0, 100)
    }

    if (reform.progress >= 100) {
      const doneMsg = activateReformBenefits(state, id)
      events.push(`【变法告成】${doneMsg}！`)
    }
  }
}
