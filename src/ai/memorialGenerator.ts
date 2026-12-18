import { buildFallbackMemorialFromSeed } from '../data/fallbackMemorials'
import { earlierOrders } from '../engine/petitionContinuity'
import { OFFICE_LABELS } from '../engine/dateUtils'
import {
  buildChainMemorialOffline,
  chainDuration,
  createAIEmergentChain,
  getDueEventChains,
} from '../engine/eventChains'
import { buildGroundTruthSeed } from '../engine/truthFactory'
import type {
  AIConfig,
  ArmyId,
  DistortionType,
  FactionId,
  GameState,
  GroundTruthFact,
  Memorial,
  MemorialEventChain,
  Minister,
  ReformId,
  ReformState,
  RegionId,
} from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import { formatMemoriesForPrompt, selectRelevantMemories } from './memory'
import {
  ACTION_CATALOG_PROMPT,
  ARMY_LABELS,
  DynamicMemorialSchema,
  REBEL_NODE_LABELS,
  REFORM_LABELS,
  REFORM_STATUS_LABELS,
  REGION_LABELS,
  SUPPLY_STATUS_LABELS,
  summarizeStateForPrompt,
} from './schemas'

const FACTION_LABELS: Record<FactionId, string> = {
  donglin: '东林清流',
  eunuch: '司礼厂卫',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

const CATEGORY_LABELS: Record<Memorial['category'], string> = {
  historical: '史实大案',
  fiscal: '户部财税',
  military: '军情边务',
  disaster: '灾荒民生',
  factional: '朝堂党争',
  diplomacy: '边疆款议',
  reform: '变法拉锯',
}

const DISTORTION_LABELS: Record<DistortionType, string> = {
  honest: '据实直陈',
  underreport_disaster: '粉饰瞒灾',
  inflate_victory: '虚报军功',
  embezzle_request: '浮冒请款',
  partisan_slander: '党争诬劾',
}

const REFORM_ORDER: ReformId[] = [
  'maritime_trade',
  'commercial_tax',
  'western_firearms',
  'clan_stipend_cut',
  'jingying_overhaul',
]

const ARMY_ORDER: ArmyId[] = ['guanning', 'qinjun', 'jingying', 'militia']

function getTroubledReforms(state: GameState): ReformState[] {
  if (!state.reforms) return []
  return REFORM_ORDER.map((id) => state.reforms[id])
    .filter((r): r is ReformState => Boolean(r && (r.status === 'pushing' || r.status === 'stalled')))
    .sort((a, b) => {
      if (b.resistance !== a.resistance) return b.resistance - a.resistance
      return b.progress - a.progress
    })
}

function buildContinuityHotspotsSection(state: GameState, focusReform?: ReformState): string {
  const lines: string[] = [`【已行旧旨】${earlierOrders(state)}`]

  // 1. Five Reforms status & high-resistance friction
  const troubled = getTroubledReforms(state)
  const enacted = state.reforms
    ? REFORM_ORDER.map((id) => state.reforms[id])
        .filter((r): r is ReformState => Boolean(r && r.status === 'enacted'))
        .map((r) => r.name || REFORM_LABELS[r.id])
    : []

  if (troubled.length > 0) {
    const reformLines = troubled.map((r) => {
      const risk =
        r.resistance >= 65
          ? '【极高阻力·罢市/哭庙/阳奉阴违高发】'
          : r.resistance >= 45
            ? '【阻力攀升·暗流涌动】'
            : '【阻力可控】'
      const star = focusReform?.id === r.id ? '★本折核心议题 ' : ''
      return `  - ${star}${r.name}（id:${r.id}，${REFORM_STATUS_LABELS[r.status]}，进度${r.progress}%，阻力${r.resistance}/100，已推${r.quartersActive}季，主要反对派:${FACTION_LABELS[r.opposingFaction]}/${r.opposingFaction}）${risk}`
    })
    lines.push(`【正在推进的变法与阻力热点】\n${reformLines.join('\n')}`)
  } else if (enacted.length > 0) {
    lines.push(`【已成法变法余波】已成法：${enacted.join('、')}（可描写新政落地后的地方反响、红利或残余旧派不甘）。`)
  } else {
    lines.push('【变法格局】五大变法尚未全面铺开，旧弊积重难返。')
  }

  // 2. Grain Canal lifeline & military supply
  const canal = Math.round(state.grainCanalHealth ?? 70)
  const canalState =
    canal < 45
      ? '危急（京师闹粮荒、秋赋缩水、京辽大军断粮掉士气）'
      : canal < 65
        ? '吃紧（河道淤塞与盗匪劫粮频发，京师粮价抬头）'
        : '尚通（江南粮船仍可北运）'
  const supplyAlerts = ARMY_ORDER.map((id) => state.armies[id])
    .filter((a) => Boolean(a && a.supplyStatus && a.supplyStatus !== 'supplied'))
    .map((a) => `${ARMY_LABELS[a.id]}(${SUPPLY_STATUS_LABELS[a.supplyStatus ?? 'supplied']})`)
  lines.push(
    `【江南漕运命脉与军粮补给】漕运健康度 ${canal}/100（${canalState}）；江南掌控${state.regions.jiangnan.control}/灾情${state.regions.jiangnan.disaster}，南京掌控${state.regions.nanjing.control}，中原掌控${state.regions.central.control}。${
      supplyAlerts.length > 0 ? `缺粮告警部队：${supplyAlerts.join('、')}。` : ''
    }`,
  )

  // 3. Rebel campaign route & cross-region troop deployments
  const rc = state.rebelCampaign
  const rebelText = rc
    ? `当前主锋抵「${REBEL_NODE_LABELS[rc.currentNode]}」（攻城进度 ${Math.round(rc.nodeProgress)}%，声势 ${Math.round(rc.momentum)}）；已陷重镇：${
        rc.nodesFallen.length > 0
          ? rc.nodesFallen.map((n) => REBEL_NODE_LABELS[n]).join(' → ')
          : '暂无重镇陷落'
      }`
    : `中原流寇声势 ${state.rebelStrength}`

  const inTransit = ARMY_ORDER.map((id) => state.armies[id])
    .filter((a) => Boolean(a?.inTransitTo))
    .map(
      (a) =>
        `${ARMY_LABELS[a.id]}正自${REGION_LABELS[a.region]}调往${REGION_LABELS[a.inTransitTo as RegionId]}（余${a.transitTurnsLeft ?? 1}季）`,
    )
  const frontlineRegions: RegionId[] = ['liaodong', 'jingji', 'central']
  const undefended = frontlineRegions.filter((rid) => {
    const stationed = ARMY_ORDER.some((aid) => {
      const a = state.armies[aid]
      return a && a.region === rid && !a.inTransitTo && a.strength >= 20
    })
    return !stationed
  })
  const deployExtras: string[] = []
  if (inTransit.length > 0) deployExtras.push(`在途调防：${inTransit.join('；')}`)
  if (undefended.length > 0) {
    deployExtras.push(`防务空虚战区：${undefended.map((r) => REGION_LABELS[r]).join('、')}`)
  }
  lines.push(
    `【流寇流窜路径与双线兵团布防】${rebelText}${
      deployExtras.length > 0 ? `；${deployExtras.join('；')}` : ''
    }。`,
  )

  // 4. Execution efficiency & recent chronicles/rescripts for cross-quarter serialization
  const effPct = Math.round((state.executionEfficiency ?? 1) * 100)
  if (effPct < 75) {
    lines.push(
      `【政令通达告警】当前朝堂政令通达率仅 ${effPct}%，内阁与地方阳奉阴违严重，下情上达多有遮掩拖延。`,
    )
  }

  const recentChronicles = state.chronicle
    .slice(0, 4)
    .map((c) => `- [${c.dateLabel}] ${c.text}`)
    .join('\n')
  const recentRescripts = state.customRescriptHistory
    .slice(0, 2)
    .map((r) => `- ${r.dateLabel} 御批《${r.memorialTitle}》：「${r.rescript}」${r.receipt ? `；当时实办 ${r.receipt}` : ''}`)
    .join('\n')

  if (recentChronicles || recentRescripts) {
    lines.push(
      `【近季朝局连续剧脉络（务必自然承接前因后果）】\n${recentChronicles}${
        recentRescripts ? `\n近季御笔手泽：\n${recentRescripts}` : ''
      }`,
    )
  }

  return lines.join('\n\n')
}

function formatSenderProfile(state: GameState, sender: Minister, involvedId?: string): string {
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '朝廷重臣'
  const rivalNames = (sender.rivals ?? [])
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
    .slice(0, 4)
    .map((m) => `${m.name}(${m.status === 'active' ? '在任' : m.status === 'executed' ? '已斩' : m.status})`)
  const allyNames = (sender.allies ?? [])
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
    .slice(0, 4)
    .map((m) => `${m.name}(${m.status === 'active' ? '在任' : m.status === 'executed' ? '已斩' : m.status})`)

  const parts = [
    `姓名：${sender.name}（id:${sender.id}，${senderTitle}，派系:${FACTION_LABELS[sender.faction]}/${sender.faction}，廉洁度:${sender.integrity}，忠诚:${sender.loyalty}）`,
    `性格：${sender.personality}`,
    `私心议程：${sender.agenda}`,
  ]
  if (sender.historicalQuote) {
    parts.push(`惯用语调参考：「${sender.historicalQuote}」`)
  }
  if (rivalNames.length > 0) parts.push(`政敌：${rivalNames.join('、')}`)
  if (allyNames.length > 0) parts.push(`同党：${allyNames.join('、')}`)
  if (involvedId && involvedId !== sender.id) {
    const involved = state.ministers[involvedId]
    if (involved) {
      parts.push(
        `折中涉事人物：${involved.name}（id:${involved.id}，派系:${FACTION_LABELS[involved.faction]}，能力:${involved.ability}，廉洁:${involved.integrity}）`,
      )
    }
  }
  return parts.join('\n')
}

/**
 * Layer 3b AI: Dynamic Memorial Event Chain Sequel Generator.
 * Takes an active multi-quarter MemorialEventChain with the player's FULL decision history
 * (including exact handwritten Custom Rescripts!) and generates the branching next chapter
 * (Stage 2/3 or Climax 3/3) with authentic Ming court continuity.
 */
export async function generateAIChainFollowUpMemorial(
  config: AIConfig,
  state: GameState,
  chain: MemorialEventChain,
  salt = 1,
): Promise<Memorial> {
  if (chain.lastReview || chain.evidence || chain.pendingGenerated || !isAIConfigured(config) || !config.layers.memorials) {
    return buildChainMemorialOffline(state, chain)
  }

  const sender =
    state.ministers[chain.leadMinisterId] ??
    Object.values(state.ministers).find((m) => m.status === 'active') ??
    Object.values(state.ministers)[0]
  const senderTitle = sender.office ? OFFICE_LABELS[sender.office] : '朝廷重臣'
  const antagonist = chain.antagonistMinisterId
    ? state.ministers[chain.antagonistMinisterId]
    : undefined

  const focusIds = [
    sender.id,
    sender.faction,
    ...(antagonist ? [antagonist.id, antagonist.faction] : []),
  ]
  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const continuitySection = buildContinuityHotspotsSection(state)

  const historyText =
    chain.history.length > 0
      ? chain.history
          .map(
            (h) =>
              `- 第 ${h.stage} 回（${h.dateLabel}）《${h.memorialTitle}》\n  陛下圣裁/朱批：「${h.playerDecision}」（分支标签：${h.branchTag}）\n  朝局结果：${h.outcomeSummary}`,
          )
          .join('\n')
      : '（本事件链刚刚开启第一回）'

  const isClimax = chain.currentStage >= chain.maxStages
  const prevStep = chain.history[chain.history.length - 1]

  const systemPrompt = `你是《崇祯模拟器》的【AI 动态奏折事件链总编剧】。
你正在续写一部跨季连载的大明政局连环大案——《${chain.title}》的第 ${chain.currentStage}/${chain.maxStages} 回${isClimax ? '（终章大结局）' : '（危机深化/分支演化）'}。

【事件链续写铁律】：
1. **必须正面承接玩家上一回的具体抉择或亲笔朱批！** 绝不另起炉灶，必须把上一回的决策后果、反噬、伏笔或意外收获自然展开，让玩家产生强烈的“蝴蝶效应”沉浸感！
2. 文风：半文言白话奏折（有晚明公文质感但畅达好读），结合【事件链前情记录】【大明朝局】【君臣长期记忆】与在场政敌派系关系。
3. 提供 2–3 个高博弈选项（每个选项带 1–4 条合法白名单动作与 \`chainBranch\` 分支标识如 "iron_fist"|"compromise"|"secret_probe"|"audit_reveal"|"resolved_legacy"），若本折藏有幕后隐情，请附 1 个 \`requiresAudited: true\` 的【密查解锁】选项！
4. ${isClimax ? '本回为事件链终章，请给出足以一锤定音、彻底解决或惨烈收场的终极抉择。' : '本回为中段承转，请将矛盾推向更高张力，为终章埋下明确悬念。'}

${ACTION_CATALOG_PROMPT}

请严格输出单个 JSON 对象（字段与动态奏折规范一致）：
{
  "title": "【连环案·${isClimax ? '终章' : `第${chain.currentStage}回`}】10-26字古风题名",
  "content": "140-300字半文言白话奏折正文（明确呼应前情抉择与当前分支）",
  "auditReport": "55-140字东厂/锦衣卫密折真相",
  "choices": [
    {
      "id": "ch_s${chain.currentStage}_1",
      "label": "简明选项标题",
      "stampText": "4-16字朱砂短批",
      "description": "一句话说明代价、收益与对后续分支的影响",
      "tone": "rational" | "harsh" | "compromise" | "impulsive" | "audit_reveal",
      "requiresAudited": false,
      "chainBranch": "分支标识",
      "actions": [ ... ],
      "responseText": "45-120字接旨反应",
      "chronicleText": "15-45字史官记述"
    }
  ]
}`

  const userPrompt = `【事件链档案】：《${chain.title}》（当前第 ${chain.currentStage}/${chain.maxStages} 回，当前分支：${chain.branchTag}，事件张力：${chain.tension}/100）
【实际历时】至下季共 ${chainDuration(chain, state.turn + 1)} 季，退回复核 ${chain.reviews?.filter(r => r.kind === 'return').length ?? 0} 次。不得按回次推算季数。
${chain.nextStagePrompt ? `【上回预埋悬念】：${chain.nextStagePrompt}` : ''}

【前情抉择脉络（务必直接承接！）】：
${historyText}

【当前大明朝局】：
${summarizeStateForPrompt(state)}

${continuitySection}

${memoriesSection}

【本折上奏官员】：
${formatSenderProfile(state, sender, antagonist?.id)}

请严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { useFastModel: true, jsonMode: true, temperature: 0.8, maxTokens: 1500 },
    )
    const parsed = DynamicMemorialSchema.parse(extractJsonObject(raw))
    return {
      id: `ai_chain_${chain.id}_s${chain.currentStage}_${Date.now()}_${salt}`,
      turn: state.turn,
      title: parsed.title,
      senderId: sender.id,
      senderName: sender.name,
      senderTitle,
      senderFaction: sender.faction,
      category: chain.category,
      urgency: isClimax ? 'crisis' : 'urgent',
      isHistorical: false,
      isAiGenerated: true,
      content: parsed.content,
      groundTruth: {
        distortion: isClimax ? 'honest' : 'partisan_slander',
        summary: `AI 事件链「${chain.title}」第 ${chain.currentStage}/${chain.maxStages} 回（承接分支：${chain.branchTag}）。`,
        region: chain.region,
        army: chain.army,
        involvedMinisterId: antagonist?.id ?? sender.id,
        severity: isClimax ? 'large' : 'medium',
        recommendedActionHint: '结合前情抉择与东厂密查定案，续写后续分支。',
      },
      audited: false,
      auditReport: parsed.auditReport,
      choices: parsed.choices,
      chainMeta: {
        chainId: chain.id,
        chainTitle: chain.title,
        stage: chain.currentStage,
        maxStages: chain.maxStages,
        previousSummary: prevStep
          ? `[${prevStep.dateLabel} · 第 ${prevStep.stage} 回] 圣裁「${prevStep.playerDecision}」→ ${prevStep.outcomeSummary}`
          : undefined,
        branchTag: chain.branchTag,
      },
      resolved: false,
    }
  } catch {
    return buildChainMemorialOffline(state, chain)
  }
}

export interface DynamicMemorialGenerationOutput {
  memorial: Memorial | null
  emergentChain?: MemorialEventChain
}

/**
 * Layer 3 AI: Truth-First Dynamic Memorial & Event Chain Generator.
 * Prioritizes continuing any due active MemorialEventChain; otherwise builds a fresh
 * Truth-First memorial that may optionally emit a `chainHook` to spawn an emergent multi-quarter arc.
 */
export async function generateAIDynamicMemorial(
  config: AIConfig,
  state: GameState,
  salt = 1,
): Promise<Memorial | null> {
  if (!isAIConfigured(config) || !config.layers.memorials) {
    return null
  }

  // 1. Prioritize continuing an active event chain due next quarter (or now)
  const upcomingChains = getDueEventChains(state, state.turn + 1)
  if (upcomingChains.length > 0) {
    const nextChain = upcomingChains[0]
    const alreadyQueued = state.pregeneratedMemorials.some(
      (m) => m.chainMeta?.chainId === nextChain.id && m.chainMeta?.stage === nextChain.currentStage,
    )
    if (!alreadyQueued) {
      return generateAIChainFollowUpMemorial(config, state, nextChain, salt)
    }
  }

  const seed = buildGroundTruthSeed(state, salt * 23)
  const senderTitle = seed.sender.office ? OFFICE_LABELS[seed.sender.office] : '朝廷重臣'
  const troubledReforms = getTroubledReforms(state)
  const leadReform = troubledReforms[0]

  // Support category: 'reform' both when emitted directly by truthFactory and when
  // an active high-resistance reform dominates court politics.
  const seedCategory: Memorial['category'] = seed.category as Memorial['category']
  let effectiveCategory: Memorial['category'] = seedCategory
  let effectiveUrgency: Memorial['urgency'] = seed.urgency
  let effectiveGroundTruth: GroundTruthFact = seed.groundTruth
  let focusReform: ReformState | undefined = seedCategory === 'reform' ? leadReform : undefined

  const shouldPromoteToReform =
    seedCategory !== 'reform' &&
    Boolean(leadReform) &&
    (leadReform.resistance >= 62 ||
      (leadReform.resistance >= 45 &&
        (seedCategory === 'fiscal' || seedCategory === 'factional'))) &&
    (state.turn + salt) % 2 === 0

  if (shouldPromoteToReform && leadReform) {
    effectiveCategory = 'reform'
    effectiveUrgency = leadReform.resistance >= 70 ? 'crisis' : 'urgent'
    focusReform = leadReform
    const opposingLabel = FACTION_LABELS[leadReform.opposingFaction]
    const reformSummary =
      seed.groundTruth.distortion === 'honest'
        ? `「${leadReform.name}」变法已推行 ${leadReform.quartersActive} 季（进度 ${leadReform.progress}%，阻力 ${leadReform.resistance}/100），${opposingLabel}暗中串联抗命，前线官吏掣肘严重，上奏人据实急陈变法危机。`
        : `围绕正在推进的「${leadReform.name}」变法（进度 ${leadReform.progress}%，阻力 ${leadReform.resistance}/100，反对派为${opposingLabel}），${seed.sender.name}借变法风波行「${DISTORTION_LABELS[seed.groundTruth.distortion]}」之实：${seed.groundTruth.summary}`
    effectiveGroundTruth = {
      ...seed.groundTruth,
      summary: reformSummary,
      severity: effectiveUrgency === 'crisis' ? 'large' : 'medium',
      recommendedActionHint: `可借 ADVANCE_REFORM（reform:"${leadReform.id}"）在强推(push)、妥协降阻(compromise)与暂缓(suspend)之间权衡；若密查揭破阻挠黑幕可顺势压降阻力`,
    }
  }

  const focusIds = [
    seed.sender.id,
    seed.sender.faction,
    ...(effectiveGroundTruth.involvedMinisterId ? [effectiveGroundTruth.involvedMinisterId] : []),
    ...(focusReform ? [focusReform.opposingFaction] : []),
  ]
  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const continuitySection = buildContinuityHotspotsSection(state, focusReform)

  const distortionGuide: Record<DistortionType, string> = {
    honest: '据实直陈，言辞恳切焦灼，逻辑自洽无破绽。',
    underreport_disaster:
      '粉饰太平、瞒报重灾为小旱，并在结尾夹带私货（如借口留银修城或恳请免派钦差），请埋入 1-2 处细微逻辑破绽供细心皇帝察觉。',
    inflate_victory:
      '虚报大捷、杀良冒功骗取赏银，夸大斩首数字却对敌将与战损语焉不详，字里行间透出急于讨赏的破绽。',
    embezzle_request:
      '借急务大肆虚报预算（如工料/转运/变法专款银两翻倍），哭穷要钱却不敢附明细账目，留出可被识破的破绽。',
    partisan_slander:
      '满口仁义礼法实则党同伐异、恶意弹劾政敌或借旧账攻讦新政，将公事夹杂私人恩怨，措辞捕风捉影。',
  }

  const canSuggestEmergentChain = (state.activeEventChains ?? []).filter((c) => !c.resolved).length < 2

  const systemPrompt = `你是《崇祯模拟器》的【明末春秋笔法连续剧奏折生成器】。
根据规则引擎给定的【真实底层事实包】、【失真策略】以及【变法/漕运/流寇战线/君臣长期记忆】，用**半文言白话**（有古风疏奏味但通顺易读，偶带克制的明末官场冷幽默）撰写一本与玩家过往抉择环环相扣的明末支线奏折，并配套东厂密查报告与 3 个高策略抉择。

【核心剧作与机制要求】：
1. **跨季连续剧感**：绝对不要写千篇一律的套话公文！必须主动钩连【君臣旧账与朝野长期记忆】、【近季朝局连续剧脉络】、正在推进的高阻力变法反扑、江南漕运危局、或流寇刚攻陷/逼近的重镇与防务空虚战区，让玩家读完顿感“这本折子正是我前几季抉择酿成的余波”！
2. **春秋笔法与可推理破绽**：若失真策略不是 honest，奏折正文必须用官场春秋笔法“包装谎言”并自然埋入 1–2 处可推理破绽，**绝不直接承认自己在说谎**；auditReport 则以【东厂密报】口吻一针见血揭穿真相（或证实清白）。
3. **选项结构**：提供 3 个 choices：
   - 第 1 个为稳妥/常规或强硬推进策略；
   - 第 2 个为折中/另辟蹊径或代价迥异的策略；
   - 若失真策略不是 honest，第 3 个必须是 requiresAudited: true、tone: "audit_reveal" 的【密查解锁】雷霆揭穿选项！
4. **善用新版高阶白名单动作**（每个 choice 的 actions 1–4 条，严禁编造字段）：
   - 当本折类别为「变法拉锯 (reform)」或涉及五大变法时，务必在选项中使用 ADVANCE_REFORM！
   - 当本折涉及前线空虚、流寇逼近重镇或关外告急时，可在合理选项中使用 REDEPLOY_ARMY！
   - 当本折涉及大运河淤塞、粮船被劫或江南护漕时，使用 ADJUST_GLOBAL (stat: "grainCanalHealth")！
   - 当某个严苛/阴险/戏剧化选项会引发君臣失信、替罪顶缸或强推变法宿怨时，可附带 1 条 RECORD_GRUDGE（weight 5–9）！
${
  canSuggestEmergentChain
    ? '5. **可选事件链钩子 (chainHook)**：若本折牵扯极佳的跨季悬念（如走私黑幕、贪腐窝案、变法串联），可附带 `chainHook: { title, nextStagePrompt }`，引擎将自动把它升级为三回连载的动态事件链！'
    : ''
}

${ACTION_CATALOG_PROMPT}

请严格输出单个 JSON 对象：
{
  "title": "10-28字古风奏折题名，如：江南巡按奏报商税清丈罢市疏",
  "content": "130-280字半文言白话奏折正文（自然承接旧账/变法/战线脉络）",
  "auditReport": "50-130字东厂/锦衣卫密折真相",
  "chainHook": { "title": "可选：12字以内连环案总标题", "nextStagePrompt": "可选：下一回悬念提示" },
  "choices": [
    {
      "id": "c1",
      "label": "简明选项标题",
      "stampText": "4-16字朱砂短批",
      "description": "一句话说明代价与效果",
      "tone": "rational" | "harsh" | "compromise" | "impulsive" | "audit_reveal",
      "requiresAudited": false,
      "chainBranch": "可选分支标签",
      "actions": [ ... ],
      "responseText": "40-110字接旨反应",
      "chronicleText": "15-45字史官记述"
    }
  ]
}`

  const userPrompt = `【当前大明朝局】：
${summarizeStateForPrompt(state)}

${continuitySection}

${memoriesSection}

【上奏官员档案】：
${formatSenderProfile(state, seed.sender, effectiveGroundTruth.involvedMinisterId)}

【本折定位】：类别 ${CATEGORY_LABELS[effectiveCategory]}（${effectiveCategory}），紧急度 ${effectiveUrgency}${
    focusReform
      ? `，核心变法：${focusReform.name}（reform id: ${focusReform.id}，进度 ${focusReform.progress}%，阻力 ${focusReform.resistance}/100）`
      : ''
  }
【底层客观真相（仅你知晓）】：${effectiveGroundTruth.summary}
【策略设计提示】：${effectiveGroundTruth.recommendedActionHint}
【失真写法指引】：${distortionGuide[effectiveGroundTruth.distortion]}

请严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { useFastModel: true, jsonMode: true, temperature: 0.78, maxTokens: 1500 },
    )
    const parsed = DynamicMemorialSchema.parse(extractJsonObject(raw))
    const built: Memorial = {
      id: `ai_mem_${state.turn}_${Date.now()}_${salt}`,
      turn: state.turn,
      title: parsed.title,
      senderId: seed.sender.id,
      senderName: seed.sender.name,
      senderTitle,
      senderFaction: seed.sender.faction,
      category: effectiveCategory,
      urgency: effectiveUrgency,
      isHistorical: false,
      isAiGenerated: true,
      content: parsed.content,
      groundTruth: effectiveGroundTruth,
      audited: false,
      auditReport: parsed.auditReport,
      choices: parsed.choices,
      resolved: false,
    }
    if (canSuggestEmergentChain && parsed.chainHook) {
      const emergent = createAIEmergentChain(state, built, parsed.chainHook)
      built.chainMeta = {
        chainId: emergent.id,
        chainTitle: emergent.title,
        stage: 1,
        maxStages: emergent.maxStages,
        branchTag: 'initial',
      }
      // Attach emergent chain metadata via non-enumerable or helper? Better: keep pure on Memorial
      // and store emergent hook in groundTruth.recommendedActionHint if needed, OR let caller call extractEmergentChainFromMemorial!
      ;(built as Memorial & { _emergentChain?: MemorialEventChain })._emergentChain = emergent
    }
    return built
  } catch {
    return buildFallbackMemorialFromSeed(state, seed, salt)
  }
}

export function extractEmergentChain(memorial: Memorial): MemorialEventChain | undefined {
  return (memorial as Memorial & { _emergentChain?: MemorialEventChain })._emergentChain
}
