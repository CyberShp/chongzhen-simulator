import { formatImperialDate } from '../engine/dateUtils'
import { zhouEstateBalance } from '../engine/storyFunds'
import type { GameState, Memorial } from '../engine/types'

export interface HistoricalEventDef {
  id: string
  minTurn: number
  maxTurn?: number
  condition?: (state: GameState) => boolean
  build: (state: GameState) => Memorial
}

function commandsLiaodong(s: GameState) {
  const yuan = s.ministers.yuan_chonghuan
  return yuan?.status === 'active' && yuan.office === 'liaodong_commander' &&
    s.offices.liaodong_commander === yuan.id && !s.flags.yuan_executed
}

function available(s: GameState, id: string) {
  const status = s.ministers[id]?.status
  return status === 'active' || status === 'idle'
}

export function weiHoldsSeal(s: GameState) {
  const wei = s.ministers.wei_zhongxian
  return wei?.status === 'active' && wei.office === 'director_ceremonial' &&
    s.offices.director_ceremonial === wei.id
}

// A memorial can remain on the desk after an unrelated decree changes its premise.
// Keep the old IDs so saves from before this check are covered as well.
export function historicalPersonnelReason(s: GameState, m: Memorial): string {
  if (m.id.startsWith('hist_wei_probe_') && !weiHoldsSeal(s)) {
    return '魏忠贤已不掌司礼监印，原辞呈所请已无从办理。'
  }
  const needsYuan = m.id.startsWith('hist_yuan_5y_') || m.id.startsWith('hist_mao_wenlong_') ||
    (m.id.startsWith('hist_jisi_') && m.groundTruth.involvedMinisterId === 'yuan_chonghuan')
  if (needsYuan && !commandsLiaodong(s)) {
    return '袁崇焕已不督辽，原奏须由兵部另核。'
  }
  if (m.id.startsWith('hist_wen_qian_') && ['wen_tiren', 'qian_qianyi'].includes(s.offices.grand_secretary ?? '')) {
    return '阁臣人选已经另定，原会推案失效。'
  }
  if (m.id.startsWith('hist_sun_four_cities_') && !available(s, 'zu_dashou')) {
    return '祖大寿已不能领兵，原拟合兵之策须另议。'
  }
  if (m.id.startsWith('hist_lu_julu_') && !available(s, 'gao_qiqian')) {
    return '高起潜已不能督军，原拟援剿之策须另议。'
  }
  return ''
}

function weiVerdict(s: GameState, report: Memorial): Memorial {
  const wei = s.ministers.wei_zhongxian
  const seized = wei.confiscated || s.flags.confiscated_wei_zhongxian
  const custody = wei.status === 'imprisoned' ? '魏忠贤已系狱' :
    weiHoldsSeal(s) ? '魏忠贤仍掌印信' : '魏忠贤虽已交印'
  report.content = custody + '，旧案尚待圣裁。' + report.content
  if (!available(s, 'han_kuang')) {
    report.senderId = 'qian_jiazheng'
    report.senderName = '钱嘉征'
    report.senderTitle = '国子监生'
    report.content = report.content.replace('臣等转呈国子监生钱嘉征血疏', '臣钱嘉征泣血上疏')
  }
  if (seized) {
    report.content = report.content.replace('抄家产', '核旧账')
    report.auditReport = '魏宅财物已抄收入内帑，案卷与收据相符，无余财可追。'
    report.groundTruth.summary = '赃银已收，今日只议魏忠贤本罪与余党处置。'
    report.choices = report.choices.filter(c => c.id !== 'wei_execute_taicang')
    Object.assign(report.choices[0], {
      label: '依律正法魏忠贤，余党另案查办', stampText: '依律处决在押的魏忠贤，逆产已入内帑，毋庸复抄',
      description: '只办首恶，暂缓追究余党。', responseText: '魏忠贤伏诛，旧日抄没账册封存。',
      chronicleText: '帝正魏忠贤之罪，不再追赃。',
    })
  }
  for (const choice of report.choices) {
    choice.actions = choice.actions.filter(a => {
      if (a.type === 'APPOINT_MINISTER') {
        // 只补空缺或替换开局旧班底，保留玩家亲自改授的官员。
        const incumbent = s.offices[a.office]
        return s.ministers[a.ministerId]?.status === 'idle' &&
          (!incumbent || (a.office === 'director_ceremonial' ? weiHoldsSeal(s) : incumbent === 'huang_liji'))
      }
      if (a.type !== 'DISCIPLINE_MINISTER') return true
      if (a.ministerId === wei.id) return !seized || a.measure !== 'confiscate'
      return Boolean(a.ministerId && available(s, a.ministerId))
    })
  }
  return report
}

function passesHeld(s: GameState) {
  return s.flags.jisi_fortified ?? Boolean(s.flags.dongjiang_stabilized)
}

function relayPostPetition(s: GameState) {
  const id = s.offices.revenue
  const minister = id && s.ministers[id]
  return minister && minister.status === 'active' && minister.office === 'revenue'
    ? { senderId: minister.id, senderName: minister.name + '（代呈刘懋疏）', senderTitle: '户部尚书', senderFaction: minister.faction }
    : { senderId: 'liu_mao', senderName: '刘懋', senderTitle: '户科给事中', senderFaction: 'donglin' as const }
}

function supervised(s: GameState) {
  // 旧档派监军未置旗，只有该批红的起居注可作凭据。
  return s.flags.yuan_supervised || s.chronicle.some(e => !e.isCustomRescript && e.text.includes('帝疑袁崇焕大言，遣内臣监其军'))
}

function maoExecuted(s: GameState) {
  // 旧版双岛来报时已斩帅。新监军线即使留中，毛文龙也仍在候勘。
  return s.flags.mao_wenlong_executed ?? (s.flags.mao_wenlong_grudge ||
    s.flags.dongjiang_stabilized || (!supervised(s) && s.triggeredEventIds.includes('evt_mao_wenlong_execution')))
}

function reviewDongjiang(s: GameState): Memorial {
  return {
    id: `hist_mao_wenlong_${s.turn}`, turn: s.turn,
    title: '【双岛会勘】监军拦下行刑令，东江兵饷待核',
    senderId: 'yuan_chonghuan', senderName: '袁崇焕', senderTitle: '蓟辽督师',
    senderFaction: 'pragmatists', category: 'historical', urgency: 'urgent',
    isHistorical: true, isAiGenerated: false, resolved: false, audited: false,
    content: '臣在双岛核饷，察毛文龙虚冒兵籍，拟按军法。监军奉前旨止之，毛仍领兵候勘。东江孤悬海外，乞速定饷章。',
    groundTruth: {
      distortion: 'honest', region: 'liaodong', severity: 'medium',
      summary: '监军保住东江牵制之势，虚籍未清，停饷仍可能激变。',
      recommendedActionHint: '补发实饷可稳军心，调兵守蓟镇可防绕道。',
    },
    auditReport: '登莱实兵少于册籍，另有哨骑报蒙古诸道积草屯马，须防敌骑绕关。',
    choices: [
      {
        id: 'mao_pay', label: '留毛文龙守岛，点兵给饷', stampText: '按实兵补饷，虚额尽裁',
        description: '拨太仓 28 万两安抚东江，减轻登莱后患。', tone: 'rational',
        actions: [
          { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: false },
          { type: 'SET_FLAG', flag: 'dongjiang_stabilized', value: true },
          { type: 'SET_FLAG', flag: 'jisi_fortified', value: false },
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
        ],
        responseText: '饷船抵岛，东江军交册听勘。', chronicleText: '双岛停刑，帝命按籍发饷。',
      },
      {
        id: 'mao_watch_passes', label: '缓议东江粮饷，先调军守蓟镇', stampText: '毛留任听勘，蓟镇先备',
        description: '加固京畿关口，东江欠饷未解。', tone: 'compromise',
        actions: [
          { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: false },
          { type: 'SET_FLAG', flag: 'jisi_fortified', value: true },
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
        ],
        responseText: '守兵驰赴喜峰口，岛上仍候饷。', chronicleText: '毛文龙留任候勘，蓟镇增戍。',
      },
      {
        id: 'mao_defer', label: '暂留毛文龙，先查东江兵籍', stampText: '军前暂缓行刑，实册到部再议',
        description: '不拨饷也不调兵，欠饷未解，督师暂受掣肘。', tone: 'compromise',
        actions: [
          { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: false },
          { type: 'SET_FLAG', flag: 'jisi_fortified', value: false },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -2 },
        ],
        responseText: '监军收下花名册，兵饷仍悬，蓟镇也未得增援。', chronicleText: '帝令东江核籍，粮饷与蓟镇增戍俱缓。',
      },
    ],
  }
}

// 奏折生成后仍可调兵，空防批法留到批阅时再按实际驻军筛选。
function awaitRelief(): Memorial['choices'][number] {
  return {
    id: 'jisi_liaodong_empty', label: '暂缓问责，开城收容近郊百姓，闭门待援',
    stampText: '辽东无兵可调，先收容流民，俟援军至再议',
    description: '暂不出战，城外粮田难保，民心和威望受损。',
    tone: 'compromise',
    actions: [
      { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
      { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
    ],
    responseText: '顺天府引流民入城安置，城门复闭。敌骑仍在郊外游弋。',
    chronicleText: '己巳警急，辽东无兵可调，帝纳流民入城待援。',
  }
}

function defendCapital(s: GameState, fortified: boolean): Memorial {
  const war = s.offices.war
  return {
    id: `hist_jisi_${s.turn}`, turn: s.turn,
    title: fortified ? '【己巳阻击战】蓟镇告急，请调援军' : '【己巳之变】遵化失守，京师戒严',
    senderId: war && s.ministers[war]?.status === 'active' ? war : 'war',
    senderName: '兵部与京师戒严司', senderTitle: '紧急军情', senderFaction: 'pragmatists',
    category: 'historical', urgency: 'crisis', isHistorical: true, isAiGenerated: false,
    resolved: false, audited: false,
    content: (fortified ? '蓟镇伏兵堵住大安口，守军请援。' : '敌骑绕道蒙古，越遵化直逼京师！') +
      '各镇援军号令不一，请定守御之策。',
    groundTruth: {
      distortion: 'honest', region: 'jingji', severity: fortified ? 'medium' : 'large',
      summary: '援军分属各镇，若无统一号令，易遭各个击破。', recommendedActionHint: '合兵守险，或先保京城。',
    },
    auditReport: '斥候查得敌军粮车滞于边墙，援军若能合围，可迫其退兵。',
    choices: [
      {
        id: 'jisi_reinforce', label: '拨饷合兵，内外夹击', stampText: '兵部节制诸镇，同日进兵',
        description: '动用太仓，援军合力抗敌。', tone: 'rational',
        actions: [
          { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: fortified ? 'large' : 'medium' },
        ],
        responseText: '援军依令合营，敌骑渐退。', chronicleText: '己巳之变，帝发饷合诸镇军却敌。',
      },
      {
        id: 'jisi_hold', label: '收兵固守京城', stampText: '各军依城列阵，不许轻出',
        description: '节省军费，城外乡民受兵灾。', tone: 'compromise',
        actions: [
          { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
          { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: fortified ? 'tiny' : 'small' },
        ],
        responseText: '京城暂安，畿辅流民纷至。', chronicleText: '己巳之变，帝令诸军婴城自保。',
      },
      awaitRelief(),
    ],
  }
}

export const HISTORICAL_EVENTS: HistoricalEventDef[] = [
  // 1. 天启七年秋（Turn 1）：魏忠贤以退为进辞职试探
  {
    id: 'evt_wei_resign_probe',
    minTurn: 1,
    maxTurn: 2,
    condition: weiHoldsSeal,
    build: (s) => ({
      id: `hist_wei_probe_${s.turn}`,
      requestedChoiceId: 'wei_strike_now',
      turn: s.turn,
      title: '司礼监掌印魏忠贤泣请辞职疏',
      senderId: 'wei_zhongxian',
      senderName: '魏忠贤',
      senderTitle: '司礼监掌印兼提督东厂',
      senderFaction: 'eunuch',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '奴婢魏忠贤泣血叩首奏闻：大行皇帝宾天，新君御极，奴婢自知才疏学浅、久侍先帝，恐招外廷物议。今特恳请辞去东厂提督与司礼监一切差使，归守皇陵以全忠孝。伏乞皇爷念奴婢三朝微劳，准其所请。——（注：奏折墨迹犹湿，殿外东厂番子与五虎十孩儿正屏息窥伺圣意。）',
      groundTruth: {
        distortion: 'partisan_slander',
        summary: '魏忠贤乃以退为进之毒计，意在试探十七岁新君是否软弱。此时其党羽遍布京营内阁，若骤然发难恐生宫变，宜先温言稳住，再借外廷弹劾连根拔起。',
        involvedMinisterId: 'wei_zhongxian',
        severity: 'large',
        recommendedActionHint: '温言慰留麻痹之，暗中布局次季雷霆收网；或直接硬刚立威但须防党羽反扑。',
      },
      audited: false,
      auditReport:
        '【潜邸旧仆王承恩密奏】皇爷切莫轻信！魏逆名请辞职，实则已令崔呈秀暗调京营心腹候命。若此时翻脸，宫中处处皆其眼线；不如暂赐温旨麻痹其心，待臣暗联东林清流与外廷言官，下季便可一网打尽！',
      audienceSeed: {
        topic: '魏忠贤辞职试探：隐忍麻痹，还是当庭发难？',
        context: '天启七年秋，十七岁的新帝初登大宝，魏忠贤递上辞呈以退为进。殿内魏忠贤笑里藏刀，黄立极附和称颂，而王承恩在屏风后暗暗使眼色。',
        participantIds: ['wei_zhongxian', 'huang_liji', 'bi_ziyan', 'wang_chengen'],
        fallbackExchanges: [
          {
            speakerId: 'wei_zhongxian',
            speakerName: '魏忠贤',
            mood: '皮笑肉不笑，眼露精光',
            content: '皇爷，老奴伺候先帝多年，外头那帮酸儒天天骂老奴专权。老奴这就告老，免得皇爷为难——只是东厂与京营账目繁杂，一时怕没人接得住啊。',
          },
          {
            speakerId: 'huang_liji',
            speakerName: '黄立极',
            mood: '满头细汗，连忙磕头',
            content: '陛下明鉴！厂臣劳苦功高，实乃社稷重臣，断不可轻准致仕，否则人心浮动啊！',
          },
          {
            speakerId: 'wang_chengen',
            speakerName: '王承恩',
            mood: '垂目低声，稳如磐石',
            content: '回皇爷，先帝丧仪未毕，百事草创，确宜先安人心、徐图后计。',
          },
        ],
        fallbackDecrees: [
          {
            label: '温言慰留，暗布杀机',
            description: '赐“厂臣忠勤”温旨稳住魏党，同时密嘱王承恩联络外廷准备收网',
            actions: [
              { type: 'SET_FLAG', flag: 'wei_lulled', value: true },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
              { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'satisfaction', sign: 1, tier: 'small' },
            ],
            outcomeText: '魏忠贤大喜过望，以为新君软弱可欺，殊不知暗网已在乾清宫外悄然收拢。',
          },
          {
            label: '当庭准辞，夺其东厂印信',
            description: '趁其不备直接夺印，强震天威，但京营与阉党势必剧烈动荡',
            actions: [
              { type: 'SET_FLAG', flag: 'wei_struck_early', value: true },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'dismiss' },
              { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: -1, tier: 'large' },
            ],
            outcomeText: '魏忠贤面色惨白，一时措手不及交出东厂印信，朝野震骇新君之雷霆手段！',
          },
        ],
      },
      choices: [
        {
          id: 'wei_lull',
          label: '温言慰留，以退为进（史实谋略）',
          stampText: '卿忠勤体国，不必求去',
          description: '表面安抚麻痹魏忠贤，暗中换防亲信，静待下季一击致命。',
          tone: 'rational',
          actions: [
            { type: 'SET_FLAG', flag: 'wei_lulled', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'satisfaction', sign: 1, tier: 'small' },
          ],
          responseText: '魏忠贤叩首谢恩，眉宇间难掩得意，以为少年天子易于拿捏。你垂眸不语，朱笔微顿。',
          chronicleText: '天启七年秋，魏忠贤上疏乞休试探，帝温旨慰留，外示优容而内运机谋。',
        },
        {
          id: 'wei_strike_now',
          label: '顺水推舟，即刻准辞夺印',
          stampText: '准卿所请，着交还东厂印信',
          description: '趁魏党未及反应直接夺权，改任王承恩掌印；但易引发阉党激烈反扑。',
          tone: 'harsh',
          actions: [
            { type: 'SET_FLAG', flag: 'wei_struck_early', value: true },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'dismiss' },
            { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 4 },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: -1, tier: 'large' },
          ],
          responseText: '旨意一下，殿内落针可闻。魏忠贤浑身一颤，只得灰头土脸交出印信；阉党众人顿时如丧考妣。',
          chronicleText: '帝不待时日，竟顺势夺魏忠贤东厂印信，中外震动。',
        },
        {
          id: 'wei_rely',
          label: '暂借其威，令其替朕清查东林与江南欠税',
          stampText: '卿乃先帝重臣，着督催江南积欠',
          description: '反其道而行，利用魏党做脏活搞钱，太仓进账但名声与清议大损。',
          tone: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
          ],
          responseText: '魏忠贤喜出望外，当即派出番子南下催逼商税；东林诸臣则痛哭失声，直呼“天崩地裂”。',
          chronicleText: '帝未急除逆珰，反命其催征江南积欠，士林哗然。',
        },
      ],
      resolved: false,
    }),
  },

  // 2. 天启七年冬（Turn 2）：智除魏忠贤与抄家巨款处置
  {
    id: 'evt_wei_downfall',
    minTurn: 2,
    maxTurn: 3,
    condition: (s) =>
      ['active', 'idle', 'dismissed', 'imprisoned'].includes(s.ministers.wei_zhongxian?.status) &&
      Boolean(s.flags.wei_lulled || s.flags.wei_struck_early || !weiHoldsSeal(s)),
    build: (s) => weiVerdict(s, {
      id: `hist_wei_downfall_${s.turn}`,
      turn: s.turn,
      title: '贡生钱嘉征弹劾魏忠贤十大罪疏',
      senderId: 'han_kuang',
      senderName: '韩爌（转呈太学疏）',
      senderTitle: '东林宿老',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣等转呈国子监生钱嘉征血疏：列举逆珰魏忠贤并帝、蔑后、弄兵、无二祖列宗、克削藩封、无圣、滥爵、掩边功、朘民、通关节等十大滔天罪状！今外廷群情激愤，魏逆已魂飞魄散，乞陛下干纲独断，正典刑、抄家产、定逆案，以快天下人心！',
      groundTruth: {
        distortion: 'honest',
        summary: '魏忠贤党羽已被孤立，正是雷霆收网、抄家充库之绝佳良机。唯有两点须权衡：一是抄没巨额家产归太仓还是归内帑；二是阉党余党是否连根拔净（全清则东林独大，略留制衡则清流不满）。',
        involvedMinisterId: 'wei_zhongxian',
        severity: 'large',
        recommendedActionHint: '按律究办首恶，慎定株连范围。',
      },
      audited: false,
      auditReport:
        '【内廷密报】魏逆私产折银实逾数百万，然各部官员已蠢蠢欲动准备趁抄家分肥。若派心腹亲信封存抄没，可得实银近百余万两！',
      choices: [
        {
          id: 'wei_execute_taicang',
          label: '正法魏忠贤，抄家实银全拨太仓解边饷',
          stampText: '着将魏忠贤拿问正法，家产悉充太仓边饷',
          description: '大快天下人心，重振威望，补足太仓，整顿内阁与司礼监。',
          tone: 'rational',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'cui_chengxiu', measure: 'dismiss' },
            { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
            { type: 'APPOINT_MINISTER', ministerId: 'han_kuang', office: 'grand_secretary' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: 1, tier: 'medium' },
          ],
          responseText: '魏忠贤伏诛，天下额手称庆！抄没赃银源源运入太仓，边关闻之士气大振。',
          chronicleText: '帝不动声色剪除魏忠贤，尽拨赃银入太仓，天下咸称圣明。',
        },
        {
          id: 'wei_execute_neitang',
          label: '正法魏忠贤，抄家银两悉入内帑留作私蓄',
          stampText: '处决魏忠贤，逆产尽归内帑，另议定逆案',
          description: '充实皇帝私库以备不时之需，略留温体仁等制衡东林，但清流略有微词。',
          tone: 'compromise',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'confiscate' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
            { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
          ],
          responseText: '逆产金银如山般抬入大内承运库，你手握丰厚内帑心里踏实不少；外廷御史虽咕哝“皇上颇爱私财”，却也无可奈何。',
          chronicleText: '魏忠贤伏诛，帝尽收其私产入内帑，外廷颇议之。',
        },
        {
          id: 'wei_purge_all',
          label: '处决魏忠贤，大兴《钦定逆案》，株连抄没阉党',
          stampText: '处决魏忠贤，追究逆党余孽！',
          description: '彻底清除阉党、狂捞一笔抄家银，但东林一家独大且寒心值暴涨。',
          tone: 'harsh',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'cui_chengxiu', measure: 'confiscate' },
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'large' },
            { type: 'APPOINT_MINISTER', ministerId: 'wang_chengen', office: 'director_ceremonial' },
            { type: 'APPOINT_MINISTER', ministerId: 'han_kuang', office: 'grand_secretary' },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: -1, tier: 'large' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: 1, tier: 'large' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'factional_purge',
              involvedIds: ['wei_zhongxian', 'cui_chengxiu', 'eunuch', 'donglin'],
              summary: '大兴《钦定逆案》株连两百余官，阉党扫地以尽而东林自此独大。',
              weight: 8,
            },
          ],
          responseText: '两百余名逆党官员尽数革职抄家，东林众正弹冠相庆，却也将所有务实办差之人一并打成阉党排挤出朝。',
          chronicleText: '帝大定逆案，阉党扫地以尽，东林遂独掌清议。',
        },
      ],
      resolved: false,
    }),
  },

  // 2b. 崇祯元年春（Turn 3）：温体仁发难会推首辅案（温体仁 vs 钱谦益）
  {
    id: 'evt_wen_vs_qian_nomination',
    minTurn: 3,
    maxTurn: 5,
    condition: (s) =>
      available(s, 'wen_tiren') && available(s, 'qian_qianyi') &&
      !['wen_tiren', 'qian_qianyi'].includes(s.offices.grand_secretary ?? ''),
    build: (s) => ({
      id: `hist_wen_qian_${s.turn}`,
      turn: s.turn,
      title: '礼部尚书温体仁泣疏弹劾钱谦益科场受贿、阻击会推入阁案',
      senderId: 'wen_tiren',
      senderName: '温体仁',
      senderTitle: '礼部尚书',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣温体仁叩首泣陈：今日廷推阁臣，满朝东林众臣众口一词独推礼部侍郎钱谦益为首辅，实乃门户把持、欺瞒天听！臣查钱谦益昔年主考浙江乡试，竟收受奸人钱千秋关节贿银，关节诗句“一朝平步上青天”至今在江南传为笑柄！如此结党纳贿之徒若入主内阁，岂不令天下寒心？臣孤立无党，唯知效忠陛下，宁死不敢坐视东林再成阉党之续！',
      groundTruth: {
        distortion: 'partisan_slander',
        summary: '半真半假之党争绝杀！钱谦益当年浙试确曾牵涉门生关节风波（已结案），且其极力护持江南士绅田赋；而温体仁虽标榜“孤立无党”，实则老谋深算、工于揣摩圣意，一旦借此上位，必开启崇祯朝长达十年的内阁倾轧内耗！',
        involvedMinisterId: 'qian_qianyi',
        severity: 'large',
        recommendedActionHint: '勿被“孤立无党”表象彻底迷惑，也勿纵容东林一家独大；可借机压制党争或另拔务实之臣入阁。',
      },
      audited: false,
      auditReport:
        '【东厂密档核查】浙江科场旧案实系钱谦益门生钱千秋舞弊，钱谦益失察难辞其咎，然并无亲手纳贿实据；温体仁此番发难，实因会推名单未列己名，遂抢先向圣上最厌恶的“结党”痛处猛刺一刀！',
      audienceSeed: {
        topic: '文华殿廷推对质：温体仁“孤立无党”揭发钱谦益，真忠臣还是真权术？',
        context: '崇祯元年仲春，文华殿召对会推阁臣。温体仁以“孤立无党”悲情泣诉直击崇祯最痛恨的门户之私；钱谦益气急败坏援引东林宿老韩爌为证，满殿清流吵作一团。',
        participantIds: ['wen_tiren', 'qian_qianyi', 'han_kuang', 'bi_ziyan'],
        fallbackExchanges: [
          {
            speakerId: 'wen_tiren',
            speakerName: '温体仁',
            mood: '膝行上前，声音哽咽却目光如刃',
            content: '陛下！臣在朝孤立无援，满殿皆是钱谦益的门生故旧！臣今日敢犯众怒揭发科场关节，早已把这颗老命豁出去了！',
          },
          {
            speakerId: 'qian_qianyi',
            speakerName: '钱谦益',
            mood: '涨红双脸，拂袖疾呼',
            content: '一派胡言！浙试旧案天启朝早已勘明与臣无涉！温体仁落选会推便血口喷人，分明是借阉党手段构陷清流！',
          },
          {
            speakerId: 'han_kuang',
            speakerName: '韩爌',
            mood: '蹙眉叹息，拱手圆场',
            content: '陛下明鉴，钱侍郎文望素著，旧案实出下吏牵连……唯温尚书所言亦系忧心门户，乞陛下宽宥两造、以安士林。',
          },
        ],
        fallbackDecrees: [
          {
            label: '斥罢钱谦益，赏识温体仁“孤立无党”引为心腹',
            description: '重创东林抱团势力、任命温体仁入阁，但党争内耗自此埋下深根',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'qian_qianyi', measure: 'dismiss' },
              { type: 'APPOINT_MINISTER', ministerId: 'wen_tiren', office: 'grand_secretary' },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: -1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 5 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'factional_purge',
                involvedIds: ['wen_tiren', 'qian_qianyi', 'han_kuang', 'donglin'],
                summary: '崇祯元年廷推案，帝信温体仁“孤立无党”而逐钱谦益，东林恨温入骨。',
                weight: 8,
              },
            ],
            outcomeText: '你拍案赞温体仁“朕正要孤立无党之臣！”钱谦益失魂落魄退出文华殿，东林诸臣面如死灰。',
          },
          {
            label: '两造皆不许入阁！破格拔擢实干之臣或维持制衡',
            description: '冷酷打断党争把戏，不让温、钱任一方称霸内阁，稳住朝政通达',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'wen_tiren', measure: 'reprimand' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'qian_qianyi', measure: 'reprimand' },
              { type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'influence', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
            ],
            outcomeText: '你冷笑合上会推名单：“一个沾着旧案，一个借题倾轧，俱休妄想首辅！”满殿党棍顿时噤声，实干诸臣暗暗叫好。',
          },
        ],
      },
      choices: [
        {
          id: 'wen_qian_pick_wen',
          label: '深恨东林把持！罢逐钱谦益，拔擢温体仁入阁（史实路线）',
          stampText: '钱谦益涉科场旧污着革职！温体仁孤立不党，堪任阁席',
          description: '打破东林对会推的垄断，但温体仁善权术而乏救时大略，党争仇恨深种！',
          tone: 'harsh',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'qian_qianyi', measure: 'dismiss' },
            { type: 'APPOINT_MINISTER', ministerId: 'wen_tiren', office: 'grand_secretary' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 5 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'factional_purge',
              involvedIds: ['wen_tiren', 'qian_qianyi', 'han_kuang', 'donglin'],
              summary: '崇祯元年廷推风波，帝逐钱谦益而用温体仁，朝堂党争连续剧由此引爆。',
              weight: 8,
            },
          ],
          responseText: '温体仁叩首谢恩，眼底掠过一丝难以察觉的冷笑；钱谦益愤然南归常熟，誓与温党势不两立。',
          chronicleText: '崇祯元年春，温体仁发难会推，帝恶门户把持，逐钱谦益而渐倚体仁。',
        },
        {
          id: 'wen_qian_pick_qian',
          label: '斥温体仁落选诬陷，仍依廷推起用钱谦益入阁',
          stampText: '旧案早已勘明，岂容妄兴大狱？准依会推入阁',
          description: '安抚东林士林赢得清望，但东林势力骤增、日后推商税清丈必遇强阻。',
          tone: 'compromise',
          actions: [
            { type: 'APPOINT_MINISTER', ministerId: 'qian_qianyi', office: 'grand_secretary' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wen_tiren', measure: 'reprimand' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'factional_purge',
              involvedIds: ['wen_tiren', 'qian_qianyi', 'donglin'],
              summary: '廷推案中帝斥温体仁而擢钱谦益，温体仁怀恨蛰伏伺机反扑。',
              weight: 6,
            },
          ],
          responseText: '江南清流弹冠相庆，称颂圣上不听谗言；温体仁低头退班，袖中拳头攥得咯咯作响。',
          chronicleText: '帝斥温体仁构陷，卒用钱谦益入阁，江南清议咸颂圣明。',
        },
        {
          id: 'wen_qian_both_out',
          label: '各打五十大板！皆不准入阁，另召务实重臣参赞机务',
          stampText: '门户相攻最误社稷！二人俱着留任省过，另选干才',
          description: '借机扶植实干派并压制党争，但温、钱两边皆不讨好。',
          tone: 'rational',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wen_tiren', measure: 'reprimand' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'qian_qianyi', measure: 'reprimand' },
            { type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'influence', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '满朝文官见皇帝既不吃“东林清望”也不吃“孤立无党”那一套，一时竟不敢再胡乱借会推闹事。',
          chronicleText: '帝洞悉廷推党争之弊，俱斥温、钱而意在实干，朝堂稍肃。',
        },
        {
          id: 'wen_qian_audit_reveal',
          label: '【密查解锁】当殿抖出浙试旧档与落选私心，强推徐光启入阁镇场！',
          stampText: '尔等争权夺利，谁念边饷民生？着徐光启入阁参机！',
          description: '戳穿两派戏码，破格提拔徐光启入阁，大幅提升威望与实干派权柄！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'APPOINT_MINISTER', ministerId: 'xu_guangqi', office: 'grand_secretary' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wen_tiren', measure: 'reprimand' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'qian_qianyi', measure: 'reprimand' },
            { type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'influence', sign: 1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
          ],
          responseText: '东厂档册一甩，温体仁脸色铁青、钱谦益冷汗湿背！徐光启奉旨入阁，实学清风吹入文华殿。',
          chronicleText: '帝凭密档折服温、钱党争，破格擢徐光启入阁，实干之风始振。',
        },
      ],
      resolved: false,
    }),
  },

  // 3. 崇祯元年夏（Turn 4）：袁崇焕平台召对 · 五年复辽
  {
    id: 'evt_yuan_five_years',
    minTurn: 4,
    maxTurn: 6,
    condition: commandsLiaodong,
    build: (s) => ({
      id: `hist_yuan_5y_${s.turn}`,
      turn: s.turn,
      title: '督师袁崇焕请平台召对陈“五年复辽”方略疏',
      senderId: 'yuan_chonghuan',
      senderName: '袁崇焕',
      senderTitle: '兵部尚书兼督师蓟辽',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣袁崇焕谨奏：奴酋猖獗日久，全在边将掣肘、饷银不继！陛下若假臣便宜，赐尚方宝剑、使户部足额发饷、吏部与臣选将、朝臣勿以浮言掣臣肘，臣敢立军令状——五年之内，必复全辽，尽逐建奴于鸭绿江外！',
      groundTruth: {
        distortion: 'honest',
        summary: '袁崇焕确有守辽大才，然“五年复辽”实系激昂大话（关外实无速胜把握，且后续需借粮饷与暗中议和争取时间）。若完全轻信画饼而期望过高，日后必致君臣反目。',
        involvedMinisterId: 'yuan_chonghuan',
        region: 'liaodong',
        army: 'guanning',
        severity: 'large',
        recommendedActionHint: '可重用其守关宁之才，但应先约定守备之责。',
      },
      audited: false,
      auditReport:
        '【户部与厂卫合查】袁督师治兵守城乃天下第一，然其私下对幕僚亦言“五年复辽不过宽慰圣心，实须以守代攻、甚至借款议缓兵”。太仓若全按其所请岁拨数百万辽饷，中原势必空虚！',
      audienceSeed: {
        topic: '平台召对：袁崇焕“五年复辽”军令状是真方略，还是画大饼？',
        context: '崇祯元年平台召对，袁崇焕意气风发立下五年复辽誓言，户部呈上太仓亏空账本，群臣议论纷纷。',
        participantIds: ['yuan_chonghuan', 'bi_ziyan', 'wen_tiren', 'xu_guangqi'].filter(id => available(s, id)),
        fallbackExchanges: [
          {
            speakerId: 'yuan_chonghuan',
            speakerName: '袁崇焕',
            mood: '慷慨激昂，抱拳直视御案',
            content: '陛下！只要户部按月足饷、言官莫在背后咬人，五年复辽，臣敢以项上人头作保！',
          },
          {
            speakerId: 'bi_ziyan',
            speakerName: '毕自严',
            mood: '苦笑拱手，展开账册',
            content: '袁督师豪气干云，老臣钦佩。只是太仓眼下连旧欠都补不齐，若全供辽东，陕西与京营喝西北风不成？',
          },
          {
            speakerId: 'wen_tiren',
            speakerName: '温体仁',
            mood: '冷声幽幽，半垂眼睑',
            content: '陛下若准五年之约，话可都要记在起居注里。将来若复不了辽，又当如何向陛下交代呢？',
          },
        ].filter(e => available(s, e.speakerId)),
        fallbackDecrees: [
          {
            label: '务实托付：以稳守关宁为本，不必拘泥五年虚言',
            description: '赐尚方宝剑并酌拨军饷，明言“守稳宁锦便是大功”，降低君臣日后猜忌隐患',
            actions: [
              { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
              { type: 'SET_FLAG', flag: 'yuan_pragmatic_mandate', value: true },
            ],
            outcomeText: '袁崇焕闻言眼眶微热，深感圣上真懂兵事，拜谢出关专力经营宁锦防线。',
          },
          {
            label: '立下五年死令，倾国之力供辽东',
            description: '重金支持并立军令状，辽东战力大增但太仓吃紧，且埋下违约猜忌炸雷',
            actions: [
              { type: 'FUND_ARMY', army: 'guanning', tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 4 },
              { type: 'SET_FLAG', flag: 'yuan_five_year_oath', value: true },
            ],
            outcomeText: '满朝喝彩“中兴有望”，唯独毕自严看着见底的太仓账本暗自叹息。',
          },
        ],
      },
      choices: [
        {
          id: 'yuan_pragmatic',
          label: '务实授权：免立五年大话，敕其稳守关宁防线',
          stampText: '卿但守稳宁锦、勿轻言速胜，朕自为卿筹饷',
          description: '拨中档军饷、增袁崇焕忠诚，避免日后因大话破产而怒杀良将。',
          tone: 'rational',
          actions: [
            { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
            { type: 'SET_FLAG', flag: 'yuan_pragmatic_mandate', value: true },
          ],
          responseText: '袁崇焕听罢一愣，旋即伏地拜泣：“陛下真乃知兵之主！”出关后踏实修筑宁锦防务，不再虚骄。',
          chronicleText: '平台召对，帝戒袁崇焕勿矜五年虚期，但务稳守宁锦，君臣甚欢。',
        },
        {
          id: 'yuan_oath',
          label: '欣然准奏，着史官记下“五年复辽”军令状',
          stampText: '壮哉袁卿！赐尚方剑，五年必克全辽',
          description: '大笔拨饷并鼓舞辽东士气，但太仓剧烈承压，且若日后失利必引猜忌反噬。',
          tone: 'compromise',
          actions: [
            { type: 'FUND_ARMY', army: 'guanning', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 5 },
            { type: 'SET_FLAG', flag: 'yuan_five_year_oath', value: true },
          ],
          responseText: '群臣高呼万岁，袁崇焕昂首接剑出京；只是阁臣们退朝后纷纷窃语：“这口夸得太大，将来怎么收场？”',
          chronicleText: '崇祯元年，袁崇焕对平台誓五年复辽，帝大悦，赐尚方剑。',
        },
        {
          id: 'yuan_distrust',
          label: '当庭斥其夸口，派监军太监同赴辽东钳制',
          stampText: '复辽岂是空谈？着高起潜监军核实',
          description: '省下银两并强化控制，但严重挫伤边将忠诚与辽东防务。',
          tone: 'harsh',
          actions: [
            { type: 'SET_FLAG', flag: 'yuan_supervised', value: true },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'reprimand' },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
          ],
          responseText: '袁崇焕脸色骤变，俯首领旨却满腹郁结。辽东军中闻太监监军，士气顿沮。',
          chronicleText: '帝疑袁崇焕大言，遣内臣监其军，边将咸不自安。',
        },
      ],
      resolved: false,
    }),
  },

  // 4. 崇祯元年冬（Turn 6）：陕西大旱与裁撤驿站（李自成伏笔！）
  {
    id: 'evt_shaanxi_post_station',
    minTurn: 6,
    maxTurn: 8,
    build: (s) => ({
      id: `hist_shaanxi_post_${s.turn}`,
      turn: s.turn,
      title: '给事中刘懋请裁撤全国驿站以省冗费疏',
      ...relayPostPetition(s),
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣查天下驿递岁耗库银数十万两，皆为过往官员索取轿马之肥缺！今太仓奇绌，臣请尽裁各地冗驿，岁可省银数十万以充辽饷。至于陕西巡抚附奏称陕北今岁无雨、米珠薪桂，臣以为地方例行哭穷，不足为虑。',
      groundTruth: {
        distortion: 'underreport_disaster',
        summary: '陕北延安、米脂一带已赤地千里、草根树皮剥尽！此时若一刀切裁撤驿站，成千上万强悍善骑的失业驿卒（其中正有一名米脂驿卒叫李自成）将立刻挺而走险成为流寇骨干！',
        region: 'central',
        severity: 'large',
        recommendedActionHint: '切莫在陕西大旱时一刀切裁驿！应优先放粮赈灾或仅裁东南富庶之驿。',
      },
      audited: false,
      auditReport:
        '【锦衣卫西北密报】陕北灾情绝非哭穷！延安府饥民已开始聚众抢粮，米脂银川驿数十名精壮驿卒私下磨刀放话：“朝廷若断我活路，大伙儿便上山做闯王去！”',
      choices: [
        {
          id: 'post_cut_all',
          label: '准裁全国驿站，省下银两立充辽饷（史实路线）',
          stampText: '着即行裁驿省费，以济燃眉',
          description: '太仓立刻省出一笔银子，但西北大批失路驿卒即刻揭竿而起，流寇暴涨！',
          tone: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
            { type: 'SET_FLAG', flag: 'li_zicheng_unemployed', value: true },
          ],
          responseText: '诏书下达西北之日，米脂县银川驿一名壮硕驿卒丢下马鞭冷笑一声，转身没入茫茫黄土高原……',
          chronicleText: '帝从刘懋议裁天下驿卒，西北游民失所，多啸聚山林为盗，祸始烈焉。',
        },
        {
          id: 'post_relief_shaanxi',
          label: '仅裁东南奢靡驿站，留西北驿卒改编官兵并紧急赈陕',
          stampText: '东南冗驿可裁，西北严灾当急赈！',
          description: '耗费一笔太仓银两赈灾陕豫，却能从源头重挫流寇起势！',
          tone: 'rational',
          actions: [
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'SET_FLAG', flag: 'shaanxi_saved_early', value: true },
          ],
          responseText: '陕北赈粮与留驿旨意抢在严冬前送抵延安，无数濒死饥民与驿卒叩首泣恩，西北乱象竟被摁住大半！',
          chronicleText: '帝烛照西北灾情，独留陕驿而急发仓赈济，三秦乱萌颇熄。',
        },
        {
          id: 'post_audit_reveal',
          label: '【密查解锁】斥责刘懋蒙蔽圣听，改征江南官驿折银赈济陕西',
          stampText: '灾民命悬一线岂容轻忽！着以东南折银急赈三秦',
          description: '既省出经费又大赈陕西，民心与威望双丰收！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'SET_FLAG', flag: 'shaanxi_posts_preserved', value: true },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '你拍案甩出锦衣卫陕北密报，刘懋面如土色伏地请罪！东南驿站折银火速转运关中，李自成等辈无隙可乘。',
          chronicleText: '帝凭密报洞悉陕灾，转东南驿费以赈秦民，时人叹其英断。',
        },
      ],
      resolved: false,
    }),
  },

  // 4b. 崇祯二年夏（Turn 8）：双岛斩帅 · 袁崇焕擅杀毛文龙
  {
    id: 'evt_mao_wenlong_execution',
    minTurn: 8,
    maxTurn: 9,
    condition: commandsLiaodong,
    build: (s) => supervised(s) ? reviewDongjiang(s) : ({
      id: `hist_mao_wenlong_${s.turn}`,
      turn: s.turn,
      title: '【辽海惊变】督师袁崇焕渡海赴双岛、假尚方剑擅斩东江总兵毛文龙疏',
      senderId: 'yuan_chonghuan',
      senderName: '袁崇焕',
      senderTitle: '兵部尚书兼督师蓟辽',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣袁崇焕惶恐伏奏：东江总兵毛文龙盘踞皮岛八年，虚冒兵籍、岁糜登莱粮饷百万，不服督师节制，且暗通建奴私市人参！臣恐其养虎遗患，已亲渡沧海赴双岛阅兵，列其十二大罪，便宜行尚方宝剑立斩毛文龙于帐前，分东江兵为四协以安辽海！事起仓促未及先行请旨，臣自知专擅罪重，伏乞陛下圣明鉴察！',
      groundTruth: {
        distortion: 'honest',
        summary: '毛文龙确系骄横跋扈、吃空饷卖私货之海上军阀，然其孤悬皮岛牵制后金后背乃重要棋子；袁崇焕未请旨便斩一品实缺大将，虽出自公心整肃边防，却狠狠戳中天子“大权旁落、边将专擅”的逆鳞，且令东江旧部孔有德、耿仲明心怀怨望，直接埋下日后己巳之变与吴桥兵变双重大雷！',
        involvedMinisterId: 'yuan_chonghuan',
        region: 'liaodong',
        army: 'guanning',
        severity: 'large',
        recommendedActionHint: '切忌表面含糊赞许、心里却记死账！要么明旨追认并火速派人安抚东江旧部防叛变，要么借机明定军法边界。',
      },
      audited: false,
      auditReport:
        '【东厂登莱密报】毛文龙确有虚冒粮饷、抗令不遵之罪，然其麾下孔有德、尚可喜等悍将皆视毛为义父！如今毛死岛乱，登莱粮船断供，东江残部已暗生怨恨；更紧要者，皇太极闻毛文龙已死，抚掌大笑“吾无后顾之忧矣”，正秘密调集蒙古轻骑准备绕道入关！',
      choices: [
        {
          id: 'mao_ratify_and_stabilize',
          label: '明旨追认其功并速拨专饷安抚东江四协，严防皮岛旧部生变',
          stampText: '毛文龙骄横失律，卿便宜行事朕实鉴之；速抚东江诸将毋令惊溃',
          description: '虽斥太仓银 28 万两且君威微受挑战，却能保住君臣互信、稳住东江旧部并削减吴桥兵变隐患！',
          tone: 'rational',
          actions: [
            { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: true },
            { type: 'SET_FLAG', flag: 'jisi_fortified', value: false },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
            { type: 'SET_FLAG', flag: 'dongjiang_stabilized', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -4 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'tiny' },
          ],
          responseText: '袁崇焕捧旨长叹感佩天子大度；朝廷特使携银赶赴皮岛，孔有德等东江将领虽仍心怀戚戚，终究不敢立刻哗变。',
          chronicleText: '袁崇焕双岛斩毛文龙，帝明旨追认而急抚东江余众，辽海暂安。',
        },
        {
          id: 'mao_fake_praise_grudge',
          label: '外示温旨嘉勉，心中暗记其“目无君父”专擅大罪（史实隐忍）',
          stampText: s.flags.yuan_five_year_oath
            ? '卿既已便宜处置，着好生善后，勿负五年之约'
            : '卿既已便宜处置，着好生善后，务守宁锦',
          description: '不花一文钱、表面风平浪静，但猜忌飙升并埋下君臣离心死结，东江亦无人善后！',
          tone: 'compromise',
          actions: [
            { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: true },
            { type: 'SET_FLAG', flag: 'jisi_fortified', value: false },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 8 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
            { type: 'SET_FLAG', flag: 'mao_wenlong_grudge', value: true },
            {
              type: 'RECORD_GRUDGE',
              kind: 'broken_promise',
              involvedIds: ['yuan_chonghuan', 'wen_tiren', 'pragmatists'],
              summary: '崇祯二年夏袁崇焕未请旨擅斩一品大将毛文龙，帝表面嘉勉而内心深忌其专擅。',
              weight: 9,
            },
          ],
          responseText: '你合上奏折，指节发白低语：“一品大帅，不经请旨说杀便杀，眼里还有朕么？”朝中言官闻风而动，暗暗记下此笔。',
          chronicleText: '袁崇焕擅斩毛文龙，帝外示优容而中实衔之，东江牵制之势遂衰。',
        },
        {
          id: 'mao_reprimand_strict',
          label: '严旨申斥袁崇焕专擅之罪，罚俸留任并收回部分尚方剑便宜权',
          stampText: '一品大帅岂容擅杀？姑念守辽之劳罚俸戴罪，嗣后军令必先奏闻！',
          description: '立下清晰规矩捍卫皇权，但挫伤袁崇焕与关宁军士气。',
          tone: 'harsh',
          actions: [
            { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: true },
            { type: 'SET_FLAG', flag: 'jisi_fortified', value: false },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'reprimand' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 4 },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
          ],
          responseText: '切责诏书传至宁远，袁崇焕闷坐帅帐良久无言，麾下祖大寿等辽将面面相觑，隐隐感到京城吹来的寒风。',
          chronicleText: '帝切责袁崇焕擅杀毛文龙之罪，勒令戴罪守辽，边帅稍惧。',
        },
        {
          id: 'mao_audit_prepare_jisi',
          label: '【密查解锁】洞悉皇太极借机绕道之谋！稳抚东江并急敕蓟镇戒备喜峰口！',
          stampText: '建奴无后顾之忧必思绕道入犯！着抚东江、急固喜峰大安各口！',
          description: '拨太仓 28 万两化解皮岛叛乱苗头，提前布防京畿隘口，大幅挫减己巳之变冲击！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'SET_FLAG', flag: 'mao_wenlong_executed', value: true },
            { type: 'SET_FLAG', flag: 'jisi_fortified', value: true },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
            { type: 'SET_FLAG', flag: 'dongjiang_stabilized', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ],
          responseText: '你拍案看穿皇太极动向！一面急抚皮岛旧部，一面飞檄蓟辽增兵堵守大安口、喜峰口，关外斥候大惊失色。',
          chronicleText: '帝凭东厂密报预察奴酋绕道之谋，急抚东江而增戍蓟镇，京畿稍固。',
        },
      ],
      resolved: false,
    }),
  },

  // 5. 崇祯二年冬（Turn 10）：己巳之变 · 皇太极绕道蒙古入塞
  {
    id: 'evt_jisi_crisis',
    minTurn: 10,
    maxTurn: 12,
    build: (s) => {
      const preFortified = passesHeld(s)
      if (!commandsLiaodong(s)) return defendCapital(s, preFortified)
      const oath = s.flags.yuan_five_year_oath
      const killed = maoExecuted(s)
      const charge = (oath ? '袁崇焕曾立五年复辽军令状，' :
        s.flags.yuan_pragmatic_mandate ? '袁督师奉旨稳守宁锦，' : '袁督师节制蓟辽，') +
        (preFortified ? '今敌骑竟叩蓟镇！' : '今敌骑竟逼京师！') +
        (killed ? '此前又擅杀毛文龙，' : '') + '今有内侍传言金营密约，岂能不查？'
      const sun = available(s, 'sun_chengzong')
      const report: Memorial = {
        id: `hist_jisi_${s.turn}`,
        turn: s.turn,
        title: preFortified
          ? '【己巳阻击战】皇太极绕道蒙古强叩喜峰大安口！蓟辽预备军死战，城内忽起反间妖言'
          : '【八百里加急】己巳之变！建奴破遵化兵临京师城下',
        senderId: 'yuan_chonghuan',
        senderName: '兵部与京师戒严司',
        senderTitle: '紧急军情',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: preFortified
          ? `陛下急览！皇太极正面难撼关宁，竟亲率八旗主力绕道喀喇沁蒙古猛扑喜峰口与大安口！幸赖陛下提前增戍蓟镇，边墙守军拼死阻击令建奴攻势受挫、未能长驱直破京畿；督师袁崇焕亦已星夜率关宁铁骑驰援夹击。然京城内忽起沸天流言，竟有被俘逃回太监哭喊“建奴绕道乃袁督师暗通密约欲胁迫城下之盟”！朝中政敌借题发难，请拿问袁崇焕以平众怒！`
          : '陛下急览！皇太极亲率八旗精锐绕道蒙古、突破大安口与遵化，京师骤响警钟！督师袁崇焕已昼夜狂奔二百里驰援至广渠门外血战却敌。然城内忽起沸天流言，传称建奴乃袁崇焕暗中引来“胁迫城下之盟”，更有被俘逃回太监泣称亲耳听见金营密语“此乃袁督师密约”！满城士绅哭嚎请斩袁崇焕以安人心！',
        groundTruth: {
          distortion: 'partisan_slander',
          summary: preFortified
            ? '提前增戍喜峰口之谋已大挫皇太极锐气！然八旗绕道之大势难避，皇太极见强攻不成遂急施反间计离间君臣。此刻稳住袁崇焕与关宁铁骑，即可反将入塞八旗打得大败而归！'
            : '所谓“袁崇焕通敌”实乃皇太极所施低劣反间计！袁崇焕星夜驰援血战广渠门、忠心可鉴，政敌借机落井下石。',
          involvedMinisterId: 'yuan_chonghuan',
          region: 'jingji',
          army: 'guanning',
          severity: 'large',
          recommendedActionHint: '识破反间计力保袁崇焕可保关宁铁骑忠心；若盛怒诛杀，辽东精锐将彻底寒心！',
        },
        audited: false,
        auditReport:
          '【东厂密查实情】那逃回之杨太监，实乃皇太极故意放纵脱逃！金营帐外二人唱双簧之语漏洞百出。袁崇焕昨日于城外身中数箭仍死战不退，断无通敌之理；然若陛下杀之，祖大寿与关宁铁骑必当夜溃逃关外！',
      audienceSeed: {
        topic: '己巳之变御前廷议：袁崇焕是忠臣驰援，还是通敌卖国？',
        context: (preFortified ? '蓟镇守军挡住敌锋。' : '皇太极兵临北京城下。') + '朝中有人借流言发难。' + charge,
        participantIds: ['wen_tiren', 'zhu_chunchen', 'sun_chengzong', 'xu_guangqi'],
        fallbackExchanges: [
          {
            speakerId: 'wen_tiren',
            speakerName: '温体仁',
            mood: '面色阴冷，拱手沉声',
            content: '陛下！' + charge,
          },
          {
            speakerId: 'zhu_chunchen',
            speakerName: '朱纯臣',
            mood: '双腿微颤，哭嚎附和',
            content: '京城百姓都说袁督师引贼入室！陛下若不拿他，万一关宁军和建奴里应外合，臣等阖家老小性命休矣！',
          },
          {
            speakerId: 'sun_chengzong',
            speakerName: '孙承宗',
            mood: '白须震怒，拍案直陈',
            content: '荒唐！昨日阵前是谁拼死顶住八旗铁骑？那是皇太极的拙劣反间计！临阵斩大将，关宁军立时瓦解，正中建奴下怀！',
          },
        ],
        fallbackDecrees: [
          {
            label: '识破反间，慰劳袁崇焕并令诸镇协防京师',
            description: '顶住满城流言保住大将，关宁军感恩死战，击退八旗入寇',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
              { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -8 },
              { type: 'SET_FLAG', flag: 'yuan_spared', value: true },
            ],
            outcomeText: '你厉声喝斥反间妖言，亲赐御酒慰劳城外袁军！关宁将士感泣奋勇死战，皇太极见反间不成、久攻不下，只得悻悻退兵！',
          },
          {
            label: '怒而下狱磔杀袁崇焕（史实悲剧）',
            description: '顺应城内恐慌杀袁泄愤，但关宁军溃散、朝野寒心值暴涨！',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'execute' },
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 10 },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
              { type: 'SET_FLAG', flag: 'yuan_executed', value: true },
            ],
            outcomeText: '袁崇焕冤死西市，京师愚民争食其肉；祖大寿闻讯大惊，连夜率关宁铁骑狂奔出关，辽东长城自毁一半！',
          },
        ],
      },
      choices: [
        {
          id: 'jisi_spare_yuan',
          label: '识破反间计！力保袁崇焕、赐酒犒军共击建奴',
          stampText: '此乃奴酋反间妖言！着赐御酒犒劳袁督师死战',
          description: '扛住满城流言与清议压力，关宁军感恩死战击退皇太极。',
          tone: 'rational',
          blockedByHighSuspicion: Boolean(oath || s.flags.mao_wenlong_grudge),
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -6 },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'SET_FLAG', flag: 'yuan_spared', value: true },
            {
              type: 'RECORD_GRUDGE',
              kind: 'heroic_save',
              involvedIds: ['yuan_chonghuan', 'zu_dashou', 'sun_chengzong', 'pragmatists'],
              summary: '己巳之变帝力排众议识破皇太极反间计，赐酒力保袁崇焕，辽东诸将铭感于心。',
              weight: 9,
            },
          ],
          responseText: '袁崇焕接过御酒泣不成声，率关宁铁骑血战阵前，硬生生逼退皇太极！金营诸贝勒皆叹“明主竟不受间”。',
          chronicleText: '己巳之变，建奴行反间谗袁崇焕，帝明察不动，赐酒励战，奴遂遁去。',
        },
        {
          id: 'jisi_detain_soft',
          label: '暂解兵权交孙承宗统领，软禁袁崇焕待敌退后查清',
          stampText: '着孙承宗暂统辽兵，袁崇焕候旨听勘',
          description: '折中降温，免于自毁长城，但袁崇焕及边将仍有芥蒂。',
          tone: 'compromise',
          actions: [
            { type: 'APPOINT_MINISTER', ministerId: 'sun_chengzong', office: 'liaodong_commander' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
          ],
          responseText: '老帅孙承宗火速接掌防务稳住关宁军心，皇太极无隙可乘退去；袁崇焕虽免一死，心中终觉寒凉。',
          chronicleText: '己巳警急，帝命孙承宗代统辽师，留袁崇焕勘问，京师获安。',
        },
        {
          id: 'jisi_kill_yuan',
          label: '【盛怒诛杀】立拿袁崇焕下诏狱，凌迟处死以正国法！（史实）',
          stampText: '通敌误国，罪不容诛！立拿问凌迟！',
          description: '安抚了京师恐慌愚民，但自毁长城，朝野寒心暴涨、关宁军震骇！',
          tone: 'impulsive',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'execute' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 10 },
            { type: 'SET_FLAG', flag: 'yuan_executed', value: true },
            {
              type: 'RECORD_GRUDGE',
              kind: 'execution',
              involvedIds: ['yuan_chonghuan', 'zu_dashou', 'sun_chengzong', 'pragmatists'],
              summary: '己巳之变帝中反间计凌迟督师袁崇焕，辽东宿将祖大寿等自此深惧朝廷猜忌。',
              weight: 10,
            },
          ],
          responseText: '一声令下，袁崇焕被锦衣卫当殿锁拿。皇太极在城外听闻消息大笑拍案：“吾除一大患矣！”',
          chronicleText: '己巳之变，帝中反间，下袁崇焕于狱并磔之，自此边将人人自危。',
        },
        {
          id: 'jisi_audit_clear',
          label: '【密查解锁】当众宣读东厂证词揭穿反间，斩造谣太监以震京师',
          stampText: '着斩妖言惑众者！封袁卿太子太保死战破贼',
          description: '大破反间计、极大提升威望并重创皇太极锐气！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'yuan_chonghuan', measure: 'praise' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -8 },
            { type: 'SET_FLAG', flag: 'yuan_spared', value: true },
            {
              type: 'RECORD_GRUDGE',
              kind: 'heroic_save',
              involvedIds: ['yuan_chonghuan', 'zu_dashou', 'pragmatists'],
              summary: '己巳之变帝发厂卫查清反间实证，斩妖言太监而重奖袁崇焕，君臣际遇一时无两。',
              weight: 9,
            },
          ],
          responseText: '你当庭摔出东厂实证，斩杀传谣奸细！全城军民豁然开朗，关宁铁骑士气如虹反冲八旗营盘，京师转危为安！',
          chronicleText: '帝发厂卫尽得奴酋反间之状，斩奸细而励袁师，己巳大捷！',
        },
      ],
      resolved: false,
      }
      report.content += '言官上疏道：“' + charge + '”'
      if (killed) report.groundTruth.summary += '双岛擅斩毛文龙确有其事，却不能据此断定通敌。'
      const debate = report.audienceSeed!
      debate.participantIds = debate.participantIds.filter(id => available(s, id))
      debate.fallbackExchanges = debate.fallbackExchanges.filter(e => available(s, e.speakerId))
      if (!sun) report.choices = report.choices.filter(c => c.id !== 'jisi_detain_soft')
      if (oath) {
        const spare = report.choices.find(c => c.id === 'jisi_spare_yuan')!
        spare.description += '前有军令状，力保督师另损威望。'
        const decree = debate.fallbackDecrees[0]
        decree.description += '，但因军令状折损威望'
        for (const option of [spare, decree]) {
          option.actions.push({ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 })
        }
      }
      const relief = awaitRelief()
      report.choices.push(relief)
      debate.fallbackDecrees.push({
        label: relief.label, description: relief.description,
        actions: relief.actions, outcomeText: relief.responseText,
      })
      return report
    },
  },

  // 5b. 崇祯三年春（Turn 11）：孙承宗收复永平遵化四城
  {
    id: 'evt_sun_recover_four_cities',
    minTurn: 11,
    maxTurn: 13,
    condition: (s) => !passesHeld(s) && !s.flags.four_cities_recovered &&
      available(s, 'sun_chengzong') && available(s, 'zu_dashou'),
    build: (s) => ({
      id: `hist_sun_four_cities_${s.turn}`,
      turn: s.turn,
      title: '老帅孙承宗请督关宁诸将反攻永平、遵化、迁安、滦州四城疏',
      senderId: 'sun_chengzong',
      senderName: '孙承宗',
      senderTitle: '督理通州军务',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣孙承宗顿首：皇太极主力虽暂退关外，犹留贝勒阿敏率八旗劲旅死守永平、遵化、迁安、滦州京东四城，如尖刀抵在紫禁城咽喉！臣已驰书稳住祖大寿与关宁诸将，今阿敏孤军深入、补给拉长，正宜趁春融发兵合围，一举收复四城！唯需太仓先拨三十万两行粮火药，且须严禁朝中监军指手画脚。伏乞圣断！',
      groundTruth: {
        distortion: 'honest',
        summary: '绝佳反攻战机！贝勒阿敏在永平屠城泄愤已失民心，且孤军畏战。须先核实辽东兵力与欠饷，足额拨付行粮火药，方有望一战连复四城，重铸己巳之变后崩塌的帝国信心！',
        involvedMinisterId: 'sun_chengzong',
        region: 'liaodong',
        army: 'guanning',
        severity: 'large',
        recommendedActionHint: '全力支持老帅孙承宗收复永平四城，可借机修复关宁军心并重振朝廷威望！',
      },
      audited: false,
      auditReport:
        '【东厂京东密报】守城清将阿敏每日饮酒虐民、与麾下汉军将领离心离德！关宁军中红夷大炮已运抵滦州城外，须再核营中兵力与欠饷，待户部三十万两行粮火药到齐，方可进兵！',
      choices: [
        {
          id: 'sun_four_full_push',
          label: '全力支持！拨付行粮火药，赐老帅便宜行事之权连复四城',
          stampText: '京东四城乃肘腋之患！着速拨三十万两行粮火药，一应军务尽付孙卿专断！',
          description: '拨足行粮火药，交孙承宗督军进击，收复四城可振作军民士气。',
          tone: 'rational',
          actions: [
            { type: 'SETTLE_STORY_FUNDS', purpose: 'four_cities' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'medium' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'sun_chengzong', measure: 'praise' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
            { type: 'SET_FLAG', flag: 'four_cities_recovered', value: true },
          ],
          responseText: '三十万两行粮火药运抵军前，辽东诸营合围，红夷大炮轰塌滦州城垛，阿敏吓破胆连夜屠城弃永平北逃！孙承宗与祖大寿三日连复四城，京师百姓焚香欢呼！',
          chronicleText: '崇祯三年春，老帅孙承宗督祖大寿等连复永平、遵化、迁安、滦州四城，京师解严。',
        },
        {
          id: 'sun_four_cautious',
          label: '暂缓拨款，围而不攻，待敌粮尽自退',
          stampText: '着稳扎围困、勿轻损锐卒',
          description: '省下银两，但战机拖延、京东百姓惨遭屠戮，后金从容满载而归。',
          tone: 'compromise',
          actions: [
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
          ],
          responseText: '明军逡巡不前，阿敏从容搜刮永平四城金银人口、一把火烧空城池扬长出关，京东赤地百里。',
          chronicleText: '帝惜饷令缓攻，建奴掳掠京东四城满载而归，士民痛之。',
        },
        {
          id: 'sun_four_audit_ambush',
          label: '【密查解锁】密令祖大寿轻骑抄截冷口归路，重创阿敏夺回被掠银口！',
          stampText: '阿敏内乱欲遁！拨三十万两行粮火药，着孙卿正面炮轰、祖大寿伏兵冷口截杀！',
          description: '先拨足行粮火药。战后若有缴获，再另行解交太仓。',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'SETTLE_STORY_FUNDS', purpose: 'four_cities' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'sun_chengzong', measure: 'praise' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 9 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
            { type: 'SET_FLAG', flag: 'four_cities_recovered', value: true },
          ],
          responseText: '三十万两行粮火药先期抵营，孙承宗督师炮击，连复四城。阿敏仓皇北遁撞进冷口伏击圈，丢下满车辎重与万余被掠百姓狼狈逃回沈阳，皇太极怒将阿敏圈禁终身！',
          chronicleText: '帝凭密报敕孙承宗、祖大寿夹击冷口，大破阿敏尽复四城，夺还资畜无算。',
        },
        {
          id: 'sun_four_liaodong_empty',
          label: '缓攻四城，先安置京东流民',
          stampText: '无兵不可轻进，令沿途州县设棚收容',
          description: '错失反攻时机，威望下降，四城仍在敌手。',
          tone: 'compromise',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
          ],
          responseText: '孙承宗收回进兵檄文。州县设棚收容逃户，阿敏得以加固城防。',
          chronicleText: '辽东兵力不继，帝缓京东四城之役，命州县收容流民。',
        },
      ],
      resolved: false,
    }),
  },

  // 6. 崇祯三年秋（Turn 13）：徐光启倡议西洋红夷火器与农政改革
  {
    id: 'evt_xu_western_tech',
    minTurn: 13,
    maxTurn: 16,
    build: (s) => ({
      id: `hist_xu_west_${s.turn}`,
      turn: s.turn,
      title: '礼部侍郎徐光启请聘西洋技师、铸红夷巨炮并推甘薯农政疏',
      senderId: 'xu_guangqi',
      senderName: '徐光启',
      senderTitle: '礼部左侍郎兼翰林学士',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'normal',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣徐光启顿首：建奴骑射虽猛，唯畏泰西红夷大炮；中原饥荒虽烈，唯赖高产番薯玉米与兴修水利可救。臣请每年拨银十万，于京师设火器格物局，聘澳门葡师教习铸炮操演，并令天下广种番薯救荒！然礼科给事中斥臣“用夷变夏、耗费靡资”，伏乞圣裁。',
      groundTruth: {
        distortion: 'honest',
        summary: '徐光启乃真知灼见！短期虽需持续耗费银两并引来守旧清流非议，然长期可大幅提升关宁火器战力、缓解小冰河饥荒，更是开启【西学东渐·火器维新】结局的基石。',
        involvedMinisterId: 'xu_guangqi',
        severity: 'medium',
        recommendedActionHint: '若财政尚能咬牙挤出经费，极力支持徐光启将收获丰厚长远回报！',
      },
      audited: false,
      auditReport:
        '【东厂核查】徐光启府中简朴清贫、绝无贪墨，其所呈红夷大炮试射样品确可轰穿三层厚垣；反对者多系不懂火器之迂腐清流。',
      choices: [
        {
          id: 'xu_full_support',
          label: '大力支持！设泰西火器农政局并擢升徐光启入阁',
          stampText: '实学救国何分华夷！准设局拨款',
          description: '开启西学火器长期政策（每季耗银10万，持续增长西学进度与关宁战力）。',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'POLICY_TOGGLE', policy: 'western_firearms', value: true },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
          ],
          responseText: '徐光启老泪纵横，即刻召来汤若望与宋应星着手改制火炮、刊印《农政全书》广布番薯种苗！',
          chronicleText: '崇祯三年，帝纳徐光启议，开火器农政新局，泰西器学由是大兴。',
        },
        {
          id: 'xu_modest',
          label: '太仓拮据，仅拨小额经费先试铸数门',
          stampText: '姑准试铸十门，视效再议',
          description: '花费极小，稳妥小幅推进西学进度。',
          tone: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'compromise', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
          ],
          responseText: '徐光启虽觉杯水车薪，仍竭尽心血铸成数门精良红夷炮运往宁远。',
          chronicleText: '帝准徐光启略试铸西洋大炮。',
        },
        {
          id: 'xu_reject',
          label: '驳回奇技淫巧，省下银两先救急饷',
          stampText: '祖宗成法岂容夷技紊乱？驳回',
          description: '省钱且讨好保守清流，但错失火器革新先机。',
          tone: 'harsh',
          actions: [
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 4 },
          ],
          responseText: '守旧言官纷纷颂圣上“尊崇华夷之辨”；徐光启抱卷出殿，长叹大明坐失天时。',
          chronicleText: '帝斥西洋火器之议为奇技淫巧，未行。',
        },
      ],
      resolved: false,
    }),
  },

  // 6b. 崇祯四年夏（Turn 16）：大凌河之围与祖大寿孤城苦守
  {
    id: 'evt_dalinghe_siege',
    minTurn: 16,
    maxTurn: 17,
    condition: (s) => available(s, 'zu_dashou'),
    build: (s) => {
      const yuanKilled = Boolean(s.flags.yuan_executed)
      return {
        id: `hist_dalinghe_${s.turn}`,
        turn: s.turn,
        title: '【辽东告急】大凌河新城遭皇太极合围，祖大寿孤城断粮求援疏',
        senderId: 'zu_dashou',
        senderName: '祖大寿',
        senderTitle: '辽东前锋总兵',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: yuanKilled
          ? '臣祖大寿泣血急奏：臣奉命修筑大凌河城，工未半而皇太极倾国数万八旗掘壕长围！如今城中粮绝、杀马食皮，关外诸援军却观望不敢轻进！臣与麾下辽将死守至今，唯夜深人静之际，诸将常相顾私语：“昔年袁督师血战保京尚且惨死西市，我等今日饿死孤城又图甚么？”伏乞陛下速决援军方略，勿寒辽人之心！'
          : '臣祖大寿急奏：臣奉旨修筑大凌河前哨新城，版筑未竟而皇太极亲率八旗精锐并新铸红夷大炮掘壕重围！城内一万四千辽东精锐粮草将尽、商民相食，而援兵监军互相推诿！若大凌河失陷，锦州与宁远门户洞开；臣誓死不降，唯求陛下速发饷粮、严催外援破围！',
        groundTruth: {
          distortion: 'honest',
          summary:
            '大凌河筑城乃步步为营之良策，然冒进过早导致城未完而被围！历史中因明朝援军指挥混乱、互不统属而在小凌河大败，祖大寿粮尽人相食被迫诈降脱身，辽东元气大伤；若能果断拨饷并令关宁主帅统一节制稳步接应，或可保全这批辽东铁血宿将！',
          involvedMinisterId: 'zu_dashou',
          region: 'liaodong',
          army: 'guanning',
          severity: 'large',
          recommendedActionHint: '切莫令监军瞎催援军零星添油送死！应发饷稳军、统一指挥救出祖大寿与关宁精锐。',
        },
        audited: false,
        auditReport:
          '【东厂辽东密报】皇太极此次志在围城打援，已将八旗主力埋伏在锦州至大凌河沿途！城内祖大寿部确实已经开始宰杀战马充饥，而援军监军太监与文官还在为“谁打头阵”吵得不可开交，再不统一号令必重演小凌河惨败！',
        choices: [
          {
            id: 'dalinghe_unified_rescue',
            label: '发银犒赏关宁精锐、撤去掣肘监军，敕主帅统一节制稳步接应突围',
            stampText: '撤去监军掣肘！着发饷接应祖大寿全师突围，保我辽东柱石！',
            description: '消耗太仓补饷，但避免添油惨败、救出祖大寿与辽东精锐并极大赢得边将忠心！',
            tone: 'rational',
            actions: [
              { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'zu_dashou', measure: 'praise' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'heroic_save',
                involvedIds: ['zu_dashou', 'sun_chengzong', 'wu_sangui', 'pragmatists'],
                summary: '崇祯四年大凌河之围，帝撤掣肘监军并发饷接应祖大寿突围，辽东将门咸感圣恩。',
                weight: 7,
              },
            ],
            responseText: '关宁诸将终于有了统一号令，排开战车火炮步步逼近外围壕沟！祖大寿趁夜杀开血路与援军会师锦州，虽弃新城却保住了满营辽东精锐！',
            chronicleText: '大凌河被围，帝罢监军掣肘、发饷统一节制，祖大寿得全师突围归锦州。',
          },
          {
            id: 'dalinghe_rush_relief',
            label: '严旨限期三日解围！命各地援军不计代价强冲八旗长壕（史实惨败）',
            stampText: '新城耗银百万岂容轻弃？限三日击退建奴！',
            description: '不愿花额外稳饷、急功近利催战，导致援军被各个击破、大凌河陷落、祖大寿被迫诈降！',
            tone: 'impulsive',
            actions: [
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
              {
                type: 'RECORD_GRUDGE',
                kind: 'broken_promise',
                involvedIds: ['zu_dashou', 'sun_chengzong', 'pragmatists'],
                summary: '大凌河之役朝廷瞎催零星援军送死致全线溃败，祖大寿孤立无援寒心透顶。',
                weight: 8,
              },
            ],
            responseText: '四万援军被皇太极在长山、小凌河伏兵逐个歼灭！大凌河城中人相食尽，祖大寿泣血毁城诈降以脱身，关外防线退回锦州一线。',
            chronicleText: '大凌河援师促战大败，城陷，祖大寿佯降走归锦州。',
          },
          {
            id: 'dalinghe_audit_counter',
            label: '【密查解锁】识破皇太极围点打援毒计！明令撤城保人、回师炮轰清军薄弱侧翼',
            stampText: '建奴欲诱我添油送死！着弃空城保精锐，以红夷炮反击侧翼！',
            description: '精准破局，不损关宁根基反创八旗伏兵，威望大涨！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'medium' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'zu_dashou', measure: 'praise' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
            ],
            responseText: '你一眼看穿皇太极口袋阵！锦州援军改走海路炮船夹击清军侧背，掩护祖大寿全师完好撤回，皇太极白围数月折损反重！',
            chronicleText: '帝察奴酋围城打援之谋，敕祖大寿弃虚城而击敌侧背，全师凯还。',
          },
        ],
        resolved: false,
      }
    },
  },

  // 6c. 崇祯四年冬（Turn 18）：吴桥兵变 · 孔有德携红夷大炮叛投后金
  {
    id: 'evt_wuqiao_mutiny',
    minTurn: 18,
    maxTurn: 19,
    build: (s) => {
      const stabilized = Boolean(s.flags.dongjiang_stabilized)
      const war = s.offices.war
      return {
        id: `hist_wuqiao_${s.turn}`,
        turn: s.turn,
        title: '【山东惊变】吴桥兵变！辽将孔有德哗变夺城，欲携西洋红夷大炮浮海投金！',
        senderId: war && s.ministers[war]?.status === 'active' ? war : 'war',
        senderName: '山东巡抚与登莱巡抚孙元化急奏',
        senderTitle: '山东八百里加急',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: !maoExecuted(s)
          ? (stabilized ? '前发实饷，岛上未见响应。' : '') + '援辽军行至吴桥，大雪断粮，孔有德率众哗变，回扑登州！城中红夷巨炮若失，关宁危矣！'
          : stabilized
          ? '陛下急览！登莱巡抚孙元化奉调派参将孔有德率东江旧部驰援辽东，行至吴桥忽遇暴雪断粮，乡绅闭门不肯卖米，一士卒偷吃豪绅一只鸡竟被县令穿箭游街！孔有德旧怨复燃，竟劫杀县官倒戈回扑登州！更骇人者，登州军械库藏有徐光启、孙元化呕心铸造的数十门西洋红夷巨炮与葡籍炮师，若落入叛军之手必成建奴攻城利器！'
          : '陛下急览！毛文龙旧部孔有德奉调赴援大凌河，行至山东吴桥逢大雪断粮，只因一卒盗豪绅一鸡被斩，全军旧怨引爆骤然哗变！叛军已连陷临邑、陵县，直扑登州城！登州乃朝廷西洋火器重镇，库藏红夷大炮三十余门、精炼火药数万斤，巡抚孙元化书生念旧犹欲招抚！若叛军夺炮渡海投奔皇太极，大明关宁坚城危矣！',
        groundTruth: {
          distortion: 'honest',
          summary:
            '明末最致命的战略失血之一！历史中孙元化念及旧情力主招抚耽误战机，致孔有德攻破登州抢走全套西洋红夷大炮与工匠浮海投降后金——从此后金拥有了轰塌明朝坚城的火炮部队（乌真超哈）！此刻必须铁腕速剿或抢先转移销毁火炮，绝不能让红夷巨炮落入皇太极手中！',
          region: 'jingji',
          severity: 'large',
          recommendedActionHint: '断不可坐等招抚拖延！立即发兵死保登州火炮库并严令封锁辽海渡口！',
        },
        audited: false,
        auditReport:
          '【东厂登州密探急报】登州城内已有耿仲明等辽籍将官暗通孔有德，准备开城献炮！孙元化浑然不觉还在写招抚书！只要陛下立刻秘敕登州水师连夜将红夷大炮装船转运天津或沉海毁弃，同时发关宁精骑南下合剿，便可保住大明火器独门绝技不落敌手！',
        choices: [
          {
            id: 'wuqiao_crush_save_cannons',
            label: '严斥招抚幻想！火速调精兵围剿叛军并死保登州红夷火炮！',
            stampText: '红夷巨炮乃国之利器，岂容资敌？速调精锐合剿，违令误机者斩！',
            description: '耗费一笔军费平叛，但保住西洋火器优势不落入后金，大幅遏制清军攻城能力！',
            tone: 'rational',
            actions: [
              { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'small' },
              { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
              { type: 'SET_FLAG', flag: 'wuqiao_cannons_saved', value: true },
            ],
            responseText: '飞骑严旨喝醒登州守军，叛军未及近城，红夷大炮与葡师已抢运出海！关宁援兵与山东官军两面夹击，孔有德全军溃散，皇太极企盼西洋巨炮的春秋大梦彻底落空！',
            chronicleText: '吴桥兵变，帝严斥姑息、急保登州火器而发兵扑灭之，红夷巨炮终未资敌。',
          },
          {
            id: 'wuqiao_pacify_disaster',
            label: '省银息事：准孙元化招抚孔有德，待其归顺再议（史实大灾难）',
            stampText: '东江旧卒本为寒苦所迫，着孙元化好言招抚，勿动干戈',
            description: '省下眼下平叛银两，但孔有德赚开登州城夺走全套红夷大炮与工匠叛投后金！',
            tone: 'compromise',
            actions: [
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: -1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
              { type: 'SET_FLAG', flag: 'qing_got_red_cannons', value: true },
              {
                type: 'RECORD_GRUDGE',
                kind: 'scapegoat',
                involvedIds: ['xu_guangqi', 'pragmatists'],
                summary: '吴桥兵变姑息招抚致登州陷落、红夷大炮尽入后金，朝廷杀孙元化泄愤，西学一脉元气大伤。',
                weight: 8,
              },
            ],
            responseText: '孔有德假意受抚赚开登州城门，洗劫西洋火器局后扬帆北投沈阳！皇太极出城十里亲迎大笑：“天赐我红夷巨炮也！”',
            chronicleText: '吴桥变作，抚议误机，登州陷，孔有德携红夷大炮浮海降金，自此奴始精火器。',
          },
          {
            id: 'wuqiao_audit_purge_traitors',
            label: '【密查解锁】密斩登州内应耿仲明，抢运巨炮入津并截杀叛军于莱州！',
            stampText: '内应已露！着锦衣卫密擒耿仲明，抢运巨炮而合歼叛卒！',
            description: '一石二鸟：全歼叛军、保全西洋炮师并大振西学火器革新进度！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
              { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'small' },
              { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              { type: 'SET_FLAG', flag: 'wuqiao_cannons_saved', value: true },
            ],
            responseText: '锦衣卫夜入登州军营擒斩内应，城头数十门红夷大炮调转炮口迎头痛击孔有德！叛乱一战而平，葡籍技师感念保全之恩倾囊授艺！',
            chronicleText: '帝凭东厂密报立斩登州内应，保红夷炮而平吴桥之乱，泰西火器益精。',
          },
        ],
        resolved: false,
      }
    },
  },

  // 6d. 崇祯五年春（Turn 19）：毕自严核查京营空饷遭勋贵围攻（联动 jingying_overhaul）
  {
    id: 'evt_jingying_audit_clash',
    minTurn: 19,
    maxTurn: 20,
    build: (s) => ({
      id: `hist_jingying_audit_${s.turn}`,
      turn: s.turn,
      title: '户部尚书毕自严核查京营十万空饷花名册、遭成国公朱纯臣等勋贵围攻疏',
      senderId: 'bi_ziyan',
      senderName: '毕自严',
      senderTitle: '户部尚书',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣毕自严冒死弹劾！户部岁拨京师三大营饷银逾百万两，名册赫然列兵十万八千！昨日臣亲赴神机营点卯核实，校场上竟只站着不到三万老弱病残，连烧火轿夫、国公府花匠都披着铁甲充数！臣刚要封存花名册追缴空饷，成国公朱纯臣竟率十余勋贵将臣围在户部衙门外，拍着胸脯叫嚣“京营乃祖宗赐与勋戚世袭之业，你个算账书生敢动太祖规矩”！臣恳请陛下借此铁腕整顿京师三大营！',
      groundTruth: {
        distortion: 'honest',
        summary: '大明最荒诞的黑洞之一！京营名义十万精兵，实则八成都是勋贵与提督太监虚冒的“纸面幽灵兵”，真打起仗来连城墙都爬不上去！力挺毕自严推进【整顿京师三大营】变法，虽会激怒勋贵集团，却是京师免于甲申沦陷、每季大省军饷的关键！',
        involvedMinisterId: 'zhu_chunchen',
        region: 'jingji',
        army: 'jingying',
        severity: 'large',
        recommendedActionHint: '护住户部铁算盘毕自严，借机狠推【整顿京师三大营】变法，莫向吃空饷的勋贵低头！',
      },
      audited: false,
      auditReport:
        '【王承恩暗查京营实情】毕尚书所言还是客气的！三大营校场里那三万人里，还有五千是朱纯臣昨日花三十文一天从菜市口雇来顶数的闲汉，演练完还得把铁甲脱下来还给库房！仅成国公一府，每年吃空饷便逾六万两！',
      choices: [
        {
          id: 'jingying_back_bi_push',
          label: '力挺毕自严！切责朱纯臣并全面启动【整顿京师三大营】变法！',
          stampText: '京营乃拱卫神京之本，岂容硕鼠蛀空！着毕自严放手核查清汰！',
          description: '大幅推进【整顿京师三大营】变法并追回一笔空饷银，但勋贵派系暴怒反扑！',
          tone: 'harsh',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'push', tier: 'large' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'praise' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhu_chunchen', measure: 'reprimand' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'medium' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'reform_clash',
              involvedIds: ['zhu_chunchen', 'bi_ziyan', 'nobles'],
              summary: '崇祯五年春帝撑腰毕自严清查京营空饷、申斥成国公朱纯臣，勋贵怨毒彻骨。',
              weight: 8,
            },
          ],
          responseText: '你拍案喝退喧哗勋贵，颁旨清汰京营虚额！朱纯臣脸色铁青退回府中摔碎茶盏，京营校场却终于响起了久违的真刀真枪操练声！',
          chronicleText: '户部毕自严揭京营虚冒大弊，帝斥朱纯臣而力行京营整顿新法，勋贵大哗。',
        },
        {
          id: 'jingying_gradual_compromise',
          label: '稳妥折中：既往空饷免予深究，但自本季起逐营清核补实',
          stampText: '既往姑免追赃，嗣后三大营须按实造册，循序整顿',
          description: '温和推进京营变法且阻力较低，勋贵虽不情愿却未彻底翻脸。',
          tone: 'rational',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'compromise', tier: 'medium' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'praise' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
          ],
          responseText: '勋贵们见皇帝不追讨往年吞掉的脏银，总算松了半口气，勉强交出了一部分吃空饷名册。',
          chronicleText: '帝免究京营旧冒而敕渐次清核，勋戚稍安，整顿徐行。',
        },
        {
          id: 'jingying_appease_nobles',
          label: '息事宁人：斥毕自严“苛刻生事”，姑保勋贵体面',
          stampText: '勋戚与国同休，户部核查勿过苛刻',
          description: '讨好勋贵派系，但寒了铁算盘毕自严之心，京营继续糜烂吞噬国库！',
          tone: 'compromise',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'reprimand' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'satisfaction', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
          ],
          responseText: '朱纯臣得意洋洋拍着毕自严肩膀：“毕尚书，算账可别算到太祖爷的勋臣头上！”毕自严长叹一声，连夜递上乞休折子。',
          chronicleText: '帝袒勋贵而止京营核饷，三大营虚冒积弊益深。',
        },
        {
          id: 'jingying_audit_raid',
          label: '【密查解锁】突击校场当众扒出雇来的菜市口闲汉，追缴朱纯臣脏银！',
          stampText: '雇乞丐顶兵籍欺君罔上！着追缴成国公冒饷脏银，铁腕重整京营！',
          description: '证据确凿堵死勋贵嘴脸！狂推进京营变法、充实太仓且天威大震！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'push', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhu_chunchen', measure: 'reprimand' },
            { type: 'FUND_ARMY', army: 'jingying', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
          ],
          responseText: '锦衣卫突然封锁校场，几十个身穿铁甲的卖菜闲汉吓得当场招供“国公府给三十文一天”！朱纯臣扑通跪地冷汗直流，乖乖吐出冒饷白银！',
          chronicleText: '帝发王承恩密查，亲破京营雇佣顶数奇案，追赃银而大振京营新法。',
        },
      ],
      resolved: false,
    }),
  },

  // 7. 崇祯五年秋（Turn 21）：东南开海征商税与郑芝龙海商案
  {
    id: 'evt_maritime_trade',
    minTurn: 21,
    maxTurn: 24,
    build: (s) => ({
      id: `hist_maritime_${s.turn}`,
      turn: s.turn,
      title: '福建巡抚密陈东南海贸厚利与开海征税疏',
      senderId: 'bi_ziyan',
      senderName: '户部与福建巡抚会奏',
      senderTitle: '户部联署',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣等查东南沿海郑芝龙等海商巨舶往来吕宋、东洋、红毛番之间，岁获白银何止数百万！今海禁有名无实，徒肥私枭与沿海贪官。若明旨开海、设市舶海关按什一征商税，每季可增实银二十余万两！然江南士绅与东林清流痛斥“弛禁招倭、与民争利”，争执不下。',
      groundTruth: {
        distortion: 'honest',
        summary: '开海征商税乃明末破财政死局之绝佳财源，且可积累远洋水师底蕴（日后甚至可作东宁出海后路）。江南士绅反对多因自己私下走私不想向朝廷交正税！',
        region: 'jiangnan',
        severity: 'large',
        recommendedActionHint: '顶住阻力开海征税，是替代残民三饷的关键活水！',
      },
      audited: false,
      auditReport:
        '【东厂江南密查】叫嚣“海禁祖制不可废”最凶的三位御史，其族中恰在泉州、松江暗股经营走私海船！开海征正税正是断了他们的无本私利。',
      choices: [
        {
          id: 'maritime_open',
          label: '力排众议！诏开海禁设海关征商税，并收编海商练水师',
          stampText: '海利岂容私枭独吞！着开海征正税、编练水师',
          description: '每季稳定增加巨额海贸税收，提升西学进度并解锁海上后路伏笔，但东林不满。',
          tone: 'rational',
          actions: [
            { type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'SET_FLAG', flag: 'sea_escape_ready', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '开海圣旨传遍闽浙，商船云集月港，白花花的番银涌入太仓！江南私枭气得跳脚却无计可施。',
          chronicleText: '帝力排清议，弛海禁而设关税，东南番银遂济国用。',
        },
        {
          id: 'maritime_tax_both',
          label: '趁势连江南商税一并开征，彻底向士绅财阀开刀！',
          stampText: '农田已竭，商贾士绅岂能独免？海税商税一并开征！',
          description: '财政彻底大输血，但东林与勋贵暴怒，朝堂动荡剧增！',
          tone: 'harsh',
          actions: [
            { type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true },
            { type: 'POLICY_TOGGLE', policy: 'commercial_tax', value: true },
            { type: 'SET_FLAG', flag: 'sea_escape_ready', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'reform_clash',
              involvedIds: ['qian_qianyi', 'donglin', 'nobles'],
              summary: '崇祯五年秋帝同时开海征商并清丈江南田赋，东南士绅财阀与东林清流结下死仇。',
              weight: 8,
            },
          ],
          responseText: '一道惊雷劈在江南士绅头上！弹劾奏折雪片般飞来，可太仓的银库终于听见久违的叮当响声。',
          chronicleText: '帝同时开海税、征江南商税，士绅大哗而国用稍舒。',
        },
        {
          id: 'maritime_keep_ban',
          label: '恪守太祖片板不得下海之祖制，维持海禁',
          stampText: '祖宗海禁不可轻废，着严缉私枭',
          description: '讨好东林清议，但痛失最佳财源，只得继续压榨北方农税。',
          tone: 'compromise',
          actions: [
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
          ],
          responseText: '清流言官交口称赞陛下恪守祖制；沿海走私却依旧昼夜不息，只是朝廷一文税也收不到。',
          chronicleText: '帝申严海禁，东南商利尽归私枭。',
        },
      ],
      resolved: false,
    }),
  },

  // 7b. 崇祯六年春（Turn 23）：江南商税清丈引发苏州士绅罢市风波（联动 commercial_tax）
  {
    id: 'evt_suzhou_tax_strike',
    minTurn: 23,
    maxTurn: 25,
    build: (s) => ({
      id: `hist_suzhou_strike_${s.turn}`,
      turn: s.turn,
      title: '【东南剧震】江南清丈田亩暨开征商税，苏州士绅鼓动全城罢市抗税疏',
      senderId: 'qian_qianyi',
      senderName: '钱谦益与江南科道联署',
      senderTitle: '江南清议联疏',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣等泣血叩闻：户部遣税使南下清丈苏松常镇隐田、复拟向丝绸棉布牙行征收什一商税！数日间苏州阊门至枫桥千余商铺一律闭门罢市，数万织工机户停梭涌上街头，痛骂“税监又来扰民”！江南乃国家财赋半壁，若激出民变、断绝北上漕粮，谁敢担此大咎？伏乞陛下即日撤回税使、永罢商税清丈，以安东南人心！',
      groundTruth: {
        distortion: 'partisan_slander',
        summary: '看似万民罢市，实乃江南大豪绅与织造巨商联手演给皇帝看的“苦肉逼宫戏”！他们故意关厂停发工钱，把无辜机户推到街头当人肉盾牌，只为保住自己数百万亩免税隐田与暴利丝绸作坊！若此刻退缩，大明只能继续往西北饿殍身上刮三饷！',
        involvedMinisterId: 'qian_qianyi',
        region: 'jiangnan',
        severity: 'large',
        recommendedActionHint: '切莫被“民变”大帽子吓倒！分化底层机户与幕后豪绅，强推或智推【江南商税清丈】方是破局正道！',
      },
      audited: false,
      auditReport:
        '【东厂苏州密探急报】罢市幕后主使正是常熟、苏州几家万顷大地主与大丝商！他们一面给停工机户每人发二十文钱让其上街喊冤，一面把成箱白银藏进运河画舫准备看朝廷笑话；只要敕免小商小贩与机户税赋、单锁豪绅大户清丈，罢市不攻自破！',
      choices: [
        {
          id: 'suzhou_crackdown_push',
          label: '铁腕破局！严拿罢市首恶豪绅，强推【江南商税清丈】到底！',
          stampText: '豪绅蓄意罢市要挟朝廷，形同谋反！着拿首恶、清丈断不停步！',
          description: '猛烈推进【江南商税清丈】变法并充实太仓，但江南漕运短期震荡、东林怨恨极深！',
          tone: 'harsh',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: -1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'reform_clash',
              involvedIds: ['qian_qianyi', 'donglin', 'nobles'],
              summary: '崇祯六年苏州罢市风波，帝铁腕镇压首恶豪绅强推江南商税清丈，东林士林震骇。',
              weight: 9,
            },
          ],
          responseText: '南京兵备火速入苏拿下五名带头关厂的巨绅，次日苏州商铺乖乖大半开市；只是朝中东林御史的弹劾折子已堆满乾清宫台阶。',
          chronicleText: '苏州豪绅鼓动罢市抗清丈，帝擒首恶而力行商税新法，东南财阀股栗。',
        },
        {
          id: 'suzhou_compromise_exempt_small',
          label: '分化瓦解：诏免小贩与机户税负，只向千亩大户与巨商温和收税',
          stampText: '小民谋生不易悉予豁免，唯千亩豪绅与巨商依律输税！',
          description: '稳健推进【江南商税清丈】且降低变法阻力，保住漕运与民心！',
          tone: 'rational',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'compromise', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '诏书贴满苏州城墙，街上罢工的小机户听说不收自己一文钱，反倒齐声大骂豪绅坑人，闹剧半日便自行散场！',
          chronicleText: '帝明诏免小民而独征巨商隐田，苏州罢市不攻自解，商税改制渐行。',
        },
        {
          id: 'suzhou_retreat_suspend',
          label: '唯恐激变断漕，暂缓江南清丈、撤回税使安抚东林',
          stampText: '东南财赋重地不容骚动，清丈商税姑且暂缓',
          description: '换取东林大喜与江南漕运安稳，但商税变法受挫、国库只得继续指望三饷！',
          tone: 'compromise',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'suspend', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
          ],
          responseText: '税使灰溜溜北返，苏州画舫丝竹再起，钱谦益举杯笑叹“到底还是江南清议镇得住朝堂”。',
          chronicleText: '帝惧东南激变，诏罢清丈商税，江南士绅额手称庆。',
        },
        {
          id: 'suzhou_audit_expose_barons',
          label: '【密查解锁】公布东厂豪绅雇人罢市账本，抄没主谋隐田补足太仓！',
          stampText: '二十文雇机户闹市欺君！着籍主谋隐田、速定江南商税永制！',
          description: '连消带打：狂推进商税变法、赢得百姓民心并重挫东林豪绅气焰！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
          ],
          responseText: '东厂把豪绅花二十文雇人罢市的账本公之于众，苏州百姓大哗反指士绅无耻！商税清丈再无人敢公然抗旨！',
          chronicleText: '帝发密账揭苏州豪绅雇工罢市之诡，籍其隐田而江南商税大行。',
        },
      ],
      resolved: false,
    }),
  },

  // 8. 崇祯六年冬（Turn 26）：车箱峡困贼 · 李自成诈降
  {
    id: 'evt_chexiangxia_trap',
    minTurn: 26,
    maxTurn: 28,
    condition: (s) => s.rebelStrength >= 25,
    build: (s) => ({
      id: `hist_chexiangxia_${s.turn}`,
      turn: s.turn,
      title: '五省总督捷报：贼首李自成被困车箱峡乞降疏',
      senderId: s.offices.rebel_commander ?? 'chen_qiyu',
      senderName: s.offices.rebel_commander ? s.ministers[s.offices.rebel_commander].name : '陈奇瑜',
      senderTitle: '五省剿匪督师',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣欣喜报捷！闯贼李自成、高迎祥等三万余众被官军死死围困于汉中车箱峡绝谷之中，连日大雨、弓弦尽解、马匹饿毙！贼首遣使痛哭乞降，愿缴械归农。臣念上天好生之德，拟准其受抚、放其出峡遣返原籍，即可省下百万剿饷！伏乞圣裁。',
      groundTruth: {
        distortion: 'inflate_victory',
        summary: '天大陷阱！李自成已重金贿赂督师左右幕僚，所谓乞降纯系诈降缓兵！一旦放虎出峡，贼众立杀押解官吏、席卷中原，从此再难扑灭！',
        region: 'central',
        army: 'qinjun',
        severity: 'large',
        recommendedActionHint: '断不可轻信诈降！必须咬牙补足军饷、严令围歼于绝谷之中！',
      },
      audited: false,
      auditReport:
        '【锦衣卫汉中飞骑密报】万万不可准降！贼营暗中送与督师幕僚黄金数千两，约好出峡便佯装散伙，实则早已藏匿利刃准备突围大杀！机不可失，当趁其困饿一举歼灭！',
      choices: [
        {
          id: 'che_crush',
          label: '严令绝不准降！急拨军饷就地围歼于车箱峡！',
          stampText: '贼势已穷岂容纵虎归山？急拨饷全歼之！',
          description: '花费一笔军饷，但一举腰斩中原流寇主力！',
          tone: 'rational',
          actions: [
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '严旨驰抵汉中，官军死封谷口断其粮道！数日后困贼崩溃瓦解，中原流寇元气大伤！',
          chronicleText: '贼困车箱峡乞降，帝识其诈，严令围歼，陕豫群贼由是大衰。',
        },
        {
          id: 'che_accept_surrender',
          label: '准其受抚归农，借机省下剿饷（史实惨案）',
          stampText: '上天好生，准其受抚遣散',
          description: '不花一文钱，但放虎归山，流寇即刻暴走席卷中原！',
          tone: 'compromise',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
          ],
          responseText: '贼众刚出车箱峡便暴起砍杀安抚官吏，高呼“闯王复出”，数万精壮如洪流般冲入关中平原！',
          chronicleText: '车箱峡受贼诈降，贼甫出险即复叛，天下自此不可收拾。',
        },
        {
          id: 'che_audit_kill',
          label: '【密查解锁】斩杀受贿幕僚，全军围歼并收编饥民屯田',
          stampText: '先斩受贿蠹虫！擒首恶而抚胁从！',
          description: '重创流寇并顺势收复民心！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
          ],
          responseText: '幕僚人头落地，三军震悚奋勇封杀谷口！渠魁授首、胁从饥民编户归农，天下震动！',
          chronicleText: '帝发密报诛纳贿幕僚，歼贼首于车箱峡而活其胁从，中原几平。',
        },
      ],
      resolved: false,
    }),
  },

  // 8b. 崇祯七年秋（Turn 29）：皇太极绕道宣大入寇与山西边墙告急
  {
    id: 'evt_xuanda_raid',
    minTurn: 29,
    maxTurn: 30,
    build: (s) => {
      const cannonsSaved = Boolean(s.flags.wuqiao_cannons_saved)
      const qingHasCannons = Boolean(s.flags.qing_got_red_cannons)
      const yuanHeld = s.flags.yuan_spared && commandsLiaodong(s)
      return {
        id: `hist_xuanda_raid_${s.turn}`,
        turn: s.turn,
        title: cannonsSaved
          ? '【宣大急报】皇太极绕道察哈尔轻骑入塞劫掠，因缺红夷重炮难破大同坚城！'
          : '【宣大八百里急报】皇太极西征林丹汗顺势南下，八旗铁骑突破宣府大同边墙！',
        senderId: s.offices.war ?? 'war',
        senderName: '宣大总督与兵部塘报',
        senderTitle: '宣大急奏',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: `陛下急览！皇太极收服察哈尔蒙古余部后，${yuanHeld ? '忌惮关宁坚城与袁督师严防，遂不敢攻山海关正面，' : '见山海关正面不易强克，'}改由张家口、杀虎口分四路突入宣府、大同与山西朔州！${
          qingHasCannons
            ? '更兼孔有德叛军携红夷重炮随行轰塌多座墩台，边墙险象环生！'
            : cannonsSaved
              ? '幸昔年吴桥平叛保住了大明红夷巨炮，清军此番全系轻骑奔袭、难以久攻砖城，然游骑四出劫掠乡野，宣大仍大震！'
              : '大同边墙年久失修、守军欠饷累月，总兵曹文诏虽拼死血战仍寡不敌众！'
        }兵部急请圣断：是将关宁铁骑抽调入关驰援宣大（恐辽东空虚），还是急调秦军北上堵截（恐中原流寇趁虚坐大），抑或令宣大诸镇坚壁死守？`,
        groundTruth: {
          distortion: 'honest',
          summary:
            '这正是大明双线死结与敌酋韧性的真实写照——即便正面辽东打赢，皇太极仍必然征服蒙古绕道放血！若仓促抽空辽东主力易被声东击西，若调空秦军则中原流寇立刻复炽；最稳妥者是以银饷励宣大本土边将坚壁清野、择机截击，或权衡双线态势精准调兵！',
          region: 'jingji',
          army: 'guanning',
          severity: 'large',
          recommendedActionHint: '视辽东与中原哪一线更稳健决定是否调兵，或用东厂密报截杀清军后勤重车！',
        },
        audited: false,
        auditReport:
          '【东厂宣大斥候密报】皇太极主力实已劫掠累累、辎重沉重，且山西晋商中有内奸正暗中给八旗指路卖粮！若严查宣大通敌豪商并派轻骑袭其归途辎重，无需抽空辽东即可迫其匆匆出塞！',
      choices: [
        {
          id: 'xuanda_redeploy_guanning',
          label: '调关宁军移防京畿，接应宣大',
          stampText: '速赴京畿，抵达后再议进兵',
          description: '行军一季，士气略损，原驻地防务减弱。本季无法投入战斗。',
          tone: 'harsh',
          actions: [
            { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'jingji' },
          ],
          responseText: '关宁军接令向京畿进发。宣大尚须自守，沿途州县忙备草料。',
          chronicleText: '宣大告急，帝调关宁军赴京畿，师尚在途。',
        },
        {
          id: 'xuanda_hold_local_forts',
          label: '勿轻动辽东与中原主力！急发军饷命宣大守军坚壁清野、依托城堡死耗',
          stampText: '勿中建奴声东击西之计！发饷励宣大各镇坚壁死守！',
          description: '耗费一笔太仓银两稳守防线，虽晋北乡野遭掠、民心微损，却保住辽东与中原大局不乱！',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'tiny' },
          ],
          responseText: '宣大各镇闭城固守、清野藏粮，八旗铁骑啃不动砖城只得掠些骡马草草出塞；大明辽东与中原阵脚丝毫未乱。',
          chronicleText: '奴寇宣大，帝戒轻调边师，唯发饷敕诸镇坚壁清野，奴寻遁去。',
        },
        {
          id: 'xuanda_audit_cut_merchants',
          label: '【密查解锁】查抄通敌指路之山西内奸商号，以脏银犒赏曹文诏伏击归途！',
          stampText: '吃里扒外引狼入室！抄没通敌晋商充饷，着精骑截杀建奴归途！',
          description: '既斩断关外内线、反赚一笔抄家银，又狠狠教训入寇清军！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          ],
          responseText: '锦衣卫一夜间抄封三家私通建奴的大商号，缴获现银与密信铁证如山！宣大边将领了赏银拼死追杀，夺回大半被掠粮畜！',
          chronicleText: '帝发东厂捕斩宣大通敌奸商，以其资犒师截击，八旗狼狈出塞。',
        },
        {
          id: 'xuanda_liaodong_empty',
          label: '急令宣大各县转移粮草，疏散村民',
          stampText: '人粮入堡，莫与游骑争野',
          description: '无兵截击，乡野受掠，民心受损、边患加重。',
          tone: 'compromise',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
          ],
          responseText: '村民携粮入堡，散落在外的牛羊被掠，敌骑仍未退去。',
          chronicleText: '宣大警急，辽东无援，帝敕郡县迁民藏粮。',
        },
      ],
      resolved: false,
    }
    },
  },

  // 8c. 崇祯八年春（Turn 31）：凤阳皇陵遭流寇焚毁 · 帝素服下罪己诏（附 audienceSeed）
  {
    id: 'evt_fengyang_mausoleum_burned',
    minTurn: 31,
    maxTurn: 33,
    build: (s) => {
      const rebelTamed = s.rebelStrength < 22
      return {
        id: `hist_fengyang_${s.turn}`,
        turn: s.turn,
        title: rebelTamed
          ? '【凤阳惊警】流寇残部流窜江北图谋中都皇陵，太监与抚臣互相甩锅疏'
          : '【惊天奇耻】贼寇高迎祥、张献忠突袭凤阳，焚毁太祖皇陵享殿！',
        senderId: s.offices.grand_secretary ?? 'grand_secretary',
        senderName: '凤阳巡抚与南京兵部泣血急奏',
        senderTitle: '中都凤阳急报',
        senderFaction: 'donglin',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: rebelTamed
          ? '陛下惊览！虽中原大股流寇渐熄，然数千绝望残贼仍趁江北空虚奔袭凤阳中都，烧毁皇陵外围松柏数十株！凤阳守陵太监与地方抚臣不但事先毫无防备，事后竟抢先上疏互咬推责，百官议论纷纷，皆请陛下素服祭祖、严惩失职之臣！'
          : '陛下惊览！闯王高迎祥、李自成与张献忠十三家贼首趁官军防务空虚，突袭无城墙防护之中都凤阳！贼众杀留守朱国相、斩守陵军卒数千，竟纵火焚毁大明太祖高皇帝皇陵享殿、斫松柏三万株，烈焰三日不绝！今朝野哭声震天，诸臣俱请陛下避正殿、撤乐素服下《罪己诏》，并拿问失职督抚以谢祖宗！',
        groundTruth: {
          distortion: 'honest',
          summary:
            '崇祯朝最具耻辱感与窒息感的历史大案！凤阳皇陵被烧，戳中了崇祯心中最痛的祖宗执念。历史中崇祯痛哭素服下罪己诏并连斩多名督抚泄愤，却未能解决官军推诿与灾民无食的根源；此刻若能化耻辱为改革与剿抚并举的魄力、拔擢卢象升/洪承畴等真名帅，反能转危为安！',
          region: 'central',
          severity: 'large',
          recommendedActionHint: '借罪己诏凝聚天下人心、重用卢象升/洪承畴整军剿寇，远比一味杀督抚泄愤更管用！',
        },
        audited: false,
        auditReport:
          '【王承恩密呈】凤阳原无坚城，且漕运抚臣与守陵太监为争兵权扯皮半年，以致贼兵如入无人之境！更紧要者，淮河漕运咽喉距凤阳仅咫尺之遥，若不速派精兵弹压江淮、整修漕防，今秋江南漕粮必遭截断！',
        audienceSeed: {
          topic: '凤阳皇陵遭焚御前大议：杀督抚谢罪，还是下罪己诏重整剿寇方略？',
          context: '乾清宫撤去华盖，天子一身素服面色铁青。太祖皇陵被毁，满殿文武跪伏颤栗，温体仁忙着撇清内阁责任，卢象升请缨赴死，刘宗周泣请天子反躬自省减免加派。',
          participantIds: ['wen_tiren', 'lu_xiangsheng', 'liu_zongzhou', 'wang_chengen'],
          fallbackExchanges: [
            {
              speakerId: 'wen_tiren',
              speakerName: '温体仁',
              mood: '伏地磕头，话锋暗指地方督抚',
              content: '陛下息怒！此皆地方督抚与漕臣玩忽职守所致，臣请将凤阳巡抚与五省总督立拿问斩，方足以告慰太祖在天之灵！',
            },
            {
              speakerId: 'liu_zongzhou',
              speakerName: '刘宗周',
              mood: '老泪纵横，叩首出血',
              content: '杀几个巡抚有何用！皇陵遭焚乃上天示警！百姓无食方从贼，陛下当真诚下罪己诏、减苛捐、停厂卫，民心回则贼自灭！',
            },
            {
              speakerId: 'lu_xiangsheng',
              speakerName: '卢象升',
              mood: '悲愤交加，抱拳直起身躯',
              content: '皇陵蒙尘，臣子之耻！臣不求高官厚禄，只求陛下给臣足饷精兵、勿令监军掣肘，臣必提贼首人头祭奠凤阳！',
            },
          ],
          fallbackDecrees: [
            {
              label: '素服下《罪己诏》振作人心，拜卢象升为五省剿匪督师！',
              description: '诚恳引咎自责反而挽回民心与威望，拔擢名帅卢象升统筹剿寇并护住江淮漕运',
              actions: [
                { type: 'APPOINT_MINISTER', ministerId: 'lu_xiangsheng', office: 'rebel_commander' },
                { type: 'FUND_ARMY', army: 'qinjun', tier: 'small' },
                { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
                { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
              ],
              outcomeText: '你换上素白布袍亲笔写下《罪己诏》，当庭授印卢象升！朝野士民读诏泣下，大明竟从奇耻大辱中生出一股悲壮之气！',
            },
            {
              label: '雷霆震怒！连斩凤阳抚臣与失职督师，严限半年平贼！',
              description: '震慑怠政百官，但寒心度飙升、诸将惊惧不敢轻战，埋下逼死边帅祸根',
              actions: [
                { type: 'DISCIPLINE_MINISTER', office: 'rebel_commander', measure: 'execute' },
                { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'large' },
                { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 8 },
                { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 6 },
                {
                  type: 'RECORD_GRUDGE',
                  kind: 'execution',
                  involvedIds: ['yang_he', 'lu_xiangsheng', 'hong_chengchou', 'pragmatists'],
                  summary: '崇祯八年凤阳皇陵遭焚，帝暴怒立斩督抚并严限半年平贼，群臣视剿寇督师为绝命差使。',
                  weight: 9,
                },
              ],
              outcomeText: '数颗督抚人头高悬西市，乾清宫内鸦雀无声；满朝文武互相推诿，谁也不愿再接那“半年不平贼便掉脑袋”的烫手兵符。',
            },
          ],
        },
        choices: [
          {
            id: 'fengyang_self_blame_lu',
            label: '避正殿、素服下《罪己诏》，破格拜卢象升统领五省剿寇并稳漕运',
            stampText: '祖陵蒙尘实朕不德！下罪己诏励天下，着拜卢象升督师平贼！',
            description: '以退为进收拢民心、降低寒心度，并启用大明战神卢象升出任五省督师！',
            tone: 'rational',
            actions: [
              { type: 'APPOINT_MINISTER', ministerId: 'lu_xiangsheng', office: 'rebel_commander' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            ],
            responseText: '素服罪己诏传遍九州，百姓感念天子引咎自责；卢象升领命即刻星夜驰赴江淮，贼众闻“卢阎王”至纷纷西遁！',
            chronicleText: '凤阳皇陵遭焚，帝素服避殿下罪己诏，拜卢象升总督剿寇，天下感愤。',
          },
          {
            id: 'fengyang_purge_officials',
            label: '【雷霆震怒】连斩失职巡抚与督师泄愤，严旨限期半年尽灭流寇！（史实）',
            stampText: '玩忽祖陵罪不容诛！立斩督抚，严限半年平贼！',
            description: '震慑天下官吏，但大幅推高朝野寒心、猜忌与刚愎，令武将人人自危！',
            tone: 'impulsive',
            actions: [
              { type: 'DISCIPLINE_MINISTER', office: 'rebel_commander', measure: 'execute' },
              { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 8 },
              { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 6 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'execution',
                involvedIds: ['yang_he', 'lu_xiangsheng', 'pragmatists'],
                summary: '凤阳之变帝怒杀督抚立下半年死限，从此文武百官皆视督师剿寇为催命符。',
                weight: 9,
              },
            ],
            responseText: '凤阳巡抚与守臣人头落地，满朝噤若寒蝉；可流寇并未因斩了巡抚而少一人，反倒趁江淮无人管束大肆裹挟饥民！',
            chronicleText: '凤阳陵毁，帝震怒诛失事督抚，限期平贼，诸臣畏罪益不敢任事。',
          },
          {
            id: 'fengyang_audit_guard_canal',
            label: '【密查解锁】既下罪己诏又速调精锐护住淮安漕运咽喉，斩甩锅守陵太监！',
            stampText: '内臣外官互推致祸！斩凤阳守陵太监，急固江淮漕道、拜将平贼！',
            description: '一举护住江南漕运命脉、大涨民心威望且重振江淮防务！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'APPOINT_MINISTER', ministerId: 'lu_xiangsheng', office: 'rebel_commander' },
              { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
              { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            ],
            responseText: '你一纸密旨斩了推诿误事的守陵太监，并抢在流寇东扑前锁死淮安大运河咽喉！江南漕船安然北上，天下大呼英明！',
            chronicleText: '帝察凤阳掣肘之弊，诛守陵内臣而急固漕防，起卢象升镇江淮，漕运获全。',
          },
        ],
        resolved: false,
      }
    },
  },

  // 8d. 崇祯九年春（Turn 35）：刘宗周犯颜死谏斥厂卫与温体仁专权
  {
    id: 'evt_liu_zongzhou_remonstrance',
    minTurn: 35,
    maxTurn: 36,
    condition: (s) =>
      available(s, 'liu_zongzhou'),
    build: (s) => ({
      id: `hist_liu_remonstrance_${s.turn}`,
      turn: s.turn,
      title: '工部左侍郎刘宗周冒死犯颜直谏《痛愤时艰疏》',
      senderId: 'liu_zongzhou',
      senderName: '刘宗周',
      senderTitle: '工部左侍郎（蕺山先生）',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣刘宗周沐浴焚香、自备棺椁上此死谏！陛下御极九载，何以焦劳日甚而天下日危？病根不在天灾，实在圣心！陛下求治太急、用法太严、布令太烦、进退天下士太轻！更兼宠信东厂锦衣卫密探四出、纵容首辅温体仁以“孤立”为名行党同伐异之实，以致满朝百官人人自危、阳奉阴违、唯知保命而不敢任事！伏乞陛下撤厂卫、罢奸相、开言路，则天下可救！',
      groundTruth: {
        distortion: 'honest',
        summary:
          '字字诛心、一针见血的逆耳忠言！刘宗周虽略带理学家迂阔（动辄反对一切加饷与厂卫），却精准戳中了崇祯最大的治国心魔：过度多疑、频繁换相杀官导致“朝野寒心”与“政令阳奉阴违”！如何回应这封戳心肺的死谏，将直接塑造朝堂风气与你的帝王品格！',
        involvedMinisterId: 'liu_zongzhou',
        severity: 'large',
        recommendedActionHint: '哪怕不赞同其全部迂阔主张，若能宽容纳谏、缓解寒心度，百官将重新敢于任事！',
      },
      audited: false,
      auditReport:
        '【王承恩密奏】刘宗周家中穷得连两件像样朝服都凑不齐，此疏绝无半点私心或党争授意，纯系老儒一片赤诚死谏！只是温体仁与东厂诸人早已磨刀霍霍，正盼皇爷震怒将刘宗周下狱以杀鸡儆猴！',
      choices: [
        {
          id: 'liu_accept_gracefully',
          label: '强压怒火、虚心嘉纳！赐旨嘉其忠直并裁抑厂卫滥权',
          stampText: '忠言逆耳利于行！刘宗周骨鲠可嘉，敕厂卫不得妄兴大狱！',
          description: '大幅降低朝野寒心与猜忌、提升威望与东林满意度，但东厂势力略降。',
          tone: 'rational',
          blockedByHighSuspicion: true,
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'liu_zongzhou', measure: 'praise' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -8 },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -6 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'influence', sign: -1, tier: 'small' },
          ],
          responseText: '你盯着那句“求治太急、进退天下士太轻”良久无言，终长叹落笔嘉勉！消息传出，满朝文武竟有不少人红了眼眶，直言进谏者渐复。',
          chronicleText: '刘宗周疏陈时弊极切，帝敛容嘉纳、稍抑厂卫，士林咸颂从谏如流。',
        },
        {
          id: 'liu_dismiss_angry',
          label: '怒拍龙案！斥其迂阔沽名、削籍放归田里（史实路线）',
          stampText: '尔自鸣清高，却有一策能生银平贼否？着削籍归里！',
          description: '出了胸中一口恶气并稳住厂卫与温党，但东林寒心、猜忌刚愎暴涨！',
          tone: 'impulsive',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'liu_zongzhou', measure: 'dismiss' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 7 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 5 },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'satisfaction', sign: 1, tier: 'small' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'factional_purge',
              involvedIds: ['liu_zongzhou', 'wen_tiren', 'donglin'],
              summary: '崇祯九年春刘宗周死谏批帝求治太急、斥温体仁专权，遭帝震怒削籍，天下清流噤声。',
              weight: 8,
            },
          ],
          responseText: '你气得摔断朱笔：“朕日夜焦劳还不都是为了大明！这老腐儒倒教训起朕来了！”刘宗周坦然脱冠出京，身后留下满朝更加沉默的木偶。',
          chronicleText: '刘宗周犯颜直谏忤旨，帝怒削其籍，自是敢言之士益稀。',
        },
        {
          id: 'liu_drop_wen_keep_balance',
          label: '顺水推舟借此罢免温体仁以平息党争，但不废厂卫密查之权',
          stampText: '内阁确宜整肃，着温体仁致仕；然厂卫缉奸之责不可轻废',
          description: '借刘宗周之手拿下耗散朝政的温体仁，大幅缓和东林矛盾又保留皇帝情报耳目！',
          tone: 'compromise',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'wen_tiren', measure: 'dismiss' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'liu_zongzhou', measure: 'praise' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '你借坡下驴罢免了温体仁，东林诸臣喜出望外；至于东厂密探，你轻轻一笑：“朕的眼睛可不能全闭上。”',
          chronicleText: '帝因刘宗周疏罢首辅温体仁，然犹存厂卫以察外廷。',
        },
        {
          id: 'liu_audit_win_hearts',
          label: '【密查解锁】赞其一贫如洗犹怀赤忱，赐金赐衣并召入文华殿共商减耗！',
          stampText: '一贫如洗而敢犯颜，真社稷忠臣也！着赐御衣、共议肃清阳奉阴违！',
          description: '极大消除朝野寒心、洗刷猜忌心魔，令朝堂风气焕然一新！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'liu_zongzhou', measure: 'praise' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -10 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 9 },
          ],
          responseText: '听闻连王承恩都赞其赤贫忠直，你亲自赐下绯袍召见刘宗周！消息传遍江南，士子奔走相告，纷纷愿为圣朝效死！',
          chronicleText: '帝察刘宗周清贫忠直，特赐御衣优礼之，海内士风大振。',
        },
      ],
      resolved: false,
    }),
  },

  // 9. 崇祯九年秋（Turn 37）：皇太极称帝改国号大清 · 秘密议和之抉择
  {
    id: 'evt_qing_proclaimed',
    minTurn: 37,
    maxTurn: 40,
    condition: (s) => available(s, 'yang_sichang'),
    build: (s) => ({
      id: `hist_qing_empire_${s.turn}`,
      turn: s.turn,
      title: '皇太极沈阳称帝改国号“大清”· 兵部密陈外和内剿疏',
      senderId: 'yang_sichang',
      senderName: '杨嗣昌',
      senderTitle: s.offices.war === 'yang_sichang' ? '兵部尚书' : '边务密奏',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '边报惊心！皇太极于沈阳改元崇德、建国号“大清”，并已臣服漠南蒙古！臣杨嗣昌冒死密呈：大明两面受敌、太仓枯竭，断难同时吞下建奴与流寇。臣恳请陛下仿宋朝澶渊故事，密遣使臣与大清暂议和约，换取关外三年休兵，好腾出全部精锐专剿中原流寇！唯此事干系清议，万望绝密。',
      groundTruth: {
        distortion: 'honest',
        summary: '杨嗣昌所言乃冷酷而现实的战略破局之道——先和关外、集中剿匪确实能打破双线死结。但明朝清议极恨“议和”，一旦走漏风声，阁臣与东林将逼皇帝找人背锅（史实中崇祯正是事败杀陈新甲顶缸）。',
        severity: 'large',
        recommendedActionHint: '若流寇势大且财力见底，秘密议和是极有效的战略喘息（开启澶渊议和路线）；若决心死战，则稳守威望与士气。',
      },
      audited: false,
      auditReport:
        '【东厂密探回报】皇太极新立国号、辽东亦遭旱灾，其内部确有暂和休整、索取互市岁币之意。然阁中东林耳目众多，若要秘和，须极力封口。',
      audienceSeed: {
        topic: '大清建号廷议：冒天下骂名秘密议和，还是誓不两立双线血战？',
        context: '皇太极沈阳称帝，关外与中原同时告急。杨嗣昌主张外和内剿，主战诸臣则忧议和丧权。',
        participantIds: ['yang_sichang', 'lu_xiangsheng', 'liu_zongzhou', 'wang_chengen'],
        fallbackExchanges: [
          {
            speakerId: 'yang_sichang',
            speakerName: '杨嗣昌',
            mood: '压低声音，焦灼叩首',
            content: '陛下！两线皆战，太仓年底便要彻底断粮！暂行款议不过权宜缓兵，待平了中原流寇，再举全国之力北伐何迟？',
          },
          {
            speakerId: 'lu_xiangsheng',
            speakerName: '卢象升',
            mood: '怒目圆睁，按剑凛然',
            content: '臣宁死沙场，绝不言和！一旦向建奴示弱，三军将士心气尽散，他日关宁谁还肯为朝廷拼命？',
          },
          {
            speakerId: 'liu_zongzhou',
            speakerName: '刘宗周',
            mood: '涕泪横流，高举笏板',
            content: '宋室议和之鉴不远！若主和之臣不诛，祖宗陵寝何安？臣愿以老命撞柱死谏！',
          },
        ],
        fallbackDecrees: [
          {
            label: '忍辱秘和：密遣使者赴沈阳议和，腾手专剿中原',
            description: '开启秘密议和政策，大幅缓和辽东压力并推进【澶渊重演】路线，但威望受损且有泄密风险',
            actions: [
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'medium' },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'medium' },
            ],
            outcomeText: '你挥退左右，密授杨嗣昌机宜。清流诸臣虽满腹狐疑，却无实据，关外铁蹄暂缓南下。',
          },
          {
            label: '誓不议和！严斥和议、厚奖主战将帅',
            description: '威望大振、边军士气高昂，但必须硬扛双线苦战',
            actions: [
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' },
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
            ],
            outcomeText: '你拔剑断案：“我大明绝无城下之盟！”诸将请命死战报国！',
          },
        ],
      },
      choices: [
        {
          id: 'qing_secret_peace',
          label: '密准“外和内剿”，暗遣密使赴关外谈停战互市',
          stampText: '此事天知地知、卿知朕知，密行之',
          description: '开启秘密议和，缓解后金压迫并推进澶渊路线；但若风声走漏将引爆清议。',
          tone: 'compromise',
          actions: [
            { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
            { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'secret_peace',
              involvedIds: ['yang_sichang', 'lu_xiangsheng', 'liu_zongzhou', 'donglin'],
              summary: '崇祯九年秋皇太极称帝改号大清，帝密授杨嗣昌试探关外款议，此事如悬顶之剑。',
              weight: 8,
            },
          ],
          responseText: '杨嗣昌冷汗直流、叩首领密旨退下。数月后关外边市暗通，皇太极果然暂缓了入寇步调。',
          chronicleText: '建州改号大清，帝不得已密授杨嗣昌款议机宜，以图专力剿寇。',
        },
        {
          id: 'qing_no_peace',
          label: '严词痛斥和议！宣示大明不和亲、不赔款、不纳贡',
          stampText: '再言和者斩！着诸镇厉兵秣马',
          description: '威望与军心大振，绝不背负骂名，但必须正面应对双线重压。',
          tone: 'rational',
          actions: [
            { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            { type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'satisfaction', sign: 1, tier: 'small' },
          ],
          responseText: '满朝沸腾，边军将士闻讯慨然上疏请缨死战！只是太仓的亏空并未因口号减少分毫。',
          chronicleText: '帝明诏斥和议，申太祖守国门之志，中外凛然。',
        },
      ],
      resolved: false,
    }),
  },

  // 9b. 崇祯十年夏（Turn 40）：杨嗣昌献策「四正六隅·十面张网」与加派剿饷
  {
    id: 'evt_yang_sichang_net',
    minTurn: 40,
    maxTurn: 42,
    condition: (s) => available(s, 'yang_sichang'),
    build: (s) => {
      const rebelsSuppressed = s.rebelStrength <= 25
      const soil = Math.round(s.rebelSoil ?? 45)
      const chuangLeader = s.rivals?.chuangLeader ?? '李自成'
      return {
        id: `hist_yang_net_${s.turn}`,
        turn: s.turn,
        title: rebelsSuppressed
          ? soil >= 42
            ? '杨嗣昌密奏：贼首虽蛰伏商洛、然灾荒未消恐死灰复燃，请留剿饷设网防复炽疏'
            : '杨嗣昌奏陈：中原贼锋暂敛，请议设防安民抑或筹饷备辽疏'
          : '杨嗣昌进呈《四正六隅·十面张网剿寇总图》暨请加派剿饷疏',
        senderId: 'yang_sichang',
        senderName: '杨嗣昌',
        senderTitle: s.offices.war === 'yang_sichang' ? '兵部尚书' : '剿寇方略奏议',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'urgent',
        isHistorical: true,
        isAiGenerated: false,
        content: rebelsSuppressed
          ? `臣杨嗣昌谨呈：赖陛下神武，中原大股流寇近来锋芒暂敛，${chuangLeader}与张献忠余部或遁商洛、或佯乞受抚！然臣深忧小冰河奇荒未退、陕豫造反土壤犹高（土壤 ${soil}/100），若因表面平靖便撤防裁饷，一遇旱蝗必瞬间死灰复燃！臣请仍行“四正六隅”分区驻防之网以绝后患——唯需岁加“剿饷”二百八十万两养兵，清流必骂臣苛敛，伏乞圣断！`
          : '臣杨嗣昌谨呈宏图：流寇之所以屡剿不绝，乃因贼众流窜四方、各省官军画地自守！臣献“四正六隅、十面张网”之策：以陕西、河南、湖广、凤阳为四正，专设巡抚分防围堵，以六隅总督督率大军随贼所向合围聚歼，百日可平中原！然此举须募精兵十二万，急需岁加“剿饷”二百八十万两！唯清流言官骂臣“夺情不孝、横征暴敛”，臣愿独担骂名，伏乞圣断！',
        groundTruth: {
          distortion: 'honest',
          summary: rebelsSuppressed
            ? `精准戳中「火苗与土壤」的死结！军事胜利虽把${chuangLeader}打入山林蛰伏，但若为防复叛而强加“剿饷”，反会把本已安分的陕豫灾民再次逼上绝路；唯有不动三饷、以存银/内帑兼顾防务与赈济，方能真正拔除造反土壤！`
            : '明末战略与财政的经典悖论！杨嗣昌“四正六隅”在军事部署上确系高明之极（历史上一度把李自成打得只剩十八骑躲进商洛山！），但为此强加“剿饷”却把更多活不下去的中原农民硬生生逼成了新的流寇！若国库能另辟财源（如开海、商税、内帑）供其合围而不加剿饷，将是扭转乾坤的神来之笔！',
          involvedMinisterId: 'yang_sichang',
          region: 'central',
          army: 'qinjun',
          severity: 'large',
          recommendedActionHint: '战略可行，加派极毒！若太仓或内帑挤得出钱，千万别用“加征剿饷”饮鸩止渴！',
        },
        audited: false,
        auditReport:
          '【户部与东厂密核】杨嗣昌的“十面张网”确能锁死流寇流窜链条；然若再加剿饷，河南、山东今年蝗灾颗粒无收之州县必即刻遍地生变，堪称“前门压住残贼，后门逼出十万新民”！',
      choices: [
        {
          id: 'yang_net_add_tax',
          label: '准行“十面张网”并加派剿饷！百日荡平中原（史实饮鸩止渴）',
          stampText: '暂累吾民一年，除贼后即行蠲免！准行十面张网、加派剿饷！',
          description: '重创中原流寇并充实军费，但三饷升级导致天下民心大跌、更多饥民啸聚！',
          tone: 'harsh',
          actions: [
            { type: 'ADJUST_SANXIANG', delta: 1 },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'APPOINT_MINISTER', ministerId: 'yang_sichang', office: 'war' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'medium' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'broken_promise',
              involvedIds: ['yang_sichang', 'liu_zongzhou', 'donglin'],
              summary: '崇祯十年夏帝允杨嗣昌加派剿饷，口称“暂累一年”却成永制，海内痛恨。',
              weight: 8,
            },
          ],
          responseText: '十面张网迅速合拢，李自成惨败商洛山仅剩残骑；然而“暂累一年”的剿饷催科令发下后，更多交不起税的庄稼汉红着眼拿起了锄头……',
          chronicleText: '帝纳杨嗣昌四正六隅之策，增派剿饷二百八十万，贼暂蹙而民怨愈沸。',
        },
        {
          id: 'yang_net_fund_internal',
          label: '采其“十面张网”奇策，但严禁加派剿饷——发内帑与太仓存银支应！',
          stampText: '兵策极善，然百姓已剥至骨髓断不可再加派！着发内帑济师合围！',
          description: '大出血消耗内帑与太仓，却不伤民心、同时重创流寇主力，堪称完美破局！',
          tone: 'rational',
          actions: [
            { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' },
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '杨嗣昌捧旨震撼不已，各路官军得足饷后合力兜剿，流寇连吃败仗且无人新附，中原竟现肃清曙光！',
          chronicleText: '帝行十面张网而独斥剿饷加派，自发内帑充军，中原群贼大溃。',
        },
        {
          id: 'yang_net_reject',
          label: '斥杨嗣昌夺情违礼且耗费太巨，驳回此议令各省自行守土',
          stampText: '夺情违礼已乖名教，况百万军费何出？驳回另议',
          description: '讨好东林礼教清流、不花一钱，但中原各省继续各自为战、流寇肆虐！',
          tone: 'compromise',
          actions: [
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
          ],
          responseText: '东林御史赞圣上“重孝道、恤民力”；流寇则趁各省巡抚互相推诿，在中原大摇大摆穿州过县。',
          chronicleText: '帝斥杨嗣昌夺情剿饷议，诸省各守封疆，流寇复炽。',
        },
        {
          id: 'yang_net_audit_hybrid',
          label: '【密查解锁】准行兵法而不加农税！改征京师富商盐引专款供孙、洪合剿！',
          stampText: '不剥灾民一文！着发盐引专款供秦军合围，直捣贼巢！',
          description: '既不加三饷又稳赚军费，把流寇打得溃不成军！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          ],
          responseText: '农税一文未增，盐引专款直抵潼关！官军南北夹击，闯军主力被杀得七零八落、龟缩深山！',
          chronicleText: '帝采十面张网策而以盐课代剿饷，既不困民，群贼几尽。',
        },
      ],
      resolved: false,
    }
    },
  },

  // 9c. 崇祯十一年春（Turn 43）：宋应星呈《天工开物》请革新火药冶铁工坊（联动 western_firearms）
  {
    id: 'evt_song_yingxing_tiangong',
    minTurn: 43,
    maxTurn: 44,
    condition: (s) =>
      available(s, 'song_yingxing'),
    build: (s) => ({
      id: `hist_song_tiangong_${s.turn}`,
      turn: s.turn,
      title: '分宜教谕宋应星进呈《天工开物》全卷，请设官办火药冶铁格物工坊疏',
      senderId: 'song_yingxing',
      senderName: '宋应星',
      senderTitle: '江西分宜县教谕',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'normal',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '微臣宋应星百拜谨呈拙著《天工开物》十八卷！此书于八股功名进取毫不相关，然详载冶铁炼钢、硝磺配药、红夷炮模、海船罗盘、水利农具之实学精要！臣痛见大明军器局官匠世袭偷懒，所造鸟铳屡屡炸膛、火药受潮不燃，竟靠老旧作坊硬扛八旗铁骑！若陛下肯破格拔擢实学工匠、废除世袭匠籍改行雇工计件，并拨专款革新火药冶铁工坊，三年之内大明军械必冠绝东亚！',
      groundTruth: {
        distortion: 'honest',
        summary:
          '足以改写中华科技与帝国命运的沧海遗珠！历史中宋应星一介微末教谕，《天工开物》竟无人问津、沉埋乱世。此刻破格重用宋应星并结合徐光启遗志推进【西学火器农政】变法，可极大跃升西学科技、降低兵甲损耗并铺平【西学东渐·火器维新】通天大道！',
        involvedMinisterId: 'song_yingxing',
        severity: 'medium',
        recommendedActionHint: '立刻破格重用宋应星！这笔小小投入是全游戏性价比最高的长期投资！',
      },
      audited: false,
      auditReport:
        '【东厂工部军器局暗查】宋应星所言半分不虚！京师王恭厂与工部军器局监造官竟拿炭灰掺进火药、拿生铁冒充熟铁铸铳，前线士卒开火先炸伤自己！宋应星携来试制之颗粒黑火药，威力较旧药倍增且不惧潮湿！',
      choices: [
        {
          id: 'song_grand_foundry',
          label: '破格拔擢！拜宋应星督理京师格物军器总坊，狠推【西学火器农政】变法！',
          stampText: '实学救国岂论出身微末？着宋应星总领格物工坊、废腐匠而兴新械！',
          description: '耗费一笔太仓经费并引守旧清流非议，但极大推进【西学火器农政】与西学进度！',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'large' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'song_yingxing', measure: 'praise' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'SET_FLAG', flag: 'tiangong_foundry_built', value: true },
          ],
          responseText: '寒微教谕一步登天执掌格物总坊！满朝八股进士目瞪口呆，然而半年后出厂的新式颗粒火药与精钢燧发鸟铳，让宁远守军如获至宝！',
          chronicleText: '分宜教谕宋应星献《天工开物》，帝破格大用之，立格物军器总坊，火器冶铁一新。',
        },
        {
          id: 'song_modest_print',
          label: '国库拮据，准由工部刊印《天工开物》发给各地参考，略拨小款试行',
          stampText: '书甚切实用，着工部刊布天下，酌拨少银试制颗粒火药',
          description: '花费极小且无阻力，温和推进西学火器变法。',
          tone: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'compromise', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
          ],
          responseText: '宋应星虽未能大展宏图，但《天工开物》得以官刻流传江南各省，冶铁与农具技艺渐有改良。',
          chronicleText: '帝嘉《天工开物》实用，命工部刊行天下，试行新火药。',
        },
        {
          id: 'song_dismiss_craft',
          label: '斥为雕虫小技！大明危难在人心礼义，岂在百工末技？',
          stampText: '此乃百工杂学，何益于圣贤治道？着发回原籍',
          description: '省钱且顺从守旧清流口味，但痛失大明近代化火种！',
          tone: 'harsh',
          actions: [
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 4 },
          ],
          responseText: '宋应星默默抱起十八卷手稿走出午门，苦笑叹道：“果真于功名进取毫不相关啊。”',
          chronicleText: '宋应星献《天工开物》，帝以为百工末技不用，惜哉。',
        },
        {
          id: 'song_audit_purge_armory',
          label: '【密查解锁】查抄军器局火药掺灰贪官，以赃银全建宋应星新式格物工坊！',
          stampText: '火药掺炭灰害死前线健儿！抄没军器局贪官赃银，尽付宋应星改铸利器！',
          description: '一分不掏太仓反倒抄出经费！火器变法、西学科技、军威三线狂飙！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'large' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'song_yingxing', measure: 'praise' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
            { type: 'SET_FLAG', flag: 'tiangong_foundry_built', value: true },
          ],
          responseText: '王恭厂监造贪官被拖出午门砍了脑袋，抄出的雪花银全砸进了宋应星的炼钢炉与火药磨坊！新式巨炮试射震彻京畿！',
          chronicleText: '帝发厂卫破军器局火药掺假大案，籍赃银以兴宋应星格物总坊，大明火器骤振。',
        },
      ],
      resolved: false,
    }),
  },

  // 10. 崇祯十一年冬（Turn 45）：巨鹿血战 · 卢象升孤军请援
  {
    id: 'evt_lu_xiangsheng_julu',
    minTurn: 45,
    maxTurn: 48,
    condition: (s) => available(s, 'lu_xiangsheng') && available(s, 'gao_qiqian') && !s.secretPeaceActive,
    build: (s) => ({
      id: `hist_lu_julu_${s.turn}`,
      turn: s.turn,
      title: '【血书急奏】督师卢象升巨鹿孤军被围、泣请严令高起潜出兵救援',
      senderId: 'lu_xiangsheng',
      senderName: '卢象升',
      senderTitle: '督师天下援兵',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣卢象升咬指血书：臣率天雄军五千残卒于巨鹿贾庄遭清军数万铁骑合围，粮尽矢绝！然总监军高起潜拥关宁精锐数万就在五十里外鸡泽按兵不动、坐视不救！臣自知今日必死，唯求陛下严旨斥责拥兵观望之辈，莫寒天下死战将士之心！',
      groundTruth: {
        distortion: 'honest',
        summary: '字字泣血、句句属实！高起潜嫉恨卢象升主战，故意按兵不动坐看卢象升战死。此刻唯有动用内帑急催亲卫宣旨强迫高起潜出兵，方能救出大明第一悍将！',
        involvedMinisterId: 'lu_xiangsheng',
        region: 'jingji',
        severity: 'large',
        recommendedActionHint: '切莫放任高起潜坐视！即刻严旨拿问高起潜并拨饷救卢象升！',
      },
      audited: false,
      auditReport:
        '【锦衣卫前线急报】高起潜于鸡泽营中饮酒听戏，闻巨鹿炮声震天却大笑“卢疯子爱打就让他打个够”！若半日内无尚方剑督战，卢督师必殉于乱军之中！',
      choices: [
        {
          id: 'lu_rescue',
          label: '敕赐尚方剑严令高起潜即刻赴援，违者立斩！并发内帑急赏援军',
          stampText: '高起潜敢迟一步即提头来见！着火速救卢卿！',
          description: '花费内帑并得罪阉党，但成功救出卢象升并重创入寇清军！',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'spend', tier: 'small' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'gao_qiqian', measure: 'imprison' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'lu_xiangsheng', measure: 'praise' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
            {
              type: 'RECORD_GRUDGE',
              kind: 'heroic_save',
              involvedIds: ['lu_xiangsheng', 'gao_qiqian', 'sun_chuanting', 'pragmatists'],
              summary: '巨鹿血战帝逮高起潜而强催援兵救出卢象升，三军将士咸感天子不负死战之臣。',
              weight: 8,
            },
          ],
          responseText: '飞骑捧尚方剑直闯鸡泽营，吓得高起潜屁滚尿流不敢再拖！关宁铁骑冲破重围救出浑身浴血的卢象升，三军欢声雷动！',
          chronicleText: '巨鹿之危，帝怒逮高起潜而急催援师，卢象升得以破围建功，天下称快！',
        },
        {
          id: 'lu_abandon',
          label: '听信兵部“保全关宁主力”之议，令卢象升自行突围（史实悲歌）',
          stampText: '关宁主力不可轻损，着卢卿竭力死守',
          description: '省下内帑、未动阉党，但大明战神卢象升力竭殉国，军心与民心大损！',
          tone: 'compromise',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
            { type: 'SET_FLAG', flag: 'lu_xiangsheng_fell', value: true },
            {
              type: 'RECORD_GRUDGE',
              kind: 'scapegoat',
              involvedIds: ['lu_xiangsheng', 'gao_qiqian', 'yang_sichang', 'sun_chuanting', 'pragmatists'],
              summary: '巨鹿之战高起潜坐视不救致卢象升殉国，帝未重惩监军，武将与忠臣痛哭寒心。',
              weight: 9,
            },
          ],
          responseText: '三日后噩耗传来：卢象升手刃数十敌、身中四箭三刃战死贾庄，年仅三十九岁。天雄军士卒痛哭失声，天下志士无不扼腕。',
          chronicleText: '高起潜拥兵不救，卢象升血战巨鹿殉国，大明遂失干城。',
        },
      ],
      resolved: false,
    }),
  },

  // 10b. 崇祯十二年秋（Turn 49）：裁减宗室禄米遭亲王联名哭庙（联动 clan_stipend_cut）
  {
    id: 'evt_clan_stipend_protest',
    minTurn: 49,
    maxTurn: 50,
    build: (s) => ({
      id: `hist_clan_protest_${s.turn}`,
      turn: s.turn,
      title: '【天家大哗】户部核减宗室禄米，秦晋楚周诸亲王遣使聚哭太庙疏',
      senderId: 'ni_yuanlu',
      senderName: '宗人府与户部急奏',
      senderTitle: '宗藩大议',
      senderFaction: 'nobles',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '陛下惊览！大明宗室繁衍至三十余万口，岁耗各省正赋禄米已逾全国税粮之半！山西巡抚泣称全晋田赋尽供晋藩犹不足！户部近拟清核宗室冒领并裁减三成禄米，不料秦王、晋王、周王等十余亲王竟联合宗人府勋贵，派数百宗室子弟身披孝服齐聚太庙外放声大哭，高喊“太祖高皇帝祖训不可违！皇侄欲绝亲族活路”！宗室勋贵威逼陛下永罢裁禄之议！',
      groundTruth: {
        distortion: 'partisan_slander',
        summary:
          '大明帝国最沉重的吸血寄生虫！朱元璋当年定下“宗室不农不商不仕、全由朝廷白养”的荒谬祖制，到明末已将国家财政彻底吸干！大亲王府府库金银堆成山却仍按祖制吸吮各省税粮，而底层数万远支贫苦宗室连饭都吃不饱！果断推动【裁减宗室禄米】并开放科举谋生，不仅能每季立省国库 16 万两，更是替大明卸下二百年毒瘤！',
        severity: 'large',
        recommendedActionHint: '别被“哭太庙”的宗室贵族吓住！裁大亲王肥禄、许贫苦宗室科举自谋生路，大快天下人心！',
      },
      audited: false,
      auditReport:
        '【东厂宗人府核查】哭太庙最响亮的竟是年领数万石禄米、占地数万顷的大亲王府管事！更有诸多宗室名册早死二十年却仍在冒领禄米！反观中下层数万贫苦宗室，早已盼望朝廷开恩许他们读书考科举、种田经商自食其力！',
      choices: [
        {
          id: 'clan_iron_cut_push',
          label: '冷笑喝退哭庙宗室！强推【裁减宗室禄米】并严查宗牒冒领！',
          stampText: '流寇若至，尔等宗庙安存？着强裁大藩虚禄、严核冒领！',
          description: '猛烈推进【裁减宗室禄米】变法并追回大笔太仓银，但勋贵宗室怨恨沸腾！',
          tone: 'harsh',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'clan_stipend_cut', stance: 'push', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'reform_clash',
              involvedIds: ['zhu_chunchen', 'zhou_kui', 'nobles'],
              summary: '崇祯十二年秋帝喝退哭庙亲王、强裁大藩宗禄，勋贵与各地宗室视帝为寡恩刻薄之君。',
              weight: 8,
            },
          ],
          responseText: '你命锦衣卫把太庙外哭丧的亲王管事尽数架走，厉声传旨：“省下银子还能挡住闯贼，否则诸王留着银子给流寇煮福禄宴么！”',
          chronicleText: '诸藩哭庙抗裁宗禄，帝厉声斥退之，强核宗牒冒领，天下黎庶称快。',
        },
        {
          id: 'clan_open_career_compromise',
          label: '釜底抽薪：裁减亲王冗禄、保留贫宗薄粮，同时破祖制许宗室科举经商！',
          stampText: '祖制亦随时变！着裁大藩冗禄、准贫苦宗室应试谋生！',
          description: '稳步推进【裁减宗室禄米】变法且大幅降低阻力，分化大亲王与底层宗室！',
          tone: 'rational',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'clan_stipend_cut', stance: 'compromise', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '旨意一出，数万活不下去的远支贫苦宗室竟当街欢呼叩恩，太庙外哭丧队伍瞬间散了一大半，大亲王们气得吹胡子瞪眼！',
          chronicleText: '帝变通祖制，削大藩冗禄而许宗室科举谋生，宗禄积弊始解。',
        },
        {
          id: 'clan_yield_ancestors',
          label: '顾全祖宗成法与天家亲情，暂罢裁禄之议安抚诸王',
          stampText: '太祖遗制岂敢轻变？裁禄之议暂止，谕诸王体恤国艰',
          description: '讨好勋贵宗室，但【裁减宗室禄米】变法停滞，太仓继续被几十万宗室活活吸干！',
          tone: 'compromise',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'clan_stipend_cut', stance: 'suspend', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
          ],
          responseText: '诸王使臣洋洋得意散去，继续回封地收租听戏；山西河南老百姓却被逼着把最后一斗救命麦交去养活王府歌姬。',
          chronicleText: '诸王哭庙，帝重违祖训而罢裁宗禄，国用益竭。',
        },
        {
          id: 'clan_audit_ghost_royals',
          label: '【密查解锁】当众甩出“死人领禄二十年”宗牒铁证，狠裁冒领大藩！',
          stampText: '死鬼领禄二十载，欺侮太祖在天之灵！着严惩冒领、永定裁禄新章！',
          description: '占尽大义名分！猛推【裁减宗室禄米】变法、追回巨额太仓银且威望飙升！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'clan_stipend_cut', stance: 'push', tier: 'large' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
          ],
          responseText: '东厂把冒领死人禄米的名册贴在宗人府大门外，亲王使臣羞愧得把孝服捂在脸上抱头鼠窜，裁禄新法畅行无阻！',
          chronicleText: '帝发东厂核出宗牒冒领死人禄米丑闻，诸藩无辞，裁禄新法大行。',
        },
      ],
      resolved: false,
    }),
  },

  // 10c. 崇祯十三年春（Turn 51）：张献忠突袭襄阳杀襄王 · 长江中游震动
  {
    id: 'evt_xiangyang_fall',
    minTurn: 51,
    maxTurn: 52,
    build: (s) => {
      const lowRebels = s.rebelStrength < 22
      const report: Memorial = {
        id: `hist_xiangyang_${s.turn}`,
        turn: s.turn,
        title: lowRebels
          ? '【湖广急警】流寇残部流窜汉水偷袭襄阳，湖广防务告急疏'
          : '【楚中巨变】张献忠假冒督师信使赚开襄阳城，杀襄王朱翊铭、夺军资！',
        senderId: s.offices.war ?? 'war',
        senderName: '湖广巡按与兵部泣血急报',
        senderTitle: '湖广八百里加急',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: lowRebels
          ? '陛下急览！张献忠残众趁湖广守备松懈，竟乔装官军突袭襄阳外城，焚毁粮栈数座！所幸中原主帅尚稳、城防未溃，然汉水直通武昌南京，江防已响警钟，乞陛下急拨湖广兵饷以清余孽！'
          : '陛下急览！八大王张献忠声东击西甩开官军追剿，竟一日夜狂奔三百里、截杀督师使者夺其印信符节，假冒军使赚开大明中游重镇襄阳城！襄王朱翊铭遭贼擒杀于王府，官军囤积于襄阳的数十万两军饷器械尽资贼手！长江中游顿时震恐，南京留都亦闻警戒严！',
        groundTruth: {
          distortion: 'honest',
          summary: lowRebels
            ? '外城粮栈被焚，守军仍握城门。须及时补饷，免得敌军去而复返。'
            : '襄阳失守，长江中游与南京上游门户暴露在流寇铁蹄下！须火速稳住长江防务，重整剿寇军纪。',
          region: 'central',
          severity: 'large',
          recommendedActionHint: '急拨兵饷稳住湖广与南京上游防线，切忌只顾追责骂街而让流寇顺江东下！',
        },
        audited: false,
        auditReport:
          '【东厂湖广密报】张献忠袭城时，湖广总兵左良玉手握数万精兵却距襄阳百里按兵不动、只顾坐大养寇自重！若只责文官不抑骄将，湖广仍无宁日！',
        choices: [
          {
            id: 'xiangyang_reinforce_yangtze',
            label: '急发银饷稳固湖广与南京上游江防，敕令主力精锐死堵流寇东下！',
            stampText: '襄阳既惊，江左万不可失！着急拨兵饷固守荆襄武昌、重整剿师！',
            description: '消耗太仓银两，但稳住长江中游与南京安全、防止流寇借机暴走！',
            tone: 'rational',
            actions: [
              { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'southernPrep', sign: 1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            ],
            responseText: '长江中游各镇得饷迅速筑垒封江，张献忠见武昌、安庆防备森严，不敢顺流东下，只得转头退入川鄂深山。',
            chronicleText: '张献忠袭襄阳，帝急拨饷固长江防务，江左得以无恙。',
          },
          {
            id: 'xiangyang_blame_yang',
            label: '盛怒追责！痛斥杨嗣昌调度失职革爵查办，令各地抚臣自筹防务',
            stampText: '耗饷百万犹失藩王重镇！着革杨嗣昌职、诸镇自行截贼！',
            description: '省下太仓银两并迎合东林攻击杨嗣昌，但杨嗣昌抑郁而亡、流寇趁乱坐大！',
            tone: 'harsh',
            actions: [
              { type: 'SET_FLAG', flag: 'yang_sichang_fell', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'medium' },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'scapegoat',
                involvedIds: ['yang_sichang', 'sun_chuanting', 'pragmatists'],
                summary: '襄阳失陷后帝不究骄将观望之罪而痛革杨嗣昌，务实办差诸臣愈发寒心。',
                weight: 7,
              },
            ],
            responseText: '杨嗣昌接旨吐血数升，伏案长叹“臣负陛下”绝食而亡；各镇骄将见受责的是文臣，越发肆无忌惮养寇自重！',
            chronicleText: '襄阳陷，襄王遇害，帝责杨嗣昌失职，嗣昌忧愤绝食死，楚豫愈糜烂。',
          },
          {
            id: 'xiangyang_audit_curb_warlord',
            label: '【密查解锁】切责拥兵观望之骄将左良玉，重用孙传庭整肃中原军纪！',
            stampText: '左良玉坐视襄阳遇袭，养寇自重！着切责骄将、起孙传庭铁腕整军！',
            description: '直击病根震慑骄兵悍将，大幅压制流寇势头并挽回朝廷威望！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'APPOINT_MINISTER', ministerId: 'sun_chuanting', office: 'rebel_commander' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
            ],
            responseText: '密旨痛揭左良玉坐观成败之罪，骄将惊惶立出精兵戴罪追贼！孙传庭接掌督师印信，中原军纪骤然一肃！',
            chronicleText: '帝察骄将观望致襄阳之祸，厉责左良玉而起孙传庭督剿，楚中渐安。',
          },
        ],
        resolved: false,
      }
      if (lowRebels || !available(s, 'yang_sichang')) {
        report.choices[1] = {
          id: 'xiangyang_local_defense', label: '令各镇自筹防务，暂缓拨饷',
          stampText: '各镇就地筹粮，严守江防', tone: 'compromise',
          description: '暂省太仓银两，各镇各自为战，贼势恐再盛。',
          actions: [{ type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'medium' }],
          responseText: '各镇纷纷闭营自保，贼军趁隙沿汉水流窜。',
          chronicleText: '襄阳告警，帝命诸镇自筹粮饷，楚中贼势复炽。',
        }
      }
      if (!available(s, 'sun_chuanting') || s.offices.rebel_commander === 'sun_chuanting') {
        const audit = report.choices[2]
        audit.label = '【密查解锁】切责左良玉，令诸镇出兵追贼'
        audit.stampText = '左良玉坐视襄阳遇袭，着戴罪追贼！'
        audit.actions = audit.actions.filter(a => a.type !== 'APPOINT_MINISTER')
        audit.responseText = '左良玉闻旨，连夜点兵赴援，诸镇亦不敢再观望。'
        audit.chronicleText = '帝察骄将观望，切责左良玉，命诸镇追贼。'
      }
      return report
    },
  },

  // 11. 崇祯十三年秋（Turn 52）：河南赤地千里 · 抄不抄洛阳福王？
  {
    id: 'evt_prince_fu_luoyang',
    minTurn: 52,
    maxTurn: 55,
    build: (s) => ({
      id: `hist_prince_fu_${s.turn}`,
      turn: s.turn,
      title: '河南赤地千里饿殍相食，巡按泣请劝谕洛阳福王散财助饷疏',
      senderId: 'ni_yuanlu',
      senderName: '河南巡按与兵部联署',
      senderTitle: '河南急奏',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣泣血奏闻：河南连岁大旱复遭蝗灾，斗米千钱，父子相食！然洛阳福王朱常洵占良田数万顷，府库金银堆积如山，日日笙歌酒肉！今李自成大军已逼近豫西，洛阳守军欠饷十月、衣不蔽体，百官跪请福王发银十万犒军，王竟冷笑“天下是我皇侄的，与孤何干”！乞陛下圣断！',
      groundTruth: {
        distortion: 'honest',
        summary: '福王富甲天下却一毛不拔！若放任不管，李自成攻破洛阳后不但会把福王煮了“福禄宴”，还会将福王府百万金银全数充作流寇军资、彻底席卷中原！',
        region: 'central',
        severity: 'large',
        recommendedActionHint: '宁可得罪宗室勋贵，也绝不能把百万现银留给李自成当军费！',
      },
      audited: false,
      auditReport:
        '【东厂洛阳密报】福王府地窖藏银不下百万两，而城外灾民已高喊“吃他娘、穿他娘，开了大门迎闯王”！若朝廷再不强行征发福王家财赈灾发饷，洛阳旦夕必破！',
      choices: [
        {
          id: 'fu_seize',
          label: '破宗室祖制！派钦差强行借征福王府银五十万两赈灾犒军！',
          stampText: '国破家何存？着钦差强借福王积银五十万两救豫！',
          description: '极大充实太仓并狠赈中原、断绝李自成暴富机会，但勋贵宗室大哗！',
          tone: 'harsh',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'large' },
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'reform_clash',
              involvedIds: ['zhu_chunchen', 'zhou_kui', 'nobles'],
              summary: '崇祯十三年帝遣锦衣卫强借洛阳福王私藏白银五十万赈豫，勋贵宗藩大为震恐。',
              weight: 8,
            },
          ],
          responseText: '福王撒泼打滚痛骂侄子不孝，却被锦衣卫铁面抬走数十车白银！洛阳守军饱餐领饷、灾民得粥活命，李自成扑了个空！',
          chronicleText: '帝不顾宗藩旧例，强发福王私藏以赈豫犒师，洛阳得以保全，贼势大挫。',
        },
        {
          id: 'fu_polite',
          label: '顾全天家体面，仅降温旨“婉劝”皇叔捐输（史实惨剧）',
          stampText: '皇叔尊亲，朕岂敢强逼？温旨婉劝之',
          description: '保住宗室体面，但不久后洛阳城破，福王成了“福禄宴”，流寇获巨款暴走！',
          tone: 'compromise',
          actions: [
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
          ],
          responseText: '福王收到温旨嗤笑一声，捐了区区三千两敷衍。数月后洛阳内应开城，闯军尽获王府百万珍宝，顺手请福王尝了“福禄酒”……',
          chronicleText: '洛阳陷，福王遇害，贼尽得王府金银，开仓赈饥，中原民心尽归贼矣。',
        },
      ],
      resolved: false,
    }),
  },

  // 11b. 崇祯十四年春（Turn 55）：周延儒复出首辅巧言蒙圣 · 阳奉阴违案
  {
    id: 'evt_zhou_yanru_return',
    minTurn: 55,
    maxTurn: 56,
    condition: (s) =>
      available(s, 'zhou_yanru'),
    build: (s) => ({
      id: `hist_zhou_yanru_${s.turn}`,
      turn: s.turn,
      title: '周延儒奏报“督师京畿大捷、朝野欣然减赋”美言报喜疏',
      senderId: 'zhou_yanru',
      senderName: '周延儒',
      senderTitle: s.offices.grand_secretary === 'zhou_yanru' ? '内阁首辅' : '京畿督师',
      senderFaction: 'donglin',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '臣周延儒恭贺天喜！自臣承蒙圣恩再入中枢，首请停厂卫缉事、释轻罪冤狱、宽江南积欠，海内士民咸呼中兴有望！近臣亲赴通州督师截击清军游骑，三军闻风效命、捷报频传，敌骑已胆寒北遁！臣唯恐圣体焦劳，不敢以琐屑军务烦圣听，伏乞陛下安心御宇，一应票拟与犒赏皆交臣等从容办理！',
      groundTruth: {
        distortion: 'inflate_victory',
        summary:
          '大明官场“阳奉阴违+画大饼欺君”巅峰名场面！周延儒确实懂皇帝爱听宽心话，私下却花重金买通江南清流替自己吹嘘，在通州督师时每日躲在幕府饮酒收贿、一步不敢出城迎敌，所谓“大捷”全是虚构塘报！若轻信其甜言蜜语，朝政将被其彻底蒙蔽蛀空！',
        involvedMinisterId: 'zhou_yanru',
        severity: 'large',
        recommendedActionHint: '切莫被“中兴有望”的甜言蜜语哄得飘飘然！动用厂卫戳穿其欺君谎报，方知前线真危！',
      },
      audited: false,
      auditReport:
        '【王承恩冷汗密报】周延儒好大的胆子！东厂探子亲眼所见：通州大营每日丝竹管弦、行贿求官者排队进帐，八旗铁骑就在三十里外劫掠百姓，周延儒竟一兵未发，反斥重金买通塘报官伪造三份大捷！连门生买官价码都明码标价记在账册里！',
      choices: [
        {
          id: 'zhou_trust_sweet_talk',
          label: '连年焦劳难得闻捷！嘉奖周延儒“再造贤相”并准其专断票拟（史实受蒙）',
          stampText: '卿乃朕之周公！着赐蟒衣玉带，军国事务多赖卿筹画',
          description: '心情大悦、东林大喜，但欺君之风横行、敌军趁虚坐大、太仓遭私吞！',
          tone: 'compromise',
          actions: [
            { type: 'APPOINT_MINISTER', ministerId: 'zhou_yanru', office: 'grand_secretary' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhou_yanru', measure: 'praise' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
          ],
          responseText: '周延儒含笑接过御赐蟒衣，转身便对门生笑道：“圣上焦劳太久，最爱听这口顺耳宽心药！”前线实情自此愈发石沉大海。',
          chronicleText: '周延儒督师谎报大捷，帝悦其辞美而重赏之，欺罔之风大炽。',
        },
        {
          id: 'zhou_demand_verify',
          label: '朕不信空口大捷！着兵科与户部逐项复核首级与犒赏账册',
          stampText: '胜败自有实据，着兵科核验首级与粮饷细账再议叙功',
          description: '稳妥止损、展现勤政精明，虽令周延儒扫兴却未贸然大兴杀狱。',
          tone: 'rational',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 4 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'tiny' },
          ],
          responseText: '周延儒笑容微微一僵，连忙托病称“前线簿册尚在整理”，悄悄退回了大半买官贿银不敢张扬。',
          chronicleText: '周延儒报捷辞浮，帝敕复核首级账目，延儒颇惧。',
        },
        {
          id: 'zhou_audit_execute',
          label: '【密查解锁】当庭摔出通州买官账本与伪造塘报，抄家赐死周延儒！（史实结局）',
          stampText: '通州饮酒收贿、伪捷欺君！着锦衣卫拿问抄家、赐自尽以儆天下！',
          description: '抄出巨额贿银充实内帑、狠狠震慑阳奉阴违之风，但东林震骇、寒心上升！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhou_yanru', measure: 'confiscate' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhou_yanru', measure: 'execute' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'execution',
              involvedIds: ['zhou_yanru', 'qian_qianyi', 'donglin'],
              summary: '崇祯十四年周延儒通州谎报大捷纳贿败露，帝怒抄其家并赐自尽，满朝清流股栗。',
              weight: 8,
            },
          ],
          responseText: '你拍案甩出王承恩密报与买官价目表，周延儒瞬间瘫软在地痛哭讨饶！三日后锦衣卫送去一条白绫，满朝阳奉阴违之辈闻风丧胆！',
          chronicleText: '帝发厂卫尽得周延儒通州纳贿欺君之实，籍其家而赐死，天下震肃。',
        },
      ],
      resolved: false,
    }),
  },

  // 12. 崇祯十四年秋（Turn 56）：松锦决战 · 洪承畴被围
  {
    id: 'evt_songjin_battle',
    minTurn: 56,
    maxTurn: 59,
    condition: (s) => !s.secretPeaceActive && available(s, 'hong_chengchou'),
    build: (s) => {
      const cannonsSaved = Boolean(s.flags.wuqiao_cannons_saved)
      const qingHasCannons = Boolean(s.flags.qing_got_red_cannons)
      const foundryBuilt = Boolean(s.flags.tiangong_foundry_built)
      const artilleryNote = foundryBuilt
        ? '幸赖天工格物工坊新铸精良火炮源源北运，我军火力隐隐压过八旗一头！'
        : cannonsSaved
          ? '幸昔年吴桥未失红夷巨炮，清军攻城重炮短缺，利于我军步步筑垒耗敌！'
          : qingHasCannons
            ? '更棘手者，清军挟昔年吴桥叛军带去之乌真超哈红夷重炮狂轰锦州外堡，守军伤亡惨重！'
            : ''
      return {
        id: `hist_songjin_${s.turn}`,
        turn: s.turn,
        title: '【辽东十万火急】松锦大战！洪承畴率十三万精锐赴援锦州，催战还是稳守？',
        senderId: 'hong_chengchou',
        senderName: '洪承畴与兵部急奏',
        senderTitle: '松锦援军主帅',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: `陛下圣鉴！大清围困锦州甚急，臣洪承畴统率八总兵、明朝关外主力云集宁远松山！${artilleryNote}臣拟“步步为营、携半年粮草稳扎稳打”，然兵部以“太仓无力久供十三万大军粮饷”为由，屡下严旨催臣三日内浪战速决！若轻进遭皇太极截断粮道，大明关外精锐恐全军覆没！`,
        groundTruth: {
          distortion: 'honest',
          summary: '松锦之战乃大明辽东国运最后一搏！洪承畴步步为营之策完全正确；历史悲剧正是崇祯因急躁心疼军费、强令速战导致十三万关宁精锐灰飞烟灭、洪承畴被俘降清！',
          region: 'liaodong',
          army: 'guanning',
          involvedMinisterId: 'hong_chengchou',
          severity: 'large',
          recommendedActionHint: '宁可砸锅卖铁掏内帑供粮，也绝不可强催洪承畴浪战！',
        },
        audited: false,
        auditReport:
          '【东厂辽东密报】皇太极正患鼻衄卧病，却仍亲驰松山布下口袋阵，专等明军贪功冒进截断笔架山粮草！唯有稳守粮道、以重炮耗之，清军粮尽自退！',
      audienceSeed: {
        topic: '松锦决战御前廷议：掏空内帑供其稳打，还是严旨催战速决？',
        context: '大明最后十三万关宁精锐集结松山，太仓银库见底。兵部催战省钱，洪承畴密奏稳守方能必胜，众臣唇枪舌剑。',
        participantIds: ['hong_chengchou', 'bi_ziyan', 'zhou_yanru', 'sun_chuanting'],
        fallbackExchanges: [
          {
            speakerId: 'hong_chengchou',
            speakerName: '洪承畴',
            mood: '神色凝重，按图直陈',
            content: '陛下！这是大明最后的家底！皇太极最盼臣轻进决战，只要再给臣两季粮饷稳守粮道，清军必先崩溃！',
          },
          {
            speakerId: 'zhou_yanru',
            speakerName: '周延儒',
            mood: '轻摇折扇，左右逢源',
            content: '洪督师说得有理，可户部实在拿不出半年粮草呀……若能早日一战解锦州之围，岂不两全？',
          },
          {
            speakerId: 'sun_chuanting',
            speakerName: '孙传庭',
            mood: '厉声打断，神情肃杀',
            content: '断不可催战！昔年萨尔浒之败便是朝堂瞎指挥催出来的！今日宁可陛下发内帑、臣等捐俸，也万万输不起这十三万精锐！',
          },
        ],
        fallbackDecrees: [
          {
            label: '咬牙掏内帑保粮道，严禁兵部瞎催战！',
            description: '大出血稳住后勤，洪承畴稳扎稳打逼退皇太极，保住关宁命脉',
            actions: [
              { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'large' },
              { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -6 },
            ],
            outcomeText: '严旨斥退催战监军，内帑银粮源源运抵笔架山！洪承畴稳守大营重炮轰击，皇太极苦战无功吐血退兵，锦州解围！',
          },
          {
            label: '忍无可忍！严旨限期十日破敌（史实大溃败）',
            description: '省下眼前银两，却导致松锦全军覆没、辽东彻底崩盘！',
            actions: [
              { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 8 },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -8 },
              { type: 'SET_FLAG', flag: 'hong_chengchou_defected', value: true },
            ],
            outcomeText: '明军被迫仓促浪战，笔架山粮道遭清军奇袭断绝！八总兵夜逃溃散，十三万精锐灰飞烟灭，大明仅剩山海关孤城！',
          },
        ],
      },
      choices: [
        {
          id: 'songjin_steady',
          label: '发内帑保粮道，敕洪承畴稳扎稳打、严禁朝臣瞎催战！',
          stampText: '将在外君命有所不受！发内帑供粮，务保万全',
          description: '耗费内帑，但保住大明最后十三万精锐并重挫清军锐气！',
          tone: 'rational',
          blockedByHighSuspicion: true,
          actions: [
            { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'large' },
            { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -6 },
          ],
          responseText: '洪承畴接旨长舒一口气，死守笔架山粮道并以红夷大炮稳步推进。清军久攻不下粮尽退走，松锦竟成大明中兴转折点！',
          chronicleText: '松锦之役，帝发内帑济粮而止催战，洪承畴遂破围解锦州，关外复振！',
        },
        {
          id: 'songjin_rush',
          label: '太仓实在耗不起！飞旨严催洪承畴十日内决战！（史实惨败）',
          stampText: '国库如洗岂容顿兵？限十日破贼！',
          description: '急功近利酿成史诗惨败，辽东防线与关宁精锐遭受毁灭打击。',
          tone: 'impulsive',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'large' },
            { type: 'SET_FLAG', flag: 'hong_chengchou_defected', value: true },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -8 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 8 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'broken_promise',
              involvedIds: ['hong_chengchou', 'zu_dashou', 'wu_sangui', 'pragmatists'],
              summary: '崇祯十四年松锦决战朝廷催战过急致十三万关宁精锐尽没，边将皆痛恨朝堂瞎指挥。',
              weight: 10,
            },
          ],
          responseText: '明军仓促浪战遭皇太极抄断后路，八总兵各自奔逃，松山城破洪承畴被俘……京师闻报，你独自在乾清宫痛哭竟夜。',
          chronicleText: '朝廷催战甚急，松锦十三万大军尽没，洪承畴降清，辽事遂不可为。',
        },
      ],
      resolved: false,
    }
    },
  },

  // 12b. 崇祯十五年春（Turn 58）：陈新甲秘密议和泄露案！（明末第一背锅名场面，附 audienceSeed）
  {
    id: 'evt_chen_xinjia_scapegoat',
    minTurn: 58,
    maxTurn: 60,
    condition: (s) =>
      (s.secretPeaceActive || s.peaceProgress >= 20) &&
      available(s, 'chen_xinjia'),
    build: (s) => {
      const peaceWasActive = Boolean(s.secretPeaceActive)
      return {
        id: `hist_chen_xinjia_${s.turn}`,
        turn: s.turn,
        title: '【满朝哗然】陈新甲暗通大清密和文书泄露、抄登《京报》案！',
        senderId: 'chen_xinjia',
        senderName: '科道言官联名急劾（附陈新甲泣血辩疏）',
        senderTitle: '惊天泄密案',
        senderFaction: 'donglin',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: peaceWasActive
          ? '陛下急览！昨夜全京师士大夫炸开了锅！陈新甲书童误将陛下亲授“密与大清议和”之绝密敕谕当作寻常塘报，竟直接交给了抄发《京报》的塘报官！今日清晨，“大明屈膝议和、割让关外岁币”的密件传遍九门茶坊！六科给事中与东林清流如疯魔般跪满午门，齐声痛斥陈新甲乃“当世秦桧、私通建奴卖国”，而陈新甲却在殿外颤抖泣诉：“皇爷，那密旨分明是陛下亲笔密授的呀！”'
          : '陛下急览！惊天丑闻震动九门！陈新甲眼见两线俱危，竟私下遣使赴沈阳试探大清议和条件，孰料其糊涂书童竟将往来密信错当寻常公文送去抄登《京报》！满朝清流群情激愤、痛骂“朝中有秦桧卖国”，更有人暗指此事背后定有宫中默许！陈新甲跪于午门外战栗泣称“一切全为圣上分忧缓兵，不敢连累圣名”，百官皆屏息看陛下如何处置！',
        groundTruth: {
          distortion: 'partisan_slander',
          summary:
            '崇祯朝最具黑色幽默与人心寒意的背锅名场面！陈新甲实乃勤勉任事、愿替天子分忧的苦命尚书，秘密议和本就是救双线危局的理性筹码；但清议一旦引爆，崇祯因极度爱惜“不和亲不赔款”的个人名节，历史中竟翻脸不认账把陈新甲推上菜市口斩首顶缸！此举彻底冻死了满朝最后一点忠心——从此再无一人敢替皇帝办脏活、担骂名！',
          involvedMinisterId: 'chen_xinjia',
          severity: 'large',
          recommendedActionHint: '若杀陈新甲顶缸虽可瞬间平息清议，但朝野寒心将彻底爆表、以后所有重臣都会翻这笔旧账！硬扛清议保下陈新甲才是真君主担当！',
        },
        audited: false,
        auditReport:
          '【王承恩低声密呈】皇爷，老奴查明了：确系陈新甲那蠢书童错把密件夹进《京报》底稿！如今内阁首辅和东林御史都把话递过来了——只要皇爷推说“皆陈新甲私擅主张”斩他祭旗，满朝清议立时替皇爷歌功颂德；可外头孙传庭、吴三桂等边将正死死盯着菜市口呢，这刀若落下，怕以后再无人敢接皇爷的密旨了！',
        audienceSeed: {
          topic: '陈新甲议和泄密廷议：推忠臣上菜市口顶缸保圣名，还是天子亲自扛下清议？',
          context: '乾清宫外六科言官跪地哭号请斩“卖国贼陈新甲”。殿内刘宗周痛陈大义、周延儒圆滑暗示找人背锅即可息事宁人，而陈新甲满脸绝望地望着龙椅上的天子。',
          participantIds: ['chen_xinjia', 'liu_zongzhou', 'zhou_yanru', 'wang_chengen'],
          fallbackExchanges: [
            {
              speakerId: 'chen_xinjia',
              speakerName: '陈新甲',
              mood: '脸色惨白如纸，叩头泣血',
              content: '陛下……臣书童误事，臣死不足惜！唯这关外缓兵之策，臣句句皆是披肝沥胆为大明江山计，绝无半点卖国私心啊！',
            },
            {
              speakerId: 'liu_zongzhou',
              speakerName: '刘宗周',
              mood: '须发皆张，高举象笏',
              content: '私通建奴、败坏太祖祖制，此等秦桧之徒不斩，何以谢天下万民？莫非朝中真有人甘作南宋高宗不成！',
            },
            {
              speakerId: 'zhou_yanru',
              speakerName: '周延儒',
              mood: '轻咳一声，意味深长偷瞄龙案',
              content: '陛下圣明何曾许过议和？分明是陈新甲擅作主张、假传圣意嘛……只要明正典刑，圣上自然清白无瑕，清议立息！',
            },
          ],
          fallbackDecrees: [
            {
              label: '翻脸不认账！立斩陈新甲于菜市口顶缸谢天下！（史实名场面）',
              description: '瞬间平息清议并保住皇帝“绝不议和”虚名，但断送和谈、寒心值暴涨，永久写下顶级背锅旧账！',
              actions: [
                { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'execute' },
                { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
                { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
                { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
                {
                  type: 'RECORD_GRUDGE',
                  kind: 'scapegoat',
                  involvedIds: ['chen_xinjia', 'sun_chuanting', 'hong_chengchou', 'pragmatists'],
                  summary: '崇祯十五年春密和事泄，帝为全清名翻脸杀陈新甲顶缸，满朝寒心、再无人敢替天子担责。',
                  weight: 10,
                },
              ],
              outcomeText: '陈新甲被拖出午门时犹回首嘶喊：“陛下，密旨犹在臣袖中啊！”菜市口血溅三尺，东林言官心满意足散朝，而所有干臣从此学会了“凡事留一手、绝不替皇帝背锅”。',
            },
            {
              label: '“此事乃朕密授权宜！”力保陈新甲，硬扛满朝清议骂名！',
              description: '东林清流暴怒、威望短期大跌，但保住实干良臣并大幅推进和议，极大降低朝野寒心！',
              actions: [
                { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'praise' },
                { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
                { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'large' },
                { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'large' },
                { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'large' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
              ],
              outcomeText: '你当庭起身一拍龙案：“缓兵权宜乃朕亲断，骂名朕来背，谁敢动陈新甲！”陈新甲涕泪滂沱以头抢地，连冷眼旁观的边将闻讯都肃然起敬！',
            },
          ],
        },
        choices: [
          {
            id: 'chen_kill_scapegoat',
            label: '【推人顶缸】翻脸斥其“擅自通敌”，立斩陈新甲于菜市口以平清议！（史实）',
            stampText: '朕何曾许和？陈新甲擅通款曲卖国，立斩西市！',
            description: '即刻安抚东林清议、甩干自己身上的骂名，但朝野寒心彻底爆棚、和议中断，百官记恨终身！',
            tone: 'impulsive',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'execute' },
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'scapegoat',
                involvedIds: ['chen_xinjia', 'sun_chuanting', 'wu_sangui', 'pragmatists'],
                summary: '崇祯十五年春密和泄密，帝为保全个人名节诛杀陈新甲顶缸，满朝文武皆视圣旨为陷阱。',
                weight: 10,
              },
            ],
            responseText: '陈新甲临刑犹不敢相信皇帝真会杀自己顶缸！自此大明朝堂流传一句冷笑话：“替皇上办密差，先给自己买副薄皮棺材。”',
            chronicleText: '密和事泄，帝讳言己意，竟诛陈新甲以塞清议，中外解体。',
          },
          {
            id: 'chen_own_responsibility',
            label: '天子敢作敢当！当众宣告“款议乃朕权宜缓兵”，力保陈新甲续谈！',
            stampText: '先安关外而平中原乃朕圣意，岂可罪及办差之臣？着陈新甲留任续办！',
            description: '东林清流骂声冲天、威望短期下跌，却大幅压低寒心度并狂推进【澶渊重演】和议进度！',
            tone: 'rational',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'praise' },
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'large' },
              { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
            ],
            responseText: '你独扛千夫所指保下陈新甲！东林言官气得撞柱痛哭，可满朝务实干臣却第一次觉得——这位天子，真值得豁命效忠！',
            chronicleText: '款议泄于京报，帝独任其责而力保陈新甲，和议不绝，干臣咸感泣。',
          },
          {
            id: 'chen_dismiss_spare_life',
            label: '折中保命：仅以“机密失察”罢其官职放归原籍，绝不诛杀大臣',
            stampText: '书童泄密实属失察，着革陈新甲职放归田里，勿兴杀狱',
            description: '既不杀忠臣免结血仇，又给清议留了台阶，唯和议暂缓。',
            tone: 'compromise',
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'dismiss' },
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -2 },
            ],
            responseText: '陈新甲拾回一条老命，叩首谢不杀之恩黯然出京；科道言官虽仍觉惩处太轻，倒也没再死咬不放。',
            chronicleText: '陈新甲坐泄密罢官归里，帝宽其一死，朝堂稍安。',
          },
          {
            id: 'chen_audit_silence_press',
            label: '【密查解锁】令王承恩连夜收缴流言塘报、仅斩泄密书童，暗续关外和谈！',
            stampText: '蠢仆误传军机着立斩！密敕陈新甲戴罪续办关外缓兵密策！',
            description: '教科书级危机公关！既保住陈新甲推进和议，又把清议反噬压至最低！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'DISCIPLINE_MINISTER', ministerId: 'chen_xinjia', measure: 'praise' },
              { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            ],
            responseText: '东厂连夜封口收缴了全部《京报》底稿，只把糊涂书童推出去定罪，言官手中无凭无据只得干瞪眼，关外密谈竟起死回生！',
            chronicleText: '帝遣内臣密收京报泄件，仅诛误事仆役而全陈新甲，缓兵之谋竟不坠。',
          },
        ],
        resolved: false,
      }
    },
  },

  // 12c. 崇祯十五年秋（Turn 59）：江南大运河漕运淤塞与粮船劫案（联动 grainCanalHealth）
  {
    id: 'evt_grand_canal_crisis',
    minTurn: 59,
    maxTurn: 61,
    build: (s) => ({
      id: `hist_grand_canal_${s.turn}`,
      turn: s.turn,
      title: '【漕运命脉告急】山东大旱运河断流淤塞，漕帮水贼勾结土匪连劫百艘粮船疏',
      senderId: s.offices.revenue ?? 'ni_yuanlu',
      senderName: '漕运总督与户部急奏',
      senderTitle: '漕运十万火急',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '陛下急览！京师百万军民与辽东边镇全靠江南四百万石漕粮续命！今岁小冰河奇旱，大运河山东济宁、临清段河床龟裂、泥沙淤积三尺，数千艘江南满载漕船搁浅水洼寸步难行！更祸不单行，运河沿线饥民、失控漕帮与山东土匪乘机联手焚抢，已连劫官粮船百余艘！若两月内无法疏浚保漕，今冬京畿粮价必翻十倍，九门守军将不战自饿溃！',
      groundTruth: {
        distortion: 'honest',
        summary:
          '扼住大明脖颈的真正命门！京师早已严重依赖南方运河输粮，一旦漕运命脉（grainCanalHealth）跌破红线，秋赋暴跌、京畿大饥且关宁与京营补给直接断绝！必须立刻拨银疏浚兼派精锐护漕，或启用海运绕道救京！',
        region: 'jiangnan',
        severity: 'large',
        recommendedActionHint: '死保大运河漕运命脉！若已开海，亦可海陆并运立解京师断粮之厄！',
      },
      audited: false,
      auditReport:
        '【东厂运河密探急报】山东段河道淤塞三分天灾、七分人祸！沿河闸官与漕运把总把朝廷往年拨的治河银吞了六成，连劫粮的“土匪”里都有半数是漕军自己监守自盗、放火灭迹以掩盖亏空！',
      choices: [
        {
          id: 'canal_dredge_and_escort',
          label: '火速拨太仓专款以工代赈疏浚运河，并遣精兵沿线押运护漕！',
          stampText: '漕运乃神京咽喉！着速发治河银以工代赈，遣精兵护船北上！',
          description: '耗费一笔太仓银两，但大幅修复大运河漕运命脉、缓解饥荒并稳住京师补给！',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ],
          responseText: '数万沿河饥民领了赈米昼夜挖淤疏闸，满载江南白米的漕船终于重浮水面、浩浩荡荡驶入通州大通桥！京师米价应声回落！',
          chronicleText: '运河旱淤阻漕，帝急发银以工代赈疏浚并重兵护运，京师粮道复通。',
        },
        {
          id: 'canal_sea_bypass',
          label: '海陆并举！敕东南开海商船与郑芝龙海舶改走海运直抵天津救京！',
          stampText: '运河既梗何不借海道？着东南海舶装载漕米直趋天津卫！',
          description: '借海贸水师打破运河瓶颈（并同步推进开海变法），大幅拉升漕运命脉与西学格局！',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance: 'push', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '数百艘高大福船扬帆北上绕过干旱运河，旬日间便把百万石江南新米卸满天津海仓！守旧河官看得目瞪口呆！',
          chronicleText: '运河告竭，帝破格敕东南巨舶行海运济京，旬日抵津，神京赖以不饥。',
        },
        {
          id: 'canal_force_corvee',
          label: '国库无银！严旨山东河南州县强征民夫无偿挖河，劫粮者一律格杀！',
          stampText: '国库如洗无银可拨！着地方强征民夫疏浚，严刑护漕！',
          description: '省下银两且勉强通航，但强征饿殍服苦役导致民怨沸腾、流寇陡增！',
          tone: 'harsh',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'small' },
          ],
          responseText: '皮鞭抽在饿得皮包骨的民夫背上，河道勉强挖出一条浅沟，可半数民夫当夜便抄起铁锹投奔了流寇大营。',
          chronicleText: '帝无银治河，强征灾民服役疏漕，民怨益深。',
        },
        {
          id: 'canal_audit_seize_corrupt',
          label: '【密查解锁】就地抄斩监守自盗之闸官与漕弁，用赃银雇灾民彻底修通运河！',
          stampText: '自己偷粮反嫁祸土匪！立斩漕蠹籍其赃银，就地赈工大修运河！',
          description: '不花太仓一文钱反赚银子，把漕运命脉拉回巅峰并大快人心！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          ],
          responseText: '东厂在漕运把总私宅里搜出堆积如山的失窃官米！人头挂满临清河堤，赃银全变了灾民工钱，大运河百里畅通无阻！',
          chronicleText: '帝发厂卫破漕弁自盗焚船奇案，诛蠹吏而以赃银大浚运河，漕政一清。',
        },
      ],
      resolved: false,
    }),
  },

  // 12d. 崇祯十五年冬（Turn 60）：孙传庭整训秦军遭朝臣催战出潼关（附 audienceSeed）
  {
    id: 'evt_sun_chuanting_tongguan',
    minTurn: 60,
    maxTurn: 62,
    condition: (s) =>
      available(s, 'sun_chuanting'),
    build: (s) => {
      const rebelsLow = s.rebelStrength <= 24
      const soil = Math.round(s.rebelSoil ?? 40)
      return {
        id: `hist_sun_tongguan_${s.turn}`,
        turn: s.turn,
        title: rebelsLow
          ? '【关中屯防之争】督师孙传庭泣请留守潼关屯田防流民复炽，乡绅与兵部却催裁秦军出关！'
          : '【大明最后脊梁】督师孙传庭泣请宽限练兵筹粮，秦中士绅与兵部却联名催战出潼关！',
        senderId: 'sun_chuanting',
        senderName: '孙传庭',
        senderTitle: '督师七省（秦军主帅）',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: rebelsLow
          ? `臣孙传庭顿首泣陈：今虽大股流寇暂遁深山、锋芒稍敛，然关中连年旱蝗、陕豫造反土壤犹达 ${soil}/100！李自成残部与大西余党正潜伏山野静候官军空虚！奈何陕西乡绅不愿再担养兵之费，竟勾结科道弹劾臣“无贼拥兵、糜费钱粮”，兵部更连发七道金牌催臣即刻冒雨出潼关清剿搜山或裁撤秦军！陛下明鉴：此军一散，关中政令再断，三秦大地必立时复燃！`
          : '臣孙传庭顿首泣血：今中原军情紧急，唯一能与李自成数十万闯军正面抗衡者，唯臣在关中含辛茹苦练成之十万秦军新兵与三万辆火炮战车！然新兵成军未及半载、马匹枪械犹欠三成、关中连阴大雨泥泞难行！奈何陕西乡绅不愿养兵，竟勾结朝中科道日日弹劾臣“拥兵自重、糜费钱粮”，兵部更连发七道金牌催臣即刻出潼关与闯贼决战！陛下明鉴：此军一溃，秦中不可复守，大明便再无一旅可战之师矣！',
        groundTruth: {
          distortion: 'honest',
          summary:
            '“传庭死而明亡矣！”大明帝国最后一次战略生死抉择！不论闯军是在明处还是蛰伏商洛，一旦听信陕西乡绅催战逼粮令孙传庭仓促冒雨浪战，最后十万秦军精锐必将折损殆尽、关中立刻复燃！给足粮饷与时间稳守潼关，方能保住大明脊梁！',
          involvedMinisterId: 'sun_chuanting',
          region: 'central',
          army: 'qinjun',
          severity: 'large',
          recommendedActionHint: '绝不要重演“瞎催战逼死孙传庭”的历史悲剧！给足时间与粮饷，大明脊梁就不会断！',
        },
        audited: false,
        auditReport:
          '【王承恩密奏】皇爷万不可轻催！关中已连下二十日秋雨，粮车陷泥、新兵火绳全湿！而闯营探马正紧盯潼关动静，就等朝廷发疯把孙传庭逼出关门往泥潭口袋里钻！',
      audienceSeed: {
        topic: '潼关出战大议：咬牙供粮让孙传庭稳练成军，还是限期出关一战定乾坤？',
        context: '乾清宫烛火摇曳，兵部与关中乡绅出身的御史齐声催促秦军立刻出关解河南之围，户部哭穷称供不起大军坐食；孙传庭托倪元璐带回血书，死谏切莫浪战！',
        participantIds: ['sun_chuanting', 'ni_yuanlu', 'zhou_yanru', 'wang_chengen'],
        fallbackExchanges: [
          {
            speakerId: 'sun_chuanting',
            speakerName: '孙传庭',
            mood: '声音沙哑悲壮，按剑如山',
            content: '陛下！臣早将生死置之度外，若陛下执意催战，臣今日便提刀出关死给天下看！只是臣死之后，谁来替陛下守住潼关与西安？',
          },
          {
            speakerId: 'zhou_yanru',
            speakerName: '周延儒',
            mood: '轻叹摇头，暗递眼色',
            content: '孙督师忠勇可嘉，只是陕西士绅怨声载道、太仓又实在挤不出半年养兵之费呀……早一日出关破贼，岂不早一日省饷？',
          },
          {
            speakerId: 'ni_yuanlu',
            speakerName: '倪元璐',
            mood: '悲声叩首，涕泪俱下',
            content: '陛下万万不可再犯松锦催战之错！太仓虽空，臣愿率户部砸锅卖铁、并乞陛下发内帑供秦军，宁可慢半年，绝不可断我大明最后脊梁！',
          },
        ],
        fallbackDecrees: [
          {
            label: '严斥催战清流！发内帑济秦军，敕孙传庭凭潼关练成百战精锐再出击！',
            description: '掏空内帑供养秦军，保住大明最后脊梁，待天晴粮足后一战重创李自成！',
            actions: [
              { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'large' },
              { type: 'FUND_ARMY', army: 'qinjun', tier: 'large' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'sun_chuanting', measure: 'praise' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -6 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'heroic_save',
                involvedIds: ['sun_chuanting', 'ni_yuanlu', 'pragmatists'],
                summary: '崇祯十五年潼关之议，帝力排众议斥退催战言官、发内帑保孙传庭稳练秦军，忠勇之士泣谢。',
                weight: 9,
              },
            ],
            outcomeText: '你当殿撕碎七道催战弹章：“谁再敢逼孙传庭冒雨浪战，朕先斩他！”秦军据守潼关稳练成军，待秋雨放晴火炮战车齐出，反将骄狂的闯军打得尸横遍野！',
          },
          {
            label: '“国库耗不起了！”强令孙传庭即刻冒雨出潼关决战！（史实亡国转折）',
            description: '省下眼下养兵钱，但秦军冒雨断粮惨败、孙传庭战死潼关，流寇直卷西北与京师！',
            actions: [
              { type: 'SET_FLAG', flag: 'sun_chuanting_fell', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 8 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'broken_promise',
                involvedIds: ['sun_chuanting', 'ni_yuanlu', 'wu_sangui', 'pragmatists'],
                summary: '潼关催战逼死大明最后柱石孙传庭，秦军灰飞烟灭，史叹“传庭死而明亡矣”。',
                weight: 10,
              },
            ],
            outcomeText: '孙传庭仰天惨笑一声“大夫一死报国耳”，冒着倾盆暴雨催军出关！粮车陷泥、新兵大溃，孙传庭挥刀死战乱军之中——大明最后的脊梁，彻底断了。',
          },
        ],
      },
      choices: [
        {
          id: 'tongguan_hold_and_fund',
          label: '记取松锦血训！斥退催战言官、发内帑足供秦军待时而战！',
          stampText: '松锦惨祸殷鉴不远！发内帑供秦师，严禁催战，唯孙卿自择战机！',
          description: '大出血耗费内帑，但保住孙传庭与十万秦军脊梁并重挫闯军攻势！',
          tone: 'rational',
          blockedByHighSuspicion: true,
          actions: [
            { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'large' },
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'large' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'sun_chuanting', measure: 'praise' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: -6 },
            { type: 'SET_FLAG', flag: 'sun_chuanting_saved', value: true },
          ],
          responseText: '孙传庭接过亲笔温旨热泪盈眶！三个月后天气放晴、三万辆偏厢火炮车隆隆开出潼关，李自成第一次撞上了真正的铁板！',
          chronicleText: '帝拒催战浮议，发内帑全付孙传庭练秦军，潼关如铁，贼不敢西窥。',
        },
        {
          id: 'tongguan_force_battle',
          label: '【急躁催战】养兵耗银如流水，严旨孙传庭立出潼关决一死战！（史实惨剧）',
          stampText: '养兵十万坐耗钱粮何用？限五日出潼关破闯贼！',
          description: '省下眼下内帑，却逼死大明最后战神孙传庭，流寇声势彻底失控！',
          tone: 'impulsive',
          actions: [
            { type: 'SET_FLAG', flag: 'sun_chuanting_fell', value: true },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -8 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'broken_promise',
              involvedIds: ['sun_chuanting', 'ni_yuanlu', 'pragmatists'],
              summary: '朝堂逼迫孙传庭冒雨断粮出潼关浪战，秦军全没、传庭殉国，大明遂不可为。',
              weight: 10,
            },
          ],
          responseText: '暴雨中秦军断粮崩溃，孙传庭策马挥刀冲入敌阵壮烈战死！潼关一日而破，西安门户洞开，史书于此写下“传庭死而明亡矣”。',
          chronicleText: '帝促孙传庭冒雨出潼关，粮绝师溃，传庭战死，秦中尽陷。',
        },
        {
          id: 'tongguan_audit_smash_ambush',
          label: '【密查解锁】识破闯军郏县口袋阵！严守潼关、待敌粮尽反手炮轰破敌！',
          stampText: '闯贼正于郏县设伏待我冒进！着孙卿固关休整、待雨霁反击破贼！',
          description: '既保住孙传庭又狠狠粉碎李自成主力，扭转中原战局！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'DISCIPLINE_MINISTER', ministerId: 'sun_chuanting', measure: 'praise' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 9 },
            { type: 'SET_FLAG', flag: 'sun_chuanting_saved', value: true },
          ],
          responseText: '密报传抵潼关，孙传庭拍案大喜！秦军闭关养精蓄锐二十日，待闯军在暴雨中粮尽人困之际猛然杀出，一举大破闯营！',
          chronicleText: '帝凭密报识闯贼诱伏之计，敕孙传庭蓄锐反击，大破贼于潼关外，中兴机现！',
        },
      ],
      resolved: false,
    }
    },
  },

  // 12e. 崇祯十六年春（Turn 62）：皇太极暴崩 · 多尔衮摄政关外内乱
  {
    id: 'evt_hong_taiji_death',
    minTurn: 62,
    maxTurn: 63,
    build: (s) => ({
      id: `hist_hong_taiji_death_${s.turn}`,
      turn: s.turn,
      title: '【天赐转机】大清皇帝皇太极沈阳暴崩！豪格与多尔衮剑拔弩张争位内乱！',
      senderId: s.offices.liaodong_commander ?? 'wu_sangui',
      senderName: '山海关斥候与锦衣卫关外急报',
      senderTitle: '沈阳绝密军情',
      senderFaction: 'pragmatists',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '陛下惊天大喜！关外绝密急报：大清太宗皇太极忽于沈阳清宁宫猝然暴崩，未及指定储君！其长子肃亲王豪格手握两黄旗，与摄政睿亲王多尔衮手握两白旗在崇政殿拔刀相向，几乎火并，终勉强拥立六岁幼童福临即位、由多尔衮摄政！关外人心浮动、八旗暂停南侵！此乃十六年来苍天赐与大明之唯一喘息乃至反击窗口，请陛下速决北疆方略！',
      groundTruth: {
        distortion: 'honest',
        summary:
          '千载难逢的天命转折点！清廷正处新丧主少、多尔衮与两黄旗猜忌内耗之虚弱期，短期无力大举南侵！此刻无论是趁机稳固防线抽调精力专平中原流寇，还是借机高价逼签有利停战约，抑或趁乱派关宁精锐出塞重创清军，都是扭转乾坤的大好契机！',
        region: 'liaodong',
        army: 'guanning',
        severity: 'large',
        recommendedActionHint: '趁清廷主少国疑，或稳边专心平内患，或有余力时趁机出塞狠削清军压力！',
      },
      audited: false,
      auditReport:
        '【东厂沈阳潜伏细作密报】多尔衮虽压下两黄旗兵变，但内部暗流汹涌，最怕大明此时发兵叩边或勾结朝鲜蒙古夹击！若陛下趁此窗口遣使高姿态议停战，清廷必大幅让步；若兵精粮足反攻，亦必重创其士气！',
      choices: [
        {
          id: 'htj_stabilize_focus_rebels',
          label: '趁清廷主少无力南侵，稳固宁锦防线、腾出全部财力兵锋狠剿中原流寇！',
          stampText: '天假朕以喘息之机！着关宁稳守山海，倾全力先扫中原流寇！',
          description: '稳健战略破局！大幅降低后金压力并重创中原流寇，堪称最务实之选！',
          tone: 'rational',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'large' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '关外八旗忙于内斗无暇叩关，大明终于卸下半副千斤重担，全部精锐与粮饷调头扑向中原流寇！',
          chronicleText: '清主皇太极暴崩，关外主少国疑，帝乘机稳边而专力剿寇，国势一振。',
        },
        {
          id: 'htj_counter_attack_liaodong',
          label: '天赐良机！敕关宁精锐出塞猛攻沈阳，趁清廷内乱一雪辽东二十年奇耻！',
          stampText: '奴酋既死、诸王内讧！着关宁精骑出关北伐，克复辽沈！',
          description: '高风险高回报！若关宁军实力充足、欠饷少，将狠创大清威势并狂涨帝王威望！',
          tone: 'harsh',
          actions: [
            { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
            { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          ],
          responseText: '关宁铁骑高举大明龙旗反出山海关，多尔衮仓促应战焦头烂额，辽东二十年未有之捷报飞传紫禁城！',
          chronicleText: '清主暴崩，帝敕关宁趁乱出塞反击，关外震恐，大明军威复振。',
        },
        {
          id: 'htj_leverage_peace',
          label: '趁多尔衮急于稳固摄政之位，暗中抬价推进有利大明的【澶渊停战和约】！',
          stampText: '彼方主少急欲息兵！着密使趁机订立关外休战互市盟约！',
          description: '大幅推进议和进度且几乎不损威望，助推【澶渊重演】结局！',
          tone: 'compromise',
          actions: [
            { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
            { type: 'ADJUST_GLOBAL', stat: 'peaceProgress', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
          ],
          responseText: '多尔衮正愁两黄旗不服，闻明廷愿谈停战喜出望外，竟主动让步允诺三年不入塞！',
          chronicleText: '清主猝死，帝乘其内虚遣密使定约缓兵，北疆暂息烽烟。',
        },
        {
          id: 'htj_audit_sow_discord',
          label: '【密查解锁】重金收买蒙古部众并密信挑拨豪格与多尔衮火并！',
          stampText: '昔年皇太极以反间害我良将，今日朕亦以反间乱其八旗！',
          description: '以彼之道还施彼身！极大幅度压低清军威胁、狂涨威望，堪称爽文级反杀！',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'spend', tier: 'tiny' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
          ],
          responseText: '几封伪造的“豪格密通明朝”书信精准送到多尔衮案头，沈阳城内顿起血腥猜忌与内斗！你在乾清宫难得露出畅快一笑。',
          chronicleText: '清主暴崩，帝发细作施反间乱其宗室，多尔衮与豪格相忌，清人累岁不敢窥关。',
        },
      ],
      resolved: false,
    }),
  },

  // 12f. 崇祯十六年夏（Turn 63）：京师大鼠疫爆发 · 九门棺椁堵路
  {
    id: 'evt_capital_plague',
    minTurn: 63,
    maxTurn: 64,
    build: (s) => ({
      id: `hist_capital_plague_${s.turn}`,
      turn: s.turn,
      title: '【京师末日】疙瘩瘟（大鼠疫）横扫顺天九门，棺椁堵路、守城京营十病其七！',
      senderId: s.offices.director_ceremonial ?? 'wang_chengen',
      senderName: '顺天府尹与太医院泣血急奏',
      senderTitle: '京师大疫急报',
      senderFaction: 'eunuch',
      category: 'historical',
      urgency: 'crisis',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '陛下惊览！自去冬以来奇寒复大旱，今夏京师忽爆前所未见之“疙瘩瘟”！染者腋下起核、吐血而亡，朝发夕死，十室九空！北京九门每日抬出尸骸动辄数千，城门皆被薄皮棺椁堵死，连紫禁城外城垛守兵都倒下一半，全城鬼哭狼嚎！太医院众御医束手无策，只请建醮祈天、烧符驱鬼；而江南名医吴有性弟子上书泣请拨银设隔离坊、焚埋死鼠、煮沸井水、施散大黄药汤！',
      groundTruth: {
        distortion: 'honest',
        summary:
          '压垮北京城防的最后一只天灾黑手！崇祯十六年京师大鼠疫造成京城人口骤减近半、京营彻底丧失守城战力！太医院烧符建醮毫无用处，唯有果断发银推行隔离、灭鼠、施药与清理尸骸，方能保住京师守城元气与龙体安康！',
        region: 'jingji',
        army: 'jingying',
        severity: 'large',
        recommendedActionHint: '立刻发银推行科学隔离清鼠施药！切勿信鬼神祈天耽误救命时机！',
      },
      audited: false,
      auditReport:
        '【王承恩掩鼻密报】皇爷！西城与宣武门外已有药商趁疫囤积大黄、黄连高价发国难财，价格翻了二十倍！若抄没奸商囤药免费煎汤救治九门军民，并严行封坊隔离，旬月间瘟势必减！',
      choices: [
        {
          id: 'plague_quarantine_relief',
          label: '力排迂腐御医！发银建城外隔离留养坊、清鼠焚尸、施药救治京营与百姓！',
          stampText: '生死存亡岂容坐等鬼神？着即刻发银隔离灭鼠、广施汤药救我京民！',
          description: '从太仓拨款设坊施药。银不足可先救急，隔离与施药规模随实拨缩减。',
          tone: 'rational',
          actions: [
            { type: 'RELIEF_DISASTER', region: 'jingji', tier: 'large', purpose: 'quarantine' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
            { type: 'EMPEROR_TRAIT', trait: 'health', delta: 4 },
          ],
          responseText: '顺天府按实领银数设坊，在九门外隔离病患，清鼠施药。',
          chronicleText: '京师大疫，帝发银设坊，隔离清鼠施药。',
        },
        {
          id: 'plague_prayers_only',
          label: '暂不发银，命礼部与道录司于天坛建醮七日祈天禳灾',
          stampText: '此番免拨太仓，着百官斋戒建醮祈天消灾',
          description: '省下银子，但鼠疫横扫九门、京城人口与守城兵力暴跌、民心绝望！',
          tone: 'compromise',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'health', delta: -6 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
          ],
          responseText: '天坛道士敲钟念经七日，城内棺材却越堆越高，守城京营十病七八，整座北京城笼罩在死寂与绝望之中。',
          chronicleText: '京师大疫，帝设醮祈禳而无实赈，九门棺椁塞途，守卒殆尽。',
        },
        {
          id: 'plague_audit_seize_hoarders',
          label: '【密查解锁】抄没发国难财之囤药奸商！免费广煎大黄汤药救治九门军民！',
          stampText: '发瘟疫国难财天理难容！籍没囤药奸商、尽充京师施药隔离之费！',
          description: '先将抄银解入太仓，再从太仓拨款救治京民。银不足时按实拨施药。',
          tone: 'audit_reveal',
          requiresAudited: true,
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'RELIEF_DISASTER', region: 'jingji', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
            { type: 'EMPEROR_TRAIT', trait: 'health', delta: 5 },
          ],
          responseText: '锦衣卫查封囤药商号，抄银解库。顺天府按实领之数拨给各坊施药。',
          chronicleText: '帝发王承恩查籍囤药奸商，拨银施药，严行隔离。',
        },
      ],
      resolved: false,
    }),
  },

  // 13. 崇祯十六年秋（Turn 64）：国丈周奎哭穷劝捐名场面！
  {
    id: 'evt_zhou_kui_stingy',
    minTurn: 64,
    maxTurn: 65,
    condition: s => !s.flags.confiscated_zhou_kui && !s.ministers.zhou_kui?.confiscated,
    build: (s) => ({
      id: `hist_zhou_kui_${s.turn}`,
      turn: s.turn,
      title: '京师鼠疫横行，劝谕国丈周奎与勋贵捐输助饷疏',
      senderId: 'zhou_kui',
      senderName: '周奎（嘉定伯/国丈）',
      senderTitle: '外戚勋贵',
      senderFaction: 'nobles',
      category: 'historical',
      urgency: 'urgent',
      isHistorical: true,
      isAiGenerated: false,
      content:
        '老臣周奎泣血叩奏：闻陛下命外戚勋贵捐银助饷，老臣恨不得砸锅卖铁以报皇恩！奈何老臣家徒四壁、每日粗茶淡饭，连屋瓦漏雨都无钱修葺，实实榨不出半文余银……经周皇后私下反复规劝，老臣东拼西凑、变卖老妻钗环，勉强凑出白银一万两（注：其中三千两还系周皇后暗中贴补！），聊表寸心，伏乞皇婿体恤老臣清苦！',
      groundTruth: {
        distortion: 'embezzle_request',
        summary: `周府原有窖银五十二万两，现存 ${zhouEstateBalance(s)} 万两。周奎还截下了皇后贴补的银两。`,
        involvedMinisterId: 'zhou_kui',
        severity: 'large',
        recommendedActionHint: '按现存窖银追缴，交户部充饷。其余勋贵须凭收据另计。',
      },
      audited: false,
      auditReport:
        '【王承恩密报】周府窖银原有五十二万两。' +
        (s.flags.zhou_kui_raid ? '前次奉旨起走三十万两，尚余二十二万两。' : '经查现银俱在。') +
        '皇后娘娘悄悄给他的五千两助捐银，他竟扣下两千两私吞了！',
      choices: [
        {
          id: 'zhou_confiscate',
          label: '派锦衣卫抄查嘉定伯府，周奎下诏狱，所获窖银交库充饷！',
          stampText: '与其留与闯贼拷饷，不如先借朕保社稷！着锦衣卫入府核验！',
          description: '按周府实存窖银交库，外戚勋贵恨之入骨。',
          tone: 'harsh',
          actions: [
            { type: 'DISCIPLINE_MINISTER', ministerId: 'zhou_kui', measure: 'confiscate', purpose: 'zhou_estate' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
            {
              type: 'RECORD_GRUDGE',
              kind: 'factional_purge',
              involvedIds: ['zhou_kui', 'zhu_chunchen', 'nobles'],
              summary: `国丈周奎哭穷，锦衣卫抄窖追银 ${zhouEstateBalance(s)} 万两，外戚勋贵自此人人自危。`,
              weight: 8,
            },
          ],
          responseText: `锦衣卫起出周府现存窖银 ${zhouEstateBalance(s)} 万两，全数解入太仓。周奎已下诏狱，尚无勋贵跟捐。`,
          chronicleText: `嘉定伯周奎伪称贫寒，帝命锦衣卫籍其私窖，得银 ${zhouEstateBalance(s)} 万两入太仓。`,
        },
        {
          id: 'zhou_accept_10k',
          label: '顾念皇后情面，强忍怒火收下这一万两（史实名场面）',
          stampText: '……朕知道了。退下吧。',
          description: '收足一万两，保住天家体面，满朝百官纷纷跟着装穷。',
          tone: 'compromise',
          actions: [
            { type: 'SETTLE_STORY_FUNDS', purpose: 'zhou_one' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
            { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
          ],
          responseText: '国丈一万两已交太仓。百官纷纷在大宅门口挂上“此房急售”的牌子哭穷，无人跟捐。',
          chronicleText: '帝劝勋戚捐助，国丈周奎哭穷仅献万金，百官效之，饷卒无所出。',
        },
      ],
      resolved: false,
    }),
  },

  // 13b. 崇祯十六年秋（Turn 65）：李自成西安建国大顺 · 吴三桂宁远去留抉择
  {
    id: 'evt_dashun_wu_sangui',
    minTurn: 65,
    maxTurn: 66,
    condition: s => available(s, 'wu_sangui') && s.armies.guanning.region === 'liaodong' &&
      !s.armies.guanning.inTransitTo && s.armies.guanning.strength > 0,
    build: (s) => {
      const guanning = s.armies.guanning
      const atGate = s.rebelCampaign.currentNode === 'beijing_gate'
      const front = atGate ? '流寇已逼京师，九门告急' : s.rebelStrength <= 25
        ? '中原流寇渐受遏制，边镇仍须提防关外' : '中原军情未定，两线都在催兵'
      const pay = guanning.arrearsMonths > 0 ? `积欠军饷${guanning.arrearsMonths}个月` : '旧饷已清'
      return {
        id: `hist_dashun_wu_${s.turn}`,
        turn: s.turn,
        title: atGate ? '【京师告急】是否急调关宁军入卫九门？' : '【山海急议】吴三桂请示关宁军去留与粮饷疏',
        senderId: 'wu_sangui',
        senderName: '吴三桂与兵部急奏',
        senderTitle: '关宁军将领',
        senderFaction: 'pragmatists',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: `臣吴三桂顿首。${front}。关宁军现驻辽东，${pay}。兵部议调关宁精锐入卫，守边诸将却恐宁远空虚、清兵乘隙。去留两难，伏乞圣裁。`,
        groundTruth: {
          distortion: 'honest',
          summary: '关宁军移防需要一季。拔营后即撤出辽东守备，抵京前也不能计入京畿守军。留守则本季可继续守辽。',
          involvedMinisterId: 'wu_sangui',
          region: 'liaodong',
          army: 'guanning',
          severity: 'large',
          recommendedActionHint: '若流寇逼近京畿且中原已危，务必早断早调关宁入关勤王并足发赏银；若中原已稳则固守山海宁远！',
        },
        audited: false,
        auditReport:
          '【东厂山海关密报】吴三桂精明善算，绝非盲愚死忠之辈！若朝廷既要他入关勤王拼命、又不肯给足现银安家费与封爵，他必一路磨蹭观望甚至在京师有变时另择明主！唯厚饷封爵加人质家眷安抚并举，方能令关宁铁骑昼夜兼程死战！',
        choices: [
          {
            id: 'wu_recall_to_jingji',
            label: '当机立断！封吴三桂平西伯、发银犒军，急调关宁铁骑入关勤王护京畿！',
            stampText: '神京乃根本重地！封平西伯、发银犒师，着吴三桂星夜移防京畿勤王！',
            description: '果断将关宁铁骑跨区调防京畿（耗时1季），可迎头痛击大顺军，但辽东将空虚！',
            tone: 'rational',
            actions: [
              { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
              { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'jingji' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'wu_sangui', measure: 'praise' },
              { type: 'SET_FLAG', flag: 'wu_sangui_recalled_early', value: true },
            ],
            responseText: '关宁军奉旨拔营，须到下季方能抵京。九门守卒仍须独守今季。',
            chronicleText: '帝封吴三桂平西伯，拨饷令关宁军入卫京畿。',
          },
          {
            id: 'wu_hold_liaodong',
            label: '祖宗寸土不可轻弃！发饷励吴三桂死守宁远山海，京师另谋抵御',
            stampText: '宁远乃京师北屏，寸土不可轻弃！着吴三桂死守关门防清兵！',
            description: '保住辽东防线不给多尔衮可乘之机，但京畿抵御流寇只能另靠秦军与京营！',
            tone: 'compromise',
            actions: [
              { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            ],
            responseText: '吴三桂松了口气，继续坐镇山海关外稳守辽东；只是京城里的百官抬头望着越来越近的西方烽火，脊背一阵发凉。',
            chronicleText: '廷议弃宁远勤王，帝惜寸土不许，敕吴三桂仍镇关外。',
          },
          {
            id: 'wu_delay_and_hesitate',
            label: '不另发军令，着兵部核明军情再议',
            stampText: '弃地关乎清议、失京关乎社稷，着内阁九卿速议具奏',
            description: '本折不另拨银调兵。朝议拖延，流寇声势与猜忌上升，威望受损。',
            tone: 'impulsive',
            actions: [
              { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 5 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'broken_promise',
                involvedIds: ['wu_sangui', 'fan_jingwen', 'pragmatists'],
                summary: '廷臣争论宁远去留，朝堂议而不决，未就此折另发军令。',
                weight: 9,
              },
            ],
            responseText: '朝臣争论旬日未决。兵部奉旨核查军情，已发军令照旧执行。',
            chronicleText: '帝命兵部复核军情，此折未另发调令。',
          },
          {
            id: 'wu_audit_bind_loyalty',
            label: '【密查解锁】厚赐内帑安家银并厚礼优抚其在京父兄，敕吴三桂疾驰保京！',
            stampText: '发朕内帑重赏三军，厚礼安抚吴襄父子！着平西伯铁骑轻装入卫！',
            description: '精准拿捏吴三桂软肋！关宁军拔营入卫，下季方能抵京。',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' },
              { type: 'FUND_ARMY', army: 'guanning', tier: 'large' },
              { type: 'REDEPLOY_ARMY', army: 'guanning', destination: 'jingji' },
              { type: 'DISCIPLINE_MINISTER', ministerId: 'wu_sangui', measure: 'praise' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
              { type: 'SET_FLAG', flag: 'wu_sangui_recalled_early', value: true },
            ],
            responseText: '吴三桂闻听圣上亲自厚礼优抚在京老父并拨来白花花的内帑现银，当场叩首立誓誓死护驾，关宁军已在入关途中，预计下季抵京。',
            chronicleText: '帝发内帑厚犒吴三桂并优抚其家，三桂感奋，轻骑星夜入卫神京。',
          },
        ],
        resolved: false,
      }
    },
  },

  // 14. 崇祯十七年春前夕（Turn 66）：甲申密议 · 南迁金陵还是死守社稷？
  {
    id: 'evt_jiashen_south_move',
    minTurn: 66,
    maxTurn: 67,
    build: (s) => {
      const defer: Memorial['choices'][number] = {
        id: 'jiashen_defer_move', label: '暂缓迁守之议，命两京分别清点人马舟船',
        stampText: '先具实册，未奉明诏不得擅调一兵一船',
        description: '不拨银调兵，南迁筹备与守备均无进展。朝议悬而未决，威望受损。',
        tone: 'compromise',
        actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 }],
        responseText: '两京奉旨清点船马，迁守之争仍未平息。廷臣散去，宫门外仍有人候旨。',
        chronicleText: '帝命两京核实船马，迁守之议未决。',
      }
      const capitalSecure =
        s.regions.jingji.control >= 62 && s.rebelStrength <= 38 && s.qingPressure <= 50
      return {
        id: `hist_jiashen_south_${s.turn}`,
        turn: s.turn,
        title: capitalSecure
          ? '【两京密议】左中允李明睿奏请充实南京陪都备不虞、群臣力争稳守神京疏'
          : '【两京急议】左中允李明睿密奏南迁金陵疏',
        senderId: s.offices.grand_secretary ?? 'fan_jingwen',
        senderName: '李明睿与内阁密奏',
        senderTitle: '乾清宫密议',
        senderFaction: 'donglin',
        category: 'historical',
        urgency: capitalSecure ? 'urgent' : 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content: capitalSecure
          ? '陛下密览！虽赖陛下十六载焦劳、京畿与双线尚稳，然小冰河余威犹存、关外多尔衮与蛰伏流寇仍伺机而动！臣李明睿深谋远虑密奏：宜趁神京安堵之际，遣重臣暗中整备南京留都水师与漕运陪都以备万一之虞！然兵科给事中光时亨当廷怒斥“今日天威犹固，何出南幸不祥之言动摇军心”，群臣各执一词，静待圣裁！'
          : '陛下密览！天下危局已至最后关头。臣李明睿泣血密奏：若北疆与中原危机难解，不如效唐玄宗幸蜀、宋高宗渡江故事，速奉圣驾与太子南迁南京留都，凭长江天险与江南财赋图谋中兴！然兵科给事中光时亨当廷大骂“奉太子往江南，诸臣意欲何为？莫非欲效灵武故事乎！”群臣顿时噤若寒蝉，无人敢替陛下担此骂名！',
        groundTruth: {
          distortion: 'honest',
          summary: capitalSecure
            ? '如今神京稳固、双线受控，直抒“天子守国门”之志即可大幅提振威望迎战甲申大考；当然若想为南洋/留都留一手后路亦可相机筹备。'
            : '甲申终极抉择！若局势已危且南京筹备充足，扛住骂名南迁可保大明半壁江山；若此时京师犹固、双线已稳，则无需南迁，直奔崇祯中兴！',
          region: 'nanjing',
          severity: 'large',
          recommendedActionHint: '视当前京畿与双线局势而定：稳则死守迎中兴，危且留都已备则毅然南迁！',
        },
        audited: false,
        auditReport:
          '【王承恩密报】叫骂南迁最凶之光时亨，私下早已遣家眷携细软南逃，口称忠义实则怕替圣上担责罢了！此刻全看圣上自决。',
        audienceSeed: {
          topic: '甲申终极廷议：南迁南京留都，还是君王死社稷？',
          context: '两京去留之议未决。群臣互相推诿绝不肯主动担下“主张南迁”的黑锅，等待皇帝亲口定夺。',
          participantIds: ['fan_jingwen', 'ni_yuanlu', 'zhou_yanru', 'wang_chengen'],
          fallbackExchanges: [
            {
              speakerId: 'fan_jingwen',
              speakerName: '范景文',
              mood: '老泪纵横，磕头有声',
              content: '陛下！若京师万一有失，至少当先遣太子南下金陵以存太祖宗庙血脉，骂名臣愿一肩担之！',
            },
            {
              speakerId: 'zhou_yanru',
              speakerName: '周延儒',
              mood: '眼神闪躲，支吾其词',
              content: '这个……南迁事关重大，清议汹汹，还是……还是请陛下圣裁，臣等不敢妄议祖陵大事啊。',
            },
            {
              speakerId: 'wang_chengen',
              speakerName: '王承恩',
              mood: '神色凄然却无比坚定',
              content: '皇爷，无论北守还是南幸，老奴这把老骨头，都跟定皇爷了。',
            },
          ],
          fallbackDecrees: [
            {
              label: '朕自己背这骂名！即刻筹备南迁南京留都',
              description: '大幅提升南迁筹备度，若京师失守，仍须满足漕运及江南、南京控制等南迁条件',
              actions: [
                { type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true },
                { type: 'ADJUST_GLOBAL', stat: 'southernPrep', sign: 1, tier: 'large' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
              ],
              outcomeText: '你拍案长叹：“既诸臣惜名，朕自担之！”漕船与禁卫连夜暗集通州，为大明留下一线火种。',
            },
            {
              label: '天子守国门！绝不南迁，京畿、辽东两处各守本防',
              description: '威望与守军士气大振，赌上国运迎战甲申大考！',
              actions: [
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
                { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', theater: 'jingji', tier: 'large' },
                { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
              ],
              outcomeText: '你正冠端坐乾清宫：“朕乃大明天子，岂有弃祖宗陵寝南逃之理！”京师军民闻之士气一振！',
            },
            {
              label: defer.label, description: defer.description,
              actions: defer.actions, outcomeText: defer.responseText,
            },
          ],
        },
        choices: [
          {
            id: 'jiashen_hold_capital',
            label: '天子守国门！绝不南迁，决战甲申以定中兴！',
            stampText: '祖宗社稷在此，朕与京师共存亡！',
            description: '威望暴涨、鼓舞防线，若实力够硬将直通【崇祯中兴】或【君王死社稷】。',
            tone: 'rational',
            actions: [
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', theater: 'jingji', tier: 'large' },
              { type: 'MILITARY_OPERATION', target: 'qing', stance: 'defend', tier: 'medium' },
            ],
            responseText: '誓守国门之诏晓谕天下，九门守军齐呼万岁。大明是重演煤山悲歌，还是逆天中兴，尽在此一役！',
            chronicleText: '帝斥南迁议，宣示与社稷共存亡。',
          },
          {
            id: 'jiashen_move_south',
            label: '朕独担骂名！火速整备漕船护驾南迁留都！',
            stampText: '诸臣皆惜清名，骂名朕自担之！速备南幸！',
            description: '大幅提升南迁筹备度，能否立足江南仍取决于留都控制、漕运与战局。',
            tone: 'compromise',
            actions: [
              { type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'southernPrep', sign: 1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -6 },
            ],
            responseText: '你挥笔签发密诏，不再等那帮嘴炮言官表态！南京留都水师与粮草迅速接应北上。',
            chronicleText: '甲申危迫，帝独决南迁大计，敕留都备驾以存正朔。',
          },
          defer,
        ],
        resolved: false,
      }
    },
  },

  // 15. 崇祯十七年春（Turn 67）：煤山前夜 · 百官装病不上朝 / 甲申大考 · 中兴在望
  {
    id: 'evt_jiashen_eve_absent_court',
    minTurn: 67,
    maxTurn: 69,
    build: (s) => {
      const date = formatImperialDate(s.turn)
      const wangPresent = available(s, 'wang_chengen')
      const attendant = wangPresent ? '王承恩' : '随侍内臣'
      const revivalInSight =
        s.regions.jingji.control >= 60 &&
        s.rebelStrength <= 45 &&
        s.qingPressure <= 55
      if (revivalInSight) {
        return {
          id: `hist_jiashen_revival_${s.turn}`,
          turn: s.turn,
          title: `【甲申大考·中兴在望】${date}大朝会，群臣请议中兴新政疏`,
          senderId: s.offices.grand_secretary ?? 'fan_jingwen',
          senderName: '内阁与六部九卿联署恭贺',
          senderTitle: '甲申大朝',
          senderFaction: 'pragmatists',
          category: 'historical',
          urgency: 'urgent',
          isHistorical: true,
          isAiGenerated: false,
          content:
            '臣等百拜顿首！今岁甲申，往年此时天象凶险、传言纷纷，然赖陛下十七载焦劳运筹、开源节流、平抑党争、稳固双线，如今神京安如磐石、运河漕船如织，连肆虐十余载的小冰河严寒亦露缓和之象！满朝文武济济一堂，绝无半人托病缺席，咸请陛下定夺甲申大考后的帝国新策：是趁势宽恤民力减免三饷以图长治，还是厉兵秣马一举扫清残敌？',
          groundTruth: {
            distortion: 'honest',
            summary:
              '你亲手改写了崇祯十七年的历史宿命！此刻紫禁城听见的不是亡国丧钟，而是中兴战鼓！根据太仓、民心与双线态势补齐最后一块短板，即可稳稳迈向【崇祯中兴】或【火器维新】等辉煌终局！',
            region: 'jingji',
            severity: 'large',
            recommendedActionHint: '依当前局势补足短板：民心与国库不足则宽民兴财，双线犹存余患则乘胜扫荡！',
          },
          audited: false,
          auditReport:
            `【${attendant}含泪贺呈】皇爷，老奴方才走过午门，百官无一人装病告假，京城茶坊都在传颂陛下熬过甲申大劫、乃大明中兴圣主！唯关外与残贼犹须最后扫尾，切莫功亏一篑！`,
          choices: [
            {
              id: 'jiashen_revival_mercy',
              label: '诏告天下大赦蠲赋！减免三饷、开仓惠民以启中兴盛世！',
              stampText: '十七年风雨同舟，今日当与天下苍生同歇！着减免加派、广施仁政！',
              description: '大幅提升民心、降低三饷并削减流寇根基，直指【崇祯中兴】！',
              tone: 'rational',
              actions: [
                { type: 'ADJUST_SANXIANG', delta: -1 },
                { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'large' },
                { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
                { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              ],
              responseText: '蠲免三饷的黄榜贴满九州城头，百姓伏地痛哭称颂“大明活过来了”！紫禁城上空的阴霾终于散开第一缕春阳！',
              chronicleText: '神京安堵，帝大减三饷与民休息，天下始闻中兴之颂。',
            },
            {
              id: 'jiashen_revival_sweep',
              label: '宜将剩勇追穷寇！犒赏三军南北夹击，彻底扫清关外与中原余患！',
              stampText: '卧薪尝胆十七载，正宜今日荡平残敌！着重赏三军南北奏凯！',
              description: '借中兴士气同时压制清军与流寇威胁，彻底锁死帝国胜局！',
              tone: 'harsh',
              actions: [
                { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
                { type: 'MILITARY_OPERATION', target: 'qing', stance: 'attack', tier: 'medium' },
                { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 },
              ],
              responseText: '三军将士士气如虹，捷报从辽西与陕豫接连雪片般飞入乾清宫，大明山河重光在即！',
              chronicleText: '甲申年间，帝乘胜敕诸军南北荡寇，残敌望风瓦解。',
            },
            {
              id: 'jiashen_revival_audit_tech',
              label: '【密查解锁】趁春阳初暖一举贯通海贸与西学火器局，铸大明百年新基！',
              stampText: '旧弊已去，新政当立！着兴西学、通海贸、固漕运，开大明百年新运！',
              description: '全线收官强化西学科技、漕运与威望，直冲【西学东渐·火器维新】或盛世中兴！',
              tone: 'audit_reveal',
              requiresAudited: true,
              actions: [
                { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'large' },
                { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
                { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
                { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
              ],
              responseText: `${attendant}含泪笑着替你研墨，你挥毫写下大明新政蓝图——历史在这一刻彻底改道！`,
              chronicleText: '甲申年间，帝大兴西学海贸、修明漕政，大明国祚由是再兴。',
            },
          ],
          resolved: false,
        }
      }

      return {
        id: `hist_jiashen_absent_${s.turn}`,
        turn: s.turn,
        title: `【煤山前夜】${date}大朝鸣钟，满朝百官竟托病缺席十之七八！`,
        senderId: wangPresent ? 'wang_chengen' : 'palace_attendant',
        senderName: attendant + '泣呈',
        senderTitle: '御前内侍',
        senderFaction: 'eunuch',
        category: 'historical',
        urgency: 'crisis',
        isHistorical: true,
        isAiGenerated: false,
        content:
          '皇爷……老奴敲响了三遍朝钟，可这奉天殿丹墀之下，竟空荡荡只站着寥寥十余位忠臣！通政司刚收上来一百二十份告病假条：有的说“昨夜偶感风寒”，有的说“老母突发急疾”，甚至连成国公府都大门紧闭挂出了“主人远游”的木牌！京城内外烽火已近，满朝文武却早早在家写好了两份表章——一份给大明，一份给城外的新主！皇爷，大明江山走到了最后关头，您说怎么决断？',
        groundTruth: {
          distortion: 'honest',
          summary:
            '御前大朝的危局让人想起那句“朕非亡国之君，诸臣皆亡国之臣”！此刻百官心怀观望、各自留后路；唯有发内帑死守九门做最后一搏，或趁最后缝隙启程南迁/泛海东宁，抑或以雷霆酷烈手段逼百官献银出兵，方能在绝境中争得一线天机！',
          region: 'jingji',
          army: 'jingying',
          severity: 'large',
          recommendedActionHint: '绝境最后抉择：死战保国门、逼抄装病百官救城防，还是立刻启用南迁/海船后路！',
        },
        audited: false,
        auditReport:
          `【${attendant}红着眼圈的最后密报】皇爷！装病不上朝的那批人里，已有二十余名高官悄悄把《劝进表》藏在袖口准备出城迎闯王，府里地窖还藏着不下百万两现银！若皇爷狠得下心，老奴拼了这条命也带禁军去把他们的银子和脑壳全抄出来充作守城死士赏银！`,
        choices: [
          {
            id: 'jiashen_eve_last_stand',
            label: '从内帑拨银补京营军饷，朕亲披御甲登城督战！',
            stampText: '百官既负朕，朕岂可负太祖与百姓！发内帑犒守卒，朕亲登城！',
            description: '拨内帑入太仓，补京营军饷，死守京畿搏取一线生机或悲壮【君王死社稷】！',
            tone: 'rational',
            actions: [
              { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'large' },
              { type: 'FUND_ARMY', army: 'jingying', tier: 'medium' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', theater: 'jingji', tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
            ],
            responseText: '你亲披御甲登上正阳门箭楼，守军见皇帝亲至，齐声高呼死战到底！',
            chronicleText: '甲申危急，百官多托病不朝，帝自发内帑亲登城楼督战，士卒感泣。',
          },
          {
            id: 'jiashen_eve_purge_fakers',
            label: '【洪武附体】装病？全给朕从被窝里拖出来抄家充饷，私藏劝进表者立斩！',
            stampText: '国难装病、暗备降表！着锦衣卫挨家搜抄装病高官，银充军饷、逆者立斩！',
            description: '以酷烈雷霆手段榨出百官私银强撑城防，寒心与猜忌爆表但太仓与威望猛增！',
            tone: 'harsh',
            actions: [
              { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
              { type: 'FUND_ARMY', army: 'jingying', tier: 'medium' },
              { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 10 },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
              {
                type: 'RECORD_GRUDGE',
                kind: 'factional_purge',
                involvedIds: ['zhu_chunchen', 'zhou_kui', 'donglin', 'nobles'],
                summary: '甲申前夜百官装病不朝，帝遣禁军破门抄银斩降臣，满城官僚惊呼太祖剥皮祖制重现。',
                weight: 10,
              },
            ],
            responseText: '锦衣卫一脚踹开装病高官的大门，从枕头底下搜出雪花银与未写完的劝进表！百官鬼哭狼嚎，九门守军却终于领到了滚烫的买命钱！',
            chronicleText: '百官托病观望，帝大怒遣禁军挨府搜抄赃银以犒守卒，中外震骇如见洪武。',
          },
          {
            id: 'jiashen_eve_evacuate',
            label: '“诸臣误我至此，何必为这群鼠辈陪葬！”命有司筹备南迁、查验舟船！',
            stampText: '留得青山在！着内廷为太子南下预备仪仗舟车！',
            description: '果断保全帝室血脉与大明衣冠，极大推进南迁筹备，为南明或东宁出海铺路！',
            tone: 'compromise',
            actions: [
              { type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true },
              { type: 'ADJUST_GLOBAL', stat: 'southernPrep', sign: 1, tier: 'large' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -5 },
            ],
            responseText: '你望了一眼空荡荡的奉天殿，冷笑拂袖转身：“既然诸臣都备好了降表，朕便去金陵重开日月！”',
            chronicleText: '甲申百官散离，帝叹诸臣误我，遂决计奉太子南幸以存大明正朔。',
          },
          {
            id: 'jiashen_eve_audit_arrest_traitors',
            label: `【密查解锁】按${attendant}名册精准抄斩二十名私备劝进表高官，银饷直发三军死守！`,
            stampText: '袖藏劝进表者立斩悬头九门！抄其百万家财尽赏忠义死士！',
            description: '精准清君侧不伤无辜！狂收军费、重振九门士气并暴涨天威！',
            tone: 'audit_reveal',
            requiresAudited: true,
            actions: [
              { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
              { type: 'FUND_ARMY', army: 'jingying', tier: 'large' },
              { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', theater: 'jingji', tier: 'large' },
              { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
            ],
            responseText: '二十颗私藏劝进表的卖国高官头颅挂上正阳门城楼，抄出的百万现银当街发给守城将士与京城百姓！京师军民沸腾，竟硬生生将历史悲歌改写！',
            chronicleText: `帝凭${attendant}密册尽诛私备降表高官，散其巨财犒守军，京师绝处逢生！`,
          },
        ],
        resolved: false,
      }
    },
  },
]
