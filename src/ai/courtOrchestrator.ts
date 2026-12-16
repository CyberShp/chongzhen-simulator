import { OFFICE_LABELS } from '../engine/dateUtils'
import type {
  ActiveAudience,
  AIConfig,
  AudienceMessage,
  GameState,
  Minister,
  WhitelistedAction,
} from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import {
  ACTION_CATALOG_PROMPT,
  AudienceDecreeSchema,
  AudienceRoundSchema,
  summarizeStateForPrompt,
} from './schemas'

function formatParticipants(state: GameState, participantIds: string[]): string {
  return participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
    .map((m) => {
      const title = m.office ? OFFICE_LABELS[m.office] : '入值重臣'
      const fearLevel = Math.round((state.emperor.suspicion * 0.5 + state.chillingEffect * 0.5) - m.loyalty * 0.3)
      return `- ${m.name}（id:${m.id}，${title}，派系:${m.faction}，能力:${m.ability}，廉洁:${m.integrity}，忠诚:${m.loyalty}，畏罪戒心:${fearLevel > 35 ? '极高，倾向明哲保身/甩锅' : '尚稳'}）
  性格：${m.personality}
  隐藏私心/议程：${m.agenda}`
    })
    .join('\n')
}

export async function runAudienceRound(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
): Promise<{
  newMessages: AudienceMessage[]
  usedAI: boolean
  errorNote?: string
}> {
  const participants = audience.participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))

  if (!isAIConfigured(config) || !config.layers.audience) {
    // Rich offline multi-minister fallback responses based on their real agendas!
    const replies: AudienceMessage[] = participants.slice(0, 2).map((m, idx) => {
      const scared = state.chillingEffect >= 55 || state.emperor.suspicion >= 65
      const toneLine = scared
        ? `（冷汗直流，连忙伏地）陛下圣明！臣万死不敢妄议，此事全凭圣裁，只是${m.agenda.slice(0, 22)}，望陛下体恤下情！`
        : idx === 0
          ? `回禀陛下，就「${emperorSpeech.slice(0, 14)}」一节，臣以为当务之急乃${m.agenda.slice(0, 26)}，不可听信他派浮言！`
          : `（斜睨同僚一眼，出班奏道）陛下切莫偏听偏信！眼下太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，若只顾空谈，恐误国事！臣愿再听圣谕。`
      return {
        id: `fb_aud_${Date.now()}_${idx}`,
        role: 'minister',
        speakerId: m.id,
        speakerName: m.name,
        speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
        faction: m.faction,
        mood: scared ? '噤若寒蝉，频频叩首' : idx === 0 ? '慨然陈词，暗藏机锋' : '皱眉反驳，互推干系',
        content: toneLine,
      }
    })
    return { newMessages: replies, usedAI: false }
  }

  const transcript = audience.messages
    .slice(-10)
    .map((m) => `${m.speakerName}${m.mood ? `（${m.mood}）` : ''}：${m.content}`)
    .join('\n')

  const systemPrompt = `你是《崇祯模拟器》的【乾清宫御前廷议多角色导演】。
你要同时精准扮演在场的 2–4 位明末历史重臣，在陛下（玩家）质询后，安排 2–3 位大臣轮番出班发言、暗中交锋、互相甩锅或犯颜直谏。

【扮演铁律】：
1. 文风：半文言白话，有明末朝堂质感但不拗口，可适度穿插官场冷幽默（例如东林爱惜羽毛绝不背黑锅、勋贵哭穷、奸滑首辅打太极）。
2. 每位大臣必须严格忠实于自己的【性格】【派系】【廉洁度】和【隐藏私心】。如果皇帝猜忌值或寒心值极高，怯懦/贪腐大臣会疯狂磕头甩锅、报喜不报忧；只有极忠廉者（如卢象升、刘宗周、王承恩、孙传庭）才敢顶撞说实话。
3. 严禁替皇帝说话，也不要给出系统数值说明。
4. speakerId 必须严格选自当前在场重臣的 id 列表。

输出单个 JSON 对象：
{
  "speeches": [
    {
      "speakerId": "在场某位大臣的id",
      "mood": "4-14字神态动作描写，如：额头渗汗，偷瞥首辅",
      "content": "35-140字极具个性的半文言白话朝堂发言"
    }
  ],
  "narratorHint": "可选：一句话点破殿中暗流或某臣破绽"
}`

  const userPrompt = `【廷议议题】：${audience.topic}
【背景】：${audience.context}
【当前大明朝局】：
${summarizeStateForPrompt(state)}

【在场重臣档案】：
${formatParticipants(state, audience.participantIds)}

【此前殿中对话】：
${transcript || '（廷议甫开，群臣静候圣问）'}

【陛下刚刚开口发问/斥责】：
「${emperorSpeech}」

请导演本轮 2–3 位重臣的精彩交锋，严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.82, maxTokens: 1000 },
    )
    const parsed = AudienceRoundSchema.parse(extractJsonObject(raw))
    const newMessages: AudienceMessage[] = parsed.speeches.map((sp, i) => {
      const m = state.ministers[sp.speakerId] ?? participants[i % participants.length]
      return {
        id: `ai_aud_${Date.now()}_${i}`,
        role: 'minister',
        speakerId: m.id,
        speakerName: m.name,
        speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
        faction: m.faction,
        mood: sp.mood,
        content: sp.content,
      }
    })
    if (parsed.narratorHint) {
      newMessages.push({
        id: `ai_hint_${Date.now()}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: parsed.narratorHint,
      })
    }
    return { newMessages, usedAI: true }
  } catch (err) {
    const fallback = await runAudienceRound(
      { ...config, enabled: false },
      state,
      audience,
      emperorSpeech,
    )
    return {
      ...fallback,
      errorNote: err instanceof Error ? err.message : 'AI 廷议调用失败，已切换本地对话',
    }
  }
}

export async function concludeAudienceByDecree(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  finalDecreeText: string,
): Promise<{
  outcomeSummary: string
  actions: WhitelistedAction[]
  chronicleNote: string
  usedAI: boolean
}> {
  if (!isAIConfigured(config) || !config.layers.audience) {
    const firstFallback = audience.fallbackDecrees[0]
    return {
      outcomeSummary:
        firstFallback?.outcomeText ??
        `众臣听罢陛下「${finalDecreeText.slice(0, 24)}」之圣裁，齐声山呼领旨退班。`,
      actions: firstFallback?.actions ?? [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 }],
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝亲断施行。`,
      usedAI: false,
    }
  }

  const transcript = audience.messages
    .map((m) => `${m.speakerName}：${m.content}`)
    .join('\n')

  const systemPrompt = `你是《崇祯模拟器》的【御前廷议裁决官】。
根据整场乾清宫廷议的辩论脉络，将皇帝的【最终圣裁】转译为严格合法的白名单指令 JSON，并撰写殿堂落幕结果与史官记述。
【防作弊规则】：严禁凭空生银或现代外挂；若圣裁荒诞则设 validity="absurd_magic" 且只扣威望。

${ACTION_CATALOG_PROMPT}

输出单个 JSON 对象：
{
  "validity": "valid" | "overreach_fiscal" | "absurd_magic",
  "outcomeSummary": "70-180字半文言白话，描写圣旨下达后诸臣众生相与即时政局震动",
  "actions": [ ...最多5条合法指令 ],
  "chronicleNote": "15-50字史官起居注"
}`

  const userPrompt = `【议题】：${audience.topic}
【当前大明朝局】：
${summarizeStateForPrompt(state)}

【廷议全程记录】：
${transcript}

【陛下最终拍板圣裁】：
「${finalDecreeText}」

请输出裁决 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.65, maxTokens: 900 },
    )
    const parsed = AudienceDecreeSchema.parse(extractJsonObject(raw))
    return {
      outcomeSummary: parsed.outcomeSummary,
      actions: parsed.actions,
      chronicleNote: parsed.chronicleNote,
      usedAI: true,
    }
  } catch {
    return concludeAudienceByDecree({ ...config, enabled: false }, state, audience, finalDecreeText)
  }
}
