import { OFFICE_LABELS } from '../engine/dateUtils'
import {
  buildChainMemorialOffline,
  getDueEventChains,
  pickEligibleChainTemplate,
  spawnEventChain,
} from '../engine/eventChains'
import { buildGroundTruthSeed, type TruthGenerationSeed } from '../engine/truthFactory'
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
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '候缺重臣'
  const involved = groundTruth.involvedMinisterId
    ? state.ministers[groundTruth.involvedMinisterId]
    : undefined

  let title = ''
  let content = ''
  let auditReport = ''
  const choices: MemorialChoice[] = []

  if (groundTruth.distortion === 'underreport_disaster') {
    title = `${region.shortName}巡抚奏报岁收尚可、乞减免查账疏`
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
        label: '【密查解锁】抄没贪官私仓赃银，就地充作赈粮并正典刑！',
        stampText: '欺君瞒灾、发国难财！着就地抄家充赈！',
        description: '不花太仓一分钱反倒抄出脏银，同时大力度赈灾并震慑贪吏！',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'medium' },
          { type: 'RELIEF_DISASTER', region: region.id, tier: 'large' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
        ],
        responseText: '锦衣卫破开巡抚私仓，满窖雪白赈粮与赃银铁证如山！灾民齐呼圣明，贪官魂飞魄散！',
        chronicleText: `帝凭厂卫密报揭破${region.shortName}瞒灾大案，籍贪官家产就地赈饥，天下称快。`,
      },
    )
  } else if (groundTruth.distortion === 'inflate_victory') {
    title = `${army.shortName}塘报：血战大捷斩首两千、恳请破格封赏疏`
    content = `臣等叩贺天威！本季${army.name}将士用命，于阵前大破敌寇，共斩首级两千三百余颗，夺获器械无算！将士血战殊苦，然军中已欠饷 ${army.arrearsMonths} 月，恳请陛下火速拨银犒赏三军并晋升参战诸将官爵。（折内细节：所呈战报虽称大捷，却连阵亡敌将名号都含糊其辞，只催着拨赏银。）`
    auditReport = `【东厂前线密报】纯系杀良冒功！所谓“两千首级”大半竟是割取无辜庄稼汉与妇孺头颅充数，前线非但未胜反损兵折将，只为骗取赏银逃避失职之罪！`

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
        label: '暂只补发常规欠饷，功赏待兵科核验首级后再议',
        stampText: '欠饷姑补少许，首级着兵科复核再行叙功',
        description: '稳妥止损，既防哗变又不轻信虚报。',
        tone: 'rational',
        blockedByHighSuspicion: true,
        actions: [
          { type: 'FUND_ARMY', army: army.id, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
        ],
        responseText: '军中虚报之徒暗叫不妙，只好老实拿了常规补饷不敢再闹。',
        chronicleText: `帝疑${army.shortName}捷报浮夸，令核验首级而后行赏。`,
      },
      {
        id: 'iv_impulsive_kill',
        label: '【多疑震怒】朕最恨边将欺瞒！立斩报捷参将并重责督师！',
        stampText: '安敢虚功欺君！立斩报捷之将，督师降级！',
        description: '高猜忌触发的雷霆铁腕：威慑军纪但大幅推高朝野寒心。',
        tone: 'impulsive',
        requiresHighSuspicion: true,
        actions: [
          { type: 'DISCIPLINE_MINISTER', office: army.commanderOffice, measure: 'reprimand' },
          { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'medium' },
          { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: 6 },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
        ],
        responseText: '圣旨如霜雪降临军营，参将伏诛，边军上下噤若寒蝉，无人再敢主动出战。',
        chronicleText: `帝怒边军虚功，立斩报捷将佐，三军股栗。`,
      },
      {
        id: 'iv_audit_purge',
        label: '【密查解锁】凭东厂铁证斩杀冒功蠹将，追缴赃银直发底层士卒！',
        stampText: '杀良冒功天理不容！斩首恶而直饷健儿！',
        description: '肃清军纪、不花冤枉钱反补士卒欠饷，民心与威望暴涨！',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
          { type: 'FUND_ARMY', army: army.id, tier: 'small' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
        ],
        responseText: '杀良冒功之徒当众伏法，底层的苦哈哈大头兵亲手领到足额军饷，欢呼雷动！',
        chronicleText: `帝密查揭破${army.shortName}杀良冒功案，诛首恶而实饷卒伍，军心大振。`,
      },
    )
  } else if (groundTruth.distortion === 'embezzle_request') {
    title = `${senderTitle}${sender.name}紧急请拨修边/转运专款疏`
    content = `臣${sender.name}谨奏：近来军务繁剧、驿路河堤多处损毁，若不急拨专款五十万两修缮转运，恐误辽东与中原大计！臣夙夜忧叹，唯求陛下敕户部火速放款，毋使臣巧妇难为无米之炊。（公文附账却语焉不详，连工料单价皆比市价高出三倍。）`
    auditReport = `【东厂密账核查】工料报价虚高三倍有余！实际修缮仅需十五万两，其余近四成早被${sender.name}及其门生胥吏暗中议定分肥，名为“冰敬炭敬”！`

    choices.push(
      {
        id: 'em_approve',
        label: '急事从权，准户部全额照拨专款',
        stampText: '既关大计，着户部如数速拨',
        description: '讨好上奏官及其派系，但太仓平白大出血。',
        tone: 'compromise',
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
          { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'satisfaction', sign: 1, tier: 'small' },
        ],
        responseText: `${sender.name}眉开眼笑接旨退下，当夜府中便摆起庆功花酒。`,
        chronicleText: `${sender.name}请巨额专款，帝匆匆准行，银多入私囊。`,
      },
      {
        id: 'em_cut_half',
        label: '朕看账目颇有水分，仅核准三成并令逐笔造册！',
        stampText: '太仓艰窘，姑准三成，工竣逐笔报销！',
        description: '省下大半银两、展示勤政精明，略令该派系扫兴。',
        tone: 'rational',
        actions: [
          { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' },
          { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'satisfaction', sign: -1, tier: 'tiny' },
        ],
        responseText: `${sender.name}暗暗叫苦，油水被圣上挤干，只得老老实实拿这三成银子去办事。`,
        chronicleText: `帝细核${sender.name}请款虚浮，大加核减，稍杜中饱。`,
      },
      {
        id: 'em_audit_confiscate',
        label: '【密查解锁】当庭抖出虚报账本，抄没其私蓄充实内帑！',
        stampText: '国难当头犹敢大肆贪墨！着拿问抄没家产！',
        description: '直接把贪官当提款机充实内帑，威震贪吏，但会增加寒心度与该派系怨恨。',
        tone: 'audit_reveal',
        requiresAudited: true,
        actions: [
          { type: 'DISCIPLINE_MINISTER', ministerId: sender.id, measure: 'confiscate' },
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
        ],
        responseText: `你甩出东厂核价密账，${sender.name}当场瘫软在地！锦衣卫入府抄出满箱雪花银，群臣面面相觑。`,
        chronicleText: `帝借厂卫破${sender.name}浮冒贪墨案，籍其家产入内帑，中外震悚。`,
      },
    )
  } else if (groundTruth.distortion === 'partisan_slander' && involved) {
    title = `${sender.name}痛劾${involved.name}结党误国、尸位素餐疏`
    content = `臣${sender.name}冒死直谏！朝廷之所以日蹙国百里，全在${involved.name}辈阴怀异志、把持要津、暗中结党徇私！臣风闻其近来多与政敌密会，且所办差使毫无建树。伏乞陛下干纲独断，立罢${involved.name}官职下诏狱勘问，以肃朝纲！`
    auditReport = `【东厂密查实情】纯属党争泼脏水！${sender.name}与${involved.name}素有派系宿怨，所劾“密会徇私”并无实据；${involved.name}近来实则恪尽职守、能力(${involved.ability})与廉洁(${involved.integrity})皆有可取之处。`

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
      title = `${army.shortName}急报欠饷 ${army.arrearsMonths} 月、军心浮动请饷疏`
      content = `臣${sender.name}焦急上奏：${army.name}驻防要冲，然已连欠军饷 ${army.arrearsMonths} 个月！士卒冬无棉衣、灶无宿粮，营中已闻怨言噪哗。若不急拨军饷安抚，恐非敌兵破我，乃我军先溃！伏乞陛下速筹银两解燃眉之急！`
      auditReport = `【东厂边关核实】所奏句句属实！${army.name}确已断粮数日，底层士卒典当弓刀换米，并无虚冒，亟待拨银救火！`
      choices.push(
        {
          id: 'hon_fund_taicang',
          label: '由太仓急拨军饷稳住军心',
          stampText: '着户部即刻拨发欠饷，勿误军机！',
          description: '消耗太仓银两，显著减少该军欠饷并提振士气忠诚。',
          tone: 'rational',
          actions: [{ type: 'FUND_ARMY', army: army.id, tier: 'medium' }],
          responseText: '满载银鞘的饷车驶入大营，士卒欢呼震天，军心顿时稳如泰山！',
          chronicleText: `帝急发太仓银补${army.shortName}欠饷，边兵欢呼效命。`,
        },
        {
          id: 'hon_fund_neitang',
          label: '太仓吃紧，朕发内帑私银贴补军前！',
          stampText: '太仓空虚，着发朕内帑银犒劳三军！',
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
          label: '实在无银可拨，仅降旨画饼安抚“来秋必补”',
          stampText: '国库奇绌，着众将士暂忍饥寒，秋赋即补',
          description: '省钱但严重伤害士气与忠诚，兵变风险升高。',
          tone: 'compromise',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'tiny' },
          ],
          responseText: '营中听罢“来秋必补”四字一片死寂，老兵冷笑吐了口唾沫：“去年也是这么说的。”',
          chronicleText: `${army.shortName}告急无银可发，帝空言慰谕之，士卒益怨。`,
        },
      )
    } else if (category === 'disaster') {
      title = `${region.shortName}灾荒急奏：旱蝗并发、饥民流离请赈疏`
      content = `臣${sender.name}泣奏：今岁天时酷烈，${region.name}灾情已深（烈度达 ${region.disaster}），赤地千里、流民塞道。若不速开官仓放粮赈济，不出两季，饥民势必啸聚山林从贼！恳请陛下发银购粮急赈一方。`
      auditReport = `【东厂核查】所报属实无讹！${region.name}灾情惨烈，上奏官确系忧国忧民之直陈。`
      choices.push(
        {
          id: 'hon_dis_relief',
          label: '火速发银赈灾并蠲免当地本季田赋',
          stampText: '救民如救火！着即发赈银活我赤子！',
          description: '消耗太仓银两，大幅压低灾情、提升民心并遏制流寇壮大。',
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
      title = `${senderTitle}${sender.name}陈太仓度支奇绌、请议开源节流疏`
      content = `臣${sender.name}谨陈管见：目下太仓仅存银 ${Math.round(state.fiscal.taicang)} 万两，而诸边军饷与行政用度动辄百余万，入不敷出之势日甚一日！臣敢呈三策：或加征辽剿练饷应急，或向富商勋贵募捐，或忍痛裁减宫廷冗费、整顿贪腐。伏乞圣明裁断！`
      auditReport = `【户部实账对照】太仓确然见底，且官场贪腐漏银率高达 ${Math.round(state.fiscal.corruptionRate * 100)}%，所呈危机并无夸大。`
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
        {
          id: 'hon_fis_sanxiang',
          label: '无奈之举：再升一级三饷加派以保边关不断粮！',
          stampText: '事急从权，着加派三饷以济边急',
          description: '每季稳定增收，但民心大挫、流寇滋生加剧！',
          tone: 'harsh',
          actions: [{ type: 'ADJUST_SANXIANG', delta: 1 }],
          responseText: '加饷文书发往各省，户部暂时松了口气，而州县催科衙役的鞭声已响彻大江南北。',
          chronicleText: '户部告匮，帝不得已再增三饷加派，海内骚然。',
        },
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

    memorials.push(evt.build(state))
    newlyTriggeredEventIds.push(evt.id)
    break
  }

  // 2. Consume pre-generated AI memorials if queued (may already include AI-written chain sequels)
  let consumedPregeneratedCount = 0
  const targetCount = memorials.length > 0 ? 2 : 3
  for (const pre of state.pregeneratedMemorials) {
    if (memorials.length >= targetCount) break
    memorials.push({ ...pre, turn: state.turn })
    if (pre.chainMeta?.chainId) {
      coveredChainIds.add(pre.chainMeta.chainId)
    }
    consumedPregeneratedCount++
  }

  // 3. Emit at most 1 due active Event Chain sequel not yet covered by AI queue
  if (memorials.length < targetCount) {
    const dueChains = getDueEventChains(state, state.turn).filter((c) => !coveredChainIds.has(c.id))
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
