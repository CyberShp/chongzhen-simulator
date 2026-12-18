import { clamp, formatImperialDate } from './dateUtils'
import { canServe } from './personnel'
import type { GameState, ImperialMandateId, MemoryRecord } from './types'

export interface ImperialMandateDef {
  id: ImperialMandateId
  title: string
  subtitle: string
  tagline: string
  description: string
  bonuses: string[]
  penalties: string[]
  recommendedFor: string
}

export const IMPERIAL_MANDATES: readonly ImperialMandateDef[] = [
  {
    id: 'canonical_crisis',
    title: '原局执政 · 不加修正',
    subtitle: '按所选剧本与难度开局',
    tagline: '沿用剧本原有的钱粮、军备与朝局。',
    description: '不额外调整剧本的初始国势与人物属性。',
    bonuses: ['保留剧本原有钱粮与朝局'],
    penalties: ['无额外银两、兵力或变法进度'],
    recommendedFor: '首次体验所选剧本',
  },
  {
    id: 'fiscal_reformer',
    title: '铁腕理财 · 变法救弊',
    subtitle: '潜邸密研《万历会计录》，誓破漏卮与士绅免税',
    tagline: '携户部密账入主乾清宫，剑指商税清丈与宗禄沉疴。',
    description:
      '你尚在信王府时便密会理财实干之士，彻查江南隐田与宗藩禄米积弊。登基之初虽手握先发改革筹码与额外国库预备银，却也令东林缙绅与诸藩勋贵如临大敌。',
    bonuses: [
      '太仓开局银两 +30 万两，江南漕运命脉 +6，勤政 +6',
      '「江南商税清丈」与「裁减宗室禄米」率先开启且初始进度各达 30%',
      '实干边军派势力 +10、满意度 +8',
    ],
    penalties: [
      '东林党与勋贵宗室开局警觉，满意度各 -12',
      '商税与宗禄变法初始阻力各 +14，帝王刚愎 +6',
    ],
    recommendedFor: '走开源变法路线、彻底摆脱三饷恶性循环',
  },
  {
    id: 'western_enlightenment',
    title: '泰西实学 · 火器维新',
    subtitle: '密契徐光启一脉，志在红夷巨炮与开海农政',
    tagline: '力排华夷迂论，欲借西洋火器、甘薯水利与南洋海贸再造帝国。',
    description:
      '你在潜邸便与徐光启论道历算火器，深信唯有泰西实学与开海通商方能抵御小冰河严冬与后金铁骑。关宁炮营已获先手筹备，但守旧清流正磨刀霍霍伺机弹劾。',
    bonuses: [
      '西学火器进度 +22，关宁铁骑战力 +6',
      '「西学火器农政」率先开启（初始进度 40%），「东南开海征商」初始进度 25%',
      '实干边军派势力 +12、满意度 +10，徐光启在世且未离朝时忠诚 +6',
    ],
    penalties: [
      '太仓拨炮局经费至多 12 万两（保留 10 万两），威望 -4',
      '东林守旧派斥为奇技淫巧（满意度 -10），两项变法初始阻力各 +10',
    ],
    recommendedFor: '冲刺「西学东渐·火器维新」或「东宁天子」路线',
  },
  {
    id: 'iron_eunuch_purge',
    title: '雷霆除珰 · 太祖遗风',
    subtitle: '深藏洪武铁血心肠，以王承恩暗布宫禁罗网',
    tagline: '不动声色先收京营内帑，誓以雷霆酷烈重塑皇纲与军纪。',
    description:
      '你早借信王旧仆王承恩暗中结纳忠谨内侍、摸清京营吃空饷底细，并自潜邸筹措丰厚私蓄。威势虽盛、除珰如臂使指，然杀伐之气过重，朝堂上下未战先寒。',
    bonuses: [
      '内帑私银 +45 万两，天子威望 +10',
      '阉党开局势力 -16，京师三大营战力 +8、忠诚 +10，王承恩在朝时忠诚满值',
      '「整顿京师三大营」率先开启（初始进度 30%）',
    ],
    penalties: [
      '帝王猜忌 +14、刚愎 +8，朝野寒心开局 +14',
      '阉党满意度 -20，东林满意度 -8，整顿京营阻力 +10',
    ],
    recommendedFor: '强硬反腐、整顿京营或冲刺「洪武再世」路线',
  },
  {
    id: 'southern_contingency',
    title: '金陵密计 · 留都备变',
    subtitle: '未雨绸缪固守大运河与南京留都，立于不败之地',
    tagline: '洞悉北疆与小冰河凶险，先筑漕运、江南财赋与东南海师后手。',
    description:
      '你暗判关外与陕北双线必有惊天剧变，登基前便密遣心腹整顿南京留都防务、疏通大运河漕运并暗联东南海商。南国根基深固，但北疆清议已窃窃私语讥你“先谋退步”。',
    bonuses: [
      '南迁筹备 +28，南京掌控 +10、江南掌控 +6，江南漕运命脉 +12',
      '留都卫所战力 +18、士气 +14，太仓 +15 万两、内帑 +15 万两',
      '「东南开海征商」率先开启（初始进度 30%）',
    ],
    penalties: [
      '北疆将士与清议疑心天子南顾：威望 -10、辽东掌控 -6',
      '关外压力 +6，东林满意度 -8',
    ],
    recommendedFor: '稳守漕运生命线、或布局「偏安江左」「东宁天子」',
  },
] as const

export const IMPERIAL_MANDATES_BY_ID: Record<ImperialMandateId, ImperialMandateDef> = {
  canonical_crisis: IMPERIAL_MANDATES[0],
  fiscal_reformer: IMPERIAL_MANDATES[1],
  western_enlightenment: IMPERIAL_MANDATES[2],
  iron_eunuch_purge: IMPERIAL_MANDATES[3],
  southern_contingency: IMPERIAL_MANDATES[4],
}

export function getImperialMandate(id: ImperialMandateId): ImperialMandateDef {
  return IMPERIAL_MANDATES_BY_ID[id] ?? IMPERIAL_MANDATES[0]
}

export function mandateFunds(funds: Pick<GameState['fiscal'], 'taicang' | 'neitang'>, id: ImperialMandateId) {
  const { taicang, neitang } = funds
  switch (id) {
    case 'canonical_crisis':
      return { taicang, neitang }
    case 'fiscal_reformer':
      return { taicang: taicang + 30, neitang }
    case 'western_enlightenment':
      return { taicang: Math.max(10, taicang - 12), neitang }
    case 'iron_eunuch_purge':
      return { taicang, neitang: neitang + 45 }
    case 'southern_contingency':
      return { taicang: taicang + 15, neitang: neitang + 15 }
  }
}

function addMandateNote(
  state: GameState,
  chronicleText: string,
  memory?: Omit<MemoryRecord, 'id' | 'turn' | 'dateLabel'>,
): void {
  const dateLabel = formatImperialDate(state.turn)
  state.chronicle = [
    {
      id: `mandate_${state.mandate}_${state.turn}`,
      turn: state.turn,
      dateLabel,
      category: 'historical' as const,
      text: chronicleText,
    },
    ...state.chronicle,
  ].slice(0, 160)

  if (memory) {
    state.courtMemories = [
      {
        id: `mem_mandate_${state.mandate}_${state.turn}`,
        turn: state.turn,
        dateLabel,
        ...memory,
        involvedIds: memory.involvedIds.filter((id) => !state.ministers[id] || canServe(state.ministers[id], state.turn)),
      },
      ...state.courtMemories,
    ].slice(0, 60)
  }
}

/**
 * Applies the selected starting mandate ("先帝遗诏 / 潜邸密志") directly to a fresh GameState.
 * Leaves Wei Zhongxian and Turn 1 historical offices intact so Turn 1 historical events trigger cleanly.
 */
export function applyMandateToState(state: GameState, mandateId: ImperialMandateId): GameState {
  state.mandate = mandateId
  Object.assign(state.fiscal, mandateFunds(state.fiscal, mandateId))

  switch (mandateId) {
    case 'canonical_crisis': {
      state.flags.mandate_canonical_crisis = true
      return state
    }

    case 'fiscal_reformer': {
      state.grainCanalHealth = clamp(state.grainCanalHealth + 6, 0, 100)
      state.emperor.diligence = clamp(state.emperor.diligence + 6, 0, 100)
      state.emperor.stubbornness = clamp(state.emperor.stubbornness + 6, 0, 100)

      state.factions.pragmatists.influence = clamp(state.factions.pragmatists.influence + 10, 0, 100)
      state.factions.pragmatists.satisfaction = clamp(state.factions.pragmatists.satisfaction + 8, 0, 100)
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 12, 0, 100)
      state.factions.nobles.satisfaction = clamp(state.factions.nobles.satisfaction - 12, 0, 100)

      state.reforms.commercial_tax.status = 'pushing'
      state.reforms.commercial_tax.progress = 30
      state.reforms.commercial_tax.resistance = clamp(state.reforms.commercial_tax.resistance + 14, 0, 100)

      state.reforms.clan_stipend_cut.status = 'pushing'
      state.reforms.clan_stipend_cut.progress = 30
      state.reforms.clan_stipend_cut.resistance = clamp(state.reforms.clan_stipend_cut.resistance + 14, 0, 100)

      state.flags.mandate_fiscal_reformer = true
      addMandateNote(
        state,
        '【潜邸密志·铁腕理财】帝展潜邸密账，敕令筹议江南商税清丈与裁减宗禄，东林缙绅与勋贵宗室闻风色变。',
        {
          kind: 'reform_clash',
          involvedIds: ['donglin', 'nobles', 'bi_ziyan'],
          summary: '帝在潜邸便立志清丈江南商税、裁减宗室禄米，与江南士绅及勋贵埋下深隙。',
          weight: 6,
        },
      )
      return state
    }

    case 'western_enlightenment': {
      state.westernTech = clamp(state.westernTech + 22, 0, 100)
      state.armies.guanning.strength = clamp(state.armies.guanning.strength + 6, 0, 100)
      state.emperor.prestige = clamp(state.emperor.prestige - 4, 0, 100)

      state.factions.pragmatists.influence = clamp(state.factions.pragmatists.influence + 12, 0, 100)
      state.factions.pragmatists.satisfaction = clamp(state.factions.pragmatists.satisfaction + 10, 0, 100)
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 10, 0, 100)

      if (canServe(state.ministers.xu_guangqi, state.turn)) {
        state.ministers.xu_guangqi.loyalty = clamp(state.ministers.xu_guangqi.loyalty + 6, 0, 100)
      }

      state.reforms.western_firearms.status = 'pushing'
      state.reforms.western_firearms.progress = 40
      state.reforms.western_firearms.resistance = clamp(state.reforms.western_firearms.resistance + 10, 0, 100)

      state.reforms.maritime_trade.status = 'pushing'
      state.reforms.maritime_trade.progress = 25
      state.reforms.maritime_trade.resistance = clamp(state.reforms.maritime_trade.resistance + 10, 0, 100)

      state.flags.mandate_western_enlightenment = true
      addMandateNote(
        state,
        '【潜邸密志·泰西实学】帝在藩邸素重徐光启火器农政之学，今拨银铸炮、议开海贸，守旧清流侧目非议。',
        {
          kind: 'reform_clash',
          involvedIds: ['xu_guangqi', 'donglin', 'pragmatists'],
          summary: '帝力推西学红夷火器与东南开海，实干派振奋而守旧士林暗斥其轻变祖制。',
          weight: 6,
        },
      )
      return state
    }

    case 'iron_eunuch_purge': {
      state.emperor.prestige = clamp(state.emperor.prestige + 10, 0, 100)
      state.emperor.suspicion = clamp(state.emperor.suspicion + 14, 0, 100)
      state.emperor.stubbornness = clamp(state.emperor.stubbornness + 8, 0, 100)
      state.chillingEffect = clamp(state.chillingEffect + 14, 0, 100)

      state.factions.eunuch.influence = clamp(state.factions.eunuch.influence - 16, 0, 100)
      state.factions.eunuch.satisfaction = clamp(state.factions.eunuch.satisfaction - 20, 0, 100)
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 8, 0, 100)

      state.armies.jingying.strength = clamp(state.armies.jingying.strength + 8, 0, 100)
      state.armies.jingying.loyalty = clamp(state.armies.jingying.loyalty + 10, 0, 100)
      if (canServe(state.ministers.wang_chengen, state.turn)) {
        state.ministers.wang_chengen.loyalty = 100
      }

      state.reforms.jingying_overhaul.status = 'pushing'
      state.reforms.jingying_overhaul.progress = 30
      state.reforms.jingying_overhaul.resistance = clamp(state.reforms.jingying_overhaul.resistance + 10, 0, 100)

      state.flags.mandate_iron_eunuch_purge = true
      addMandateNote(
        state,
        '【潜邸密志·雷霆除珰】帝早蓄太祖铁血之志，密令王承恩整备内帑与京营耳目，阉党惊惶而外廷亦凛然畏威。',
        {
          kind: 'factional_purge',
          involvedIds: ['eunuch', 'donglin', 'wang_chengen'],
          summary: '帝显露洪武酷烈气象，朝堂内外人人自危、寒气暗生。',
          weight: 7,
        },
      )
      return state
    }

    case 'southern_contingency': {
      state.southernPrep = clamp(state.southernPrep + 28, 0, 100)
      state.regions.nanjing.control = clamp(state.regions.nanjing.control + 10, 0, 100)
      state.regions.jiangnan.control = clamp(state.regions.jiangnan.control + 6, 0, 100)
      state.grainCanalHealth = clamp(state.grainCanalHealth + 12, 0, 100)

      state.armies.militia.strength = clamp(state.armies.militia.strength + 18, 0, 100)
      state.armies.militia.morale = clamp(state.armies.militia.morale + 14, 0, 100)

      state.emperor.prestige = clamp(state.emperor.prestige - 10, 0, 100)
      state.regions.liaodong.control = clamp(state.regions.liaodong.control - 6, 0, 100)
      state.qingPressure = clamp(state.qingPressure + 6, 0, 100)
      state.regions.liaodong.qingThreat = state.qingPressure
      state.factions.donglin.satisfaction = clamp(state.factions.donglin.satisfaction - 8, 0, 100)

      state.reforms.maritime_trade.status = 'pushing'
      state.reforms.maritime_trade.progress = 30

      state.flags.mandate_southern_contingency = true
      addMandateNote(
        state,
        '【潜邸密志·金陵密计】帝预忧北疆与灾荒不可测，暗固大运河漕运与南京留都卫所，北地清议颇有微词。',
        {
          kind: 'reform_clash',
          involvedIds: ['donglin', 'pragmatists'],
          summary: '帝密筹南京留都防务与东南海贸，朝野私议圣上似有南顾避险之心。',
          weight: 6,
        },
      )
      return state
    }
  }
}
