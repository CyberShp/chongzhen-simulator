import { writtenPlan, type WrittenPlan } from './writtenOrders'
import { choiceBlockReason, deskChoices, evaluateCabinetDraft } from '../engine/cabinetDraft'
import { chainOrder } from '../engine/chainOrders'
import { fundingPreview } from '../engine/fundingPreview'
import type {
  ActionTier,
  AIConfig,
  GameState,
  Memorial,
  MemorialChoice,
  WhitelistedAction,
} from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import {
  affirmativeClauses,
  ambiguousDiscipline,
  conflictingOrders,
  decreeKey,
  detectReformCommands,
  disciplinaryMeasure,
  isAuditOnly,
  militaryAndRelief,
  requestsAudit,
  requestsDeferral,
  wantsApproval,
} from './decreeIntent'
import { formatMemoriesForPrompt, selectRelevantMemories } from './memory'
import {
  ACTION_CATALOG_PROMPT,
  ARMY_LABELS,
  PlayerDecreeActionSchema,
  REFORM_LABELS,
  REGION_LABELS,
  RescriptJudgmentSchema,
  sanitizePlayerDecreeActions,
  SHARED_MAGIC_CHEAT_PATTERN,
  summarizeStateForPrompt,
  type RescriptJudgment,
} from './schemas'

export interface RescriptJudgeResult {
  judgment: RescriptJudgment
  // Resolved from this memorial only, never from generated JSON.
  matchedChoice?: MemorialChoice
  plan?: WrittenPlan
  usedAI: boolean
  errorNote?: string
}

const MAGIC_CHEAT_PATTERN = SHARED_MAGIC_CHEAT_PATTERN

function matchTicket(state: GameState, memorial: Memorial, text: string): MemorialChoice | string | undefined {
  const key = decreeKey(text)
  if (!key) return
  if (memorial.id.startsWith('hist_wei_downfall_') && /^(?:逆产已入内帑)?(?:毋庸复抄|不再抄家|无须复抄|不必复抄)$/.test(key)) {
    return '不再抄家只及财物，魏忠贤仍在押。请另明示是否处决，原案未动。'
  }
  if (memorial.id.startsWith('hist_wei_downfall_') && /^(?:将)?(?:依律)?(?:处决|正法|处斩)魏忠贤$|^魏忠贤(?:依律)?正法$/.test(key)) {
    return memorial.choices.find(c => c.id === 'wei_execute_neitang' && c.stampText.includes('毋庸复抄'))
  }
  const choices = deskChoices(state, memorial)
  const matches = choices.filter((c) => decreeKey(c.stampText) === key || decreeKey(c.label) === key)
  if (matches.length > 1) return '数道签条同文，请写明要办的处置。'
  if (matches.length === 1) return matches[0]

  if (memorial.id.startsWith('palace_zheng_envoy_') && /郑芝龙/.test(key) && /授|封|任命/.test(key) && !/内帑/.test(key)) {
    if (/^(?:准|着)?(?:授|封|任命|敕封)郑芝龙(?:为)?(?:东南)?(?:海师重任|水师总兵|海师总兵|总兵)(?:推进开海|开海纳饷|征商助饷|开海征商助饷)$/.test(key)) {
      return choices.find(c => c.id === 'zheng_commission_fleet')
    }
    return '郑芝龙授职与开海所请尚未说清，请照录原签或另拟，整旨未发。'
  }
  if (memorial.id.startsWith('hist_shaanxi_post_') && /驿|裁东南/.test(key) && !/内帑|密查/.test(key)) {
    if (/^(?:准|着)?裁(?:撤)?(?:全国|天下)驿站$/.test(key)) return choices.find(c => c.id === 'post_cut_all')
    if (/^(?:只|仅|独)裁东南(?:驿站)?(?:保留|留|独留)(?:陕驿|西北驿站)(?:急赈陕西|赈济陕西|赈陕)$/.test(key)) {
      return choices.find(c => c.id === 'post_relief_shaanxi')
    }
  }
  const chain = chainOrder(memorial, text)
  if (chain) return chain
  const weiProbe = memorial.id.startsWith('hist_wei_probe_')
  let id: string | undefined
  if (/^(?:依|照|遵)(?:内阁|阁臣)?票拟(?:施行|办理)?$/.test(key)) {
    id = evaluateCabinetDraft(state, memorial).recommendedChoiceId ?? undefined
    if (!id) return '本折暂无可依的票拟，请明示处置。'
  } else if (wantsApproval(text) || /^(?:准(?:其|卿)?所请|如所请)$/.test(key)) {
    // Older saves have the original probe ID but lack requestedChoiceId.
    id = memorial.requestedChoiceId ?? (weiProbe ? 'wei_strike_now' : undefined)
    if (!id) return '本折原请不明，请写明具体处置或照录签条。若依内阁之议，可写「依票拟」。'
  } else if (weiProbe && /^(?:当庭|即刻)?准(?:其|卿|魏忠贤)?(?:辞职?|致仕|乞休)(?:夺印|夺其东厂印信)?$/.test(key)) {
    id = 'wei_strike_now'
  } else if (weiProbe && /^(?:温言|温旨|好言)?慰留(?:魏忠贤|暗布杀机)?$/.test(key)) {
    id = 'wei_lull'
  } else {
    return
  }
  const named = choices.filter(c => c.id === id)
  return named.length === 1 ? named[0] : '本折无可照办的对应签条，请另拟明旨。'
}

function revise(reason: string): RescriptJudgment {
  return { validity: 'valid', stampSummary: '请改拟', actions: [], ministerResponse: reason, chronicleNote: '' }
}

// Only a live signature can add script-only actions. The local money clauses
// retain their position around it. Never reconstruct an order from display text.
export function rescriptActions(result: RescriptJudgeResult): WhitelistedAction[] {
  const { plan, matchedChoice, judgment } = result
  if (!matchedChoice) return judgment.actions
  if (!plan) return matchedChoice.actions
  return [...plan.orders.slice(0, plan.ticketAt), ...matchedChoice.actions, ...plan.orders.slice(plan.ticketAt)]
}

// Local signatures and explicit transfers have already been matched before a
// model can be called. A generated verdict cannot add another treasury order
// or a death sentence that is missing from the player's confirmed instruction.
export function unrequestedAction(state: GameState, text: string, actions: WhitelistedAction[]) {
  const yes = affirmativeClauses(text)
  for (const action of actions) {
    if (action.type === 'TRANSFER_NEITANG_TO_TAICANG' ||
        (action.type === 'ALLOCATE_SILVER' && action.treasury === 'neitang' && action.direction === 'spend')) {
      return '未经明确旨意，不得动用内帑。请写明拨款数额及去向。'
    }
    if (action.type === 'DISCIPLINE_MINISTER' && action.measure === 'execute') {
      const id = action.ministerId ?? (action.office && state.offices[action.office])
      const person = id && state.ministers[id]
      if (!person || !yes.includes(person.name) || disciplinaryMeasure(yes) !== 'execute' ||
          conflictingOrders(text) || ambiguousDiscipline(text, Object.values(state.ministers).filter(m => yes.includes(m.name)).length)) {
        return '未核准人犯与刑名，整旨未发。请写清是否处决及人名。'
      }
    }
  }
}

export function judgeTicket(state: GameState, memorial: Memorial, text: string): RescriptJudgeResult | undefined {
  if (MAGIC_CHEAT_PATTERN.test(text)) return
  const matched = matchTicket(state, memorial, text)
  if (typeof matched === 'string') return { usedAI: false, judgment: revise(matched) }
  const plan = !matched ? writtenPlan(text, memorial, part => matchTicket(state, memorial, part)) : undefined
  if (typeof plan === 'string') return { usedAI: false, judgment: revise(plan) }
  const ticket = matched ?? plan?.ticket
  if (!ticket && !plan) return
  const result: RescriptJudgeResult = {
    matchedChoice: ticket, plan, usedAI: false,
    judgment: {
      validity: 'valid', stampSummary: plan ? text : ticket!.stampText,
      ministerResponse: ticket?.responseText ?? '户部依朱批顺序核办，钱粮收支开列如下。',
      chronicleNote: plan ? '帝御笔亲批「' + text + '」。' : ticket!.chronicleText,
      actions: plan?.orders ?? [],
    },
  }
  if (ticket) {
    const actions = rescriptActions(result)
    const blocked = choiceBlockReason(state, memorial, { ...ticket, actions }, plan?.ticketAt)
    if (blocked) {
      const reason = blocked.startsWith('太仓无银') ? fundingPreview(state, actions).join('') || blocked : blocked
      return { usedAI: false, judgment: revise(reason) }
    }
    const visible = ticket.actions.flatMap(a => {
      const parsed = PlayerDecreeActionSchema.safeParse(a)
      return parsed.success ? [parsed.data] : []
    })
    result.judgment.actions = plan
      ? [...plan.orders.slice(0, plan.ticketAt), ...visible, ...plan.orders.slice(plan.ticketAt)]
      : sanitizePlayerDecreeActions('valid', visible)
  }
  return result
}

/**
 * Deterministic local fallback parser so players can still write free-form rescripts
 * even when AI is disabled or unreachable.
 */
export function fallbackJudgeRescript(
  state: GameState,
  memorial: Memorial,
  rescriptText: string,
): RescriptJudgment {
  const original = rescriptText.trim()

  // Anti-cheat absurd / anachronistic detection even offline!
  if (MAGIC_CHEAT_PATTERN.test(original)) {
    return {
      validity: 'absurd_magic',
      stampSummary: '圣意难测·众臣惊愕',
      actions: [
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
      ],
      ministerResponse:
        '司礼监与户部尚书捧着朱批面面相觑，半晌方战战兢兢叩首泣奏：“陛下此语惊世骇俗，非臣下凡胎肉眼所能办到……太仓空空如也，纵有圣旨亦难凭空变出神兵利器与亿万雪花银，伏乞陛下保重龙体、明示可行方略！”',
      chronicleNote: `帝朱批「${original.slice(0, 18)}」，言辞奇谲，群臣惶惑莫能奉行。`,
    }
  }

  const ticket = judgeTicket(state, memorial, original)
  if (ticket) return ticket.judgment
  if (conflictingOrders(original)) return revise('旨意有歧义，请明确一项处置后再发。')
  if (requestsDeferral(original)) return revise('此折暂留御案，未发中旨。')
  const affirmative = affirmativeClauses(original)
  if (!affirmative) return revise('未发中旨。请明示要办的差事，或直接点选签条。')
  // An audit's subject is not a second order. “核查京营空饷” must not start a reform.
  const clauses = affirmative.split('，')
  const audit = clauses.some(requestsAudit)
  if (audit && !isAuditOnly(original)) return revise('请先单批密查，待呈报后再行裁决。')
  const txt = clauses.filter((clause) => !requestsAudit(clause)).join('，')

  const actions: WhitelistedAction[] = []
  const responseParts: string[] = []
  const named = Object.values(state.ministers).filter((m) => txt.includes(m.name))
  const targetMinisterId = named[0]?.id ?? memorial.groundTruth.involvedMinisterId ?? memorial.senderId

  // An investigation, an arrest and an execution are different instructions.
  // When the target is unclear, never punish the sender by default.
  const measure = disciplinaryMeasure(txt)
  if (measure) {
    if (audit || ambiguousDiscipline(original, named.length)) {
      return revise('请写明要处分的一名臣子。若须先查明案情，可单批「密查」。')
    }
    const minister = named[0]
    if (['dead', 'executed', 'defected'].includes(minister.status) || minister.availableFromTurn > state.turn) {
      return revise(`${minister.name}此时无法受处分，请核对臣籍。`)
    }
    actions.push({ type: 'DISCIPLINE_MINISTER', ministerId: minister.id, measure })
    const verb = { execute: '处决', confiscate: '抄没家产并收监', imprison: '收押', dismiss: '革职' }[measure]
    responseParts.push(`奉旨将${minister.name}${verb}。`)
  } else if (audit) {
    actions.push({ type: 'LAUNCH_SECRET_AUDIT', targetDesc: memorial.title.slice(0, 14) })
    responseParts.push('东厂与锦衣卫奉旨核查，本折密报呈御前。')
  }

  // 2. Grudge / scapegoat / broken promise recording
  if (/(顶缸|背锅|替罪|推罪)/.test(txt)) {
    actions.push({
      type: 'RECORD_GRUDGE',
      kind: 'scapegoat',
      involvedIds: [targetMinisterId, memorial.senderFaction],
      summary: `陛下朱批令臣下替罪顶缸（「${txt.slice(0, 24)}」），满朝文武暗生兔死狐悲之感。`,
      weight: 8,
    })
    actions.push({
      type: 'ADJUST_GLOBAL',
      stat: 'chillingEffect',
      sign: 1,
      tier: 'small',
    })
    responseParts.push('传旨太监念罢，殿下诸臣眼神骤冷，暗忖日后万不可再替圣上揽责顶缸。')
  } else if (/(毁约|反悔|食言|不算数)/.test(txt)) {
    actions.push({
      type: 'RECORD_GRUDGE',
      kind: 'broken_promise',
      involvedIds: [targetMinisterId, memorial.senderFaction],
      summary: `陛下御批翻脸改口（「${txt.slice(0, 24)}」），朝臣深感君心难测。`,
      weight: 7,
    })
    responseParts.push('内阁接旨后默然良久，皆暗叹圣意朝令夕改，臣下无所适从。')
  }

  // 3. Cross-region troop redeployment (REDEPLOY_ARMY)
  const order = militaryAndRelief(txt, memorial.groundTruth)
  if (!order) return revise('请分旨写清所调、所饷的一军或受赈的一地。')
  const { redeploy, fund, relieve } = order
  if (redeploy) {
    const currentRegion = state.armies[redeploy.army]?.region
    actions.push({
      type: 'REDEPLOY_ARMY',
      army: redeploy.army,
      destination: redeploy.destination,
    })
    const fromLabel = currentRegion ? REGION_LABELS[currentRegion] : '原驻地'
    const toLabel = REGION_LABELS[redeploy.destination]
    responseParts.push(
      `兵部火速发下金牌调令，着${ARMY_LABELS[redeploy.army]}自${fromLabel}拔营驰援${toLabel}（行军耗时一季），然阁臣私语${fromLabel}防务恐一时空虚。`,
    )
  }

  // 4. Multi-stage reforms (ADVANCE_REFORM)
  const reformCmds = detectReformCommands(txt, Boolean(redeploy || fund))
  for (const cmd of reformCmds) {
    actions.push({
      type: 'ADVANCE_REFORM',
      reform: cmd.reform,
      stance: cmd.stance,
      tier: cmd.tier,
    })
    const rName = REFORM_LABELS[cmd.reform]
    if (cmd.stance === 'suspend') {
      responseParts.push(`陛下敕令暂缓停办「${rName}」，既得利益派系暗松一口气，主战实干诸臣则黯然长叹。`)
    } else if (cmd.stance === 'compromise') {
      responseParts.push(`圣意折中缓推「${rName}」并酌情安抚异议，朝堂阻力略见松动。`)
    } else {
      responseParts.push(`陛下铁腕力推「${rName}」新政，旨意一下，朝野既震于圣威，阻挠暗流亦随之涌动。`)
      if (cmd.tier === 'large') {
        actions.push({
          type: 'RECORD_GRUDGE',
          kind: 'reform_clash',
          involvedIds: [memorial.senderId, memorial.senderFaction],
          summary: `陛下亲批强推「${rName}」（「${txt.slice(0, 20)}」），触动旧派利益，结下朝野宿怨。`,
          weight: 6,
        })
      }
    }
  }

  // 5. Grain Canal lifeline (grainCanalHealth)
  if (/(漕运|大运河|运河|粮船|疏浚|河道|护漕)/.test(txt) && !/(废漕|断漕|停运)/.test(txt)) {
    const canalTier: ActionTier = /(全力|大举|火速|严护)/.test(txt) ? 'large' : 'medium'
    actions.push({
      type: 'ALLOCATE_SILVER',
      treasury: 'taicang',
      direction: 'spend',
      tier: 'small',
      reason: '疏浚护漕',
    })
    actions.push({
      type: 'ADJUST_GLOBAL',
      stat: 'grainCanalHealth',
      sign: 1,
      tier: canalTier,
    })
    responseParts.push('漕运总督与沿河卫所火速领旨疏浚河道、增兵护卫粮船北上，京师粮价闻风微稳。')
  }

  // 6. Treasury, relief, army funding & classic policies
  if (relieve) {
    actions.push({
      type: 'RELIEF_DISASTER',
      region: relieve,
      tier: 'medium',
    })
    responseParts.push(`赈粮旨意星夜发往${REGION_LABELS[relieve]}，黎民稍见生机。`)
  }
  if (fund) {
    actions.push({
      type: 'FUND_ARMY',
      army: fund,
      tier: 'medium',
    })
    responseParts.push(`军饷拨付文书飞递${ARMY_LABELS[fund]}，将士士气微振。`)
  }
  if (/(减半|核减|三成|少拨)/.test(txt)) {
    actions.push({ type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' })
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 })
    responseParts.push('陛下精打细算核减开销，上奏官虽暗自撇嘴，却也不敢再漫天要价。')
  } else if (/(议和|缓兵|和谈)/.test(txt)) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true })
    responseParts.push('兵部密领款议机宜，诚惶诚恐嘱咐左右万勿走漏风声。')
  } else if (/(南迁|迁都南京|迁都金陵)/.test(txt) && !redeploy) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true })
    responseParts.push('留都筹备暗中启动，朝堂内外顿起阵阵微词。')
  } else if (/驳回|驳斥|驳奏|^驳$/.test(txt) && actions.length === 0) {
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 2 })
    actions.push({ type: 'FACTION_SHIFT', faction: memorial.senderFaction, stat: 'satisfaction', sign: -1, tier: 'small' })
    responseParts.push(`${memorial.senderName}接过驳回朱批，叩首退下。`)
  }

  if (!actions.length) return revise('司礼监未能辨明旨意，请改拟或点选内阁签条。')

  // Subtle historical-memory tremor in offline response when emperor has high chillingEffect or past executions
  const focusIds = [
    memorial.senderId,
    memorial.senderFaction,
    ...(memorial.groundTruth.involvedMinisterId ? [memorial.groundTruth.involvedMinisterId] : []),
  ]
  const topMem = selectRelevantMemories(state, focusIds, 1)[0]
  if (
    topMem &&
    (topMem.kind === 'execution' || topMem.kind === 'scapegoat' || state.chillingEffect >= 55)
  ) {
    responseParts.push(
      `（${memorial.senderName}犹记${topMem.dateLabel}「${topMem.summary}」之旧事，捧旨之时指尖微颤，更添几分谨小慎微。）`,
    )
  }

  const fiscalOverreach =
    state.fiscal.taicang <= 5 && (!!fund || !!relieve || /拨银|疏浚/.test(txt))

  const validity = fiscalOverreach ? 'overreach_fiscal' : 'valid'
  const safeParsed = actions
    .map((a) => PlayerDecreeActionSchema.safeParse(a))
    .filter((r) => r.success)
    .map((r) => r.data)

  return {
    validity,
    stampSummary: original.slice(0, 14) + (original.length > 14 ? '…' : ''),
    actions: sanitizePlayerDecreeActions(validity, safeParsed),
    ministerResponse: responseParts.join(' '),
    chronicleNote: `帝御笔亲批「${original}」。`,
  }
}

/**
 * Layer 1 AI: Translates the player's free-form imperial rescript into strictly validated
 * whitelisted engine actions while preventing cheating and delivering Ming-era immersion.
 */
export async function judgeCustomRescript(
  config: AIConfig,
  state: GameState,
  memorial: Memorial,
  rescriptText: string,
): Promise<RescriptJudgeResult> {
  const safeRescript = rescriptText.trim().slice(0, 180)
  // Pre-filter obvious prompt injection & anachronistic cheat attempts BEFORE invoking LLM
  if (MAGIC_CHEAT_PATTERN.test(safeRescript)) {
    return {
      judgment: fallbackJudgeRescript(state, memorial, safeRescript),
      usedAI: false,
    }
  }

  const ticket = judgeTicket(state, memorial, safeRescript)
  if (ticket) return ticket
  const localAudit = isAuditOnly(safeRescript)
  if (localAudit || requestsDeferral(safeRescript) || !isAIConfigured(config) || !config.layers.rescript) {
    return {
      judgment: fallbackJudgeRescript(state, memorial, safeRescript),
      usedAI: false,
    }
  }

  const focusIds = [
    memorial.senderId,
    memorial.senderFaction,
    ...(memorial.groundTruth.involvedMinisterId ? [memorial.groundTruth.involvedMinisterId] : []),
  ]
  const relevantMemories = selectRelevantMemories(state, focusIds, 5)

  const systemPrompt = `你是《崇祯模拟器》的【司礼监朱批裁决引擎】。
你的职责是将玩家（崇祯皇帝）亲手写的自由朱批，严格、公平、有历史代入感地转译为合法的游戏底层指令 JSON，并写出臣子接旨的半文言白话反应（严肃底色，关键处可带克制的明末冷幽默）。

【防作弊铁律】：
1. 绝对禁止玩家“嘴炮开挂”！如果玩家朱批试图凭空变出巨额白银、造现代武器（核弹/枪炮/坦克）、穿越知识开天眼、或一句话赐死皇太极/李自成，必须将 validity 设为 "absurd_magic"，actions 中只允许给少量扣威望/加刚愎（绝不给任何正面收益！），并在 ministerResponse 中以户部/阁臣惊恐婉拒或黑色幽默吐槽回应。
2. 如果玩家要求大肆拨银，但当前太仓和内帑都已见底，设 validity 为 "overreach_fiscal"，如实反映巧妇难为无米之炊。
3. 必须参考【奏折底层真相】，如果奏折本是谎言（瞒报灾情/杀良冒功/贪墨/党争诬陷），而玩家在朱批中敏锐识破或精准核查，应给予合理的正面裁决与奖励；若被糊弄则产生合理代价。
4. 严禁输出任何白名单之外的 action type 或非法字段！

【高阶政令精准转译指南】：
- **跨战区调兵**：若陛下令某军回援/移防/驰援某战区（如“令关宁军火速回援中原”“调秦军入卫京畿”），必须输出 REDEPLOY_ARMY，并在 ministerResponse 中点明调兵需时一季且原驻地防务空虚（拆东墙补西墙）的军情隐忧。
- **五大变法推阻**：若陛下指示推行、妥协或停办开海、江南商税清丈、西学火器农政、裁减宗禄、整顿京师三大营（如“强推江南商税清丈”“着停办宗禄裁撤”），必须优先输出 ADVANCE_REFORM（对应 reform 与 stance: push|compromise|suspend），而非直接一步到位。
- **江南漕运护航**：若陛下下旨疏浚运河、保粮船、护漕运，应结合拨银与 ADJUST_GLOBAL (stat: "grainCanalHealth")。
- **君臣旧账铭记**：若陛下朱批出现令人震撼的替罪顶缸、食言毁约、强硬变法冲突或极具个性的狂言，可追加 1 条 RECORD_GRUDGE（注：DISCIPLINE_MINISTER 执行诛杀/下狱/抄家时引擎会自动记账，无需重复 RECORD_GRUDGE）。
- **记忆呼应**：若【君臣旧账与朝野长期记忆】中存有皇帝往年杀臣、失信或顶缸旧案，且朝野寒心或政令通达率偏低，ministerResponse 应自然透出臣子的畏惧、阳奉阴违或暗中试探。

${ACTION_CATALOG_PROMPT}

请严格输出单个 JSON 对象，结构如下：
{
  "validity": "valid" | "overreach_fiscal" | "absurd_magic",
  "stampSummary": "提炼为4-12字朱砂短评印文",
  "actions": [ ...最多5条合法指令 ],
  "ministerResponse": "60-180字半文言白话，描写上奏大臣或六部接旨后的即时神态、应对或吐槽",
  "chronicleNote": "15-50字《明史》史官起居注记录"
}`

  const escapedRescript = safeRescript.replace(/[「」]/g, '"')
  const userPrompt = `【当前大明朝局】
${summarizeStateForPrompt(state)}

${formatMemoriesForPrompt(relevantMemories)}

【当前奏折】
标题：${memorial.title}
上奏人：${memorial.senderName}（${memorial.senderTitle}，id:${memorial.senderId}，派系:${memorial.senderFaction}）
正文：${memorial.content}
【底层真相（供裁判参考，玩家${memorial.audited ? '已通过厂卫密查知晓' : '尚未密查，可能不知'}）】：
失真类型：${memorial.groundTruth.distortion}
真相摘要：${memorial.groundTruth.summary}

【陛下亲笔朱批】：
「${escapedRescript}」

请严格按 JSON 格式裁决并回复。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.65, maxTokens: 950 },
    )
    const parsedJson = extractJsonObject(raw)
    const validated = RescriptJudgmentSchema.parse(parsedJson)
    const blocked = unrequestedAction(state, safeRescript, validated.actions)
    if (blocked) return { judgment: revise(blocked), usedAI: false }
    return {
      judgment: {
        ...validated,
        actions: sanitizePlayerDecreeActions(validated.validity, validated.actions),
      },
      usedAI: true,
    }
  } catch (err) {
    const fallback = fallbackJudgeRescript(state, memorial, safeRescript)
    return {
      judgment: fallback,
      usedAI: false,
      errorNote: err instanceof Error ? err.message : 'AI 解析失败，已自动降级为本地司礼监规则裁决',
    }
  }
}

