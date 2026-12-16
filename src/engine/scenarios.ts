import { formatImperialDate, getClimateForTurn, turnToDate } from './dateUtils'
import type { GameState, ScenarioId } from './types'

export interface ScenarioDef {
  id: ScenarioId
  title: string
  eraLabel: string
  startTurn: number
  targetLengthLabel: string
  badge: string
  summary: string
  highlights: string[]
}

export const HISTORICAL_SCENARIOS: readonly ScenarioDef[] = [
  {
    id: 'tianqi_accession',
    title: '天启七年 · 潜龙登极',
    eraLabel: '1627 秋（第 1 季起）',
    startTurn: 1,
    targetLengthLabel: '67 季史诗全本',
    badge: '正史全篇',
    summary:
      '十七岁信王初入乾清宫，直面魏忠贤阉党、辽东铁骑与小冰河寒冬。从零规划十七年变法、人事与双线破局。',
    highlights: ['完整 36 史实大案 + 44 支线/内廷奏折', '自由搭配五种先帝遗诏开局'],
  },
  {
    id: 'chongzhen_year9',
    title: '崇祯九年 · 双线合围',
    eraLabel: '1636 夏（第 36 季起）',
    startTurn: 36,
    targetLengthLabel: '32 季高燃中局',
    badge: '中盘破局',
    summary:
      '皇太极改国号「大清」称帝，李自成、张献忠肆虐中原，小冰河严灾正烈！阉党早除，卢象升、孙传庭、洪承畴等名将齐聚待命。',
    highlights: ['跳过前期铺垫，开局直入松锦/洛阳双线决战', '高燃 32 季冲刺中兴、澶渊议和或火器维新'],
  },
  {
    id: 'jiashen_100_days',
    title: '崇祯十七年春 · 甲申百日',
    eraLabel: '1643 夏末（第 64 季起）',
    startTurn: 64,
    targetLengthLabel: '4–8 季极限绝境',
    badge: '极限速通',
    summary:
      '李自成已破西安建号「大顺」兵临广宁门，太仓仅余 24 万两，关宁吴三桂远在宁远，漕运濒断！于煤山前夕力挽狂澜或决断南迁东渡！',
    highlights: ['开局即触发广宁门保卫战级生死考验', '单局 10 分钟高能挑战，逆天改命或血战德胜门'],
  },
] as const

export function getScenarioDef(id: ScenarioId): ScenarioDef {
  return HISTORICAL_SCENARIOS.find((s) => s.id === id) ?? HISTORICAL_SCENARIOS[0]
}

/**
 * Transforms a newly constructed GameState into the selected historical scenario start point.
 */
export function applyScenarioPreset(state: GameState, scenarioId: ScenarioId): void {
  state.scenarioId = scenarioId

  if (scenarioId === 'tianqi_accession') {
    return
  }

  if (scenarioId === 'chongzhen_year9') {
    state.turn = 36
    const { year, season } = turnToDate(state.turn)
    state.year = year
    state.season = season
    state.climateSeverity = getClimateForTurn(state.turn).severity

    // Post-Wei Zhongxian mid-reign political landscape
    state.ministers.wei_zhongxian.status = 'executed'
    state.ministers.wei_zhongxian.office = null
    state.ministers.cui_chengxiu.status = 'executed'
    state.ministers.cui_chengxiu.office = null
    state.ministers.xu_guangqi.status = 'dead'
    state.ministers.xu_guangqi.office = null
    state.executedMinisterNames = ['魏忠贤', '崔呈秀']

    state.offices = {
      grand_secretary: 'wen_tiren',
      revenue: 'bi_ziyan',
      war: 'yang_sichang',
      liaodong_commander: 'hong_chengchou',
      rebel_commander: 'lu_xiangsheng',
      director_ceremonial: 'wang_chengen',
    }
    for (const m of Object.values(state.ministers)) {
      if (m.status === 'active') {
        m.status = 'idle'
        m.office = null
      }
    }
    for (const [officeId, mid] of Object.entries(state.offices)) {
      if (mid && state.ministers[mid]) {
        state.ministers[mid].status = 'active'
        state.ministers[mid].office = officeId as keyof GameState['offices']
      }
    }

    state.fiscal.taicang = state.difficulty === 'hell' ? 42 : 68
    state.fiscal.neitang = state.difficulty === 'hell' ? 75 : 105
    state.fiscal.sanxiangLevel = 2
    state.qingPressure = state.difficulty === 'hell' ? 72 : 64
    state.rebelStrength = state.difficulty === 'hell' ? 64 : 56
    state.zhangXianzhongThreat = state.difficulty === 'hell' ? 54 : 44
    state.peopleMorale = 44
    state.chillingEffect = 38
    state.westernTech = Math.max(state.westernTech, 34)
    state.southernPrep = Math.max(state.southernPrep, 26)
    state.grainCanalHealth = 60

    state.regions.liaodong.control = 54
    state.regions.liaodong.qingThreat = state.qingPressure
    state.regions.central.control = 46
    state.regions.central.disaster = 58
    state.regions.central.rebelPresence = 58
    state.regions.jingji.control = 74

    state.rebelCampaign = {
      currentNode: 'henan',
      nodeProgress: 45,
      nodesFallen: ['shaanbei', 'shanxi'],
      momentum: 58,
    }
    state.externalPowers = {
      koreaPidao: 28,
      zhengFleet: 46,
      macauGuns: 38,
    }

    // Mark pre-turn-36 historical events as elapsed so mid-game events take center stage
    state.triggeredEventIds = [
      'evt_wei_resign_probe',
      'evt_wei_downfall',
      'evt_wen_vs_qian_nomination',
      'evt_yuan_five_years',
      'evt_shaanxi_post_station',
      'evt_mao_wenlong_execution',
      'evt_jisi_crisis',
      'evt_sun_recover_four_cities',
    ]

    state.chronicle = [
      {
        id: 'scen_year9_init',
        turn: state.turn,
        dateLabel: formatImperialDate(state.turn),
        category: 'historical',
        text: '【剧本·崇祯九年双线合围】皇太极于盛京改国号「大清」称帝，中原李自成、张献忠双寇肆虐，小冰河严灾愈烈。卢象升、洪承畴、孙传庭等名将已在阵前，破局在此一搏！',
      },
    ]
    state.gazette = [
      {
        source: '京师茶坊',
        text: '坊间惊传：关外皇太极已改国号「大清」称帝，九边烽火告急，京城粮价日涨！',
      },
      {
        source: '九边军谣',
        text: '李自成、张献忠转战陕豫湖广，卢象升天雄军与洪承畴秦军正驰驱围剿。',
      },
      {
        source: '江南清议',
        text: '首辅温体仁专权日久、科道言官屡起党争，江南漕运与三饷催科俱吃紧。',
      },
    ]
    return
  }

  // Scenario 3: jiashen_100_days (Turn 64 — extreme late-crisis sprint!)
  state.turn = 64
  const { year, season } = turnToDate(state.turn)
  state.year = year
  state.season = season
  state.climateSeverity = getClimateForTurn(state.turn).severity

  state.ministers.wei_zhongxian.status = 'executed'
  state.ministers.cui_chengxiu.status = 'executed'
  state.ministers.yuan_chonghuan.status = 'executed'
  state.ministers.xu_guangqi.status = 'dead'
  state.ministers.lu_xiangsheng.status = 'dead'
  state.ministers.hong_chengchou.status = 'defected'
  state.executedMinisterNames = ['魏忠贤', '崔呈秀', '袁崇焕']

  for (const m of Object.values(state.ministers)) {
    if (m.status === 'active') {
      m.status = 'idle'
      m.office = null
    }
  }
  state.offices = {
    grand_secretary: 'fan_jingwen',
    revenue: 'ni_yuanlu',
    war: 'li_guozhen',
    liaodong_commander: 'wu_sangui',
    rebel_commander: 'sun_chuanting',
    director_ceremonial: 'wang_chengen',
  }
  for (const [officeId, mid] of Object.entries(state.offices)) {
    if (mid && state.ministers[mid]) {
      state.ministers[mid].status = 'active'
      state.ministers[mid].office = officeId as keyof GameState['offices']
    }
  }

  state.fiscal.taicang = state.difficulty === 'hell' ? 18 : 28
  state.fiscal.neitang = state.difficulty === 'hell' ? 42 : 68
  state.fiscal.sanxiangLevel = 3
  state.qingPressure = state.difficulty === 'hell' ? 82 : 74
  state.rebelStrength = state.difficulty === 'hell' ? 84 : 76
  state.zhangXianzhongThreat = 72
  state.peopleMorale = 34
  state.emperor.prestige = 48
  state.emperor.suspicion = 58
  state.emperor.health = 66
  state.chillingEffect = 56
  state.westernTech = Math.max(state.westernTech, 44)
  state.southernPrep = Math.max(state.southernPrep, 56)
  state.grainCanalHealth = 46

  state.regions.liaodong.control = 36
  state.regions.liaodong.qingThreat = state.qingPressure
  state.regions.jingji.control = 42
  state.regions.jingji.disaster = 58
  state.regions.central.control = 22
  state.regions.central.disaster = 78
  state.regions.central.rebelPresence = 84
  state.regions.nanjing.control = 68
  state.regions.jiangnan.control = 72

  state.armies.guanning.strength = 76
  state.armies.guanning.arrearsMonths = 6
  state.armies.qinjun.strength = 48
  state.armies.qinjun.arrearsMonths = 7
  state.armies.jingying.strength = 46
  state.armies.jingying.morale = 48
  state.armies.militia.strength = 58

  state.rebelCampaign = {
    currentNode: 'beijing_gate',
    nodeProgress: 52,
    nodesFallen: ['shaanbei', 'shanxi', 'henan', 'luoyang', 'xian'],
    momentum: 82,
  }
  state.externalPowers = {
    koreaPidao: 12,
    zhengFleet: 64,
    macauGuns: 48,
  }
  state.flags.sea_escape_ready = true

  state.chronicle = [
    {
      id: 'scen_jiashen_init',
      turn: state.turn,
      dateLabel: formatImperialDate(state.turn),
      category: 'historical',
      text: '【剧本·甲申百日绝境】李自成已破西安建号「大顺」直逼广宁门，关宁吴三桂尚在宁远，京城太仓如洗！唯有火速调兵勤王、筹银死守德胜门，或力排清议决断南迁/东渡，方可改写甲申煤山命运！',
    },
  ]
  state.gazette = [
    {
      source: '九边军谣',
      text: '大顺军先锋已破居庸直逼广宁门，城头烽烟彻夜不熄，京师百姓惊慌闭户！',
    },
    {
      source: '京师茶坊',
      text: '太仓仅余廿余万两，满朝公侯犹哭穷吝银，唯有盼吴三桂关宁铁骑火速入援！',
    },
    {
      source: '江南清议',
      text: '南京留都尚稳、郑氏海师帆影连云，江南士民翘首观望北都决战或圣驾南巡。',
    },
  ]
}
