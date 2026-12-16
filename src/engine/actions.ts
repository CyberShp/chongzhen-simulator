import { clamp, formatImperialDate, OFFICE_LABELS } from './dateUtils'
import type {
  ActionTier,
  ExecutionReport,
  GameState,
  OfficeId,
  WhitelistedAction,
} from './types'

const SILVER_TIERS: Record<ActionTier, number> = {
  tiny: 12,
  small: 28,
  medium: 55,
  large: 95,
}

const STAT_TIERS: Record<ActionTier, number> = {
  tiny: 4,
  small: 8,
  medium: 14,
  large: 22,
}

const ARMY_ARREARS_RELIEF: Record<ActionTier, number> = {
  tiny: 1,
  small: 2,
  medium: 4,
  large: 6,
}

export function cloneGameState(state: GameState): GameState {
  return structuredClone(state)
}

export function computeCorruptionRate(state: GameState): number {
  const activeOfficeIds = Object.keys(state.offices) as OfficeId[]
  let totalIntegrity = 0
  let count = 0
  for (const officeId of activeOfficeIds) {
    const mid = state.offices[officeId]
    if (mid && state.ministers[mid]) {
      totalIntegrity += state.ministers[mid].integrity
      count++
    }
  }
  const avgIntegrity = count > 0 ? totalIntegrity / count : 45
  // Higher eunuch influence slightly increases hidden skimming unless integrity is high
  const eunuchFactor = (state.factions.eunuch.influence - 40) * 0.0015
  // High chillingEffect causes passive sabotage / quiet embezzlement
  const chillFactor = state.chillingEffect * 0.0012
  const raw = 0.42 - avgIntegrity * 0.0038 + eunuchFactor + chillFactor
  return Number(clamp(raw, 0.06, 0.52).toFixed(3))
}

export function executeActions(
  baseState: GameState,
  actions: WhitelistedAction[],
  options?: { maxActions?: number },
): ExecutionReport {
  const state = cloneGameState(baseState)
  const effectSummaries: string[] = []
  const warnings: string[] = []
  const limit = options?.maxActions ?? 8
  const safeActions = actions.slice(0, limit)

  for (const action of safeActions) {
    switch (action.type) {
      case 'ALLOCATE_SILVER': {
        const amount = SILVER_TIERS[action.tier]
        const label = action.treasury === 'taicang' ? '太仓' : '内帑'
        if (action.direction === 'spend') {
          const available = state.fiscal[action.treasury]
          if (available >= amount) {
            state.fiscal[action.treasury] = Math.round(available - amount)
            effectSummaries.push(`${label}支出 ${amount} 万两`)
          } else if (available > 0) {
            const actual = Math.round(available)
            state.fiscal[action.treasury] = 0
            state.emperor.prestige = clamp(state.emperor.prestige - 3, 0, 100)
            warnings.push(`${label}银两不足，仅勉强凑出 ${actual} 万两（原拟 ${amount} 万两）`)
            effectSummaries.push(`${label}竭泽支出 ${actual} 万两`)
          } else {
            state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
            warnings.push(`${label}已如洗，无银可拨，圣旨难以落实`)
          }
        } else {
          // Collect silver: capped and subject to corruption leakage if taicang
          const leak =
            action.treasury === 'taicang' ? Math.round(amount * state.fiscal.corruptionRate * 0.5) : 0
          const net = Math.max(5, amount - leak)
          state.fiscal[action.treasury] = Math.round(state.fiscal[action.treasury] + net)
          effectSummaries.push(
            leak > 0 ? `${label}入账 ${net} 万两（官吏中饱 ${leak} 万两）` : `${label}入账 ${net} 万两`,
          )
        }
        break
      }

      case 'TRANSFER_NEITANG_TO_TAICANG': {
        const amount = SILVER_TIERS[action.tier]
        const actual = Math.min(amount, Math.round(state.fiscal.neitang))
        if (actual <= 0) {
          warnings.push('内帑空虚，已无私银可贴补太仓')
        } else {
          state.fiscal.neitang = Math.round(state.fiscal.neitang - actual)
          state.fiscal.taicang = Math.round(state.fiscal.taicang + actual)
          state.emperor.prestige = clamp(state.emperor.prestige + (actual >= 50 ? 4 : 2), 0, 100)
          effectSummaries.push(`发内帑 ${actual} 万两贴补太仓，朝野微感圣恩`)
        }
        break
      }

      case 'ADJUST_SANXIANG': {
        const next = clamp(state.fiscal.sanxiangLevel + action.delta, 0, 3) as 0 | 1 | 2 | 3
        if (next !== state.fiscal.sanxiangLevel) {
          state.fiscal.sanxiangLevel = next
          if (action.delta > 0) {
            state.peopleMorale = clamp(state.peopleMorale - 9, 0, 100)
            state.rebelStrength = clamp(state.rebelStrength + 6, 0, 100)
            effectSummaries.push(`三饷加派升至第 ${next} 级，太仓增收而天下怨沸`)
          } else {
            state.peopleMorale = clamp(state.peopleMorale + 8, 0, 100)
            state.rebelStrength = clamp(state.rebelStrength - 4, 0, 100)
            effectSummaries.push(`减免三饷至第 ${next} 级，民间稍得喘息`)
          }
        }
        break
      }

      case 'POLICY_TOGGLE': {
        if (action.policy === 'maritime_trade') {
          state.fiscal.maritimeTradeOpen = action.value
          if (action.value) {
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 8, 0, 100)
            state.westernTech = clamp(state.westernTech + 8, 0, 100)
            effectSummaries.push('开海弛禁征商税，江南海商雀跃，礼教士林颇有微词')
          } else {
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction + 5, 0, 100)
            effectSummaries.push('重申海禁，东南商税骤减')
          }
        } else if (action.policy === 'commercial_tax') {
          state.fiscal.commercialTaxActive = action.value
          if (action.value) {
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 14, 0, 100)
            state.factions.nobles.satisfaction = clamp(state.factions.nobles.satisfaction - 10, 0, 100)
            effectSummaries.push('强推江南商税与清丈田亩，东林与勋贵一片哗然')
          } else {
            state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction + 8, 0, 100)
            effectSummaries.push('暂缓商税改制，江南士绅松了一口气')
          }
        } else if (action.policy === 'western_firearms') {
          state.fiscal.westernFirearmsActive = action.value
          if (action.value) {
            state.westernTech = clamp(state.westernTech + 14, 0, 100)
            effectSummaries.push('敕令徐光启一脉铸造红夷大炮、译习泰西火器农政')
          } else {
            effectSummaries.push('暂停西学火器局经费')
          }
        } else if (action.policy === 'secret_peace') {
          state.secretPeaceActive = action.value
          if (action.value) {
            state.peaceProgress = clamp(state.peaceProgress + 16, 0, 100)
            state.qingPressure = clamp(state.qingPressure - 6, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige - 6, 0, 100)
            effectSummaries.push('密遣使臣赴关外试探议和（若走漏风声，清议必沸）')
          } else {
            effectSummaries.push('断绝关外秘密和议，重申誓不与建奴两立')
          }
        } else if (action.policy === 'southern_prep') {
          if (action.value) {
            state.southernPrep = clamp(state.southernPrep + 18, 0, 100)
            state.regions.nanjing.control = clamp(state.regions.nanjing.control + 8, 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige - 5, 0, 100)
            effectSummaries.push('暗中整备南京留都粮秣船只与行宫，京师流言渐起')
          } else {
            state.southernPrep = clamp(state.southernPrep - 10, 0, 100)
            effectSummaries.push('严斥南迁之议，明示君王死社稷')
          }
        } else if (action.policy === 'issue_paper_money') {
          if (action.value) {
            state.fiscal.taicang = Math.round(state.fiscal.taicang + 60)
            state.fiscal.paperMoneyInflation = clamp(state.fiscal.paperMoneyInflation + 24, 0, 100)
            state.peopleMorale = clamp(state.peopleMorale - 8, 0, 100)
            effectSummaries.push('强行颁行大明宝钞应急，太仓暂得 60 万两折银，然市井物价飞涨')
          }
        }
        break
      }

      case 'RELIEF_DISASTER': {
        const region = state.regions[action.region]
        const cost = Math.round(SILVER_TIERS[action.tier] * 0.7)
        const reliefPower = STAT_TIERS[action.tier] + 4
        const paid = Math.min(cost, Math.round(state.fiscal.taicang))
        const ratio = cost > 0 ? paid / cost : 1
        state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)
        const effPower = Math.max(4, Math.round(reliefPower * Math.max(0.35, ratio) * (1 - state.fiscal.corruptionRate * 0.45)))
        region.disaster = clamp(region.disaster - effPower, 0, 100)
        region.control = clamp(region.control + Math.round(effPower * 0.45), 0, 100)
        state.peopleMorale = clamp(state.peopleMorale + Math.round(effPower * 0.5), 0, 100)
        if (action.region === 'central') {
          state.rebelStrength = clamp(state.rebelStrength - Math.round(effPower * 0.4), 0, 100)
        }
        effectSummaries.push(
          `${region.shortName}放粮赈灾（拨银 ${paid} 万两），灾情缓解 ${effPower} 点`,
        )
        if (paid < cost) {
          warnings.push(`太仓银两不足，${region.shortName}赈灾银未能足额拨付`)
        }
        break
      }

      case 'FUND_ARMY': {
        const army = state.armies[action.army]
        const cost = Math.round(SILVER_TIERS[action.tier] * 0.8)
        const paid = Math.min(cost, Math.round(state.fiscal.taicang))
        state.fiscal.taicang = Math.round(state.fiscal.taicang - paid)
        const ratio = cost > 0 ? paid / cost : 1
        const arrearsCut = Math.max(1, Math.round(ARMY_ARREARS_RELIEF[action.tier] * Math.max(0.3, ratio)))
        army.arrearsMonths = clamp(army.arrearsMonths - arrearsCut, 0, 18)
        army.morale = clamp(army.morale + Math.round(STAT_TIERS[action.tier] * Math.max(0.4, ratio)), 0, 100)
        army.loyalty = clamp(army.loyalty + Math.round(STAT_TIERS[action.tier] * 0.6 * Math.max(0.4, ratio)), 0, 100)
        army.strength = clamp(army.strength + Math.round(STAT_TIERS[action.tier] * 0.4 * Math.max(0.4, ratio)), 0, 100)
        effectSummaries.push(`拨付${army.shortName}军饷 ${paid} 万两，欠饷减 ${arrearsCut} 月，军心振奋`)
        if (paid < cost) {
          warnings.push(`太仓拮据，${army.shortName}仅获部分补饷`)
        }
        break
      }

      case 'MILITARY_OPERATION': {
        const power = STAT_TIERS[action.tier]
        if (action.target === 'qing') {
          const army = state.armies.guanning
          const commanderId = state.offices.liaodong_commander
          const cmdAbility = commanderId && state.ministers[commanderId] ? state.ministers[commanderId].ability : 45
          const techBonus = Math.round(state.westernTech * 0.12)
          const effective = Math.round((army.strength * 0.55 + cmdAbility * 0.45 + techBonus) / 10)
          if (action.stance === 'attack') {
            // High risk / high reward offensive against Jurchen/Qing
            if (effective >= 7 && army.arrearsMonths <= 4) {
              state.qingPressure = clamp(state.qingPressure - (power + 4), 0, 100)
              state.regions.liaodong.control = clamp(state.regions.liaodong.control + power, 0, 100)
              army.strength = clamp(army.strength - 6, 10, 100)
              state.emperor.prestige = clamp(state.emperor.prestige + 6, 0, 100)
              effectSummaries.push(`关宁军出塞决战奏捷，后金威势挫损 ${power + 4} 点`)
            } else {
              state.qingPressure = clamp(state.qingPressure + 8, 0, 100)
              army.strength = clamp(army.strength - 14, 10, 100)
              army.morale = clamp(army.morale - 12, 0, 100)
              state.emperor.suspicion = clamp(state.emperor.suspicion + 7, 0, 100)
              effectSummaries.push(`辽东轻进失利，关宁折损惨重，建奴气焰更炽`)
            }
          } else if (action.stance === 'defend') {
            state.regions.liaodong.control = clamp(state.regions.liaodong.control + Math.round(power * 0.6), 0, 100)
            state.qingPressure = clamp(state.qingPressure - Math.round(power * 0.55), 0, 100)
            army.morale = clamp(army.morale + 4, 0, 100)
            effectSummaries.push(`敕令关宁凭坚城大炮稳守，辽东防线趋稳`)
          } else {
            state.peaceProgress = clamp(state.peaceProgress + power, 0, 100)
            state.qingPressure = clamp(state.qingPressure - Math.round(power * 0.6), 0, 100)
            state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
            effectSummaries.push(`边关暗通款曲暂缓兵锋，然士林微辞渐起`)
          }
        } else {
          // Rebels in central China
          const army = state.armies.qinjun
          const commanderId = state.offices.rebel_commander
          const cmdAbility = commanderId && state.ministers[commanderId] ? state.ministers[commanderId].ability : 45
          if (action.stance === 'attack') {
            const winScore = army.strength * 0.5 + cmdAbility * 0.5 - army.arrearsMonths * 3
            if (winScore >= 52) {
              state.rebelStrength = clamp(state.rebelStrength - (power + 5), 0, 100)
              state.regions.central.rebelPresence = clamp(state.regions.central.rebelPresence - power, 0, 100)
              state.regions.central.control = clamp(state.regions.central.control + Math.round(power * 0.7), 0, 100)
              army.strength = clamp(army.strength - 5, 10, 100)
              effectSummaries.push(`官军合围剿贼大捷，中原流寇声势骤减 ${power + 5} 点`)
            } else {
              state.rebelStrength = clamp(state.rebelStrength + 7, 0, 100)
              army.strength = clamp(army.strength - 11, 10, 100)
              army.morale = clamp(army.morale - 10, 0, 100)
              state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
              effectSummaries.push(`中原催战冒进反遭流寇伏击，官军受挫`)
            }
          } else if (action.stance === 'defend') {
            state.regions.central.control = clamp(state.regions.central.control + Math.round(power * 0.6), 0, 100)
            state.rebelStrength = clamp(state.rebelStrength - Math.round(power * 0.45), 0, 100)
            effectSummaries.push(`中原坚壁清野、稳步进剿，流寇难越雷池`)
          } else {
            // Pacify /招抚: works well only if disaster is low or peopleMorale decent
            if (state.regions.central.disaster < 55) {
              state.rebelStrength = clamp(state.rebelStrength - power, 0, 100)
              state.peopleMorale = clamp(state.peopleMorale + 6, 0, 100)
              effectSummaries.push(`行抚贼安民之策，数部饥民受抚归农`)
            } else {
              state.rebelStrength = clamp(state.rebelStrength + 6, 0, 100)
              state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)
              effectSummaries.push(`陕豫饥荒未解，流寇借受抚之机休整坐大、旋即复叛`)
            }
          }
        }
        break
      }

      case 'FACTION_SHIFT': {
        const faction = state.factions[action.faction]
        const delta = STAT_TIERS[action.tier] * action.sign
        faction[action.stat] = clamp(faction[action.stat] + delta, 0, 100)
        const statName = action.stat === 'influence' ? '势力' : '满意度'
        effectSummaries.push(`${faction.shortName}${statName} ${delta > 0 ? '+' : ''}${delta}`)
        break
      }

      case 'DISCIPLINE_MINISTER': {
        let targetId = action.ministerId
        if (!targetId && action.office) {
          targetId = state.offices[action.office] ?? undefined
        }
        const minister = targetId ? state.ministers[targetId] : undefined
        if (!minister) {
          warnings.push('所指臣工不在任上，无从处分')
          break
        }
        const faction = state.factions[minister.faction]
        if (action.measure === 'praise') {
          minister.loyalty = clamp(minister.loyalty + 14, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction + 6, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect - 5, 0, 100)
          effectSummaries.push(`御笔嘉奖${minister.name}，君臣稍得和睦`)
        } else if (action.measure === 'reprimand') {
          minister.loyalty = clamp(minister.loyalty - 8, 0, 100)
          state.emperor.prestige = clamp(state.emperor.prestige + 2, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 4, 0, 100)
          effectSummaries.push(`切责${minister.name}戴罪立功`)
        } else if (action.measure === 'dismiss') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'dismissed'
          minister.loyalty = clamp(minister.loyalty - 18, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction - 10, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 9, 0, 100)
          effectSummaries.push(`罢免${minister.name}官职（朝野寒心 +9）`)
        } else if (action.measure === 'imprison') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'imprisoned'
          minister.loyalty = clamp(minister.loyalty - 35, 0, 100)
          faction.satisfaction = clamp(faction.satisfaction - 16, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 15, 0, 100)
          state.emperor.suspicion = clamp(state.emperor.suspicion + 6, 0, 100)
          effectSummaries.push(`诏锦衣卫拿问${minister.name}下诏狱（朝野寒心 +15）`)
        } else if (action.measure === 'execute') {
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'executed'
          if (!state.executedMinisterNames.includes(minister.name)) {
            state.executedMinisterNames.push(minister.name)
          }
          faction.satisfaction = clamp(faction.satisfaction - 22, 0, 100)
          faction.influence = clamp(faction.influence - 10, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 22, 0, 100)
          state.emperor.suspicion = clamp(state.emperor.suspicion + 10, 0, 100)
          state.emperor.prestige = clamp(state.emperor.prestige + 4, 0, 100)
          effectSummaries.push(`敕令处决${minister.name}以正国法！满朝噤若寒蝉（寒心 +22）`)
        } else if (action.measure === 'confiscate') {
          // Seize corrupt wealth: more silver if low integrity!
          const seized = clamp(Math.round((105 - minister.integrity) * 1.1), 15, 110)
          state.fiscal.neitang = Math.round(state.fiscal.neitang + seized)
          if (minister.office) {
            state.offices[minister.office] = null
            minister.office = null
          }
          minister.status = 'imprisoned'
          faction.satisfaction = clamp(faction.satisfaction - 18, 0, 100)
          state.chillingEffect = clamp(state.chillingEffect + 14, 0, 100)
          effectSummaries.push(`抄没${minister.name}家产，得脏银 ${seized} 万两归入内帑`)
        }
        break
      }

      case 'APPOINT_MINISTER': {
        const minister = state.ministers[action.ministerId]
        if (!minister || minister.status === 'executed' || minister.status === 'dead' || minister.status === 'defected') {
          warnings.push('所拟人选已不可起复')
          break
        }
        const prevId = state.offices[action.office]
        if (prevId && prevId !== minister.id && state.ministers[prevId]) {
          state.ministers[prevId].office = null
          state.ministers[prevId].status = 'idle'
          state.chillingEffect = clamp(state.chillingEffect + 5, 0, 100)
        }
        if (minister.office && minister.office !== action.office) {
          state.offices[minister.office] = null
        }
        minister.office = action.office
        minister.status = 'active'
        minister.loyalty = clamp(minister.loyalty + 8, 0, 100)
        state.offices[action.office] = minister.id
        state.factions[minister.faction].influence = clamp(state.factions[minister.faction].influence + 5, 0, 100)
        state.factions[minister.faction].satisfaction = clamp(state.factions[minister.faction].satisfaction + 6, 0, 100)
        effectSummaries.push(`任命${minister.name}出任${OFFICE_LABELS[action.office]}`)
        break
      }

      case 'LAUNCH_SECRET_AUDIT': {
        const cost = action.costNeitang === false ? 0 : 8
        if (cost > 0 && state.fiscal.neitang >= cost) {
          state.fiscal.neitang = Math.round(state.fiscal.neitang - cost)
        }
        state.emperor.suspicion = clamp(state.emperor.suspicion + 5, 0, 100)
        state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 6, 0, 100)
        state.factions.eunuch.influence = clamp(state.factions.eunuch.influence + 4, 0, 100)
        effectSummaries.push(`敕令东厂锦衣卫密查「${action.targetDesc}」（猜忌 +5，东林不满）`)
        break
      }

      case 'ADJUST_GLOBAL': {
        const delta = STAT_TIERS[action.tier] * action.sign
        const labels: Record<typeof action.stat, string> = {
          peopleMorale: '天下民心',
          chillingEffect: '朝野寒心',
          qingPressure: '后金威胁',
          rebelStrength: '流寇声势',
          westernTech: '西学火器进度',
          southernPrep: '南迁筹备',
          peaceProgress: '秘密议和进度',
        }
        state[action.stat] = clamp(state[action.stat] + delta, 0, 100)
        effectSummaries.push(`${labels[action.stat]} ${delta > 0 ? '+' : ''}${delta}`)
        break
      }

      case 'EMPEROR_TRAIT': {
        // Strict anti-cheat clamp [-10, +10]
        const clampedDelta = clamp(Math.round(action.delta), -10, 10)
        const labels: Record<typeof action.trait, string> = {
          diligence: '勤政',
          suspicion: '猜忌',
          stubbornness: '刚愎',
          prestige: '威望',
          health: '龙体',
        }
        state.emperor[action.trait] = clamp(state.emperor[action.trait] + clampedDelta, 0, 100)
        if (clampedDelta !== 0) {
          effectSummaries.push(`${labels[action.trait]} ${clampedDelta > 0 ? '+' : ''}${clampedDelta}`)
        }
        break
      }

      case 'SET_FLAG': {
        state.flags[action.flag] = action.value
        break
      }
    }
  }

  state.fiscal.corruptionRate = computeCorruptionRate(state)

  // Add a compact chronicle entry if warnings occurred
  if (warnings.length > 0) {
    state.chronicle = [
      {
        id: `warn_${state.turn}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        turn: state.turn,
        dateLabel: formatImperialDate(state.turn),
        category: 'fiscal' as const,
        text: warnings[0],
      },
      ...state.chronicle,
    ].slice(0, 160)
  }

  return { state, effectSummaries, warnings }
}
