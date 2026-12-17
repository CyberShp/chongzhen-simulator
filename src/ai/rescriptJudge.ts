import type {
  ActionTier,
  AIConfig,
  ArmyId,
  GameState,
  Memorial,
  ReformId,
  RegionId,
  WhitelistedAction,
} from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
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
  usedAI: boolean
  errorNote?: string
}

const MAGIC_CHEAT_PATTERN = SHARED_MAGIC_CHEAT_PATTERN

function detectRedeployCommand(
  txt: string,
  memorial: Memorial,
): { army: ArmyId; destination: RegionId } | null {
  const hasMoveVerb =
    /(调|回援|驰援|进驻|移防|南下|北上|入卫|赴援|抽调|增援|开拔|移师|勤王|西进|东援)/.test(txt)
  if (!hasMoveVerb) return null

  let destination: RegionId | null = null
  if (/(辽东|山海关|宁远|关外|锦州)/.test(txt)) destination = 'liaodong'
  else if (/(京畿|京师|北京|勤王|入卫|京城)/.test(txt)) destination = 'jingji'
  else if (/(中原|河南|陕西|洛阳|西安|陕豫|剿贼|剿寇)/.test(txt)) destination = 'central'
  else if (/(南京|金陵|留都|南直隶)/.test(txt)) destination = 'nanjing'
  else if (/(江南|苏杭|苏州|松江|东南)/.test(txt)) destination = 'jiangnan'

  if (!destination) return null

  let army: ArmyId | null = null
  if (/(关宁|辽东军|宁远军|吴三桂|山海兵)/.test(txt)) army = 'guanning'
  else if (/(秦军|陕军|潼关|孙传庭|剿匪军)/.test(txt)) army = 'qinjun'
  else if (/(京营|三大营|禁军|御林)/.test(txt)) army = 'jingying'
  else if (/(乡勇|团练|义勇|民壮)/.test(txt)) army = 'militia'
  else if (/(大军|兵马|边军|官军|精锐|部众)/.test(txt)) {
    army = memorial.groundTruth.army ?? 'guanning'
  }

  if (!army) return null
  return { army, destination }
}

function detectReformCommands(
  txt: string,
  isRedeploy: boolean,
): Array<{ reform: ReformId; stance: 'push' | 'compromise' | 'suspend'; tier: ActionTier }> {
  const matched: ReformId[] = []
  if (/(开海|海禁|海贸|番银|市舶)/.test(txt)) matched.push('maritime_trade')
  if (/(商税|清丈|田赋清丈|工商税|江南税)/.test(txt)) matched.push('commercial_tax')
  if (/(火器|西学|红夷|大炮|农政|天工|洋炮|佛郎机)/.test(txt)) matched.push('western_firearms')
  if (/(宗禄|宗室|亲王禄|藩王|裁禄|减禄)/.test(txt)) matched.push('clan_stipend_cut')
  if (
    /(京营|三大营|空饷)/.test(txt) &&
    (!isRedeploy || /(整顿|清查|空饷|裁汰|改制|核查|变法|革新|裁撤)/.test(txt))
  ) {
    matched.push('jingying_overhaul')
  }

  if (matched.length === 0) return []

  let stance: 'push' | 'compromise' | 'suspend' = 'push'
  if (/(停办|暂缓|停止|作罢|撤回|缓行|暂停|叫停|废止|罢停)/.test(txt)) {
    stance = 'suspend'
  } else if (/(妥协|安抚|折中|循序|体恤|让步|减阻|缓推|宽限|柔和)/.test(txt)) {
    stance = 'compromise'
  }

  let tier: ActionTier = 'medium'
  if (/(强推|严办|彻底|大举|全力|雷霆|死令|严令|不惜代价|铁腕)/.test(txt)) {
    tier = 'large'
  } else if (/(小试|试行|微调|略行|先试)/.test(txt)) {
    tier = 'small'
  }

  return matched.slice(0, 2).map((reform) => ({ reform, stance, tier }))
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
  const txt = rescriptText.trim()

  // Anti-cheat absurd / anachronistic detection even offline!
  if (MAGIC_CHEAT_PATTERN.test(txt)) {
    return {
      validity: 'absurd_magic',
      stampSummary: '圣意难测·众臣惊愕',
      actions: [
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
      ],
      ministerResponse:
        '司礼监与户部尚书捧着朱批面面相觑，半晌方战战兢兢叩首泣奏：“陛下此语惊世骇俗，非臣下凡胎肉眼所能办到……太仓空空如也，纵有圣旨亦难凭空变出神兵利器与亿万雪花银，伏乞陛下保重龙体、明示可行方略！”',
      chronicleNote: `帝朱批「${txt.slice(0, 18)}」，言辞奇谲，群臣惶惑莫能奉行。`,
    }
  }

  const actions: WhitelistedAction[] = []
  const responseParts: string[] = []
  const targetMinisterId = memorial.groundTruth.involvedMinisterId ?? memorial.senderId

  // 1. Minister discipline & intelligence
  if (/(杀|斩|凌迟|处死|正法)/.test(txt)) {
    actions.push({
      type: 'DISCIPLINE_MINISTER',
      ministerId: targetMinisterId,
      measure: 'execute',
    })
    responseParts.push('锦衣卫轰然领旨，殿外一片死寂，百官无不股栗变色。')
  } else if (/(抄家|籍没|吐银|掏银|捐输)/.test(txt)) {
    actions.push({
      type: 'DISCIPLINE_MINISTER',
      ministerId: targetMinisterId,
      measure: 'confiscate',
    })
    responseParts.push('钦差奉旨入府核查私产，抄出若干银两归入库房，朝野震动。')
  } else if (/(下狱|拿问|锦衣卫|密查|东厂|暗访)/.test(txt)) {
    actions.push({ type: 'LAUNCH_SECRET_AUDIT', targetDesc: memorial.title.slice(0, 14) })
    responseParts.push('东厂与锦衣卫领命星夜暗访核实，满朝文官神色各异。')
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
  const redeploy = detectRedeployCommand(txt, memorial)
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
  const reformCmds = detectReformCommands(txt, Boolean(redeploy))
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
  if (/(内帑|私房|私银)/.test(txt)) {
    actions.push({ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' })
    responseParts.push('户部闻圣上自发内帑救急，无不叩首感泣。')
  }
  if (/(赈灾|放粮|救灾|施粥)/.test(txt)) {
    actions.push({
      type: 'RELIEF_DISASTER',
      region: memorial.groundTruth.region ?? 'central',
      tier: 'medium',
    })
    responseParts.push('赈粮旨意星夜发往灾区，黎民稍见生机。')
  }
  if (/(发饷|补饷|军饷|犒军)/.test(txt)) {
    actions.push({
      type: 'FUND_ARMY',
      army: memorial.groundTruth.army ?? 'guanning',
      tier: 'medium',
    })
    responseParts.push('军饷拨付文书飞递边营，将士士气微振。')
  }
  if (/(减半|核减|三成|少拨)/.test(txt)) {
    actions.push({ type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'tiny' })
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 })
    responseParts.push('陛下精打细算核减开销，上奏官虽暗自撇嘴，却也不敢再漫天要价。')
  } else if (/(议和|缓兵|和谈)/.test(txt)) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true })
    responseParts.push('兵部密领款议机宜，诚惶诚恐嘱咐左右万勿走漏风声。')
  } else if (/(南迁|金陵|南京)/.test(txt) && !redeploy) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true })
    responseParts.push('留都筹备暗中启动，朝堂内外顿起阵阵微词。')
  } else if (/(准|照办|可行|恩准)/.test(txt) && actions.length === 0) {
    const eligibleChoice = memorial.choices.find(
      (c) =>
        (!c.requiresAudited || memorial.audited) &&
        !(c.blockedByHighSuspicion && state.emperor.suspicion >= 75),
    )
    if (eligibleChoice) {
      const safeChoiceActions = eligibleChoice.actions.filter(
        (a) => PlayerDecreeActionSchema.safeParse(a).success,
      )
      actions.push(...safeChoiceActions.slice(0, 3))
      responseParts.push(eligibleChoice.responseText)
    }
  } else if (/(驳|不准|留中|滚|休想)/.test(txt) && actions.length === 0) {
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 2 })
    actions.push({
      type: 'FACTION_SHIFT',
      faction: memorial.senderFaction,
      stat: 'satisfaction',
      sign: -1,
      tier: 'small',
    })
    responseParts.push(`${memorial.senderName}接过驳回朱批，面色铁青叩首退下。`)
  }

  if (actions.length === 0) {
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 })
    actions.push({ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 1 })
    responseParts.push(
      `司礼监恭谨誊录御批交内阁票拟施行。${memorial.senderName}捧读再三，叹道：“圣意渊深，臣当细细揣摩奉行。”（提示：配置 AI 接口后，可由大模型深度理解任意复杂朱批并生成专属朝臣博弈反应。）`,
    )
  }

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
      `（${memorial.senderName}犹记${topMem.dateLabel}「${topMem.summary.slice(0, 22)}」之旧事，捧旨之时指尖微颤，更添几分谨小慎微。）`,
    )
  }

  const tappedNeitang = /(内帑|私房|私银)/.test(txt) && state.fiscal.neitang >= 10
  const fiscalOverreach =
    !tappedNeitang && state.fiscal.taicang <= 5 && /(发饷|赈灾|拨银|疏浚)/.test(txt)

  const validity = fiscalOverreach ? 'overreach_fiscal' : 'valid'
  const safeParsed = actions
    .map((a) => PlayerDecreeActionSchema.safeParse(a))
    .filter((r) => r.success)
    .map((r) => r.data)

  return {
    validity,
    stampSummary: txt.slice(0, 14) + (txt.length > 14 ? '…' : ''),
    actions: sanitizePlayerDecreeActions(validity, safeParsed),
    ministerResponse: responseParts.join(' '),
    chronicleNote: `帝御笔亲批「${txt.slice(0, 26)}」。`,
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

  if (!isAIConfigured(config) || !config.layers.rescript) {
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

