import { formatImperialDate } from '../engine/dateUtils'
import type { AIConfig, GameState, GazetteItem } from '../engine/types'
import {
  callChatCompletion,
  extractJsonObject,
  isAIConfigured,
  streamChatCompletion,
} from './client'
import { GazetteSchema, summarizeStateForPrompt } from './schemas'

/**
 * Layer 4a: Asynchronous quarterly Jingbao / Dibao street & scholar rumors.
 */
export async function generateAIGazette(
  config: AIConfig,
  state: GameState,
  recentEvents: string[],
): Promise<GazetteItem[] | null> {
  if (!isAIConfigured(config) || !config.layers.historian) {
    return null
  }

  const systemPrompt = `你是《崇祯模拟器》的【明末京报与民间舆论采集官】。
根据刚刚过去的季度政局与皇帝举措，撰写 3 条极具明末市井烟火气与冷幽默的短评，分别来自「京师茶坊」「江南清议」「九边军谣」（也可偶尔含「宫禁密闻」）。
每条 20–55 字，半文言白话或带点明末童谣/讽刺打油诗质感，直戳玩家刚干的事（如加三饷、杀大臣、发内帑、开海税、欠饷等）。

输出单个 JSON 对象：
{
  "items": [
    { "source": "京师茶坊", "text": "..." },
    { "source": "江南清议", "text": "..." },
    { "source": "九边军谣", "text": "..." }
  ]
}`

  const userPrompt = `${summarizeStateForPrompt(state)}
本季要闻：${recentEvents.join('；') || '诸事平稳，暗流涌动'}
最近两条起居注：${state.chronicle.slice(0, 3).map((c) => c.text).join('；')}`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { useFastModel: true, jsonMode: true, temperature: 0.85, maxTokens: 420 },
    )
    const parsed = GazetteSchema.parse(extractJsonObject(raw))
    return parsed.items
  } catch {
    return null
  }
}

/**
 * Deterministic fallback biography when AI is disabled or fails.
 */
export function buildFallbackMingBiography(state: GameState): string {
  const ending = state.ending
  const executedText =
    state.executedMinisterNames.length > 0
      ? `在位期间，先后诛杀重臣 ${state.executedMinisterNames.join('、')} 等 ${state.executedMinisterNames.length} 人，朝野震悚。`
      : '在位期间慎用大辟，未轻杀股肱大臣。'

  const rescriptQuotes =
    state.customRescriptHistory.length > 0
      ? `\n\n帝喜亲笔朱批，起居注犹存其手泽数则，如「${state.customRescriptHistory
          .slice(0, 3)
          .map((r) => r.rescript.slice(0, 24))
          .join('」「')}」，皆可见其性情机锋。`
      : ''

  const policyNotes: string[] = []
  if (state.fiscal.maritimeTradeOpen) policyNotes.push('弛海禁以收番银')
  if (state.fiscal.commercialTaxActive) policyNotes.push('力排江南清议征商税')
  if (state.fiscal.westernFirearmsActive) policyNotes.push('重用徐光启一脉习泰西火器农政')
  if (state.secretPeaceActive) policyNotes.push('密遣使臣与关外款议缓兵')
  if (state.southernPrep >= 55) policyNotes.push('暗筹金陵留都以备南迁')

  const policySentence =
    policyNotes.length > 0
      ? `临危变法，尝${policyNotes.join('，')}。`
      : '守成维艰，屡加三饷以济边急。'

  return `《明史 · 毅宗本纪》（御案实录版）

帝讳由检，光宗第五子也。天启七年秋八月即皇帝位，改明年为崇祯元年。初御极，内有逆珰专权，外有建奴窥边，兼以小冰河严灾迭起、陕豫赤地千里。

帝在位凡 ${state.turn} 季（迄于${formatImperialDate(state.turn)}）。${policySentence}${executedText}终局之际，太仓存银 ${Math.round(state.fiscal.taicang)} 万两，内帑 ${Math.round(state.fiscal.neitang)} 万两，天下民心 ${state.peopleMorale}，后金压力 ${state.qingPressure}，中原流寇声势 ${state.rebelStrength}。${rescriptQuotes}

【终局实录 · ${ending?.title ?? '未竟之业'}】
${ending?.summary ?? ''}

史官赞曰：
${ending?.historicalEpitaph ?? '呜呼！明之亡非一日之故，然人主一念之差、用舍之际，岂不重哉！'}
帝勤政（${state.emperor.diligence}）而多疑（${state.emperor.suspicion}），威望（${state.emperor.prestige}）与朝野寒心（${state.chillingEffect}）交织十七载。后之览者，当知大明一局，按倒葫芦起来瓢之苦也。`
}

/**
 * Layer 4b: Streams a bespoke classical-vernacular 《明史·毅宗本纪》 biography
 * reflecting the player's actual reign, policies, executed ministers, and handwritten rescripts.
 */
export async function streamMingBiography(
  config: AIConfig,
  state: GameState,
  onDelta: (chunk: string) => void,
): Promise<{ text: string; usedAI: boolean }> {
  if (!isAIConfigured(config) || !config.layers.historian) {
    const fallback = buildFallbackMingBiography(state)
    onDelta(fallback)
    return { text: fallback, usedAI: false }
  }

  const keyChronicles = state.chronicle
    .slice(0, 28)
    .reverse()
    .map((c) => `[${c.dateLabel}] ${c.text}`)
    .join('\n')

  const customRescripts =
    state.customRescriptHistory.length > 0
      ? state.customRescriptHistory
          .slice(0, 6)
          .map((r) => `- ${r.dateLabel} 批《${r.memorialTitle}》：「${r.rescript}」（${r.validity}）`)
          .join('\n')
      : '（本局未留亲笔自由朱批）'

  const systemPrompt = `你是《明史》总纂史官，请为刚刚通关《崇祯模拟器》的玩家撰写一篇专属的《明史 · 毅宗本纪》与「史官赞曰」。
【风格要求】：
1. 采用“半文言史书笔法 + 犀利精准的历史洞察 + 结尾适度明末冷幽默”，读起来酣畅淋漓、极具收藏分享价值。
2. 必须紧密引用玩家本局的真实数据：在位时长、达成的具体结局与庙号、推行的关键改革（如开海/商税/火器/议和/南迁）、诛杀过的重臣名单，以及**务必引用 1–3 句玩家亲手写过的自由朱批原话**（若有的话）加以点评！
3. 篇幅 450–750 字，分段清晰（包含【本纪正文】【名场面考】【史官赞曰】三部分），不要输出 Markdown 代码块。`

  const userPrompt = `【达成结局】：${state.ending?.title}（${state.ending?.subtitle}）
【庙号谥号】：${state.ending?.templeName}
【止步时间】：${formatImperialDate(state.turn)}（共 ${state.turn} 季）
【终局国势】：
${summarizeStateForPrompt(state)}
【本局诛杀重臣录】：${state.executedMinisterNames.join('、') || '无一人被斩'}
【玩家亲笔自由朱批摘录】：
${customRescripts}
【本局重要起居注节选】：
${keyChronicles}

请挥毫撰写这篇独一无二的《明史 · 毅宗本纪》！`

  try {
    const full = await streamChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      onDelta,
      { temperature: 0.82, maxTokens: 1500 },
    )
    return { text: full, usedAI: true }
  } catch {
    const fallback = buildFallbackMingBiography(state)
    onDelta(fallback)
    return { text: fallback, usedAI: false }
  }
}
