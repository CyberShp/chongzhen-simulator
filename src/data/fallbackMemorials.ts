import { canServe, staleMemorialReason } from '../engine/personnel'
import { contradictsEarlierOrders } from '../engine/petitionContinuity'
import { OFFICE_LABELS } from '../engine/dateUtils'
import {
  buildChainMemorialOffline,
  getDueEventChains,
  pickEligibleChainTemplate,
  servingMinister,
  spawnEventChain,
} from '../engine/eventChains'
import { buildGroundTruthSeed, describeArmy, type TruthGenerationSeed } from '../engine/truthFactory'
import type { GameState, Memorial, MemorialChoice, MemorialEventChain } from '../engine/types'
import { HISTORICAL_EVENTS } from './historicalEvents'
import { PALACE_MEMORIALS } from './palaceEvents'
import { SIDE_MEMORIALS, type SideMemorialDef } from './sideMemorials'

const ALL_SIDE_MEMORIALS: SideMemorialDef[] = [...SIDE_MEMORIALS, ...PALACE_MEMORIALS]

/**
 * Builds a complete, richly authored fallback memorial from a deterministic TruthGenerationSeed.
 * Works both when AI is disabled AND as instant graceful fallback if an LLM call fails.
 */
export function buildFallbackMemorialFromSeed(
  state: GameState,
  seed: TruthGenerationSeed,
  salt: number,
): Memorial {
  const { sender, category, urgency, groundTruth } = seed
  const region = groundTruth.region ? state.regions[groundTruth.region] : state.regions.central
  const army = groundTruth.army ? state.armies[groundTruth.army] : state.armies.guanning
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '汇呈'
  const involved = groundTruth.involvedMinisterId
    ? state.ministers[groundTruth.involvedMinisterId]
    : undefined

  let title = ''
  let content = ''
  let auditReport = ''
  const choices: MemorialChoice[] = []

  const reform = seed.reformId ? state.reforms[seed.reformId] : undefined
  const armyReport = describeArmy(state, army.id)
  if (seed.canalCrisis && groundTruth.distortion !== 'embezzle_request') {
    const hidden = groundTruth.distortion === 'underreport_disaster'
    title = hidden ? '河道报漕船通行无碍疏' : '大运河漕运受阻请护粮道疏'
    content = hidden ? '沿河各埠回报，粮船往来如常。请免调兵护漕，以节转运之费。'
      : `漕运仅余 ${state.grainCanalHealth}/100，南粮北上恐有迟误。请加固江南沿河城防，护送粮船。`
    auditReport = `【河道复核】${groundTruth.summary}`
    choices.push({
      id: 'canal_fortify', label: '加固江南城防，护卫粮道', stampText: '着修江南河防，护漕为先',
      description: '动用太仓银加固江南城防，改善漕运。', tone: 'rational',
      actions: [{ type: 'FORTIFY_REGION', region: 'jiangnan', tier: 'small' }],
      responseText: '江南沿河各城奉旨筹办防务。', chronicleText: '帝命修江南城防以护漕。',
    }, {
      id: 'canal_defer', label: '暂缓动工，责成有司复核', stampText: '先核沿河船册',
      description: '暂不拨银，勤政提高，漕运维持原状。', tone: 'compromise',
      actions: [{ type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 1 }],
      responseText: '各埠船册送呈御览。', chronicleText: '帝命复核漕册，缓修河防。',
    })
    if (hidden) choices.push({
      id: 'canal_audit', label: '【密查解锁】揭破瞒报，整顿护漕差役', stampText: '据实查验，严整漕务',
      description: '改善漕运，但增加朝野寒心。', tone: 'audit_reveal', requiresAudited: true,
      actions: [{ type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
        { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' }],
      responseText: '沿河各埠整顿差役，积船渐次放行。', chronicleText: '帝揭漕运瞒报，整饬漕务。',
    })
  } else if (reform && groundTruth.distortion === 'honest') {
    title = `议「${reform.name}」受阻疏`
    content = `${groundTruth.summary}请陛下裁定，仍依原议推行，抑或略作让步，以解众议？`
    auditReport = `【核对部册】${groundTruth.summary}`
    for (const stance of ['push', 'compromise', 'suspend'] as const) {
      const [label, description] = {
        push: ['拨银力推新法', '以太仓银加快推进，阻力可能上升。'],
        compromise: ['拨银缓进，稍作让步', '动用太仓银缓慢推进，降低阻力。'],
        suspend: ['暂缓新法', '暂不拨银，进度回退，阻力和威望下降，新法可能废止。'],
      }[stance]
      choices.push({
        id: `reform_${stance}`, label, stampText: label, description,
        tone: stance === 'push' ? 'rational' : 'compromise',
        actions: [{ type: 'ADVANCE_REFORM', reform: reform.id, stance, tier: 'small' }],
        responseText: `有司奉旨办理「${reform.name}」事宜。`, chronicleText: `帝议「${reform.name}」，命${label}。`,
      })
    }
  } else if (category === 'factional' && groundTruth.distortion === 'honest') {
    title = '请息门户之争疏'
    content = `${groundTruth.summary}请谕诸臣以国事为重，勿因私怨相攻。`
    auditReport = `【东厂复核】${groundTruth.summary}`
    choices.push({
      id: 'rivals_calm', label: '温言开解', stampText: '诸卿当和衷共济',
      description: '减轻朝野寒心。', tone: 'compromise',
      actions: [{ type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' }],
      responseText: '诸臣听罢温谕，俯首称是。', chronicleText: '帝温谕群臣，戒门户相攻。',
    }, {
      id: 'rivals_warn', label: '严旨申饬', stampText: '再有相攻者严问',
      description: '提升威望，增加朝野寒心。', tone: 'harsh',
      actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 2 },
        { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' }],
      responseText: '群臣伏地听训。', chronicleText: '帝严斥门户相攻。',
    })
  } else if (groundTruth.distortion === 'underreport_disaster') {
    title = `奏报${region.shortName}岁收尚可、乞减免查账疏`
    content = `臣谨奏：近闻外廷流言称${region.name}旱蝗交加、饿殍满道，纯系好事言官危言耸听！臣巡视州县，田禾虽微受薄霜，然百姓尚能安居乐业，前拨赈银已尽数妥善散放，恳请陛下勿再劳师动众遣钦差复核，以省驿递烦费。（细看折角：文尾却顺带请求户部“酌留本省明年漕粮折色十万两以备修城”。）`
    auditReport = `【东厂暗访朱红密折】满纸谎言！${region.name}真实灾情已飙升至 ${region.disaster}/100，城外难民易子而食！地方官不但谎报岁丰，还将前番赈粮四成倒卖入私仓，所请“修城银”亦系借口填账！`

    choices.push(
      {
        id: 'ud_believe',
        label: '姑且信其所言，准免复核并省下赈银',
        stampText: '既无大碍，着地方好生安抚，不必多费',
        description: '眼下不花太仓一文钱，但若实系瞒报，灾情与流寇将在暗中失控！',
        tone: 'compromise',
        actions: [
          { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
          { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
        ],
        responseText: '地方大员松了口气，转头继续歌舞升平；然而灾区流民正成群结队投奔流寇。',
        chronicleText: `帝轻信${region.shortName}粉饰太平之奏，未发赈粮，灾患暗炽。`,
      },
      {
        id: 'ud_direct_relief',
        label: '不信粉饰！直接发太仓银派清官放粮赈灾',
        stampText: '灾民岂容轻忽？着直发赈银，派清官督办！',
        description: '耗费一笔太仓银两，但实打实缓解灾情、稳住地方民心。',
        tone: 'rational',
        actions: [
          { type: 'RELIEF_DISASTER', region: region.id, tier: 'medium' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
        ],
        responseText: '朝廷钦差绕过地方胥吏直接开棚施粥，无数灾民痛哭叩谢皇恩！',
        chronicleText: `帝察${region.shortName}奏报有隐，径遣官放粮赈济，民心稍安。`,
      },
      {
        id: 'ud_audit_strike',
        label: '【密查解锁】追赃入内帑，另发太仓银赈灾',
        stampText: '赃银入内帑，户部另筹赈银！',
        description: '内帑收赃银55万两，太仓另需67万两赈灾。提高威望，也会增加寒心。',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'medium' },
          { type: 'RELIEF_DISASTER', region: region.id, tier: 'large' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
        ],
        responseText: '锦衣卫破开巡抚私仓，满窖雪白赈粮与赃银铁证如山！灾民齐呼圣明，贪官魂飞魄散！',
        chronicleText: `帝凭厂卫密报揭破${region.shortName}瞒灾大案，追赃入内帑、发太仓银赈饥，天下称快。`,
      },
    )
  } else if (groundTruth.distortion === 'inflate_victory') {
    title = `${army.shortName}塘报：血战大捷斩首两千三百余、恳请破格封赏疏`
    content = `臣等叩贺天威！本季${army.name}将士用命，于阵前大破敌寇，共斩首级两千三百余颗，夺获器械无算！${armyReport}恳请陛下火速拨银犒赏三军并晋升参战诸将官爵。（折内细节：所呈战报虽称大捷，却连阵亡敌将名号都含糊其辞，只催着拨赏银。）`
    auditReport = `【东厂前线密报】纯系杀良冒功！所谓“两千三百余首级”大半竟是割取无辜庄稼汉与妇孺头颅充数，前线非但未胜反损兵折将，只为骗取赏银逃避失职之罪！`

    choices.push(
      {
        id: 'iv_reward',
        label: '大喜过望！照单拨银赏功并宣捷京师',
        stampText: '大捷可贺！着户部速发赏银',
        description: '立刻安抚军心，但白白花掉太仓银子，若系杀良冒功将彻底败坏民心与军纪！',
        tone: 'compromise',
        actions: [
          { type: 'FUND_ARMY', army: army.id, tier: 'medium' },
          { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
        ],
        responseText: '前线将佐举杯欢庆骗饷得手；百姓却咬牙切齿流传“贼来如梳、兵来如篦”的哀叹。',
        chronicleText: `${army.shortName}虚报大捷骗赏，帝未察而重赐之，军纪益弛。`,
      },
      {
        id: 'iv_cautious',
        label: '暂只拨常例军饷，功赏待兵科核验首级后再议',
        stampText: '军饷姑拨少许，首级着兵科复核再行叙功',
        description: '稳妥止损，既防哗变又不轻信虚报。',
        tone: 'rational',
        blockedByHighSuspicion: true,
        actions: [
          { type: 'FUND_ARMY', army: army.id, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
        ],
        responseText: '军中虚报之徒暗叫不妙，只好老实拿了常例军饷不敢再闹。',
        chronicleText: `帝疑${army.shortName}捷报浮夸，令核验首级而后行赏。`,
      },
      {
        id: 'iv_impulsive_kill',
        label: '【多疑震怒】严旨申饬，追问战报',
        stampText: '安敢虚功欺君！着严查战报！',
        description: '提高威望，也会加深猜忌与朝野寒心。',
        tone: 'impulsive',
        requiresHighSuspicion: true,
        actions: [
          ...(state.offices[army.commanderOffice]
            ? [{ type: 'DISCIPLINE_MINISTER', office: army.commanderOffice, measure: 'reprimand' } as const] : []),
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'medium' },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
        ],
        responseText: '圣旨如霜雪降临军营，边军上下噤若寒蝉，无人再敢主动出战。',
        chronicleText: `帝怒边军虚功，严旨申饬，三军股栗。`,
      },
      {
        id: 'iv_audit_purge',
        label: '【密查解锁】揭破冒功，太仓另拨军饷',
        stampText: '虚功不赏，另发常饷！',
        description: '太仓拨银22万两犒军，揭露冒功以提振民心与威望。',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
          { type: 'FUND_ARMY', army: army.id, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
        ],
        responseText: '军前张榜公布查验结果，士卒另领常饷。',
        chronicleText: `帝密查揭破${army.shortName}杀良冒功案，另发军饷，军心大振。`,
      },
    )
  } else if (groundTruth.distortion === 'embezzle_request') {
    const purpose = reform ? `「${reform.name}」推行` : seed.canalCrisis ? '大运河护漕'
      : category === 'military' ? `${army.name}军需转运` : '户部转运'
    title = `请拨${purpose}经费疏`
    content = `${category === 'military' ? armyReport : ''}臣${sender.name}谨奏：${purpose}所需人夫车马，合计请拨银55万两。事急，乞先拨款，容后补呈细账。`
    auditReport = `【东厂核价】${groundTruth.summary}照市价核算，只需33万两。`

    choices.push(
      {
        id: 'em_approve',
        label: '急事从权，准户部全额照拨专款',
        stampText: '既关大计，着户部如数速拨',
        description: '太仓支出55万两，提高上奏者所属派系的满意度，款项未核实用途。',
        tone: 'compromise',
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
          { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'satisfaction', sign: 1, tier: 'small' },
        ],
        responseText: `${sender.name}眉开眼笑接旨退下，当夜府中便摆起庆功花酒。`,
        chronicleText: `${sender.name}请巨额专款，帝匆匆准行，部分入私囊。`,
      },
      {
        id: 'em_cut_half',
        label: '朕看账目颇有水分，仅核准12万两并令逐笔造册！',
        stampText: '姑准12万两，工竣逐笔报销！',
        description: '省下大半银两、展示勤政精明，略令该派系扫兴。',
        tone: 'rational',
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'satisfaction', sign: -1, tier: 'tiny' },
        ],
        responseText: `${sender.name}暗暗叫苦，油水被圣上挤干，只得老老实实拿这笔银子去办事。`,
        chronicleText: `帝细核${sender.name}请款虚浮，大加核减，稍杜中饱。`,
      },
      {
        id: 'em_audit_confiscate',
        label: '【密查解锁】据账拿问，查抄家产',
        stampText: '国难当头犹敢大肆贪墨！着拿问抄没家产！',
        description: '将上奏者下狱，首次查抄所得归内帑。复抄无银可得，且会增加寒心。',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'DISCIPLINE_MINISTER', ministerId: sender.id, measure: 'confiscate' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
        ],
        responseText: `你甩出东厂核价密账，${sender.name}当场瘫软在地！锦衣卫奉命入府查抄，群臣面面相觑。`,
        chronicleText: `帝借厂卫破${sender.name}浮冒贪墨案，命查抄其家产，中外震悚。`,
      },
    )
  } else if (groundTruth.distortion === 'partisan_slander' && involved) {
    title = `${reform ? `「${reform.name}」受阻，` : ''}${sender.name}痛劾${involved.name}结党误国、尸位素餐疏`
    content = `臣${sender.name}冒死直谏！${reform ? `「${reform.name}」推行受阻，皆因${involved.name}从中作梗。` : ''}朝廷之所以日蹙国百里，全在${involved.name}辈阴怀异志、把持要津、暗中结党徇私！臣风闻其近来多与政敌密会，且所办差使毫无建树。伏乞陛下干纲独断，立罢${involved.name}官职下诏狱勘问，以肃朝纲！`
    auditReport = `【东厂密查实情】纯属党争泼脏水！所劾“密会徇私”并无实据。${groundTruth.summary}`

    choices.push(
      {
        id: 'ps_dismiss_rival',
        label: '宁可错杀不可放过！将被告者罢官下狱！',
        stampText: '着锦衣卫立拿问下狱，以儆效尤！',
        description: '顺了弹劾者的意，但若系冤案，将导致朝野寒心暴涨、失去实干重臣！',
        tone: 'impulsive',
        actions: [
          { type: 'DISCIPLINE_MINISTER', ministerId: involved.id, measure: 'imprison' },
          { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'influence', sign: 1, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
        ],
        responseText: `${involved.name}仰天长叹解印入狱；${sender.name}及其党羽弹冠相庆，朝堂党争愈演愈烈。`,
        chronicleText: `帝听${sender.name}谗言，遽下${involved.name}于诏狱，实干之士皆寒心。`,
      },
      {
        id: 'ps_hold_back',
        label: '留中不发，各打五十大板，敕令同舟共济勿行党争',
        stampText: '国难方殷岂容门户相攻？此折留中，各安本分！',
        description: '稳住朝局不伤实干官员，降低寒心度，略显折中。',
        tone: 'rational',
        blockedByHighSuspicion: true,
        actions: [
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
        ],
        responseText: '你把弹劾折压在御案下冷处理，双方虽各有怨怼，总算没在危局时再掀一场血雨腥风。',
        chronicleText: `帝恶门户倾轧，留中${sender.name}劾疏，令诸臣和衷济难。`,
      },
      {
        id: 'ps_audit_rebuke',
        label: '【密查解锁】当朝斥责诬告党争，切责弹劾者而嘉奖忠臣！',
        stampText: '查无实据、纯系党同伐异！切责弹劾者，嘉奖实干之臣！',
        description: '狠狠煞住党争歪风，提升威望与实干派忠心！',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'DISCIPLINE_MINISTER', ministerId: sender.id, measure: 'reprimand' },
          { type: 'DISCIPLINE_MINISTER', ministerId: involved.id, measure: 'praise' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: -1, tier: 'medium' },
        ],
        responseText: `东厂实证一亮，${sender.name}哑口无言灰溜溜退班；${involved.name}深受感动，矢志竭忠报国！`,
        chronicleText: `帝察知门户诬陷，切责${sender.name}而慰勉${involved.name}，朝风一肃。`,
      },
    )
  } else {
    // HONEST memorial based on category
    if (category === 'military') {
      title = army.arrearsMonths ? `${army.shortName}欠饷 ${army.arrearsMonths} 月请饷疏` : `${army.shortName}军情及犒军事宜疏`
      content = `${armyReport}伏请陛下酌拨银两，以振士气。`
      auditReport = `【军册核实】${armyReport}所报无误。`
      choices.push(
        {
          id: 'hon_fund_taicang',
          label: '由太仓急拨军饷稳住军心',
          stampText: '着户部即刻拨发军饷，勿误军机！',
          description: '消耗太仓银两，提振士气与忠诚，有积欠时抵扣欠饷。',
          tone: 'rational',
          actions: [{ type: 'FUND_ARMY', army: army.id, tier: 'medium' }],
          responseText: '满载银鞘的饷车送达军前，士卒欢呼震天，军心顿时稳如泰山！',
          chronicleText: `帝急发太仓银发${army.shortName}军饷，边兵欢呼效命。`,
        },
        {
          id: 'hon_fund_neitang',
          label: '朕发内帑私银贴补军前！',
          stampText: '着发朕内帑银犒劳三军！',
          description: '动用皇帝私库贴补太仓并补军饷，极大幅度提升威望与忠诚！',
          tone: 'rational',
          actions: [
            { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' },
            { type: 'FUND_ARMY', army: army.id, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '闻听圣上竟掏自己私房钱发军饷，满营老卒热泪盈眶，齐呼誓死报效天子！',
          chronicleText: `帝自发内帑济${army.shortName}之急，三军感泣。`,
        },
        {
          id: 'hon_delay',
          label: '暂不拨饷，仅降旨安抚',
          stampText: '着众将士勉力效命',
          description: '暂省银两，威望与民心下降。',
          tone: 'compromise',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'tiny' },
          ],
          responseText: '营中只收到一道慰谕，并无银两送来。',
          chronicleText: `${army.shortName}请饷未准，帝空言慰谕之，士卒益怨。`,
        },
      )
    } else if (category === 'disaster') {
      title = `${region.shortName}灾荒急奏：旱蝗并发、饥民流离请赈疏`
      content = `臣${sender.name}泣奏：今岁天时酷烈，${region.name}灾情已深（烈度达 ${region.disaster}），赤地千里、流民塞道。若不速开官仓放粮赈济，不出两季，饥民势必啸聚山林从贼！恳请陛下发银购粮急赈一方。`
      auditReport = `【东厂核查】所报属实无讹！${region.name}灾情惨烈，上奏官确系忧国忧民之直陈。`
      choices.push(
        {
          id: 'hon_dis_relief',
          label: '火速发银赈灾',
          stampText: '救民如救火！着即发赈银活我赤子！',
          description: '消耗太仓银两，大幅压低灾情、提升民心。',
          tone: 'rational',
          actions: [
            { type: 'RELIEF_DISASTER', region: region.id, tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '赈灾粮车星夜驰入灾区，粥棚飘起久违的米香，无数百姓北望京师焚香磕头。',
          chronicleText: `${region.shortName}大灾，帝急发银赈济，活饥民数以万计。`,
        },
        {
          id: 'hon_dis_small',
          label: '酌拨小额赈银并劝当地富绅开仓义赈',
          stampText: '着酌拨少银，并谕乡绅好义施粥',
          description: '花费较少，小幅缓解灾情。',
          tone: 'compromise',
          actions: [{ type: 'RELIEF_DISASTER', region: region.id, tier: 'small' }],
          responseText: '些许救命粮解了部分燃眉之急，但偏远村落仍旧饿殍遍野。',
          chronicleText: `帝酌发微银助${region.shortName}赈灾。`,
        },
        {
          id: 'hon_dis_ignore',
          label: '边饷优先，地方灾情命有司自行设法筹措',
          stampText: '军务方急无暇他顾，着地方自筹',
          description: '省下太仓银子，但民心骤降、流寇乘势暴涨！',
          tone: 'harsh',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: 1, tier: 'medium' },
          ],
          responseText: '旨意传回灾区，饥民彻底绝望，连夜砸开县衙粮仓高呼反了！',
          chronicleText: `帝以边费剧、未发${region.shortName}赈银，饥民多流而为寇。`,
        },
      )
    } else {
      title = '陈太仓存银、请议筹饷疏'
      content = `具奏时太仓存银 ${state.fiscal.taicang} 万两。为备诸边军饷，请议劝捐${state.fiscal.sanxiangLevel < 3 ? '、加派' : ''}或以内帑补助。`
      auditReport = `【户部实账】${groundTruth.summary}贪腐漏银率为 ${Math.round(state.fiscal.corruptionRate * 100)}%。`
      choices.push(
        {
          id: 'hon_fis_donate',
          label: '敕谕京师勋贵与富绅“乐捐”助饷，同时缩减宫廷御膳',
          stampText: '朕先减御膳！着勋贵百官量力捐输共赴国难',
          description: '筹得一笔银两且略增威望，勋贵颇有怨言但不敢明抗。',
          tone: 'rational',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
          ],
          responseText: '你撤去御案珍馐改食青菜豆腐，百官面子上挂不住，只得咬牙凑出一笔捐银送进太仓。',
          chronicleText: '帝躬行节俭减膳，谕百官勋贵捐助，太仓稍济。',
        },
        ...(state.fiscal.sanxiangLevel < 3 ? [{
          id: 'hon_fis_sanxiang',
          label: '无奈之举：再升一级三饷加派以筹边饷！',
          stampText: '事急从权，着加派三饷以济边急',
          description: '每季稳定增收，但民心大挫、流寇滋生加剧！',
          tone: 'harsh',
          actions: [{ type: 'ADJUST_SANXIANG', delta: 1 }],
          responseText: '加饷文书发往各省，户部暂时松了口气，而州县催科衙役的鞭声已响彻大江南北。',
          chronicleText: '帝再增三饷加派，海内骚然。',
        } satisfies MemorialChoice] : []),
        {
          id: 'hon_fis_neitang',
          label: '朕发内帑私蓄补贴太仓，不忍再加派于百姓！',
          stampText: '百姓已苦极矣！发朕内帑贴补国库',
          description: '消耗内帑充实太仓并赢得朝野好评。',
          tone: 'rational',
          actions: [
            { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
          ],
          responseText: '户部尚书捧着内帑拨银旨意老泪纵横，直赞圣上爱民如子！',
          chronicleText: '帝不忍重困黎民，自发内帑充实太仓。',
        },
      )
    }
  }

  return {
    id: `fb_${state.turn}_${salt}_${Math.random().toString(36).slice(2, 6)}`,
    turn: state.turn,
    title,
    senderId: sender.id,
    senderName: sender.name,
    senderTitle,
    senderFaction: sender.faction,
    category,
    urgency,
    isHistorical: false,
    isAiGenerated: false,
    content,
    groundTruth,
    audited: false,
    auditReport,
    choices,
    resolved: false,
  }
}

// These scripted investigations are conducted by palace staff. An absent
// attendant cannot personally sign a new report, order or court record.
function assignPalaceInvestigator(state: GameState, m: Memorial): void {
  if (canServe(state.ministers.wang_chengen, state.turn) ||
      !m.auditReport.includes('王承恩') || m.senderId === 'wang_chengen') return
  const byStaff = (text: string) => text.replaceAll('王承恩', '随侍内臣')
  m.auditReport = byStaff(m.auditReport)
  for (const c of m.choices) {
    c.label = byStaff(c.label)
    c.stampText = byStaff(c.stampText)
    c.responseText = byStaff(c.responseText)
    c.chronicleText = byStaff(c.chronicleText)
  }
}

function pickNextSideMemorial(
  state: GameState,
  alreadyTriggered: ReadonlySet<string>,
  currentTurnMemorials: readonly Memorial[],
): { def: SideMemorialDef; built: Memorial } | null {
  const usedCategories = new Set(currentTurnMemorials.map((m) => m.category))
  const usedSenders = new Set(currentTurnMemorials.map((m) => m.senderId))

  let bestCandidate: { def: SideMemorialDef; built: Memorial; score: number } | null = null

  for (let i = 0; i < ALL_SIDE_MEMORIALS.length; i++) {
    const def = ALL_SIDE_MEMORIALS[i]
    if (alreadyTriggered.has(def.id)) continue
    if (def.minTurn !== undefined && state.turn < def.minTurn) continue
    if (def.maxTurn !== undefined && state.turn > def.maxTurn) continue
    if (!def.condition(state)) continue

    const built = def.build(state)
    if ((built.senderId === 'zheng_zhilong' || built.senderId === 'zhou_kui') && usedSenders.has(built.senderId)) continue
    if (!canServe(state.ministers[built.senderId], state.turn)) continue
    const target = built.groundTruth.involvedMinisterId
    if (built.groundTruth.distortion === 'partisan_slander' && target) {
      // A collective petition may identify its sponsor, not an accused official.
      if (target === built.senderId) delete built.groundTruth.involvedMinisterId
      else if (!canServe(state.ministers[target], state.turn)) continue
    }
    let score = def.priority ?? 55

    // Favor variety within the same quarter so two memorials don't feel redundant
    if (usedCategories.has(built.category)) score -= 18
    if (usedSenders.has(built.senderId)) score -= 14

    // Mild deterministic rotation across turns so playthroughs feel organic
    const rotation = ((state.turn * 7 + i * 13 + currentTurnMemorials.length * 5) % 11)
    score += rotation

    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = { def, built, score }
    }
  }

  return bestCandidate ? { def: bestCandidate.def, built: bestCandidate.built } : null
}

/**
 * Assembles the 2-3 memorials for a newly entered turn:
 * 1) Any due historical event whose window & condition match (at most 1 per quarter)
 * 2) Any AI pre-generated memorials waiting in queue (if available)
 * 3) Handcrafted non-repeating side memorials from SIDE_MEMORIALS matching the current situation
 * 4) Deterministic Truth-First fallback memorials only after eligible side memorials are exhausted
 */
export function assembleTurnMemorials(state: GameState): {
  memorials: Memorial[]
  newlyTriggeredEventIds: string[]
  newlyTriggeredSideMemorialIds: string[]
  newlySpawnedChains: MemorialEventChain[]
  consumedPregeneratedCount: number
} {
  const memorials: Memorial[] = []
  const newlyTriggeredEventIds: string[] = []
  const newlyTriggeredSideMemorialIds: string[] = []
  const newlySpawnedChains: MemorialEventChain[] = []
  const coveredChainIds = new Set<string>()

  // 1. Due historical events (at most 1 major historical event per quarter to keep pacing tight)
  for (const evt of HISTORICAL_EVENTS) {
    if (state.triggeredEventIds.includes(evt.id)) continue
    if (state.turn < evt.minTurn) continue
    if (evt.maxTurn !== undefined && state.turn > evt.maxTurn) continue
    if (evt.condition && !evt.condition(state)) continue

    const report = evt.build(state)
    if (staleMemorialReason(state, report)) continue
    assignPalaceInvestigator(state, report)
    memorials.push(report)
    newlyTriggeredEventIds.push(evt.id)
    break
  }

  // 2. Consume pre-generated AI memorials if queued (may already include AI-written chain sequels)
  let consumedPregeneratedCount = 0
  const targetCount = memorials.length > 0 ? 2 : 3
  const due = getDueEventChains(state, state.turn)
  // A petition held for review must keep its exhibits even if new AI drafts fill the queue.
  const pending = due.find(c => c.evidence || c.pendingGenerated || c.lastReview)
  if (pending) {
    memorials.push(buildChainMemorialOffline(state, pending))
    coveredChainIds.add(pending.id)
  }
  for (const pre of state.pregeneratedMemorials) {
    // The store removes a prefix. Discard invalid and duplicate entries even after the desk fills.
    const meta = pre.chainMeta
    const chain = meta && due.find(c => c.id === meta.chainId)
    const signer = servingMinister(state, pre.senderId)
    const target = pre.groundTruth.involvedMinisterId
    const invalidTarget = target === pre.senderId
      ? pre.groundTruth.distortion === 'partisan_slander'
      : target && !servingMinister(state, target)
    const staleChain = meta && (
      !chain || chain.lastReview || chain.evidence || chain.pendingGenerated || coveredChainIds.has(meta.chainId) ||
      chain.currentStage !== meta.stage || chain.maxStages !== meta.maxStages ||
      (meta.branchTag && meta.branchTag !== chain.branchTag) ||
      chain.leadMinisterId !== pre.senderId ||
      (target && target !== pre.senderId && target !== chain.antagonistMinisterId)
    )
    if (!signer || invalidTarget || staleChain || pre.resolved || contradictsEarlierOrders(state, pre) || memorials.some(m => m.id === pre.id)) {
      consumedPregeneratedCount++
      continue
    }
    if (memorials.length >= targetCount) break
    consumedPregeneratedCount++
    memorials.push({ ...pre, turn: state.turn, senderTitle: signer.office ? OFFICE_LABELS[signer.office] : pre.senderTitle })
    if (meta) coveredChainIds.add(meta.chainId)
  }

  // 3. Emit at most 1 due active Event Chain sequel not yet covered by AI queue
  if (memorials.length < targetCount) {
    const dueChains = due.filter((c) => !coveredChainIds.has(c.id))
    if (dueChains.length > 0) {
      const chain = dueChains[0]
      memorials.push(buildChainMemorialOffline(state, chain))
      coveredChainIds.add(chain.id)
    } else if (
      (state.activeEventChains ?? []).filter((c) => !c.resolved).length === 0 &&
      state.turn >= 3 &&
      state.turn % 3 === 0
    ) {
      // Seed 1 fresh state-reactive multi-quarter Event Chain when desk has no active arc
      const tpl = pickEligibleChainTemplate(state)
      if (tpl) {
        const spawned = spawnEventChain(state, tpl)
        newlySpawnedChains.push(spawned)
        memorials.push(buildChainMemorialOffline(state, spawned))
        coveredChainIds.add(spawned.id)
      }
    }
  }

  // 4. Fill with handcrafted, non-repeating side memorials tailored to current imperial dynamics
  const triggeredSideSet = new Set<string>(state.triggeredSideMemorialIds ?? [])
  while (memorials.length < targetCount) {
    const picked = pickNextSideMemorial(state, triggeredSideSet, memorials)
    if (!picked) break
    assignPalaceInvestigator(state, picked.built)
    memorials.push(picked.built)
    newlyTriggeredSideMemorialIds.push(picked.def.id)
    triggeredSideSet.add(picked.def.id)
  }

  // 5. Fill any remaining slot with Truth-First local fallback memorials
  let salt = 1
  while (memorials.length < targetCount) {
    const seed = buildGroundTruthSeed(state, salt * 19)
    memorials.push(buildFallbackMemorialFromSeed(state, seed, salt))
    salt++
  }

  return {
    memorials,
    newlyTriggeredEventIds,
    newlyTriggeredSideMemorialIds,
    newlySpawnedChains,
    consumedPregeneratedCount,
  }
}
