import { buildFallbackMemorialFromSeed } from '../data/fallbackMemorials'
import { OFFICE_LABELS } from '../engine/dateUtils'
import { buildGroundTruthSeed } from '../engine/truthFactory'
import type { AIConfig, GameState, Memorial } from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import { ACTION_CATALOG_PROMPT, DynamicMemorialSchema, summarizeStateForPrompt } from './schemas'

/**
 * Layer 3 AI: Truth-First Dynamic Memorial Generator.
 * First builds a deterministic GroundTruthFact from the real GameState,
 * then asks the LLM to dress it in authentic Ming bureaucratic rhetoric ("春秋笔法")
 * with subtle detectable contradictions when distorted, plus an East Depot secret audit report.
 */
export async function generateAIDynamicMemorial(
  config: AIConfig,
  state: GameState,
  salt = 1,
): Promise<Memorial | null> {
  const seed = buildGroundTruthSeed(state, salt * 23)

  if (!isAIConfigured(config) || !config.layers.memorials) {
    return null
  }

  const senderTitle = seed.sender.office ? OFFICE_LABELS[seed.sender.office] : '朝廷重臣'
  const distortionGuide: Record<typeof seed.groundTruth.distortion, string> = {
    honest: '据实直陈，言辞恳切焦灼，逻辑自洽无破绽。',
    underreport_disaster:
      '粉饰太平、瞒报重灾为小旱，并在结尾夹带私货（如借口留银修城或恳请免派钦差），请埋入 1-2 处细微逻辑破绽供细心皇帝察觉。',
    inflate_victory:
      '虚报大捷、杀良冒功骗取赏银，夸大斩首数字却对敌将与战损语焉不详，字里行间透出急于讨赏的破绽。',
    embezzle_request:
      '借急务大肆虚报预算（如工料/转运银两翻倍），哭穷要钱却不敢附明细账目，留出可被识破的破绽。',
    partisan_slander:
      '满口仁义礼法实则党同伐异、恶意弹劾政敌，将公事夹杂私人恩怨，措辞捕风捉影。',
  }

  const systemPrompt = `你是《崇祯模拟器》的【明末春秋笔法奏折生成器】。
根据规则引擎给定的【真实底层事实包】与【失真策略】，用**半文言白话**（有古风疏奏味但通顺易读）撰写一本贴合当前战局/财政的明末奏折，并配套撰写东厂密查报告与 3 个合理选项。

【严格要求】：
1. 若失真策略不是 honest，奏折正文必须用官场春秋笔法“包装谎言”并自然埋入 1–2 处可推理破绽，**绝对不要直接承认自己在说谎**！
2. auditReport 必须以【东厂密报】口吻一针见血揭露真实情况（或证实清白）。
3. 提供 3 个 choices：第 1 个稳妥/常规选项，第 2 个硬朗/折中选项；若失真策略不是 honest，第 3 个必须是 requiresAudited: true、tone: "audit_reveal" 的【密查解锁】雷霆揭穿选项！
4. 每个 choice 的 actions 必须严格遵守白名单指令目录，每次最多 3 条。

${ACTION_CATALOG_PROMPT}

请严格输出单个 JSON 对象：
{
  "title": "10-28字古风奏折题名，如：陕西巡按奏报岁收尚可疏",
  "content": "120-260字半文言白话奏折正文",
  "auditReport": "50-120字东厂/锦衣卫密折真相",
  "choices": [
    {
      "id": "c1",
      "label": "简明选项标题",
      "stampText": "4-16字朱砂短批",
      "description": "一句话说明代价与效果",
      "tone": "rational" | "harsh" | "compromise" | "impulsive" | "audit_reveal",
      "requiresAudited": false,
      "actions": [ ... ],
      "responseText": "40-100字接旨反应",
      "chronicleText": "15-40字史官记述"
    }
  ]
}`

  const userPrompt = `【当前大明朝局】：
${summarizeStateForPrompt(state)}

【上奏官员】：${seed.sender.name}（id:${seed.sender.id}，${senderTitle}，派系:${seed.sender.faction}，廉洁度:${seed.sender.integrity}，性格:${seed.sender.personality}）
【类别】：${seed.category}，【紧急度】：${seed.urgency}
【底层客观真相（仅你知晓）】：${seed.groundTruth.summary}
【失真写法指引】：${distortionGuide[seed.groundTruth.distortion]}

请严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { useFastModel: true, jsonMode: true, temperature: 0.78, maxTokens: 1300 },
    )
    const parsed = DynamicMemorialSchema.parse(extractJsonObject(raw))
    return {
      id: `ai_mem_${state.turn}_${Date.now()}_${salt}`,
      turn: state.turn,
      title: parsed.title,
      senderId: seed.sender.id,
      senderName: seed.sender.name,
      senderTitle,
      senderFaction: seed.sender.faction,
      category: seed.category,
      urgency: seed.urgency,
      isHistorical: false,
      isAiGenerated: true,
      content: parsed.content,
      groundTruth: seed.groundTruth,
      audited: false,
      auditReport: parsed.auditReport,
      choices: parsed.choices,
      resolved: false,
    }
  } catch {
    return buildFallbackMemorialFromSeed(state, seed, salt)
  }
}
