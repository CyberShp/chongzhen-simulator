import type { AIConfig, GameState, Memorial, WhitelistedAction } from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import {
  ACTION_CATALOG_PROMPT,
  RescriptJudgmentSchema,
  summarizeStateForPrompt,
  type RescriptJudgment,
} from './schemas'

export interface RescriptJudgeResult {
  judgment: RescriptJudgment
  usedAI: boolean
  errorNote?: string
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
  const magicPatterns =
    /(一亿|十亿|无限银|凭空变|核弹|原子弹|机关枪|加特林|坦克|飞机|导弹|天雷劈死|原地暴毙|皇太极死|李自成死|作弊|开挂)/i
  if (magicPatterns.test(txt)) {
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
  let responseParts: string[] = []

  if (/(杀|斩|凌迟|处死|正法)/.test(txt)) {
    actions.push({
      type: 'DISCIPLINE_MINISTER',
      ministerId: memorial.groundTruth.involvedMinisterId ?? memorial.senderId,
      measure: 'execute',
    })
    responseParts.push('锦衣卫轰然领旨，殿外一片死寂，百官无不股栗变色。')
  } else if (/(抄家|籍没|吐银|掏银|捐输)/.test(txt)) {
    actions.push({
      type: 'DISCIPLINE_MINISTER',
      ministerId: memorial.groundTruth.involvedMinisterId ?? memorial.senderId,
      measure: 'confiscate',
    })
    responseParts.push('钦差奉旨入府核查私产，抄出若干银两归入库房，朝野震动。')
  } else if (/(下狱|拿问|锦衣卫|密查|东厂|暗访)/.test(txt)) {
    actions.push({ type: 'LAUNCH_SECRET_AUDIT', targetDesc: memorial.title.slice(0, 14) })
    responseParts.push('东厂与锦衣卫领命星夜暗访核实，满朝文官神色各异。')
  }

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
  } else if (/(开海|商税)/.test(txt)) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'maritime_trade', value: true })
    responseParts.push('弛海禁征商税之旨一出，东南海商大喜而江南士林哗然。')
  } else if (/(议和|缓兵|和谈)/.test(txt)) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true })
    responseParts.push('兵部密领款议机宜，诚惶诚恐嘱咐左右万勿走漏风声。')
  } else if (/(南迁|金陵|南京)/.test(txt)) {
    actions.push({ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true })
    responseParts.push('留都筹备暗中启动，朝堂内外顿起阵阵微词。')
  } else if (/(准|照办|可行|恩准)/.test(txt) && actions.length === 0) {
    // Execute the first rational choice's actions
    const fallbackChoice = memorial.choices[0]
    if (fallbackChoice) {
      actions.push(...fallbackChoice.actions.slice(0, 3))
      responseParts.push(fallbackChoice.responseText)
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

  return {
    validity: state.fiscal.taicang <= 5 && /(发饷|赈灾|拨银)/.test(txt) ? 'overreach_fiscal' : 'valid',
    stampSummary: txt.slice(0, 14) + (txt.length > 14 ? '…' : ''),
    actions: actions.slice(0, 5),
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
  if (!isAIConfigured(config) || !config.layers.rescript) {
    return {
      judgment: fallbackJudgeRescript(state, memorial, rescriptText),
      usedAI: false,
    }
  }

  const systemPrompt = `你是《崇祯模拟器》的【司礼监朱批裁决引擎】。
你的职责是将玩家（崇祯皇帝）亲手写的自由朱批，严格、公平、有历史代入感地转译为合法的游戏底层指令 JSON，并写出臣子接旨的半文言白话反应（严肃底色，关键处可带克制的明末冷幽默）。

【防作弊铁律】：
1. 绝对禁止玩家“嘴炮开挂”！如果玩家朱批试图凭空变出巨额白银、造现代武器（核弹/枪炮/坦克）、穿越知识开天眼、或一句话赐死皇太极/李自成，必须将 validity 设为 "absurd_magic"，actions 中只允许给少量扣威望/加刚愎（绝不给任何正面收益！），并在 ministerResponse 中以户部/阁臣惊恐婉拒或黑色幽默吐槽回应。
2. 如果玩家要求大肆拨银，但当前太仓和内帑都已见底，设 validity 为 "overreach_fiscal"，如实反映巧妇难为无米之炊。
3. 必须参考【奏折底层真相】，如果奏折本是谎言（瞒报灾情/杀良冒功/贪墨/党争诬陷），而玩家在朱批中敏锐识破或精准核查，应给予合理的正面裁决与奖励；若被糊弄则产生合理代价。
4. 严禁输出任何白名单之外的 action type 或非法字段！

${ACTION_CATALOG_PROMPT}

请严格输出单个 JSON 对象，结构如下：
{
  "validity": "valid" | "overreach_fiscal" | "absurd_magic",
  "stampSummary": "提炼为4-12字朱砂短评印文",
  "actions": [ ...最多5条合法指令 ],
  "ministerResponse": "60-180字半文言白话，描写上奏大臣或六部接旨后的即时神态、应对或吐槽",
  "chronicleNote": "15-50字《明史》史官起居注记录"
}`

  const userPrompt = `【当前大明朝局】
${summarizeStateForPrompt(state)}

【当前奏折】
标题：${memorial.title}
上奏人：${memorial.senderName}（${memorial.senderTitle}，id:${memorial.senderId}，派系:${memorial.senderFaction}）
正文：${memorial.content}
【底层真相（供裁判参考，玩家${memorial.audited ? '已通过厂卫密查知晓' : '尚未密查，可能不知'}）】：
失真类型：${memorial.groundTruth.distortion}
真相摘要：${memorial.groundTruth.summary}

【陛下亲笔朱批】：
「${rescriptText}」

请严格按 JSON 格式裁决并回复。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.65, maxTokens: 900 },
    )
    const parsedJson = extractJsonObject(raw)
    const validated = RescriptJudgmentSchema.parse(parsedJson)
    return { judgment: validated, usedAI: true }
  } catch (err) {
    // Retry once gently or gracefully fallback
    const fallback = fallbackJudgeRescript(state, memorial, rescriptText)
    return {
      judgment: fallback,
      usedAI: false,
      errorNote: err instanceof Error ? err.message : 'AI 解析失败，已自动降级为本地司礼监规则裁决',
    }
  }
}
