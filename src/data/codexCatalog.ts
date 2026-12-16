import type { ArmyId, EndingId, EndingResult, GameState, RegionId } from '../engine/types'

export type EndingTier = EndingResult['tier']

export type AchievementRarity = 'common' | 'rare' | 'legendary'

export interface EndingCatalogEntry {
  id: EndingId
  title: string
  subtitle: string
  tier: EndingTier
  templeName: string
  unlockHint: string
  historicalNote: string
}

export interface AchievementDef {
  id: string
  title: string
  description: string
  rarity: AchievementRarity
  check: (state: GameState) => boolean
}

export const ENDING_TIER_LABELS: Record<EndingTier, string> = {
  triumph: '中兴大捷',
  secret: '青史奇局',
  bittersweet: '苦撑存续',
  satire: '朝堂讽喻',
  tragic: '悲壮落幕',
}

export const ACHIEVEMENT_RARITY_LABELS: Record<AchievementRarity, string> = {
  common: '凡品',
  rare: '名世',
  legendary: '青史绝响',
}

/**
 * Complete catalog of all 10 endings in 《崇祯模拟器》 for multi-run codex collection.
 */
export const ENDINGS_CATALOG: EndingCatalogEntry[] = [
  {
    id: 'chongzhen_revival',
    title: '崇祯中兴·再造大明',
    subtitle: '熬过小冰河严冬，重开大明盛世新章',
    tier: 'triumph',
    templeName: '兴宗 · 圣毅皇帝',
    unlockHint:
      '挺过崇祯十七年春（第 67 季）且流寇未抵京师城下：满足经典中兴（后金 ≤ 35、流寇 ≤ 25、民心 ≥ 60、太仓 ≥ 60 万两），或变法中兴（颁行 ≥ 3 项中兴变法、后金 ≤ 45、流寇 ≤ 35、民心 ≥ 52、漕运 ≥ 50）；亦可苦守至崇祯二十年（第 80 季）稳住双线。',
    historicalNote:
      '明季之亡，亡于小冰河连岁奇荒、财政漏卮与双线拉扯共振。欲成中兴，非靠一纸苛严罪己诏，而在开源替代三饷、信赏必罚而能容实干之臣。',
  },
  {
    id: 'western_modernization',
    title: '西学东渐·火器维新',
    subtitle: '红夷巨炮护山河，大明提前推开近代化之门',
    tier: 'triumph',
    templeName: '文宗 · 宪皇帝',
    unlockHint:
      '挺过崇祯十七年春（第 67 季），开放东南海贸且西学火器进度 ≥ 88、后金 ≤ 45、流寇 ≤ 35；或颁行「西学火器农政」与「东南开海征商」双变法且西学 ≥ 84、后金 ≤ 48、流寇 ≤ 38。',
    historicalNote:
      '崇祯年间本是泰西历算、红夷大炮与《天工开物》初汇中原之机。惜史实困于国库干涸与华夷清议；若天子肯开海通商、以器学立国，东亚近代史或将改写。',
  },
  {
    id: 'hongwu_reborn',
    title: '太祖附体·洪武再世',
    subtitle: '“尔等莫不是忘了剥皮实草的祖制？”',
    tier: 'secret',
    templeName: '烈宗 · 威武皇帝',
    unlockHint:
      '挺过崇祯十七年春（第 67 季），单局诛杀至少 3 名重臣（或诛杀与下狱合计 ≥ 5 人），保持猜忌 ≥ 68、威望 ≥ 66、朝野寒心 ≥ 58，同时稳住北疆（后金 ≤ 55）与中原（流寇 ≤ 45）。',
    historicalNote:
      '崇祯素怀太祖洪武之志，十七年间换相五十、戮督师七人，却缺朱元璋开国时的军功班底与绝对控制。此局乃极权铁腕赌赢国运之异数，威慑虽成，士林犹颤。',
  },
  {
    id: 'dongning_sea',
    title: '漂洋过海·东宁天子',
    subtitle: '陆上山河已碎，沧海尚留大明衣冠',
    tier: 'secret',
    templeName: '海宗 · 靖海皇帝',
    unlockHint:
      '第 28 季后京师倾覆时，已开放东南海贸并完成海上水师伏笔，且漕运 ≥ 40、南迁筹备 ≥ 65、西学火器进度 ≥ 45，于危局中扬帆浮海东渡。',
    historicalNote:
      '晚明东南海商巨舶纵横吕宋、东洋，财力远胜疲敝内陆。当大陆农耕帝国陷于小冰河寒冬，转进沧溟、以海贸续正朔，实乃最具想象力的破局奇路。',
  },
  {
    id: 'chanyuan_peace',
    title: '大明议和·澶渊重演',
    subtitle: '背负骂名签下关外密约，换得中原肃清',
    tier: 'bittersweet',
    templeName: '毅宗 · 睿皇帝',
    unlockHint:
      '崇祯九年之后（第 36 季起），在后金压力仍存（≥ 30）时顶住清议推进关外秘密议和至 ≥ 85，同时彻底肃清中原流寇（流寇声势 ≤ 22、未抵京师城下）且稳守京畿（掌控 ≥ 60）。',
    historicalNote:
      '杨嗣昌、陈新甲皆曾献“外和内剿”之策，却因崇祯惧怕青史骂名而在事泄后挥泪斩臣。忍一时屈辱以救生民，效北宋澶渊故事，方知真政治家之难。',
  },
  {
    id: 'southern_ming',
    title: '偏安江左·南明续命',
    subtitle: '扛住千古骂名，终保半壁江山',
    tier: 'bittersweet',
    templeName: '毅宗 · 康皇帝',
    unlockHint:
      '第 28 季后提前筹备南京留都（南迁筹备 ≥ 70、漕运 ≥ 45、南京掌控 ≥ 55、江南掌控 ≥ 45），在京师失守前毅然南渡；或苦撑至崇祯二十年（第 80 季）而国力未复。',
    historicalNote:
      '甲申春李明睿密请南迁，光时亨大骂清议、群臣互相推诿无人敢担责，遂成煤山死局。若天子早定留都大计、自背骂名渡江，江南财赋犹可撑起半壁正朔。',
  },
  {
    id: 'hollow_court',
    title: '众正盈朝·诸臣误我',
    subtitle: '太仓无一钱，朝堂尽君子',
    tier: 'satire',
    templeName: '思宗 · 端皇帝',
    unlockHint:
      '京师陷落之际，东林势力 ≥ 62 且满意度 ≥ 58、始终未推行江南商税，而太仓银库见底（≤ 25 万两）——满朝清流颂圣，唯独军饷无着。',
    historicalNote:
      '“平日袖手谈心性，临危一死报君王”——更讽刺者，城破之日多有“水太凉”而争递劝进表者。顺从既得利益阶层而不敢触动财税根基，终成“众正盈朝”之黑色寓言。',
  },
  {
    id: 'puppet_emperor',
    title: '傀儡天子·政出厂卫',
    subtitle: '你除掉了魏忠贤，却亲手养出了第二个魏忠贤',
    tier: 'satire',
    templeName: '怀宗 · 愍皇帝',
    unlockHint:
      '第 12 季之后，因猜忌外廷而一再放权近习，致使厂卫阉党势力 ≥ 92 且天子威望跌落至 ≤ 18。',
    historicalNote:
      '崇祯初年以雷霆手腕诛除魏忠贤，天下称快；然晚岁疑外廷文武不可信，复遣高起潜、曹化淳等内臣监军督营。皇权一旦过度倚赖鹰犬，反噬之速往往甚于前朝。',
  },
  {
    id: 'die_for_country',
    title: '君王死社稷·血战德胜门',
    subtitle: '天子守国门，不降不走，以身殉国',
    tier: 'tragic',
    templeName: '烈宗 · 武毅皇帝',
    unlockHint:
      '京师陷落时保持高天子威望（≥ 68）与尚存民心（≥ 52）披甲血战殉国；或勤政过劳直至龙体健康归零，焦劳崩逝于乾清宫御案之前。',
    historicalNote:
      '“天子守国门，君王死社稷”乃大明立国骨气。纵山河倾颓、回天无术，不屈膝、不弃城、以血肉之躯兑现祖宗誓言，虽败犹留凛然正气于青史。',
  },
  {
    id: 'jingshan_tree',
    title: '自挂东南枝·煤山绝响',
    subtitle: '鸣钟无人至，独留王承恩相伴景山',
    tier: 'tragic',
    templeName: '毅宗 · 烈皇帝',
    unlockHint:
      '京畿掌控彻底崩盘（≤ 12）、流寇攻破京师广宁门，或辽东与中原防线被双线击穿，且未满足南迁、出海、众正盈朝或血战德胜门条件，重演甲申煤山悲歌。',
    historicalNote:
      '崇祯十七年三月十九日，百官无一赴朝，帝与王承恩登景山自缢，衣襟血书“任贼分裂朕尸，勿伤百姓一人”。非亡国之君，当亡国之运，令后世读史者长叹不已。',
  },
]

export const ENDINGS_CATALOG_BY_ID: Record<EndingId, EndingCatalogEntry> = {
  chongzhen_revival: ENDINGS_CATALOG[0],
  western_modernization: ENDINGS_CATALOG[1],
  hongwu_reborn: ENDINGS_CATALOG[2],
  dongning_sea: ENDINGS_CATALOG[3],
  chanyuan_peace: ENDINGS_CATALOG[4],
  southern_ming: ENDINGS_CATALOG[5],
  hollow_court: ENDINGS_CATALOG[6],
  puppet_emperor: ENDINGS_CATALOG[7],
  die_for_country: ENDINGS_CATALOG[8],
  jingshan_tree: ENDINGS_CATALOG[9],
}

export function getEndingCatalogEntry(id: EndingId): EndingCatalogEntry {
  return ENDINGS_CATALOG_BY_ID[id]
}

const ARMY_HOME_REGIONS: Record<ArmyId, RegionId> = {
  guanning: 'liaodong',
  qinjun: 'central',
  jingying: 'jingji',
  militia: 'nanjing',
}

const HELL_SURVIVAL_ENDING_IDS: ReadonlySet<EndingId> = new Set<EndingId>([
  'chongzhen_revival',
  'western_modernization',
  'hongwu_reborn',
  'dongning_sea',
  'chanyuan_peace',
  'southern_ming',
])

const AUDIT_EXPOSURE_CHRONICLE_RE =
  /凭(?:厂卫)?密报|密查揭破|借厂卫破|发厂卫尽得|发密报|察知门户诬陷|东厂密查.*识破|锦衣卫.*揭破/

/**
 * 12 curated achievements celebrating late-Ming historical turning points,
 * deep system mastery, and dark humor.
 */
export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  {
    id: 'ach_purge_wei',
    title: '潜龙除珰',
    description: '登基伊始不动声色剪除九千岁魏忠贤，夺回大明皇权。',
    rarity: 'common',
    check: (state) => {
      const wei = state.ministers.wei_zhongxian
      return Boolean(
        wei?.status === 'executed' ||
          state.executedMinisterNames.includes('魏忠贤') ||
          ((state.flags.wei_lulled || state.flags.wei_struck_early) &&
            (wei?.status === 'imprisoned' || wei?.status === 'dismissed') &&
            state.factions.eunuch.influence <= 40),
      )
    },
  },
  {
    id: 'ach_spare_yuan',
    title: '明察反间',
    description: '己巳之变中识破皇太极反间计，力保督师袁崇焕不坠冤狱。',
    rarity: 'rare',
    check: (state) => {
      const yuan = state.ministers.yuan_chonghuan
      const yuanAlive =
        Boolean(yuan) &&
        yuan.status !== 'executed' &&
        yuan.status !== 'dead' &&
        yuan.status !== 'imprisoned' &&
        yuan.status !== 'defected'
      if (state.flags.yuan_spared && yuanAlive) return true
      return Boolean(
        state.triggeredEventIds.includes('evt_jisi_crisis') &&
          state.turn >= 13 &&
          !state.flags.yuan_executed &&
          yuanAlive &&
          yuan.status === 'active',
      )
    },
  },
  {
    id: 'ach_iron_reforms',
    title: '铁腕理政',
    description: '顶住朝野利益集团反扑，成功落地至少 3 项多阶段帝国变法。',
    rarity: 'rare',
    check: (state) => {
      const reformsList = state.reforms ? Object.values(state.reforms) : []
      if (reformsList.length > 0) {
        const enactedCount = reformsList.filter((r) => r.status === 'enacted').length
        if (enactedCount >= 3) return true
      }
      const fiscalActiveCount = [
        state.fiscal.maritimeTradeOpen,
        state.fiscal.commercialTaxActive,
        state.fiscal.westernFirearmsActive,
        Boolean(state.fiscal.clanStipendCutActive),
        Boolean(state.fiscal.jingyingOverhaulActive),
      ].filter(Boolean).length
      return fiscalActiveCount >= 3
    },
  },
  {
    id: 'ach_grain_canal',
    title: '漕运中流',
    description: '稳守大运河生命线，撑过崇祯十二年（第 50 季）或通关时漕运命脉仍 ≥ 70。',
    rarity: 'rare',
    check: (state) => {
      const canalHealth = state.grainCanalHealth ?? 0
      if (canalHealth < 70) return false
      const passedYear12 = state.turn >= 50
      const clearedRun =
        state.ending !== null &&
        (state.ending.tier === 'triumph' ||
          state.ending.tier === 'bittersweet' ||
          state.ending.tier === 'secret')
      return passedYear12 || clearedRun
    },
  },
  {
    id: 'ach_redeploy_army',
    title: '拆东补西',
    description: '面对双线火警果断拆东墙补西墙，亲下圣旨执行跨战区调兵驰援。',
    rarity: 'common',
    check: (state) => {
      if (state.flags.army_redeployed || state.flags.has_redeployed_army) return true
      if (!state.armies) return false
      return (Object.keys(ARMY_HOME_REGIONS) as ArmyId[]).some((armyId) => {
        const army = state.armies[armyId]
        if (!army) return false
        return (
          Boolean(army.inTransitTo) ||
          (army.transitTurnsLeft ?? 0) > 0 ||
          army.region !== ARMY_HOME_REGIONS[armyId]
        )
      })
    },
  },
  {
    id: 'ach_secret_audit',
    title: '锦衣明鉴',
    description: '善用东厂锦衣卫密查暗访，成功识破朝臣奏折中的瞒灾、冒功或党争虚报。',
    rarity: 'common',
    check: (state) => {
      const exposedNow = state.memorials.some(
        (m) => m.audited && m.groundTruth.distortion !== 'honest',
      )
      if (exposedNow) return true
      return state.chronicle.some((entry) => AUDIT_EXPOSURE_CHRONICLE_RE.test(entry.text))
    },
  },
  {
    id: 'ach_imperial_brush',
    title: '笔下乾坤',
    description: '不拘泥既定票拟，单局亲手撰写至少 3 条有效自由朱批裁断政务。',
    rarity: 'common',
    check: (state) =>
      state.customRescriptHistory.filter((record) => record.validity !== 'absurd_magic').length >= 3,
  },
  {
    id: 'ach_survive_1644',
    title: '甲申不亡',
    description: '改写崇祯十七年春（第 67 季）国变宿命，守住大明社稷未坠煤山。',
    rarity: 'legendary',
    check: (state) => {
      const isDefeat =
        state.ending !== null &&
        (state.ending.tier === 'tragic' || state.ending.tier === 'satire')
      return state.turn >= 67 && !isDefeat
    },
  },
  {
    id: 'ach_firearms_era',
    title: '火器开元',
    description: '力排华夷迂论重用实学，将西学火器维新进度推升至 ≥ 80。',
    rarity: 'rare',
    check: (state) => state.westernTech >= 80,
  },
  {
    id: 'ach_hongwu_legacy',
    title: '洪武遗风',
    description: '雷霆酷烈震慑百官：单局诛杀 4 名以上重臣，且天子威望仍 ≥ 70。',
    rarity: 'legendary',
    check: (state) => {
      const executedByStatus = Object.values(state.ministers).filter(
        (m) => m.status === 'executed',
      ).length
      const executedCount = Math.max(state.executedMinisterNames.length, executedByStatus)
      return executedCount >= 4 && state.emperor.prestige >= 70
    },
  },
  {
    id: 'ach_hell_survivor',
    title: '炼狱生还',
    description: '在「历史炼狱」难度下逆天改命，达成中兴、维新、议和、南迁或出海结局。',
    rarity: 'legendary',
    check: (state) =>
      state.difficulty === 'hell' &&
      state.ending !== null &&
      HELL_SURVIVAL_ENDING_IDS.has(state.ending.id),
  },
  {
    id: 'ach_ministers_betrayed',
    title: '诸臣误我',
    description: '“朕非亡国之君，诸臣皆亡国之臣！”——达成「众正盈朝」或「自挂东南枝」结局。',
    rarity: 'common',
    check: (state) =>
      state.ending?.id === 'hollow_court' || state.ending?.id === 'jingshan_tree',
  },
]

export const ACHIEVEMENTS_BY_ID: Record<string, AchievementDef> = Object.fromEntries(
  ACHIEVEMENTS_CATALOG.map((ach) => [ach.id, ach]),
)
