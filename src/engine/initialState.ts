import { assembleTurnMemorials } from '../data/fallbackMemorials'
import { createInitialMinisters } from '../data/ministers'
import { computeCorruptionRate, computeExecutionEfficiency } from './actions'
import { formatImperialDate, getClimateForTurn, turnToDate } from './dateUtils'
import { applyMandateToState } from './mandates'
import { CURRENT_SAVE_VERSION } from './migrate'
import { unpaidWages } from './payroll'
import { createInitialReforms } from './reforms'
import { restoreMinisterFates } from './personnel'
import { applyScenarioPreset, scenarioFunds } from './scenarios'
import { buildTurnSnapshot, calculateActionPoints } from './turnResolver'
import type { Difficulty, GameState, ImperialMandateId, ScenarioId } from './types'
import {
  computeGrainCanalHealth,
  computeRebelSoil,
  createInitialRebelCampaign,
  createInitialRivals,
} from './warfare'

export function createInitialGameState(
  difficulty: Difficulty = 'standard',
  mandate: ImperialMandateId = 'canonical_crisis',
  ironman = false,
  scenarioId: ScenarioId = 'tianqi_accession',
): GameState {
  const turn = 1
  const { year, season } = turnToDate(turn)
  const climate = getClimateForTurn(turn)
  const ministers = createInitialMinisters()
  const isHell = difficulty === 'hell'

  const baseState: GameState = {
    version: CURRENT_SAVE_VERSION,
    difficulty,
    mandate,
    ironman,
    scenarioId,
    turn,
    maxTurns: 80, // Up to Chongzhen Year 20 (1647) if surviving past 1644
    year,
    season,
    climateSeverity: climate.severity,
    actionPoints: 3,
    maxActionPoints: 3,

    fiscal: {
      ...scenarioFunds(scenarioId, difficulty),
      sanxiangLevel: 1, // 开局已有万历末年至天启的辽饷
      maritimeTradeOpen: false,
      commercialTaxActive: false,
      westernFirearmsActive: false,
      clanStipendCutActive: false,
      jingyingOverhaulActive: false,
      paperMoneyInflation: 0,
      corruptionRate: 0.28,
      lastQuarterIncome: 0,
      lastQuarterExpense: 0,
      lastQuarterLeak: 0,
    },

    emperor: {
      diligence: 72,
      suspicion: isHell ? 36 : 26,
      stubbornness: isHell ? 34 : 25,
      prestige: isHell ? 46 : 54,
      health: 92,
    },

    peopleMorale: isHell ? 46 : 54,
    chillingEffect: 24,
    qingPressure: isHell ? 52 : 42,
    rebelStrength: isHell ? 26 : 18,
    westernTech: 12,
    southernPrep: 10,
    peaceProgress: 0,
    secretPeaceActive: false,

    // V2.5 Deep Systems
    grainCanalHealth: isHell ? 70 : 74,
    executionEfficiency: 0.73,
    reforms: createInitialReforms(),
    rebelCampaign: createInitialRebelCampaign(difficulty),
    courtMemories: [],
    triggeredSideMemorialIds: [],

    // V3.0 Geopolitics, Dual-Rebel & Decisive Battles
    zhangXianzhongThreat: isHell ? 18 : 12,
    externalPowers: {
      koreaPidao: 46,
      zhengFleet: 26,
      macauGuns: 22,
    },
    resolvedBattleIds: [],
    activeBattle: null,

    // V3.2 Event Chains & Saved Battle Reports
    activeEventChains: [],
    completedEventChainIds: [],
    battleReports: [],

    factions: {
      donglin: {
        id: 'donglin',
        name: '东林士大夫',
        shortName: '东林党',
        description: '掌控江南舆论与文官清议，长于地方漕粮，痛恨厂卫与商税。',
        influence: 42,
        satisfaction: 48,
      },
      eunuch: {
        id: 'eunuch',
        name: '阉党与厂卫',
        shortName: '厂卫阉党',
        description: '掌管宫禁，擅密查情报与抄家办脏活，然贪墨严重。',
        influence: 68,
        satisfaction: 52,
      },
      nobles: {
        id: 'nobles',
        name: '勋贵与宗室',
        shortName: '勋贵宗室',
        description: '把持京营与万顷皇庄田产，极吝惜家财，触其利益则敷衍误国。',
        influence: 52,
        satisfaction: 58,
      },
      pragmatists: {
        id: 'pragmatists',
        name: '实干与边军派',
        shortName: '实干边军',
        description: '重实务的文臣与边军将领，缺党羽靠山而易遭弹劾。',
        influence: 46,
        satisfaction: 56,
      },
    },

    regions: {
      liaodong: {
        id: 'liaodong',
        name: '辽东关宁防线',
        shortName: '辽东',
        control: isHell ? 58 : 66,
        disaster: 32,
        taxBase: 14,
        rebelPresence: 5,
        qingThreat: isHell ? 52 : 42,
      },
      jingji: {
        id: 'jingji',
        name: '京畿与北直隶',
        shortName: '京畿',
        control: isHell ? 78 : 84,
        disaster: 26,
        taxBase: 36,
        rebelPresence: 8,
        qingThreat: 22,
      },
      central: {
        id: 'central',
        name: '陕西与中原诸省',
        shortName: '陕豫中原',
        control: isHell ? 62 : 70,
        disaster: isHell ? 48 : 38,
        taxBase: 48,
        rebelPresence: isHell ? 28 : 18,
        qingThreat: 0,
      },
      jiangnan: {
        id: 'jiangnan',
        name: '江南财赋重地',
        shortName: '江南',
        control: 88,
        disaster: 14,
        taxBase: 108,
        rebelPresence: 4,
        qingThreat: 0,
      },
      nanjing: {
        id: 'nanjing',
        name: '南京留都',
        shortName: '南京',
        control: 82,
        disaster: 12,
        taxBase: 42,
        rebelPresence: 2,
        qingThreat: 0,
      },
    },

    armies: {
      guanning: {
        id: 'guanning',
        name: '关宁铁骑',
        shortName: '关宁军',
        region: 'liaodong',
        commanderOffice: 'liaodong_commander',
        strength: isHell ? 68 : 74,
        quarterlyCost: 38,
        arrearsMonths: isHell ? 4 : 3,
        loyalty: 66,
        morale: 68,
        inTransitTo: null,
        transitTurnsLeft: 0,
        supplyStatus: 'supplied',
      },
      qinjun: {
        id: 'qinjun',
        name: '秦军与天雄营',
        shortName: '秦军',
        region: 'central',
        commanderOffice: 'rebel_commander',
        strength: isHell ? 56 : 62,
        quarterlyCost: 24,
        arrearsMonths: isHell ? 3 : 2,
        loyalty: 70,
        morale: 64,
        inTransitTo: null,
        transitTurnsLeft: 0,
        supplyStatus: 'supplied',
      },
      jingying: {
        id: 'jingying',
        name: '京师三大营',
        shortName: '京营',
        region: 'jingji',
        commanderOffice: 'war',
        strength: 42,
        quarterlyCost: 18,
        arrearsMonths: 2,
        loyalty: 52,
        morale: 44,
        inTransitTo: null,
        transitTurnsLeft: 0,
        supplyStatus: 'supplied',
      },
      militia: {
        id: 'militia',
        name: '江南留都卫所',
        shortName: '留都卫所',
        region: 'nanjing',
        commanderOffice: 'war',
        strength: 48,
        quarterlyCost: 10,
        arrearsMonths: 1,
        loyalty: 62,
        morale: 56,
        inTransitTo: null,
        transitTurnsLeft: 0,
        supplyStatus: 'supplied',
      },
    },

    ministers,
    offices: {
      grand_secretary: 'huang_liji',
      revenue: 'bi_ziyan',
      war: 'cui_chengxiu',
      liaodong_commander: 'yuan_chonghuan',
      rebel_commander: 'yang_he',
      director_ceremonial: 'wei_zhongxian',
    },

    flags: {},
    triggeredEventIds: [],

    memorials: [],
    pregeneratedMemorials: [],
    chronicle: [
      {
        id: 'init_accession',
        turn: 1,
        dateLabel: formatImperialDate(1),
        category: 'historical',
        text: '天启七年八月，熹宗崩，信王朱由检入继大统，改明年为崇祯元年。此时内有魏忠贤专权，外有建奴窥边、陕北旱象初露，大明风雨飘摇。',
      },
    ],
    gazette: [
      {
        source: '京师茶坊',
        text: '茶客压低嗓门议论：“新皇爷才十七岁，不知镇不镇得住九千岁魏公公？”',
      },
      {
        source: '江南清议',
        text: '东林残存士子焚香北望，翘首盼新君早清阉党逆案。',
      },
      {
        source: '九边军谣',
        text: '宁远城头风雪渐起，关宁军卒数着欠饷账本盼新朝开恩发饷。',
      },
    ],
    lastQuarterSummary: null,
    customRescriptHistory: [],
    executedMinisterNames: [],
    ending: null,
    aiBiography: null,
  }

  // Compute baseline Grand Canal health before layering mandate & scenario modifiers
  baseState.grainCanalHealth = computeGrainCanalHealth(baseState)
  applyScenarioPreset(baseState, scenarioId)
  applyMandateToState(baseState, mandate)
  for (const army of Object.values(baseState.armies)) army.unpaidWages = unpaidWages(army)
  restoreMinisterFates(baseState)

  // Compute derived rates and action points after mandate & scenario adjustments
  baseState.fiscal.corruptionRate = computeCorruptionRate(baseState)
  baseState.executionEfficiency = computeExecutionEfficiency(baseState)
  baseState.rivals = createInitialRivals(baseState.turn)
  baseState.rebelSoil = computeRebelSoil(baseState)
  baseState.maxActionPoints = calculateActionPoints(baseState.emperor.diligence, baseState.emperor.health)
  baseState.actionPoints = baseState.maxActionPoints
  baseState.turnHistory = [buildTurnSnapshot(baseState)]

  const assembled = assembleTurnMemorials(baseState)
  baseState.memorials = assembled.memorials
  baseState.triggeredEventIds = Array.from(
    new Set([...baseState.triggeredEventIds, ...assembled.newlyTriggeredEventIds]),
  )
  baseState.triggeredSideMemorialIds = assembled.newlyTriggeredSideMemorialIds ?? []
  if (assembled.newlySpawnedChains.length > 0) {
    baseState.activeEventChains = [
      ...(baseState.activeEventChains ?? []),
      ...assembled.newlySpawnedChains,
    ]
  }

  return baseState
}
