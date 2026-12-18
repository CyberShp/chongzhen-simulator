import { donationTicket } from './chainOrders'
import { shaanxiPostsCut } from './petitionContinuity'
import { canServe } from './personnel'
import { appendCourtMemory, orderBlockReason } from './actions'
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
  WhitelistedAction,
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

type ChainSender = Pick<Minister, 'id' | 'name' | 'office' | 'faction'>

export function servingMinister(state: GameState, id: string | null | undefined): Minister | undefined {
  if (!id) return
  const m = state.ministers[id]
  if (canServe(m, state.turn) && m.status === 'active' && Object.values(state.offices).includes(id)) return m
}

function pickMinisterForChain(
  state: GameState,
  preferredOffices: Array<keyof GameState['offices']>,
): ChainSender {
  const ids = [...preferredOffices.map(off => state.offices[off]), ...Object.values(state.offices)]
  for (const id of ids) {
    const minister = servingMinister(state, id)
    if (minister) return minister
  }
  return { id: 'court_registry', name: '通政司', office: null, faction: 'pragmatists' }
}

function pickAntagonist(
  state: GameState,
  leadId: string,
  preferredFaction: Minister['faction'],
): Minister | undefined {
  const active = Object.values(state.ministers).filter(m => m.id !== leadId && servingMinister(state, m.id))
  return active.find(m => m.faction === preferredFaction) ?? active[0]
}

export function pickEligibleChainTemplate(state: GameState): EventChainTemplate | null {
  const activeChains = (state.activeEventChains ?? []).filter((c) => !c.resolved)
  if (activeChains.length >= 2) return null

  const usedTemplateIds = new Set<string>([
    ...(state.completedEventChainIds ?? []),
    ...(state.activeEventChains ?? []).map(c => c.templateId),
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
    openedTurn: state.turn,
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
  const lead = servingMinister(state, sourceMemorial.senderId) ?? pickMinisterForChain(state, [])
  const opponent = servingMinister(state, sourceMemorial.groundTruth.involvedMinisterId)
  return {
    id: `chain_ai_${state.turn}_${Math.random().toString(36).slice(2, 6)}`,
    templateId: `ai_emergent_${state.turn}`,
    title: hook.title,
    category: sourceMemorial.category,
    openedTurn: state.turn,
    currentStage: 1,
    maxStages: 3,
    dueTurn: state.turn,
    leadMinisterId: lead.id,
    antagonistMinisterId: opponent?.id === lead.id ? undefined : opponent?.id,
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
  return (state.activeEventChains ?? [])
    .filter(c => !c.resolved && c.dueTurn <= checkTurn)
    .map(chain => {
      const { sender, antagonist } = resolveSender(state, chain)
      return { ...chain, leadMinisterId: sender.id, antagonistMinisterId: antagonist?.id }
    })
}

// A review changes the due date, never the branch or the count of rulings.
export function noteChainReview(
  chain: MemorialEventChain, turn: number,
  kind: 'return' | 'hold' | 'separate',
) {
  const summary = {
    return: '原议已驳回，奉旨复核',
    separate: '另有旨意，本案未断',
    hold: '原折留中，未发新令',
  }[kind]
  const note = `${formatImperialDate(turn)}，${summary}。`
  const entry = { stage: chain.currentStage, turn, kind, note }
  chain.reviews = [...(chain.reviews ?? []), entry]
  chain.lastReview = note + '仍候本回裁决。'
  chain.dueTurn = turn + 1
}

export function chainDuration(chain: MemorialEventChain, turn: number) {
  const first = chain.openedTurn ?? chain.history[0]?.turn ?? chain.reviews?.[0]?.turn ?? chain.dueTurn
  return Math.max(1, turn - first + 1)
}

// Only copy the underlying AI petition once. Otherwise the introductions to
// repeated hearings would accumulate and the original date would be lost.
export function retainPendingCase(chain: MemorialEventChain, m: Memorial) {
  const meta = m.chainMeta
  if (!meta || chain.resolved || meta.chainId !== chain.id || meta.stage !== chain.currentStage ||
      (meta.branchTag && meta.branchTag !== chain.branchTag)) return
  if (m.audited && !chain.evidence) {
    chain.evidence = { stage: meta.stage, branch: chain.branchTag, turn: m.turn, report: m.auditReport }
  }
  if (m.isAiGenerated && !chain.pendingGenerated) {
    const { turn, title, content, choices, groundTruth, auditReport } = m
    chain.pendingGenerated = structuredClone({ turn, title, content, choices, groundTruth, auditReport })
  }
}

function reviewNote(state: GameState, chain: MemorialEventChain, choices: MemorialChoice[], audited: boolean) {
  if (!chain.lastReview && !chain.evidence) return ''
  const hearings = (chain.reviews ?? []).filter(r => r.stage === chain.currentStage)
  const notes = [chain.lastReview ?? '原折改由现任衙门复奏。']
  if (chain.evidence && audited) notes.push(`${formatImperialDate(chain.evidence.turn)}所得密报随卷呈上，毋须重查。`)
  if (hearings.length >= 2) {
    const open = choices.filter(c => !c.requiresAudited || audited)
    const blocks = open.map(c => orderBlockReason(state, c.actions))
    const missing = !open.length ? '尚待核查原据。'
      : blocks.every(Boolean) ? blocks[0] : '已有可行签条，尚候裁择。'
    notes.push(`本回已复奏 ${hearings.length} 次，${audited ? '原证仍在' : '尚无新证'}。${missing}可另筹钱粮、留中缓议，或批「撤案不再追究」。`)
  }
  return notes.join('') + '\n'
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
    obsolete?: boolean
  },
): { chain: MemorialEventChain; completedNow: boolean } | null {
  const meta = memorial.chainMeta
  if (!meta) return null

  const chains = state.activeEventChains ?? []
  const idx = chains.findIndex((c) => c.id === meta.chainId && !c.resolved)
  if (idx === -1) return null

  const chain = chains[idx]
  if (meta.stage !== chain.currentStage || (meta.branchTag && meta.branchTag !== chain.branchTag)) return null
  // A procedural ruling or a separate imperial order doesn't authorize a
  // scripted sequel. Never infer an investigation from a generic dismissal.
  const withdrawn = resolution.branchTag === 'dismiss_case'
  const sentBack = resolution.branchTag === 'return_for_review'
  const unrelated = !resolution.branchTag && (resolution.isCustomRescript ||
    /驳回|退回|留中/.test(resolution.decisionLabel))
  if (withdrawn || sentBack || unrelated) {
    const deferred = { ...chain, dueTurn: state.turn + 1 }
    if (withdrawn) {
      deferred.resolved = true
      deferred.dismissed = true
      deferred.resolutionOutcome = resolution.outcomeSummary
      deferred.lastReview = undefined
      deferred.pendingGenerated = undefined
    } else if (!resolution.obsolete) {
      noteChainReview(deferred, state.turn, sentBack ? 'return' : 'separate')
      retainPendingCase(deferred, memorial)
    }
    chains[idx] = deferred
    return { chain: deferred, completedNow: false }
  }
  const { sender, antagonist } = resolveSender(state, chain)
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
      playerDecision: resolution.decisionLabel,
      outcomeSummary: resolution.outcomeSummary,
      branchTag,
    },
  ]

  const completedNow = meta.stage >= chain.maxStages
  const nextChain: MemorialEventChain = {
    ...chain,
    leadMinisterId: sender.id,
    antagonistMinisterId: antagonist?.id,
    lastReview: undefined,
    evidence: undefined,
    pendingGenerated: undefined,
    history: updatedHistory,
    branchTag,
    tension: clamp(chain.tension + tensionShift, 10, 100),
    currentStage: completedNow ? chain.maxStages : meta.stage + 1,
    dueTurn: completedNow ? state.turn : state.turn + 1,
    resolved: completedNow,
    resolutionOutcome: completedNow ? resolution.outcomeSummary : undefined,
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
      summary: `共 ${updatedHistory.length} 回，历时 ${chainDuration(chain, state.turn)} 季的「${nextChain.title}」连环大案终告落幕（终局圣裁「${resolution.decisionLabel}」）。`,
      weight: 7,
    })
  }

  return { chain: nextChain, completedNow }
}

function resolveSender(state: GameState, chain: MemorialEventChain) {
  const sender = servingMinister(state, chain.leadMinisterId) ?? pickMinisterForChain(state, [])
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '汇呈'
  const antagonist = chain.antagonistMinisterId === sender.id
    ? undefined : servingMinister(state, chain.antagonistMinisterId)
  return { sender, senderTitle, antagonist }
}

function buildBranchContextQuote(chain: MemorialEventChain): string {
  const prev = chain.history[chain.history.length - 1]
  if (!prev) return ''
  return `前次（${prev.dateLabel}）陛下就「${prev.memorialTitle}」已断「${prev.playerDecision}」`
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
  const elapsed = chainDuration(chain, state.turn)
  const evidence = chain.evidence?.stage === stage && chain.evidence.branch === chain.branchTag ? chain.evidence : undefined
  const pending = chain.pendingGenerated
  const antName = antagonist?.name ?? '京中权贵'

  let title = ''
  let content = ''
  let auditReport = ''
  let choices: MemorialChoice[] = []
  let distortion: Memorial['groundTruth']['distortion'] = 'honest'
  let urgency: Memorial['urgency'] = stage === 3 ? 'crisis' : stage === 2 ? 'urgent' : 'normal'

  if (pending) {
    title = pending.title
    content = `【${formatImperialDate(pending.turn)}原折照录】${pending.content}`
    auditReport = pending.auditReport
    choices = structuredClone(pending.choices)
  } else if (chain.templateId === 'liaodong_smuggling') {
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
        ? `${prevQuote}。岂料此番雷霆截捕竟捅了马蜂窝！京中勋贵联合科道言官联名奏称“边军借查私商之名横征暴敛，致宣大粮草转运断绝”。边军从截下的货车搜出夹层账本，随折呈验。臣请明示，依账追赃，还是准其捐银赎罪？`
        : `${prevQuote}。${isAudit ? '奉前旨跟查商队，密探' : '边关例行验货，守关官兵'}于张家口查获一本夹层秘账，不仅载明私运军火细目，赫然还有京中权贵与${antName}门人的私印！${isAudit ? '商号掌柜愿交出沈阳布防图，涉案勋贵则求捐十万两边饷赎罪。' : '幕后黑手已觉风声不对，正欲灭口毁证！'}请陛下速下密旨！`
      auditReport = `【东厂续报】账册确系真迹无误！若此时一鼓作气拿下幕后主谋，不仅可补足一季边饷，更能震慑关内外通敌奸商。若仅收捐，走私的旧路还在。`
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
        donationTicket(),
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
      content = `${prevQuote}。${chain.branchTag === 'compromise' ? '勋贵已捐银助饷，边市未断，仍有漏网私商。' : '边军与有司已将历次查获的商号清册汇呈。'}眼下如何收束此案？若立严法设「官办边市司」收归国营，每年可稳增太仓财源并斩断建奴物资；若彻底株连严办，虽可一次性抄出巨款却恐寒勋贵与边商之心。伏乞陛下御前终断！`
      auditReport = `【东厂终结密呈】现有清册只载已查实的商号，各处暗桩仍须稽查。收归官营边市兼立严禁铁器之律，乃长治久安上策；一次性抄家虽快意解渴，却易留后患。`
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
          description: '立天子威望并省下银两，但下季可能引发漕帮烧船暗中破坏！',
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
      content = `${prevQuote}。历时 ${elapsed} 季的漕运风波终于水落石出！如今漕帮魁首已被迫低头，河道诸闸尽归朝廷掌控。臣等拟定《漕运新章》：裁撤沿途冗闸私税、改行“官雇水手实饷制”，唯需太仓一次拨付修堤启动银。伏乞陛下御笔定鼎！`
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
  } else if (chain.templateId === 'jiangnan_gentry_cabal') {
    if (stage === 1) {
      distortion = 'partisan_slander'
      title = '【连环案·一】苏松缙绅贴揭罢市、抗拒清丈隐田商税疏'
      content = `臣${sender.name}急陈：自朝廷议行江南清丈隐田、厘定苏松商税以来，姑苏、松江两府大户乡绅竟暗联书院生员，遍贴“苛政虐民、与商争利”之匿名揭帖，更有豪族家丁胁迫十余家丝绸织造坊闭门罢市！眼下江南赋税半悬，机户聚众喧哗，臣伏请陛下明断：系立遣缇骑铁腕拿问为首缙绅，抑或宣谕安抚、分化中小商贾？`
      auditReport = `【东厂暗访密折】所谓“商民自发罢市”，实乃苏松七家大户暗中串联！彼辈历年借乡绅优免之权大收投献假契，将数十万亩良田与织坊挂靠名下避税，且在京中暗托${antName}及清流言官遥相呼应。若当众抖出投献假契铁证，大户立时失势！`
      const auditExtra: WhitelistedAction[] =
        antagonist?.status === 'active'
          ? [{ type: 'SET_FLAG', flag: `saboteur_exposed_${antagonist.id}`, value: true }]
          : [{ type: 'FACTION_SHIFT', faction: 'pragmatists', stat: 'satisfaction', sign: 1, tier: 'tiny' }]
      choices = [
        {
          id: 'ch_gentry_1_iron',
          label: '铁腕拿问！敕苏松巡抚锁拿鼓噪乡绅、强令织坊复市',
          stampText: '缙绅抗税鼓噪，着严拿首恶绝不宽贷！',
          description: '强力推进商税清丈并立天子威望，但会激怒东林清流、下季恐爆哭庙风波！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '抚标兵丁连夜锁拿三名领头乡绅，苏松织坊虽被迫复工，然书院生员已联名北上告御状！',
          chronicleText: '苏松缙绅鼓动罢市抗税，帝敕铁腕拿问首恶，江南清议哗然。',
        },
        {
          id: 'ch_gentry_1_split',
          label: '分化瓦解：免除中小商贾摊派，专核千亩以上豪族隐田',
          stampText: '恤小商而清大户，毋令豪族裹挟市井！',
          description: '以柔克刚降低商税阻力并提振民心，下季将引出豪族鱼鳞密账松动。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'compromise', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'tiny' },
          ],
          responseText: '免税告示一贴出，中小丝商机户纷纷复市，大户豪绅顿失声援、内部渐生嫌隙！',
          chronicleText: '帝行分化之策，免江南小商摊派以孤立抗税大户。',
        },
        {
          id: 'ch_gentry_1_audit',
          label: '【密查解锁】当众揭发大户投献假契铁证，直指京中庇护靠山！',
          stampText: '假契铁证俱在！着悉数核查追税并录靠山罪状！',
          description: '一针见血拆穿豪绅伪装，推进商税清丈、充实太仓，并锁定京中暗桩把柄！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'small' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
            ...auditExtra,
          ],
          responseText: '东厂番子在苏州府衙当众摊开数百份投献假契，大户面如土色，连京中暗通款曲的靠山也被记入御前密档！',
          chronicleText: '帝凭东厂密证揭破苏松豪族投献假契，清丈之局大开。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'partisan_slander'
      const isIron = chain.branchTag === 'iron_fist'
      title = isIron
        ? '【连环案·二】姑苏书院哭庙风波、科道言官联名声援疏'
        : '【连环案·二】江南鱼鳞图册密账松动、豪族遣使暗通京师疏'
      content = isIron
        ? `${prevQuote}。岂料前番拿问乡绅竟彻底点燃江南清议！数百名书院生员身着麻衣齐聚苏州文庙痛哭“斯文扫地、酷吏摧折士气”，京师六科给事中与御史亦连上十余本奏章弹劾清丈官员“逼反东南”！江南粮赋解运已显迟滞，臣请陛下裁夺：系强令廷杖言官弹压哭庙，抑或改派清望儒臣安抚复核？`
        : `${prevQuote}。局势果然生出转机！苏松几家大户见市井不从、假契将露，竟私下松动鱼鳞图册旧账以求自保；然首恶豪族仍不甘束手，连夜遣心腹携数万两冰敬银潜入京师，暗通${antName}及科道门生企图在朝堂翻案叫停清丈！请陛下速下密断！`
      auditReport = `【东厂续报】京城南城客栈已盯住苏松豪族进京行贿的银车与书信清单！${
        isIron
          ? '哭庙生员实由三名革职豪绅暗发银钱雇佣，若截获幕后出资名单便可一举平息舆论。'
          : `密信直指${antName}门下幕僚，顺手截赃可兼得太仓实银与清丈底气！`
      }`
      choices = [
        {
          id: 'ch_gentry_2_crackdown',
          label: isIron
            ? '严饬科道禁绝哭庙闹事，敕苏松严核鱼鳞图册到底！'
            : '趁其阵脚大乱！直遣户部清丈御史强核七大家田亩',
          stampText: '清丈乃救国大计，敢借哭庙串联者严惩不贷！',
          description: '大步推进商税清丈并震慑江南豪族，但东林不满与朝野寒心上升。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'medium' },
            { type: 'FORTIFY_REGION', region: 'jiangnan', tier: 'tiny' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
          ],
          responseText: '严旨南下，哭庙生员星散，户部清丈官带着兵丁逐丘丈量豪族庄田，江南赋籍顿见真章！',
          chronicleText: '帝严斥江南哭庙抗丈之风，强令户部清核苏松鱼鳞图册。',
        },
        {
          id: 'ch_gentry_2_mediate',
          label: '宣谕江南：准许士绅限期自首隐田免究前罪，以礼安抚生员',
          stampText: '既往不咎，限一月自实田亩以安士林！',
          description: '大幅化解变法阻力、缓和东林与民心，为终章立例铺平退路。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'compromise', tier: 'medium' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'tiny' },
          ],
          responseText: '宽严并济的诏书传遍苏松，十余家观望士绅连夜呈报自首隐田册，哭庙风潮骤息。',
          chronicleText: '帝准苏松士绅自实隐田免罪，江南士林浮躁渐平。',
        },
        {
          id: 'ch_gentry_2_audit',
          label: '【密查解锁】于南城客栈人赃并获豪族进京贿银，令舆论瞬间逆转！',
          stampText: '将贿银账单榜示午门，教天下看看何谓清议！',
          description: '充实太仓、推进商税并重挫守旧串联，绝不损伤民心！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'influence', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '东厂于客栈起获数万两贿银与雇人哭庙账本，午门榜示一出，原先慷慨陈词的言官瞬间哑口无言！',
          chronicleText: '厂卫截获江南豪族进京贿银，清流声援之势立溃。',
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】《苏松商税鱼鳞永例》定案与江南豪族总议疏'
      content = `${prevQuote}。历时 ${elapsed} 季的「${chain.title}」终于迎来终局定鼎！如今苏松隐田底数与丝绸茶盐税额已尽入户部掌中：若顺势颁行《苏松商税鱼鳞永例》，废除豪绅滥受投献之弊、定额按律征商，则大明财赋重镇从此源源输血；若念及东南元气，准许涉案大户一次性巨额认捐赎免旧罪，亦可立解太仓燃眉之急并缓和东林怨气。伏乞陛下御前终裁！`
      auditReport = `【东厂结案密折】苏松各府鱼鳞清册均已核验无讹。颁行永例利在千秋且阻力已大减；大户认捐则来银迅猛、立安东林，唯须防日后豪绅故态复萌。`
      choices = [
        {
          id: 'ch_gentry_3_statute',
          label: '御笔颁行《苏松商税鱼鳞永例》！定法征商、永绝投献隐田',
          stampText: '准颁鱼鳞商税永例，刻石苏松永为成宪！',
          description: '完美收官！大幅推进江南商税变法、降低阻力、充盈太仓并振奋威望！',
          tone: 'rational',
          chainBranch: 'resolved_statute',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'push', tier: 'large' },
            { type: 'ADVANCE_REFORM', reform: 'commercial_tax', stance: 'compromise', tier: 'medium' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '《苏松商税鱼鳞永例》勒石立于江南诸府，隐田投献积弊一朝扫除，商税清流源源入太仓！',
          chronicleText: '江南罢市连环案终结，帝颁《苏松商税鱼鳞永例》，东南税政一新。',
        },
        {
          id: 'ch_gentry_3_ransom',
          label: '准许涉案大户认捐巨额助饷银以赎前罪，缓和东林保全东南',
          stampText: '准大户输银助饷赎愆，以和东南人心！',
          description: '一次性大补太仓银两并显著安抚东林清流，同时温和护住江南漕脉。',
          tone: 'compromise',
          chainBranch: 'resolved_ransom',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 2 },
          ],
          responseText: '苏松大户松了一口气，连夜凑齐巨额助饷白银解赴太仓，东林诸臣亦齐颂陛下宽仁大度。',
          chronicleText: '帝准苏松豪族输银赎免，太仓大实而东林怨气稍解。',
        },
      ]
    }
  } else if (chain.templateId === 'capital_grain_hoarding') {
    if (stage === 1) {
      distortion = 'underreport_disaster'
      title = '【连环案·一】京师米价暴涨三倍、东市大粮行闭仓居奇疏'
      content = `臣${sender.name}紧急启奏：近季天降严寒旱蝗，兼之漕运北来吃紧，京师九门内外米价旬日间竟暴涨三倍！市民捧铜钱却买不到升斗杂粮，前门与东市十余家大粮行却齐齐挂出“存米告罄”木牌，暗中紧闭后院粮廒囤积居奇！城中流言四起，请陛下速断：系派五城兵马司破门开仓平粜，抑或动用太仓银按官价商购救市？`
      auditReport = `【东厂密探夜报】东市粮行并非无粮，后仓堆满十万石江南陈米！更骇人的是，其中四座大粮栈竟系皇亲勋贵与${antName}名下庄头暗股所开，借灾荒倒腾官米牟取暴利！若携密证直查私仓，勋贵亦不敢公然护短！`
      const auditExtra: WhitelistedAction[] =
        antagonist?.status === 'active'
          ? [{ type: 'SET_FLAG', flag: `saboteur_exposed_${antagonist.id}`, value: true }]
          : [{ type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'tiny' }]
      choices = [
        {
          id: 'ch_grain_1_force',
          label: '强行开仓平粜！敕五城兵马司破门查封东市大粮行',
          stampText: '荒年囤米牟利即同谋逆！立行破仓平粜！',
          description: '立刻压下米价并提振民心，但会惊动粮商与勋贵，下季恐暗撤粮队！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '兵马司砸开东市粮行大锁，平价米一出百姓含泪称颂，然城外粮商车队当夜纷纷掉头避入通州！',
          chronicleText: '京师米贵，帝敕破东市大粮行强行平粜，民心暂安而勋贵衔怨。',
        },
        {
          id: 'ch_grain_1_buy',
          label: '官价商购：太仓拨银折中购粮开粥厂，稳住商队入京',
          stampText: '以官银商购平粜，务保京师粮源不绝！',
          description: '耗费少量太仓银即刻舒缓京畿灾情、不激怒商界，但囤积黑手仍隐于暗处。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'RELIEF_DISASTER', region: 'jingji', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'tiny' },
          ],
          responseText: '太仓银一出，粮行勉强开出三成存米应市，粥厂炊烟复起，然幕后勋贵私仓分毫未损。',
          chronicleText: '京师粮荒，帝令户部发银商购平粜，暂稳市价。',
        },
        {
          id: 'ch_grain_1_audit',
          label: '【密查解锁】直捣皇亲勋贵私仓囤米黑账，勒令吐粮入官！',
          stampText: '皇亲勋贵竟敢发国难财？着按密册悉数封仓平粜！',
          description: '精准打蛇七寸！大振民心、充盈内帑并锁定幕后勋贵把柄！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
            ...auditExtra,
          ],
          responseText: '厂卫按图索骥查出数座贴着侯伯封条的秘密粮仓，京城哗然，涉案勋贵跪在午门外求饶献粮！',
          chronicleText: '帝凭东厂密报查获勋贵私仓囤米，开仓济民，京师欢声雷动。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'embezzle_request'
      const isIron = chain.branchTag === 'iron_fist'
      title = isIron
        ? '【连环案·二】粮商暗撤京外车队、九门突发断炊危机疏'
        : '【连环案·二】起获京营采买官与粮栈勾结倒米密账疏'
      content = isIron
        ? `${prevQuote}。岂料强行开仓竟遭粮商幕后东家联手反扑！通州至芦沟桥沿途数十支运粮商队齐齐停歇不前，京师外城粮市三日无新米入市，甚至连京营兵卒的月米都开始掺杂糠秕！京城顿陷断炊危局，请陛下速断：系拨太仓急调通州官仓并严押商队，抑或抄没通州粮霸私栈以儆效尤？`
        : `${prevQuote}。顺藤摸瓜竟牵出更大硕鼠！核查粮栈底账时赫然发现：京师三大营数名采买武官与东市粮栈暗中勾结，将朝廷发给京营的精白官米低价倒卖给粮行囤积，再以霉变陈米充数发兵！难怪京师米荒与京营怨气并起，且${antName}门下亦有人涉足分润。伏乞陛下圣裁！`
      auditReport = `【东厂续查】${
        isIron
          ? '通州停运车队实由三家大粮栈掌柜花钱买通脚行霸市所致！若直接拿办幕后粮霸并调动京营护运官粮，危机立解！'
          : '京营采买官与粮栈对账的红票银契已全数起获！此时借势追赃补饷并清查京营空粮，可一箭双雕！'
      }`
      const secureActions: WhitelistedAction[] = isIron
        ? [
            { type: 'RELIEF_DISASTER', region: 'jingji', tier: 'medium' },
            { type: 'FORTIFY_REGION', region: 'jingji', tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ]
        : [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            { type: 'FUND_ARMY', army: 'jingying', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'tiny' },
          ]
      choices = [
        {
          id: 'ch_grain_2_secure',
          label: isIron
            ? '调京营护运通州官粮入城，放粮赈济稳住九门！'
            : '严办贪墨采买官！追缴倒米赃银尽数补发京营军饷',
          stampText: '护粮安民、清军蠹吏，断不容京师动摇！',
          description: isIron
            ? '拨银稳住京畿灾情与城防，化解九门断炊危机。'
            : '整肃京营粮弊、补足京营士气并充实太仓，仅令勋贵略有微辞。',
          tone: 'rational',
          chainBranch: 'pragmatic',
          actions: secureActions,
          responseText: isIron
            ? '京营官兵护送官粮大车浩荡入朝阳门，九门粥厂昼夜不绝，京城流言立消！'
            : '贪腐采买官押赴校场示众，新鲜白米源源发入三大营，士卒无不感恩戴德！',
          chronicleText: isIron
            ? '京师商粮断供，帝调官粮入城赈济，九门复安。'
            : '帝查破京营倒米贪案，追赃补饷，京营士气一振。',
        },
        {
          id: 'ch_grain_2_purge',
          label: '雷霆锁拿通州粮霸与涉案兵官，抄没囤米充官！',
          stampText: '囤粮挟城、盗卖军米，悉数锁拿抄家！',
          description: '立获现银并震慑宵小，但朝野寒心与勋贵敌意升高。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: -1, tier: 'small' },
          ],
          responseText: '锦衣卫一夜查封通州与东市七处粮栈，白花花的银两与陈米尽归内库，然满城豪商闭户观望。',
          chronicleText: '帝遣缇骑抄捕囤粮豪商与贪官，内帑增实而市井悚然。',
        },
        {
          id: 'ch_grain_2_audit',
          label: '【密查解锁】凭红票密账反制粮霸：勒令低价平粜并整顿京营粮道！',
          stampText: '铁证锁喉！令粮栈平价吐粮并清核京营空额！',
          description: '不伤太仓反大振民心、疏通漕脉并助推整顿京营！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'jingying_overhaul', stance: 'push', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '红票银契摆在堂前，涉案粮商与军官魂飞魄散，只得连夜低价平粜十万石并吐出京营空饷名册！',
          chronicleText: '帝凭东厂红票密账反制粮霸与京营蠹吏，京城粮价大平。',
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】京师囤粮大案总清算：立常平官仓或籍没充军疏'
      content = `${prevQuote}。历时 ${elapsed} 季的「${chain.title}」终于真相大白，东市囤粮巨贾与幕后勾结网已尽入法网！眼下摆在御前有两条终局大策：其一，由朝廷接管涉案粮廒设立「京师常平官仓」，丰年收储、荒年平粜，永绝奸商操盘神京粮价之患；其二，将黑心粮商与涉案勋贵私仓全数籍没折银充作边关与京营军粮，一解九边燃眉急饷。伏乞陛下御笔终断！`
      auditReport = `【东厂终呈】涉案私仓存米与现银皆已清点造册。立「京师常平官仓」可固京畿根本、大得天下民心；全数籍没充军则最解财政军饷渴急。`
      choices = [
        {
          id: 'ch_grain_3_granary',
          label: '设立「京师常平官仓」！收编私廒平抑粮价、永固神京民心',
          stampText: '准设京师常平官仓，永保神京无饥馑之虞！',
          description: '完美收官！大幅提振天下民心、强化京畿掌控与城防，并显著提升天子威望！',
          tone: 'rational',
          chainBranch: 'resolved_granary',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'large' },
            { type: 'FORTIFY_REGION', region: 'jingji', tier: 'medium' },
            { type: 'RELIEF_DISASTER', region: 'jingji', tier: 'medium' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 6 },
          ],
          responseText: '「京师常平官仓」挂牌开仓之日，京城百姓焚香礼拜，九门防务与粮价自此安如磐石！',
          chronicleText: '京师囤粮大案终结，帝设京师常平官仓平抑米价，民心大归。',
        },
        {
          id: 'ch_grain_3_confiscate',
          label: '全数籍没黑心粮商私仓折银充军粮，重赏关宁与京营将士！',
          stampText: '籍没奸商私仓尽充军食，以励三军！',
          description: '大补太仓与内帑，并即刻提振关宁与京营军心士气！',
          tone: 'harsh',
          chainBranch: 'resolved_seize',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'medium' },
            { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'small' },
            { type: 'FUND_ARMY', army: 'guanning', tier: 'small' },
            { type: 'FUND_ARMY', army: 'jingying', tier: 'small' },
          ],
          responseText: '数十万石囤米与抄没银两化作源源军粮银鞘发往辽东与三大营，三军将士士气大振！',
          chronicleText: '帝籍没京师囤粮奸商私产充军，太仓内帑俱实，关宁京营咸奋。',
        },
      ]
    }
  } else if (chain.templateId === 'western_foundry_intrigue') {
    if (stage === 1) {
      distortion = 'partisan_slander'
      title = '【连环案·一】王恭厂试铸红夷巨炮炸膛、守旧攻讦洋器酿祸疏'
      const incident = elapsed > 1
        ? `${formatImperialDate(state.turn - elapsed + 1)}所报王恭厂炸膛旧案，伤及匠役十余人，祸因至今未定。`
        : '昨日王恭厂新式红夷巨炮试放之际骤然炸膛，伤及匠役十余人！'
      content = `臣${sender.name}谨奏：${incident}守旧科道言官与工部监工联名上疏，痛斥西洋火器“耗银十万而自伤国人，纯系奇技淫巧”，力请裁撤炮局、罢遣西洋教官！然火器局匠师却泣血喊冤，称炮膛铁质诡异绝非图式之过。请陛下速断：系力挺火器局彻查炸膛真相，抑或暂减炉灶以平物议？`
      auditReport = `【东厂暗验密报】王恭厂炸膛绝非西洋图式失准！东厂密查炉渣与采买簿册发现，工部采买监工勾结${antName}门下内官，克扣精铁预算、暗中掺入劣质脆铁与潮湿黑药以中饱私囊，事发后反倒栽赃洋炮匠师！`
      const auditExtra: WhitelistedAction[] =
        antagonist?.status === 'active'
          ? [{ type: 'SET_FLAG', flag: `saboteur_exposed_${antagonist.id}`, value: true }]
          : [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 }]
      choices = [
        {
          id: 'ch_foundry_1_back',
          label: '力挺火器局！严令封存炉渣彻查炸膛真因，斥退守旧浮言',
          stampText: '红夷巨炮乃克奴利器，岂容浮言动摇？着彻查炸膛！',
          description: '坚定推进西学火器变法并保住研发势头，但守旧与监工势力心生忌恨！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'tiny' },
            { type: 'FACTION_SHIFT', faction: 'eunuch', stat: 'satisfaction', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
          ],
          responseText: '圣旨一出，火器局匠师热泪盈眶重燃熔炉，然工部监工与暗中主使已开始酝酿更隐蔽的破坏！',
          chronicleText: '王恭厂红夷炮炸膛，帝排众议力挺火器局彻查真因。',
        },
        {
          id: 'ch_foundry_1_pause',
          label: '暂减炉灶缓和物议：着礼工二部会勘炮图，徐图改良',
          stampText: '先减半炉灶详加复勘，务求万全以息物议',
          description: '降低西学火器变法阻力、安抚守旧派系，但下季炮局内部矛盾将进一步浮现。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'compromise', tier: 'small' },
            { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'tiny' },
          ],
          responseText: '炮局暂熄半数熔炉，言官弹劾声势顿减，然澳门葡商教官与本土工匠间却渐生推诿龃龉。',
          chronicleText: '王恭厂试炮失利，帝谕暂减炉灶会勘，以缓清议。',
        },
        {
          id: 'ch_foundry_1_audit',
          label: '【密查解锁】当场起获掺假生铁与劣质火药铁证，严惩工部贪监！',
          stampText: '竟敢以劣铁坏朕神器！着立拿贪监并追赃充炮费！',
          description: '一举还火器局清白！大升西学进度、充实太仓，并锁定幕后庇护者把柄！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'small' },
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'small' },
            ...auditExtra,
          ],
          responseText: '厂卫当众劈开未熔废铁，满堂皆见夹砂劣料！工部贪监瘫软在地，守旧言官羞愧退班，炮局士气大振！',
          chronicleText: '帝凭东厂密验揭破王恭厂掺铁贪弊，火器局沉冤得雪。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'embezzle_request'
      const isLeakBranch = chain.branchTag === 'iron_fist' || chain.branchTag === 'audit_reveal'
      title = isLeakBranch
        ? '【连环案·二】奸人暗递火药配方出关、议联手澳门炮商疏'
        : '【连环案·二】澳门葡商教官与本土工匠之争、西洋铜炮待购疏'
      content = isLeakBranch
        ? `${prevQuote}。深查之下竟惊现通敌暗线！火器局清查失踪图册时，赫然发现有被革职的旧监工与奸细勾连，企图将新式颗粒火药配比与红夷炮模图纸偷运出关卖予建奴！与此同时，澳门葡商炮师愿遣熟练铸师北上协理、共订红夷精铜购约，唯需朝廷拨付定银与护送金牌。伏乞圣裁！`
        : `${prevQuote}。炉灶减半后，王恭厂内部反倒暗流涌动！应聘北上的澳门葡商教官嫌本土工匠墨守旧法，本土匠师又指葡商居奇抬价、不肯倾囊相授铸膛秘诀，眼看两派僵持不下、新炮延期！若朝廷出面礼遇澳门炮商并订立师徒共赏之约，可望一举打通西学铸炮关窍。请陛下明示！`
      auditReport = `【东厂续查】${
        isLeakBranch
          ? '奸细藏匿的火药配比抄本已截于居庸关外客栈！此时一面严捕内奸震慑关外，一面深化与澳门葡商合作，可令建奴竹篮打水、我军火器大进！'
          : '澳门葡商实有真材实学，只因工部旧吏暗中克扣礼银方才心生怨怼；若由御前直接结约并奖掖中西合铸，西学炮技必一日千里！'
      }`
      choices = [
        {
          id: 'ch_foundry_2_macau',
          label: '御批联手澳门葡商炮师！拨银引铸西洋精铜巨炮、中西合炼',
          stampText: '以礼重聘澳门炮师，中西合铸克敌神器！',
          description: '耗小额太仓银，大幅提升澳门红夷火炮合作度与西学科技进度！',
          tone: 'rational',
          chainBranch: 'macau_alliance',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'small' },
            { type: 'ADJUST_EXTERNAL_POWER', target: 'macauGuns', delta: 14 },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'small' },
          ],
          responseText: '澳门葡商总办奉旨入京，精良铜料与西洋测距仪源源运抵王恭厂，中西匠师冰释前嫌日夜赶铸！',
          chronicleText: '帝敕厚聘澳门葡商教官入王恭厂中西合铸，红夷炮技大进。',
        },
        {
          id: 'ch_foundry_2_strict',
          label: '严封王恭厂实行军法保密，重惩泄密奸细并令本土匠师独铸',
          stampText: '军器重地行军法！拿办泄密奸细，自力更生铸炮！',
          description: '严防配方外泄、小幅降低后金压力并提振威望，但增寒心且少借洋师之力。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'tiny' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'tiny' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '厂内立起严密防谍规条，几名偷抄图册的奸细当场伏法，炮局虽守住机密却进度稍慢。',
          chronicleText: '帝于王恭厂严行军法防谍，诛泄密奸细以绝后患。',
        },
        {
          id: 'ch_foundry_2_audit',
          label: '【密查解锁】居庸关截获叛谍反递假炮图，顺势与澳门签定精炮密约！',
          stampText: '人赃并获！以假图误建奴，以重金结澳商！',
          description: '零损失重挫后金窥伺，同时大增澳门火炮合作度与西学火器进度！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_EXTERNAL_POWER', target: 'macauGuns', delta: 16 },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'qingPressure', sign: -1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '居庸关外一网打尽通奴奸细，反手塞入伪造配比令建奴试炮连连炸膛；澳门葡商闻天子神威欣然加供精炮！',
          chronicleText: '东厂截破王恭厂泄密谍网并结约澳门葡商，西学炮力大盛。',
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】王恭厂新炮落成：建神机红夷新炮局或收赃归库疏'
      content = `${prevQuote}。历经 ${elapsed} 季暗战，王恭厂炸膛与泄密积弊终告肃清！今日校场试放新式千斤红夷巨炮，十里之外贯石穿甲、声震京畿，满朝守旧无不色变！眼下御前亟待定案：若将抄没铁料银尽数投入，正式扩建落成「神机红夷新炮局」并配发关宁与京营，则大明火器威震九边；若将查获工部贪墨巨额铁料银悉数收缴归库，则可立解太仓燃眉之急。伏乞陛下御笔定鼎！`
      auditReport = `【东厂终结密折】新炮试射弹道精准、绝无虚报。落成「神机红夷新炮局」可大幅推进西学火器变法并强军固边；收缴贪墨铁银归库则稳赚巨款，各有千秋。`
      choices = [
        {
          id: 'ch_foundry_3_arsenal',
          label: '正式落成「神机红夷新炮局」！大铸神器配发关宁与京师三大营',
          stampText: '准建神机红夷新炮局，以此神器扫平奴寇！',
          description: '完美收官！大升西学科技、大幅推进西学火器变法，并同步强化关宁与京营战力！',
          tone: 'rational',
          chainBranch: 'resolved_arsenal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'large' },
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'large' },
            { type: 'DRILL_ARMY', army: 'guanning', tier: 'small' },
            { type: 'DRILL_ARMY', army: 'jingying', tier: 'small' },
          ],
          responseText: '「神机红夷新炮局」日夜烟火冲天，数十门精铸红夷巨炮押赴山海关与京师九门，将士见之欢呼雷动！',
          chronicleText: '王恭厂暗战终结，帝建神机红夷新炮局，西学火器大振，关宁京营军威赫然。',
        },
        {
          id: 'ch_foundry_3_recover',
          label: '收缴工部贪墨铁料银尽归太仓，仅保留常额修炮作坊',
          stampText: '先收贪墨铁料银归太仓济急，炮局循例办差！',
          description: '大补太仓银两并小幅提升西学进度与威望，稳健救急。',
          tone: 'compromise',
          chainBranch: 'resolved_recover',
          actions: [
            { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'westernTech', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 },
          ],
          responseText: '工部多年虚报的铁料炭银悉数追缴入库，户部压力顿轻，王恭厂亦恢复平稳试铸。',
          chronicleText: '帝追缴王恭厂贪墨铁料银入太仓，火器局案终结。',
        },
      ]
    }
  } else if (chain.templateId === 'shaanxi_mutiny_network') {
    if (stage === 1) {
      distortion = 'underreport_disaster'
      const cut = shaanxiPostsCut(state)
      const prior = cut ? '前奉旨裁驿，陕晋要道缺了人手。'
        : state.flags.shaanxi_saved_early || state.flags.shaanxi_posts_preserved
          ? '前蒙陛下保全陕驿，沿途驿卒尚在当差。' : '陕晋沿途驿站仍在递送军报。'
      title = cut ? '【连环案·一】裁驿后陕晋密信频失、秦军进剿屡中闯营埋伏疏'
        : '【连环案·一】陕晋驿道军报截失，请查火牌冒领疏'
      content = `臣${sender.name}焦灼急报：${prior}关中至山西的军报却屡在途中截失，秦军数度扑空，反遭伏击！${cut ? '或有失业驿卒暗投流寇充当耳目。' : '核对交接簿，数封密信竟有两人先后持同号火牌来领。'}臣请旨：系严查沿途驿站推行连坐，抑或${cut ? '复设要道官驿，收编失业驿卒' : '勘合火牌，接济驿卒与饥民'}？`
      auditReport = `【东厂密探急呈】${cut ? '陕北米脂、绥德一带数百驿卒失业，已有旧卒暗通闯营。' : '查有闯营细作私刻火牌，趁交班截取军报。'}有人借官驿火牌替闯营传递秦军移防路线，且${antName}一系言官在朝堂掣肘主剿将领。若借暗桩递出“秦军粮草过谷”之假军令，可反诱闯营前锋入瓮！`
      choices = [
        {
          id: 'ch_post_1_harsh',
          label: '严查驿站推行连坐！凡失密驿递全站拿问、清肃军中内奸',
          stampText: '通贼泄密罪同叛逆！着沿途驿站严行连坐！',
          description: '不耗银两且立肃军纪，但受牵连的驿卒走投无路，下季恐激起关中驿卒大哗变！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'tiny' },
          ],
          responseText: '沿途驿丞与杂役人人自危，十余名嫌疑驿卒遭斩示众，然关中荒野间数百名驿卒连夜聚众扬言反投闯王！',
          chronicleText: '陕晋驿道泄密，帝令严行连坐清肃，关中驿卒怨愤日深。',
        },
        {
          id: 'ch_post_1_restore',
          label: cut ? '复设要道官驿收编饥民！拨银恤驿卒并赈济陕豫灾区' : '勘合火牌，拨银恤驿卒并赈济陕豫灾区',
          stampText: cut ? '裁驿过甚反失耳目！速复陕晋要道官驿收编流民！' : '沿途验牌交接，赈恤驿卒与饥民！',
          description: '耗小额太仓银缓解中原灾情、回升民心并分化流寇耳目，但需持续供饷。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [
            ...(cut ? [{ type: 'SET_FLAG', flag: 'shaanxi_posts_restored', value: true } as const] : []),
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'tiny' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ],
          responseText: cut ? '潼关至延安十二处要道官驿重新升起大明旗号，旧驿卒领到口粮热泪归队！' : '各站改用双簿勘合火牌，驿卒与沿途饥民领得口粮，递报渐安。',
          chronicleText: cut ? '帝诏复设陕晋要道官驿、收编饥民旧卒，中原民心稍安。' : '帝令沿途勘合火牌，赈恤秦晋驿卒与饥民。',
        },
        {
          id: 'ch_post_1_audit',
          label: '【密查解锁】将计就计！借内应暗桩递出假军令，反诱闯营前锋入伏！',
          stampText: '妙哉反间！着秦军按东厂密计设伏诱杀闯营前锋！',
          description: '零内耗重创闯营气焰、大振威望，并为下季直捣贼军哨探网打开缺口！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'defend', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '假粮队缓行入山谷，闯营精锐前锋果然依暗桩密报倾巢扑出，反被秦军伏兵火铳齐射杀得丢盔弃甲！',
          chronicleText: '帝用东厂反间假令，秦军设伏大破闯营前锋。',
        },
      ]
    } else if (stage === 2) {
      distortion = 'underreport_disaster'
      const isIron = chain.branchTag === 'iron_fist'
      title = isIron
        ? '【连环案·二】关中驿卒哗变劫掠粮台、秦军欠饷告急疏'
        : chain.branchTag === 'audit_reveal'
          ? '【连环案·二】反间重创闯营哨探、乘势补饷秦军清剿中原疏'
          : '【连环案·二】驿道复安，秦军请补饷安民疏'
      content = isIron
        ? `${prevQuote}。岂料严查连坐逼得走投无路的关中驿卒彻底哗变！数百名熟知官道隘口的旧驿卒纠合饥民夜袭渭南粮台，烧毁秦军过冬草料，甚至扬言引闯营精骑叩关！秦军本已粮饷吃紧、战区旱蝗未息，若再不速补秦军军饷并赈抚流民，陕豫全局恐将崩盘！伏乞圣裁！`
        : `${prevQuote}。前番稳妥处置立见奇效！闯营安插在陕晋官道的暗桩接连暴露，贼军哨探网遭秦军连根拔起，流寇自此如盲人瞎马！眼下秦军将士士气高昂，唯欠饷尚重、陕豫灾民亟待安抚；更有急报称张献忠余部在湖广观望动向，若此时乘势拨饷补强秦军并纾解中原灾情，下季便可彻底锁定胜局！`
      auditReport = `【东厂续查】${
        isIron
          ? '哗变驿卒多系为一口活命粮所逼，真正在背后穿针引线的闯营细作仅十余人！若擒杀真细作同时开仓赈灾、补足秦军军饷，哗变可不攻自破！'
          : '闯营后方运粮小道已由被俘暗桩悉数供出！此时先以银粮稳固秦军与中原灾情，下季合围必建奇功！'
      }`
      choices = [
        {
          id: 'ch_post_2_fund',
          label: '急补秦军军饷并赈济陕豫灾区，稳住官军战力与流民！',
          stampText: '先饱秦军腹、再救中原饥民，断不可令贼坐大！',
          description: '大幅削减秦军欠饷、提升秦军士气战力，同时缓解中原灾情与贼势！',
          tone: 'rational',
          chainBranch: 'pragmatic',
          actions: [
            { type: 'FUND_ARMY', army: 'qinjun', tier: 'medium' },
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'small' },
            { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 3 },
          ],
          responseText: '太仓银鞘星夜驰抵潼关，秦军将士领足欠饷刀枪齐鸣，沿途饥民得粥活命纷纷弃贼归乡！',
          chronicleText: isIron ? '帝急发银饷秦军兼赈中原，关中哗变渐息、军心复振。' : '帝饷秦军兼赈中原，关中军民稍安。',
        },
        {
          id: 'ch_post_2_suppress',
          label: isIron ? '严催秦军带饥出击！火速镇压哗变驿卒并强攻闯营外围' : '严催秦军带饥出击，强攻闯营外围',
          stampText: isIron ? '刻不容缓！着秦军立行痛剿哗变与贼哨！' : '着秦军出击，痛剿贼哨！',
          description: '省下银两即刻弹压贼势，但若秦军战力或军饷不足易遭反扑且损民心！',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: -1, tier: 'small' },
            { type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'tiny' },
          ],
          responseText: isIron ? '秦军奉严旨出击，虽强行驱散渭南哗变人众，然疲师苦战怨声渐起。' : '秦军奉命强攻闯营外围，疲师苦战怨声渐起。',
          chronicleText: isIron ? '帝严催秦军出击镇压关中驿变，官军苦战。' : '帝严催秦军攻闯营，官军苦战。',
        },
        {
          id: 'ch_post_2_audit',
          label: '【密查解锁】直擒闯营真细作、免胁从驿卒死罪编入秦军斥候营！',
          stampText: '诛真谍而宥胁从！令熟道旧卒戴罪充秦军夜不收！',
          description: '化敌为友！大降流寇声势、提升秦军战力、兼震湖广张献忠，且不伤民心！',
          tone: 'audit_reveal',
          requiresAudited: true,
          chainBranch: 'audit_reveal',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
            { type: 'DRILL_ARMY', army: 'qinjun', tier: 'small' },
            { type: 'ADJUST_ZHANG_THREAT', delta: -6 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 5 },
          ],
          responseText: '十余名闯营真谍人头落地，数百名熟稔秦晋山道的旧驿卒感恩戴德改充秦军夜不收，流寇动向尽在我掌！',
          chronicleText: '帝诛闯营真谍而收编关中旧驿卒充秦军斥候，中原贼势大挫。',
        },
      ]
    } else {
      distortion = 'honest'
      urgency = 'crisis'
      title = '【连环案·终章】陕晋军邮平贼总定案：整饬快驿屯田或奇袭闯营粮道疏'
      content = `${prevQuote}。历经 ${elapsed} 季激战与暗战，秦晋驿道内应之患终告廓清！眼下中原战局迎来难得战略良机：陛下既可趁势整饬「秦晋军邮快驿与招抚屯田」，以官驿通军情、以屯田安流民，从根子上釜底抽薪瓦解闯营兵源；亦可借掌握的秘道情报，敕令秦军主力合围奇袭闯营粮道老巢，一战打出大明中兴军威！伏乞陛下御前定鼎！`
      auditReport = `【东厂终结密报】秦晋各要冲暗桩已肃清完毕。整饬军邮快驿与屯田稳扎稳打，大削贼势兼收中原民心；奇袭粮道则凌厉刚猛，可借势猛推战线并大振圣威。`
      choices = [
        {
          id: 'ch_post_3_relay',
          label: '整饬「秦晋军邮快驿与招抚屯田」！釜底抽薪稳控中原、大安民心',
          stampText: '准兴秦晋快驿屯田，安民即所以靖贼！',
          description: '完美收官！大幅削弱流寇声势、推进中原稳控与赈灾，并大幅回升天下民心！',
          tone: 'rational',
          chainBranch: 'resolved_relay',
          actions: [
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'large' },
            { type: 'FORTIFY_REGION', region: 'central', tier: 'medium' },
            { type: 'RELIEF_DISASTER', region: 'central', tier: 'medium' },
            { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'medium' },
          ],
          responseText: '陕晋官道快马复驰，屯田荒地重见青苗，流寇裹挟之饥民成群脱营归农，闯营势头骤衰！',
          chronicleText: '秦晋驿变连环案终结，帝整饬军邮快驿与招抚屯田，中原大定、民心回升。',
        },
        {
          id: 'ch_post_3_raid',
          label: '合围奇袭闯营粮道！敕秦军全线强攻剿贼、打出中兴军威！',
          stampText: '乘胜合围奇袭闯营粮道，一举荡平流氛！',
          description: '雷霆强攻流寇、大削贼势兼慑张献忠，天子威望大振！',
          tone: 'harsh',
          chainBranch: 'resolved_raid',
          actions: [
            { type: 'MILITARY_OPERATION', target: 'rebels', stance: 'attack', tier: 'large' },
            { type: 'ADJUST_GLOBAL', stat: 'rebelStrength', sign: -1, tier: 'medium' },
            { type: 'ADJUST_ZHANG_THREAT', delta: -10 },
            { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 7 },
          ],
          responseText: '秦军循旧驿卒探明的山间捷径长途奔袭，一把火烧尽闯营囤积的粮秣辎重，捷报飞传紫禁城，朝野沸腾！',
          chronicleText: '帝敕秦军奇袭焚毁闯营粮道，中原剿贼大捷，圣威赫然。',
        },
      ]
    }
  } else {
    // Rich generalized dynamic 3-stage arc for AI-emergent chains (ai_emergent_*) & any future templates!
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
      content = `${prevQuote}。历经 ${elapsed} 季博弈，「${chain.title}」终于迎来终局收官！如今大势已明：陛下既可借势立下永久新规、将此役战果化为大明长远红利，亦可顺势追赃充库以解燃眉边饷。请陛下御笔落印，为这桩连环大案画下句点！`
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
          responseText: `历时 ${elapsed} 季，连环大案完美收官！朝野上下无不叹服天子深谋远虑、终成大功！`,
          chronicleText: `历时 ${elapsed} 季，「${chain.title}」圆满定鼎，载入大明典章。`,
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
      ].filter((id): id is string => Boolean(servingMinister(state, id))),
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
    isAiGenerated: !!pending,
    content: reviewNote(state, chain, choices, !!evidence) +
      (sender.id === 'court_registry' ? content.replace('臣通政司', '通政司汇呈，') : content),
    groundTruth: pending ? { ...pending.groundTruth, involvedMinisterId: servingMinister(state, pending.groundTruth.involvedMinisterId)?.id } : {
      distortion,
      summary: `事件链「${chain.title}」第 ${stage}/${chain.maxStages} 回（当前分支：${chain.branchTag}，张力 ${chain.tension}）。`,
      region: chain.region,
      army: chain.army,
      involvedMinisterId: antagonist?.id,
      severity: stage === 3 ? 'large' : 'medium',
      recommendedActionHint: '结合前情抉择与东厂密查稳妥定案，本折结果将直接决定后续分支走势。',
    },
    audited: !!evidence,
    auditReport: evidence?.report ?? auditReport,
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
                content: `陛下，「${chain.title}」已至终回，如今利害尽呈御前，伏乞陛下力排众议一锤定音！`,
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
