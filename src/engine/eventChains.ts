import { appendCourtMemory } from './actions'
import { clamp, formatImperialDate, OFFICE_LABELS } from './dateUtils'
import type {
  ArmyId,
  GameState,
  Memorial,
  MemorialChoice,
  MemorialEventChain,
  Minister,
  ReformId,
  RegionId,
} from './types'

export interface EventChainTemplate {
  templateId: string
  title: string
  category: Memorial['category']
  maxStages: number
  minTurn: number
  region?: RegionId
  army?: ArmyId
  reformId?: ReformId
  preferredLeadOffices: Array<keyof GameState['offices']>
  preferredAntagonistFaction: Minister['faction']
  condition: (state: GameState) => boolean
}

export const EVENT_CHAIN_TEMPLATES: readonly EventChainTemplate[] = [
  {
    templateId: 'liaodong_smuggling',
    title: '关外私商资敌连环案',
    category: 'military',
    maxStages: 3,
    minTurn: 3,
    region: 'liaodong',
    army: 'guanning',
    preferredLeadOffices: ['liaodong_commander', 'war', 'director_ceremonial'],
    preferredAntagonistFaction: 'nobles',
    condition: (s) => s.turn >= 3 && s.qingPressure >= 38,
  },
  {
    templateId: 'grand_canal_syndicate',
    title: '大运河漕帮挟粮逼宫案',
    category: 'fiscal',
    maxStages: 3,
    minTurn: 4,
    region: 'jiangnan',
    preferredLeadOffices: ['revenue', 'grand_secretary'],
    preferredAntagonistFaction: 'eunuch',
    condition: (s) => s.turn >= 4 && ((s.grainCanalHealth ?? 70) <= 78 || s.fiscal.taicang <= 110),
  },
  {
    templateId: 'jiangnan_gentry_cabal',
    title: '江南士绅罢市连环局',
    category: 'reform',
    maxStages: 3,
    minTurn: 5,
    region: 'jiangnan',
    reformId: 'commercial_tax',
    preferredLeadOffices: ['grand_secretary', 'revenue'],
    preferredAntagonistFaction: 'donglin',
    condition: (s) =>
      s.turn >= 5 &&
      (s.fiscal.commercialTaxActive ||
        Object.values(s.reforms ?? {}).some((r) => r.status === 'pushing' || r.status === 'stalled') ||
        s.factions.donglin.satisfaction <= 54),
  },
  {
    templateId: 'capital_grain_hoarding',
    title: '京师囤粮奇货大案',
    category: 'disaster',
    maxStages: 3,
    minTurn: 4,
    region: 'jingji',
    preferredLeadOffices: ['revenue', 'director_ceremonial'],
    preferredAntagonistFaction: 'nobles',
    condition: (s) => s.turn >= 4 && (s.regions.jingji.disaster >= 24 || s.peopleMorale <= 58),
  },
  {
    templateId: 'western_foundry_intrigue',
    title: '王恭厂红夷炮局暗战',
    category: 'reform',
    maxStages: 3,
    minTurn: 5,
    region: 'jingji',
    reformId: 'western_firearms',
    preferredLeadOffices: ['war', 'grand_secretary'],
    preferredAntagonistFaction: 'eunuch',
    condition: (s) =>
      s.turn >= 5 &&
      (s.westernTech >= 12 || s.reforms?.western_firearms?.status === 'pushing'),
  },
  {
    templateId: 'shaanxi_mutiny_network',
    title: '秦晋驿卒与流寇内应链',
    category: 'military',
    maxStages: 3,
    minTurn: 6,
    region: 'central',
    army: 'qinjun',
    preferredLeadOffices: ['rebel_commander', 'war'],
    preferredAntagonistFaction: 'donglin',
    condition: (s) => s.turn >= 6 && (s.rebelStrength >= 20 || s.regions.central.disaster >= 42),
  },
] as const

function pickMinisterForChain(
  state: GameState,
  preferredOffices: Array<keyof GameState['offices']>,
): Minister {
  for (const off of preferredOffices) {
    const id = state.offices[off]
    if (id && state.ministers[id]?.status === 'active') {
      return state.ministers[id]
    }
  }
  const active = Object.values(state.ministers).find((m) => m.status === 'active')
  return active ?? Object.values(state.ministers)[0]
}

function pickAntagonist(
  state: GameState,
  leadId: string,
  preferredFaction: Minister['faction'],
): Minister | undefined {
  const active = Object.values(state.ministers).filter(
    (m) => m.id !== leadId && (m.status === 'active' || m.status === 'idle'),
  )
  return (
    active.find((m) => m.faction === preferredFaction && m.status === 'active') ??
    active.find((m) => m.faction === preferredFaction) ??
    active[0]
  )
}

export function pickEligibleChainTemplate(state: GameState): EventChainTemplate | null {
  const activeChains = (state.activeEventChains ?? []).filter((c) => !c.resolved)
  if (activeChains.length >= 2) return null

  const usedTemplateIds = new Set<string>([
    ...(state.completedEventChainIds ?? []),
    ...activeChains.map((c) => c.templateId),
  ])

  for (const tpl of EVENT_CHAIN_TEMPLATES) {
    if (usedTemplateIds.has(tpl.templateId)) continue
    if (state.turn < tpl.minTurn) continue
    if (!tpl.condition(state)) continue
    return tpl
  }
  return null
}

export function spawnEventChain(
  state: GameState,
  template: EventChainTemplate,
): MemorialEventChain {
  const lead = pickMinisterForChain(state, template.preferredLeadOffices)
  const antagonist = pickAntagonist(state, lead.id, template.preferredAntagonistFaction)
  return {
    id: `chain_${template.templateId}_t${state.turn}`,
    templateId: template.templateId,
    title: template.title,
    category: template.category,
    currentStage: 1,
    maxStages: template.maxStages,
    dueTurn: state.turn,
    leadMinisterId: lead.id,
    antagonistMinisterId: antagonist?.id,
    region: template.region,
    army: template.army,
    reformId: template.reformId,
    tension: 38,
    branchTag: 'initial',
    history: [],
    resolved: false,
  }
}

export function createAIEmergentChain(
  state: GameState,
  sourceMemorial: Memorial,
  hook: { title: string; nextStagePrompt: string },
): MemorialEventChain {
  return {
    id: `chain_ai_${state.turn}_${Math.random().toString(36).slice(2, 6)}`,
    templateId: `ai_emergent_${state.turn}`,
    title: hook.title,
    category: sourceMemorial.category,
    currentStage: 1,
    maxStages: 3,
    dueTurn: state.turn,
    leadMinisterId: sourceMemorial.senderId,
    antagonistMinisterId: sourceMemorial.groundTruth.involvedMinisterId,
    region: sourceMemorial.groundTruth.region,
    army: sourceMemorial.groundTruth.army,
    tension: 45,
    branchTag: 'initial',
    nextStagePrompt: hook.nextStagePrompt,
    history: [],
    resolved: false,
  }
}

export function getDueEventChains(state: GameState, targetTurn?: number): MemorialEventChain[] {
  const checkTurn = targetTurn ?? state.turn
  return (state.activeEventChains ?? []).filter((c) => !c.resolved && c.dueTurn <= checkTurn)
}

export function inferBranchTagFromDecision(
  decisionText: string,
  explicitBranch?: string,
  usedAuditReveal?: boolean,
): string {
  if (explicitBranch) return explicitBranch
  if (usedAuditReveal) return 'audit_reveal'
  if (/(杀|斩|抄|严办|强推|围剿|拿问|铁腕|封仓|正法)/.test(decisionText)) return 'iron_fist'
  if (/(密查|暗访|放长线|反间|暗桩|收编)/.test(decisionText)) return 'secret_probe'
  if (/(缓|妥协|安抚|招安|姑且|折中|暂缓)/.test(decisionText)) return 'compromise'
  return 'pragmatic'
}

/**
 * Advances or concludes a MemorialEventChain after the player resolves a chain memorial
 * (via preset choice, audit reveal, platform audience decree, or handwritten custom rescript).
 */
export function advanceEventChainAfterResolution(
  state: GameState,
  memorial: Memorial,
  resolution: {
    decisionLabel: string
    outcomeSummary: string
    branchTag?: string
    isCustomRescript?: boolean
    usedAuditReveal?: boolean
  },
): { chain: MemorialEventChain; completedNow: boolean } | null {
  const meta = memorial.chainMeta
  if (!meta) return null

  const chains = state.activeEventChains ?? []
  const idx = chains.findIndex((c) => c.id === meta.chainId && !c.resolved)
  if (idx === -1) return null

  const chain = chains[idx]
  const branchTag = inferBranchTagFromDecision(
    resolution.decisionLabel,
    resolution.branchTag,
    resolution.usedAuditReveal,
  )

  const tensionShift =
    branchTag === 'iron_fist'
      ? 18
      : branchTag === 'audit_reveal'
        ? 14
        : branchTag === 'compromise'
          ? -10
          : 6

  const updatedHistory = [
    ...chain.history,
    {
      stage: meta.stage,
      turn: state.turn,
      dateLabel: formatImperialDate(state.turn),
      memorialTitle: memorial.title,
      playerDecision: resolution.decisionLabel.slice(0, 70),
      outcomeSummary: resolution.outcomeSummary.slice(0, 140),
      branchTag,
    },
  ]

  const completedNow = meta.stage >= chain.maxStages
  const nextChain: MemorialEventChain = {
    ...chain,
    history: updatedHistory,
    branchTag,
    tension: clamp(chain.tension + tensionShift, 10, 100),
    currentStage: completedNow ? chain.maxStages : meta.stage + 1,
    dueTurn: completedNow ? state.turn : state.turn + 1,
    resolved: completedNow,
    resolutionOutcome: completedNow ? resolution.outcomeSummary.slice(0, 160) : undefined,
  }

  state.activeEventChains = chains.map((c, i) => (i === idx ? nextChain : c))
  if (completedNow) {
    state.completedEventChainIds = Array.from(
      new Set([...(state.completedEventChainIds ?? []), nextChain.templateId]),
    )
    appendCourtMemory(state, {
      kind: branchTag === 'iron_fist' ? 'factional_purge' : 'reform_clash',
      involvedIds: [
        nextChain.leadMinisterId,
        ...(nextChain.antagonistMinisterId ? [nextChain.antagonistMinisterId] : []),
      ],
      summary: `历时 ${updatedHistory.length} 季的「${nextChain.title}」连环大案终告落幕（终局圣裁：${resolution.decisionLabel.slice(0, 26)}）。`,
      weight: 7,
    })
  }

  return { chain: nextChain, completedNow }
}

function resolveSender(state: GameState, chain: MemorialEventChain): {
  sender: Minister
  senderTitle: string
  antagonist: Minister | undefined
} {
  const candidate = state.ministers[chain.leadMinisterId]
  const sender =
    candidate && candidate.status === 'active'
      ? candidate
      : Object.values(state.ministers).find((m) => m.status === 'active') ??
        Object.values(state.ministers)[0]
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '候缺重臣'
  const antagonist = chain.antagonistMinisterId
    ? state.ministers[chain.antagonistMinisterId]
    : undefined
  return { sender, senderTitle, antagonist }
}

function buildBranchContextQuote(chain: MemorialEventChain): string {
  const prev = chain.history[chain.history.length - 1]
  if (!prev) return ''
  return `前季（${prev.dateLabel}）陛下就「${prev.memorialTitle}」已断「${prev.playerDecision.slice(0, 28)}」`
}

/**
 * Deterministic, deeply branching offline Memorial Event Chain generator.
 * Also serves as instant seamless fallback if AI Layer 3 is disabled or fails.
 */
export function buildChainMemorialOffline(
  state: GameState,
  chain: MemorialEventChain,
): Memorial {
  const { sender, senderTitle, antagonist } = resolveSender(state, chain)
  const stage = chain.currentStage
  const prev = chain.history[chain.history.length - 1]
  const prevQuote = buildBranchContextQuote(chain)
  const antName = antagonist?.name ?? '京中权贵'

  let title = ''
  let content = ''
  let auditReport = ''
  let choices: MemorialChoice[] = []
  let distortion: Memorial['groundTruth']['distortion'] = 'honest'
  let urgency: Memorial['urgency'] = stage === 3 ? 'crisis' : stage === 2 ? 'urgent' : 'normal'

  if (chain.templateId === 'liaodong_smuggling') {
    if (stage === 1) {
      distortion = 'embezzle_request'
      title = '【连环案·一】宣大晋商暗运铁锅粮草出关资敌疏'
      content = `臣${sender.name}急奏：山海关外哨探来报，近月屡有山西大商假借“边市互易”之名，夜运熟铁、硝石与江南细米出张家口直抵沈阳！若不严拿，建奴坐大恐成心腹大患。然商队背后疑牵连京中勋贵股本，臣请陛下明示：系立遣兵马抄没，抑或暗中放线顺藤摸瓜？`
      auditReport = `【东厂密折】实有八家大商勾结关外！其中两家竟挂靠京师勋贵与${antName}门下字号，若骤然打草惊蛇，恐对方反咬边军擅劫商旅；若先密查账册，可一举起获白银与关外密信！`
      choices = [
        {
          id: 'ch_smug_1_iron',
          label: '铁腕抄捕！立遣骑兵截杀商队并封查在京商号',
          stampText: '资敌通奴罪不容诛，立拿严办！',
          description: '即刻削弱后金补给、抄入小额银两，但会惊动京中靠山并激怒勋贵！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
          ],
          responseText: '边军星夜截获数十辆铁料大车，然京中勋贵已暗中串联准备次季发难！',
          chronicleText: '帝怒晋商资敌，敕边军立行截捕，京中权贵暗震。',
        },
        {
          id: 'ch_smug_1_probe',
          label: '放长线钓大鱼：着密探暗随商队查清幕后主使',
          stampText: '莫打草惊蛇，暗查幕后主使！',
          description: '暂不动声色，下季将解锁精准反制与更高收益分支。',
          tone: 'rational',
          chainBranch: 'secret_probe',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: 1, tier: 'tiny' },
          ],
          responseText: '锦衣密探化装脚夫混入驼队，一路北上盯紧了账房先生的暗记。',
          chronicleText: '帝闻关外私商资敌，命秘查其京中靠山。',
        },
        {
          id: 'ch_smug_1_audit',
          label: '【密查解锁】按东厂暗册秘截往来密信，令晋商反作我方暗桩！',
          stampText: '铁证在手！着其戴罪立功反探沈阳！',
          description: '不激怒勋贵反将走私网化为大明关外耳目，大降后金压力！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '商号大掌柜见东厂掏出亲笔密账当场魂飞魄散，只得叩首献银并承诺替大明密传沈阳军情！',
          chronicleText: '帝凭厂卫暗册胁降私商，反埋耳目于关外。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'partisan_slander'
      const isIron = chain.branchTag === 'iron_fist'
      const isAudit = chain.branchTag === 'audit_reveal' || chain.branchTag === 'secret_probe'
      title = isIron
        ? '【连环案·二】勋贵反扑弹劾边将擅劫商旅、宣大商路停摆疏'
        : '【连环案·二】关外密账惊现京中大员签押、商号泣请自首疏'
      content = isIron
        ? `${prevQuote}。岂料此番雷霆截捕竟捅了马蜂窝！京中勋贵联合科道言官联名奏称“边军借查私商之名横征暴敛，致宣大粮草转运断绝”，更暗中克扣关宁冬衣军饷以示报复！臣请陛下决断：究竟是顶住压力深挖京中后台，还是暂退一步发还部分商货？`
        : `${prevQuote}。顺藤摸瓜果有惊天收获！密探于张家口查获一本夹层秘账，不仅载明私运军火细目，赫然还有京中权贵与${antName}门人的私印！${isAudit ? '商号掌柜更愿献出十万两“赎罪银”并交出沈阳布防图。' : '幕后黑手已觉风声不对，正欲灭口毁证！'}请陛下速下密旨！`
      auditReport = `【东厂续报】账册确系真迹无误！若此时一鼓作气拿下幕后主谋，不仅可补足一季边饷，更能震慑关内外通敌奸商；若姑息纵容，下季必遭反噬！`
      choices = [
        {
          id: 'ch_smug_2_escalate',
          label: '绝不手软！凭账本直扑幕后权贵抄没赃银充饷',
          stampText: '通奴岂分贵贱？着连根拔起抄没充饷！',
          description: '大补太仓与关宁军饷，但朝堂张力飙升，下季将迎终局大博弈！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
          ],
          responseText: '缇骑破门封抄幕后商栈，满城勋贵人人自危，关宁军卒则闻讯欢声雷动！',
          chronicleText: '帝追查资敌案直指京中权贵，抄没私银尽充辽饷。',
        },
        {
          id: 'ch_smug_2_deal',
          label: '秘令涉案勋贵暗捐助饷以赎前罪，保宣大商路不断',
          stampText: '姑念旧勋，着暗捐边饷十万以赎其愆',
          description: '以和为贵稳住派系并小幅筹银，但后金走私暗渠尚未彻底断绝。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -2 },
          ],
          responseText: '几家侯伯连夜将白银送入内帑，虽保住了颜面，然暗中仍有漏网商队潜行关外。',
          chronicleText: '帝容勋贵暗捐赎罪，关外私商之案暂缓。',
        },
        {
          id: 'ch_smug_2_audit',
          label: '【密查解锁】将计就计！借私商渠道向沈阳递出假粮单与火药陷阱',
          stampText: '奇兵妙策！着厂卫借商队行反间计！',
          description: '零内耗重创后金前线部署，为终局大捷铺平道路！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
            { type: 'ADJUST_EXTERNAL_POWER', target: 'koreaPidao', delta: 8 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '混入潮湿劣硝的“紧俏军火”与假军情源源送入沈阳，皇太极前哨果然中计损兵折将！',
          chronicleText: '帝用东厂反间之计，借走私商道重创后金前哨。',
        },
      ]
    } else {
      // Stage 3 Climax!
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】关外私商网络总清算与辽东军需定案疏'
      content = `${prevQuote}。历时三季的「${chain.title}」终于迎来总清算时刻！眼下涉案八家商号已尽在掌握：若立严法设「官办边市司」收归国营，每年可稳增太仓财源并斩断建奴物资；若彻底株连严办，虽可一次性抄出巨款却恐寒勋贵与边商之心。伏乞陛下御前终断！`
      auditReport = `【东厂终结密呈】此案收尾已无暗桩遗漏。收归官营边市兼立严禁铁器之律，乃长治久安上策；一次性抄家虽快意解渴，却易留后患。`
      choices = [
        {
          id: 'ch_smug_3_reorganize',
          label: '收编商路设「官督边市」，严禁铁硝而专征茶盐重税！',
          stampText: '准设官督边市，禁铁征税永为定例！',
          description: '完美收官！大幅缓解后金压力、充盈太仓并提升威望与民心。',
          tone: 'rational',
          chainBranch: 'resolved_order',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '新设官督边市井然有序，建奴断了熟铁来源，大明太仓反倒多了一笔稳当进项！',
          chronicleText: '关外私商连环案终结，帝设官督边市、禁绝资敌，边防一振。',
        },
        {
          id: 'ch_smug_3_purge',
          label: '雷霆全数籍没抄家，充作关宁与京营特别军饷！',
          stampText: '一网打尽，全数抄没充饷！',
          description: '斩获巨额现银与军力补给，但朝野寒心与勋贵怨气攀升。',
          tone: 'harsh',
          chainBranch: 'resolved_purge',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'large' },
            { type: 'FUND_ARMY', army: 'guanning', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
          ],
          responseText: '八大家资敌私产悉数入库，关宁军士领到双倍赏银，然京师豪门无不闭门谢客。',
          chronicleText: '帝大行籍没终结资敌案，得银巨万以饷辽兵。',
        },
      ]
    }
  } else if (chain.templateId === 'grand_canal_syndicate') {
    if (stage === 1) {
      distortion = 'underreport_disaster'
      title = '【连环案·一】淮扬漕帮停船挟粮、索要“加耗过闸银”疏'
      content = `臣${sender.name}急陈：近旬江南运粮船队行至清江浦竟全数抛锚罢运！数万水手与漕帮舵把子联名扬言“河道淤浅、物价腾贵”，非要朝廷每石加给耗米三升与护航银两不可。京师粮仓仅余三月存粮，请陛下速断：系暂予加银安抚通漕，抑或调兵拿问帮主？`
      auditReport = `【东厂密探回报】所谓“水手闹饷”实系漕帮大龙头与沿河管闸官吏合谋分肥！闸口蓄水本可通行，他们故意落闸逼宫抬价！`
      choices = [
        {
          id: 'ch_canal_1_pay',
          label: '京师粮道断不得！暂准加给耗银以保粮船速速北上',
          stampText: '保漕第一，姑准酌加耗银！',
          description: '立刻保住漕运健康度，但耗费太仓银两且恐助长漕帮次季再敲竹杠。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
          ],
          responseText: '银鞘一到，清江浦千帆齐发，但帮派头目私下已盘算着秋赋时再涨一轮价码。',
          chronicleText: '淮扬漕帮挟粮，帝勉准加耗以通运道。',
        },
        {
          id: 'ch_canal_1_crackdown',
          label: '岂容帮派挟制天子！敕漕运总督调卫所强行开闸拿人！',
          stampText: '乱民挟漕即同谋反！立调官兵拿问！',
          description: '立天子威望并省下银两，但下季可能引发漕帮烧船暗 sabotages！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: -1, tier: 'tiny' },
          ],
          responseText: '官兵刀枪逼迫下闸门重开，然数十名帮派死士趁夜遁入苇荡，誓言报复。',
          chronicleText: '帝遣兵强开清江浦闸，拿问漕帮首事。',
        },
        {
          id: 'ch_canal_1_audit',
          label: '【密查解锁】直擒合谋落闸的管闸贪官，免水手杂税分化漕帮！',
          stampText: '斩贪官而恤水手，彻底瓦解帮派挟制！',
          description: '精准打击官帮勾结，大升漕运健康度与民心！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '贪官当众枷号河堤，底层纤夫水手免了盘剥欢呼雀跃，千艘粮船昼夜北行！',
          chronicleText: '帝察知官帮勾结，诛管闸蠹吏而恤水手，运河复畅。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'embezzle_request'
      const wasCompromise = chain.branchTag === 'compromise'
      title = wasCompromise
        ? '【连环案·二】漕帮食髓知味再索巨款、沿河商旅怨声载道疏'
        : '【连环案·二】漕帮余党夜焚粮船三艘、议试东南海运分流疏'
      content = wasCompromise
        ? `${prevQuote}。岂料漕帮得寸进尺，如今竟联合沿河驿卒把持所有驳船，扬言再不增拨三十万两“治河护漕银”便放任堤坝决口！户部与兵部争执不下，请陛下决断。`
        : `${prevQuote}。帮派余党困兽犹斗，竟趁夜纵火焚毁三艘官粮船！眼下有人建言趁机联合郑氏海师试行“东南海运北上”以破运河独木桥困局，亦有老臣力主增兵驻守大运河沿线。伏乞圣裁！`
      auditReport = `【东厂漕运密报】河道沿线确有暗桩蠢动；若同时整顿漕规并拉拢郑氏海师分担转运，可从根子上消除京师断粮之危！`
      choices = [
        {
          id: 'ch_canal_2_sea',
          label: '双管齐下！遣使联手郑氏海师试行海运分流，并疏浚运河',
          stampText: '运河海运并行，断绝帮派挟持！',
          description: '提升漕运健康度与东南郑氏海师羁縻度，耗少量太仓银。',
          tone: 'rational',
          chainBranch: 'sea_bypass',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
            { type: 'ADJUST_EXTERNAL_POWER', target: 'zhengFleet', delta: 10 },
          ],
          responseText: '福建海船初载江南精米直抵天津卫，漕帮大龙头听闻惊得摔碎了茶盏！',
          chronicleText: '帝令运河海运兼行，漕帮挟粮之势顿挫。',
        },
        {
          id: 'ch_canal_2_guard',
          label: '严行连坐保甲护漕，命沿河州县摊派护船民壮',
          stampText: '沿河保甲联防，失一船斩一官！',
          description: '省银且稳住漕运，但加重沿河百姓负担与朝野寒心。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
          ],
          responseText: '严令之下河岸十步一哨，再无人敢纵火，然沿河百姓怨言四起。',
          chronicleText: '帝行沿河严法保甲护漕，粮船得安而民力稍疲。',
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】重订《大明漕运新章》与清江浦总账疏'
      content = `${prevQuote}。历时三季的漕运风波终于水落石出！如今漕帮魁首已被迫低头，河道诸闸尽归朝廷掌控。臣等拟定《漕运新章》：裁撤沿途冗闸私税、改行“官雇水手实饷制”，唯需太仓一次拨付修堤启动银。伏乞陛下御笔定鼎！`
      auditReport = `【东厂核实】新章账目清白，若能落定，大运河漕运命脉将获长久稳固，秋赋折损亦将大减。`
      choices = [
        {
          id: 'ch_canal_3_charter',
          label: '御批颁行《大明漕运新章》，彻底根治百年漕弊！',
          stampText: '准颁漕运新章，永固神京粮脉！',
          description: '大幅恢复大运河漕运健康度、提振民心与威望！',
          tone: 'rational',
          chainBranch: 'resolved_charter',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '《漕运新章》刻石立于清江浦，千帆竞发直通通州，京师米价应声回落！',
          chronicleText: '帝颁《大明漕运新章》，革除帮派积弊，神京粮道永固。',
        },
        {
          id: 'ch_canal_3_fine',
          label: '向涉案漕帮与沿河商号追缴巨额罚银，暂免改制支出',
          stampText: '先追罚银补库，新章容后再议！',
          description: '充实太仓银两并小幅护漕，但错过最佳长远改制窗口。',
          tone: 'compromise',
          chainBranch: 'resolved_fine',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
          ],
          responseText: '罚银如数入太仓，运河暂保太平，然根深蒂固的陋规终究留了尾巴。',
          chronicleText: '帝罚没漕帮银两补库，运道风波暂息。',
        },
      ]
    }
  } else {
    // Rich generalized dynamic 3-stage arc for the remaining 4 templates & any AI-emergent chains!
    const regionId = chain.region ?? 'central'
    const regionName = state.regions[regionId].name
    if (stage === 1) {
      distortion = chain.category === 'reform' ? 'partisan_slander' : 'embezzle_request'
      title = `【连环案·一】${chain.title}：地方异动急递疏`
      content = `臣${sender.name}谨奏：近来${regionName}围绕「${chain.title}」风波骤起！地方豪强与涉事官吏暗中串联阻挠政令，坊间流言四播，若不趁初起之时定下章程，不出两季必成燎原大患。臣请陛下明示处置方略！`
      auditReport = `【东厂暗访密折】${regionName}此番异动确有幕后推手！${antName}门下人员涉足其间，暗中借机渔利并试探圣上底线，密查铁证已备。`
      choices = [
        {
          id: `ch_gen_${chain.templateId}_1_push`,
          label: '铁腕破局！直遣钦差严办首恶、绝不姑息',
          stampText: '国法岂容试探？着钦差严办首恶！',
          description: '立威震慑并推进局势，但下季将招致既得利益派系强烈反扑！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            ...(chain.reformId
              ? [{ type: 'ADVANCE_REFORM' as const, reform: chain.reformId, stance: 'push' as const, tier: 'medium' as const }]
              : [{ type: 'EMPEROR_TRAIT' as const, trait: 'prestige' as const, delta: 4 }]),
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
          ],
          responseText: '钦差金牌星夜出京，地方豪强闻风色变，暗中开始集结反制之力。',
          chronicleText: `「${chain.title}」初发，帝遣钦差铁腕严办。`,
        },
        {
          id: `ch_gen_${chain.templateId}_1_soft`,
          label: '折中疏导：派干臣赴地方温和谈判、先行稳局',
          stampText: '事缓则圆，着干臣折中疏导稳局',
          description: '稳住派系情绪、降低阻力，但下季仍须面对深层矛盾。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            ...(chain.reformId
              ? [{ type: 'ADVANCE_REFORM' as const, reform: chain.reformId, stance: 'compromise' as const, tier: 'small' as const }]
              : [{ type: 'ADJUST_GLOBAL' as const, stat: 'peopleMorale' as const, sign: 1 as const, tier: 'small' as const }]),
            { type: 'FACTION_SHIFT', faction: sender.faction, stat: 'satisfaction', sign: 1, tier: 'tiny' },
          ],
          responseText: '温和旨意传至地方，剑拔弩张的气氛暂缓，然暗地交易仍在发酵。',
          chronicleText: `「${chain.title}」初发，帝谕地方折中疏导。`,
        },
        {
          id: `ch_gen_${chain.templateId}_1_audit`,
          label: '【密查解锁】亮出东厂铁证敲山震虎，顺势抄没私利充公！',
          stampText: '秘账在朕案头！着吐出私利戴罪办差！',
          description: '以最小代价占尽先机，充盈国库并大幅提振天子威望！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
            ...(chain.reformId
              ? [{ type: 'ADVANCE_REFORM' as const, reform: chain.reformId, stance: 'push' as const, tier: 'small' as const }]
              : [{ type: 'RELIEF_DISASTER' as const, region: regionId, tier: 'small' as const }]),
          ],
          responseText: '幕后推手见天子洞若观火，只得乖乖吐出私银并撤回串联帖文！',
          chronicleText: `帝借厂卫密证先制「${chain.title}」，朝野叹服圣明。`,
        },
      ]
    } else if (stage === 2) {
      distortion = 'partisan_slander'
      title = `【连环案·二】${chain.title}：余波发酵与派系博弈疏`
      content = `${prevQuote}。不料此案余波在${regionName}迅速发酵！${
        chain.branchTag === 'iron_fist'
          ? '前番铁腕震慑令涉事豪强与言官狗急跳墙，竟在地方煽动流言攻讦朝廷！'
          : '前番处置虽暂压风浪，然暗中主谋见有机可乘，又勾结外间势力企图翻案！'
      }眼下局势已至关键拐点，请陛下决断如何推进第二阶段！`
      auditReport = `【东厂续查】幕后真凶与资金流向已彻底明朗！此役若敢断腕革新或精准打击首恶，下季即可圆满收官！`
      choices = [
        {
          id: `ch_gen_${chain.templateId}_2_firm`,
          label: '乘胜追击！调拨银粮实政落地，彻底击碎谣言',
          stampText: '以实政破浮言，着速行落地！',
          description: '耗小额太仓银换取扎实成果，为终章大胜奠基。',
          tone: 'rational',
          chainBranch: 'pragmatic',
          actions: [
            ...(chain.reformId
              ? [{ type: 'ADVANCE_REFORM' as const, reform: chain.reformId, stance: 'push' as const, tier: 'medium' as const }]
              : chain.army
                ? [{ type: 'FUND_ARMY' as const, army: chain.army, tier: 'small' as const }]
                : [{ type: 'RELIEF_DISASTER' as const, region: regionId, tier: 'medium' as const }]),
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ],
          responseText: '实打实的政绩摆在百姓面前，满城流言不攻自破，主谋势力大损！',
          chronicleText: `「${chain.title}」再起波澜，帝以实政稳局破谣。`,
        },
        {
          id: `ch_gen_${chain.templateId}_2_purge`,
          label: '当庭申饬幕后推手，以雷霆手段锁死异议',
          stampText: '谁敢再造浮言阻政，立下诏狱！',
          description: '不花银两强压事态，但增寒心值并令反对派积怨。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
          ],
          responseText: '严旨之下朝野噤声，反对者虽不敢明言，却在暗中酝酿最后一搏。',
          chronicleText: `帝严词弹压「${chain.title}」异议，朝堂屏息。`,
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = `【连环案·终章】${chain.title}：尘埃落定总奏疏`
      content = `${prevQuote}。历经三季博弈，「${chain.title}」终于迎来终局收官！如今大势已明：陛下既可借势立下永久新规、将此役战果化为大明长远红利，亦可顺势追赃充库以解燃眉边饷。请陛下御笔落印，为这桩连环大案画下句点！`
      auditReport = `【东厂结案密折】涉案余党均已肃清，此刻定鼎章程恰逢其时，绝无虚妄。`
      choices = [
        {
          id: `ch_gen_${chain.templateId}_3_legacy`,
          label: '立为永制！固本培元，将此役成果化为大明长久红利',
          stampText: '着载入大明会典，永为定式！',
          description: '圆满收官！大幅提升威望、民心及对应变法/战区实效。',
          tone: 'rational',
          chainBranch: 'resolved_legacy',
          actions: [
            ...(chain.reformId
              ? [{ type: 'ADVANCE_REFORM' as const, reform: chain.reformId, stance: 'push' as const, tier: 'large' as const }]
              : chain.army
                ? [{ type: 'MILITARY_OPERATION' as const, target: 'rebels' as const, stance: 'attack' as const, tier: 'medium' as const }]
                : [{ type: 'RELIEF_DISASTER' as const, region: regionId, tier: 'large' as const }]),
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '三季连环大案完美收官！朝野上下无不叹服天子深谋远虑、终成大功！',
          chronicleText: `历时三季，「${chain.title}」圆满定鼎，载入大明典章。`,
        },
        {
          id: `ch_gen_${chain.templateId}_3_treasury`,
          label: '追缴涉案巨额赃罚银两入太仓，解九边燃眉军饷',
          stampText: '全数追赃入库，立济边急！',
          description: '斩获丰厚现银充实太仓，小幅提升威望。',
          tone: 'compromise',
          chainBranch: 'resolved_treasury',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
          ],
          responseText: '一箱箱追缴银两抬入太仓，户部尚书喜极而泣，此桩大案遂告终结。',
          chronicleText: `「${chain.title}」结案，追赃充库，太仓大济。`,
        },
      ]
    }
  }

  const participants = Array.from(
    new Set(
      [
        sender.id,
        antagonist?.id,
        state.offices.grand_secretary,
        state.offices.revenue,
      ].filter((id): id is string => Boolean(id && state.ministers[id])),
    ),
  ).slice(0, 4)

  return {
    id: `chain_mem_${chain.id}_s${stage}_t${state.turn}`,
    turn: state.turn,
    title,
    senderId: sender.id,
    senderName: sender.name,
    senderTitle,
    senderFaction: sender.faction,
    category: chain.category,
    urgency,
    isHistorical: false,
    isAiGenerated: false,
    content,
    groundTruth: {
      distortion,
      summary: `事件链「${chain.title}」第 ${stage}/${chain.maxStages} 回（当前分支：${chain.branchTag}，张力 ${chain.tension}）。`,
      region: chain.region,
      army: chain.army,
      involvedMinisterId: antagonist?.id ?? sender.id,
      severity: stage === 3 ? 'large' : 'medium',
      recommendedActionHint: '结合前情抉择与东厂密查稳妥定案，本折结果将直接决定后续分支走势。',
    },
    audited: false,
    auditReport,
    choices,
    audienceSeed:
      stage === chain.maxStages && participants.length >= 2
        ? {
            topic: `连环大案终局廷议：${chain.title}`,
            context: `${prevQuote}。如今「${chain.title}」已至第 ${stage}/${chain.maxStages} 回终局，诸臣在乾清宫展开最后激辩。`,
            participantIds: participants,
            fallbackExchanges: [
              {
                speakerId: sender.id,
                speakerName: sender.name,
                mood: '捧卷出班，神色肃穆',
                content: `陛下，「${chain.title}」绵延三季，如今利害尽呈御前，伏乞陛下力排众议一锤定音！`,
              },
              ...(antagonist
                ? [
                    {
                      speakerId: antagonist.id,
                      speakerName: antagonist.name,
                      mood: '微眯双眼，暗藏锋芒',
                      content: `话虽如此，然此前处置早已牵动各方利益，若终章再行偏激，恐非社稷之福啊！`,
                    },
                  ]
                : []),
            ],
            fallbackDecrees: choices.slice(0, 2).map((c) => ({
              label: c.label,
              description: c.description,
              actions: c.actions,
              outcomeText: c.responseText,
            })),
          }
        : undefined,
    chainMeta: {
      chainId: chain.id,
      chainTitle: chain.title,
      stage,
      maxStages: chain.maxStages,
      previousSummary: prev
        ? `[${prev.dateLabel} · 第 ${prev.stage} 回] 圣裁「${prev.playerDecision}」→ ${prev.outcomeSummary}`
        : undefined,
      branchTag: chain.branchTag,
    },
    resolved: false,
  }
}
