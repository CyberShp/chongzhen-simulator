import { capitalCollapse, weiRecord } from '../engine/endings'
import { formatImperialDate } from '../engine/dateUtils'
import { getScenarioDef, scenarioDuration } from '../engine/scenarios'
import type {
  AIConfig,
  GameState,
  GazetteItem,
  MemoryRecord,
  ReformId,
  ReformState,
} from '../engine/types'
import {
  callChatCompletion,
  extractJsonObject,
  isAIConfigured,
  streamChatCompletion,
} from './client'
import { formatMemoriesForPrompt, MEMORY_KIND_LABELS, selectRelevantMemories } from './memory'
import {
  GazetteSchema,
  REBEL_NODE_LABELS,
  REFORM_LABELS,
  REFORM_STATUS_LABELS,
  summarizeStateForPrompt,
} from './schemas'

const REFORM_ORDER: ReformId[] = [
  'maritime_trade',
  'commercial_tax',
  'western_firearms',
  'clan_stipend_cut',
  'jingying_overhaul',
]

const BIOGRAPHY_KIND_DRAMA: Record<MemoryRecord['kind'], number> = {
  execution: 4.5,
  scapegoat: 4.2,
  broken_promise: 3.6,
  secret_peace: 3.4,
  reform_clash: 3.0,
  factional_purge: 2.8,
  heroic_save: 2.6,
  custom_rescript: 2.4,
}

interface ReformHistorianSnapshot {
  enactedNames: string[]
  activeDetails: string[]
  highResistanceAlerts: string[]
  abortedNames: string[]
  promptSummary: string
}

function collectReformSnapshot(state: GameState): ReformHistorianSnapshot {
  const enactedSet = new Set<ReformId>()
  const enactedNames: string[] = []
  const activeDetails: string[] = []
  const highResistanceAlerts: string[] = []
  const abortedNames: string[] = []

  const addEnacted = (id: ReformId, label?: string) => {
    if (enactedSet.has(id)) return
    enactedSet.add(id)
    enactedNames.push(label || REFORM_LABELS[id])
  }

  if (state.reforms) {
    for (const id of REFORM_ORDER) {
      const r: ReformState | undefined = state.reforms[id]
      if (!r) continue
      const label = r.name || REFORM_LABELS[id]
      if (r.status === 'enacted') {
        addEnacted(id, label)
      } else if (r.status === 'pushing' || r.status === 'stalled') {
        const desc = `${label}（${REFORM_STATUS_LABELS[r.status]}，进度${r.progress}%，阻力${r.resistance}）`
        activeDetails.push(desc)
        if (r.resistance >= 60) {
          highResistanceAlerts.push(`${label}(阻力${r.resistance})`)
        }
      } else if (r.status === 'aborted') {
        abortedNames.push(label)
      }
    }
  }

  // Sync with legacy/direct fiscal flags in case a policy was toggled directly
  if (state.fiscal.maritimeTradeOpen) addEnacted('maritime_trade')
  if (state.fiscal.commercialTaxActive) addEnacted('commercial_tax')
  if (state.fiscal.westernFirearmsActive) addEnacted('western_firearms')
  if (state.fiscal.clanStipendCutActive) addEnacted('clan_stipend_cut')
  if (state.fiscal.jingyingOverhaulActive) addEnacted('jingying_overhaul')

  const parts: string[] = [
    `已成法变法（${enactedNames.length}/5）：${enactedNames.length > 0 ? enactedNames.join('、') : '尚无成法'}`,
  ]
  if (activeDetails.length > 0) parts.push(`拉锯推进中：${activeDetails.join('；')}`)
  if (abortedNames.length > 0) parts.push(`中途夭折/停办：${abortedNames.join('、')}`)

  return {
    enactedNames,
    activeDetails,
    highResistanceAlerts,
    abortedNames,
    promptSummary: parts.join('｜'),
  }
}

function describeRebelTrajectory(state: GameState): {
  fallenLabels: string[]
  currentLabel: string
  promptSummary: string
  biographyProse: string
} {
  const rc = state.rebelCampaign
  if (!rc) {
    return {
      fallenLabels: [],
      currentLabel: '中原',
      promptSummary: `中原流寇声势 ${state.rebelStrength}`,
      biographyProse:
        state.rebelStrength >= 60
          ? `中原流寇势焰日炽（声势 ${state.rebelStrength}），州县屡遭残破。`
          : `中原流寇尚在弹压之下（声势 ${state.rebelStrength}）。`,
    }
  }

  const fallenLabels = rc.nodesFallen.map((n) => REBEL_NODE_LABELS[n])
  const currentLabel = REBEL_NODE_LABELS[rc.currentNode]
  const prog = Math.round(rc.nodeProgress)
  const mom = Math.round(rc.momentum)

  const promptSummary =
    fallenLabels.length > 0
      ? `已攻陷重镇：${fallenLabels.join(' → ')}；主锋现逼近「${currentLabel}」（攻城进度 ${prog}%，声势 ${mom}）`
      : `尚无核心重镇陷落；流寇主锋现盘踞/逼近「${currentLabel}」（攻城进度 ${prog}%，声势 ${mom}）`

  let biographyProse: string
  if (fallenLabels.length > 0) {
    const reachedGate = rc.currentNode === 'beijing_gate' || rc.nodesFallen.includes('beijing_gate')
    biographyProse = `中原流寇势成燎原，先后攻陷${fallenLabels.join('、')}等 ${fallenLabels.length} 处重镇，${
      reachedGate
        ? `铁骑竟直抵${currentLabel}（攻城进度 ${prog}%），神京震动。`
        : `主锋直逼${currentLabel}（攻城进度 ${prog}%），中原板荡。`
    }`
  } else if (state.rebelStrength <= 28) {
    biographyProse = `中原流寇受挫敛迹，历年竟未陷一处核心重镇，仅余残部徘徊于${currentLabel}一带。`
  } else {
    biographyProse = `中原流寇屡扰${currentLabel}（攻城进度 ${prog}%），然赖边镇扼守，终未令核心重镇失守。`
  }

  return {
    fallenLabels,
    currentLabel,
    promptSummary,
    biographyProse,
  }
}

function describeExecutionEfficiency(state: GameState): {
  pct: number
  promptSummary: string
  biographyProse: string
} {
  const pct = Math.round((state.executionEfficiency ?? 1) * 100)
  if (pct >= 92) {
    return {
      pct,
      promptSummary: `政令通达率 ${pct}%（朝纲振肃，阁部地方奉行无滞）`,
      biographyProse: `朝堂政令通达率达 ${pct}%，枢密令行禁止，尚无严重阳奉阴违之弊。`,
    }
  }
  if (pct >= 72) {
    return {
      pct,
      promptSummary: `政令通达率 ${pct}%（尚可运转，间有门户掣肘推诿）`,
      biographyProse: `朝堂政令通达率为 ${pct}%，阁部虽勉力周转，然门户掣肘犹存。`,
    }
  }
  return {
    pct,
    promptSummary: `政令通达率仅 ${pct}%（内阁与地方阳奉阴违严重，诏令出紫禁城便大打折扣）`,
    biographyProse: `尤可叹者，朝堂政令通达率跌至 ${pct}%，内阁与地方阳奉阴违、门户倾轧，天子朱批出紫禁城便屡遭折损空转。`,
  }
}

/**
 * Selects the most dramatic long-term court memories across the entire reign
 * (prioritizing historical weight and dramatic kind rather than recency),
 * then returns them in chronological order for 《明史·毅宗本纪》 storytelling.
 */
function selectHistoricalDramaMemories(state: GameState, limit: number): MemoryRecord[] {
  const records = state.courtMemories ?? []
  if (records.length === 0 || limit <= 0) return []

  const scored = records.map((m) => ({
    mem: m,
    score: Math.max(1, Math.min(10, m.weight)) * 3.2 + (BIOGRAPHY_KIND_DRAMA[m.kind] ?? 2),
  }))

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score
    if (b.mem.weight !== a.mem.weight) return b.mem.weight - a.mem.weight
    return a.mem.turn - b.mem.turn
  })

  const seen = new Set<string>()
  const picked: MemoryRecord[] = []
  for (const item of scored) {
    if (seen.has(item.mem.id)) continue
    seen.add(item.mem.id)
    picked.push(item.mem)
    if (picked.length >= limit) break
  }

  return picked.sort((a, b) => a.turn - b.turn)
}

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

  const reforms = collectReformSnapshot(state)
  const rebel = describeRebelTrajectory(state)
  const efficiency = describeExecutionEfficiency(state)
  const canal = Math.round(state.grainCanalHealth ?? 70)
  const recentMemories = selectRelevantMemories(state, [], 4)

  const systemPrompt = `你是《崇祯模拟器》的【明末京报与民间舆论采集官】。
根据刚刚过去的季度政局、变法风波、流寇战线、政令通达率与君臣旧账，撰写 3–4 条极具明末市井烟火气与辛辣冷幽默的短评，分别来自「京师茶坊」「江南清议」「九边军谣」（涉及宫禁旧怨或密议时可用「宫禁密闻」）。

【选题抓手（优先直戳最戏剧化的真实现状）】：
- 若有新近成法或高阻力拉锯中的五大变法（东南开海、江南商税清丈、西学火器农政、裁减宗室禄米、整顿京师三大营），在「江南清议」或「京师茶坊」直写士绅罢市、宗室哭庙或新政红利！
- 若流寇已攻陷重镇（如洛阳、西安等）或主锋逼近京师，在「九边军谣」或「京师茶坊」写出百姓惊惶或童谣暗讽！
- 若朝堂政令通达率偏低（<72%）或江南漕运命脉吃紧（<55），辛辣吐槽“圣旨出了紫禁城便打五折”“运河断漕京城米价飞涨”！
- 若【君臣旧账与朝野长期记忆】存有诛杀重臣、替罪顶缸、食言毁约或御笔狂言，务必在茶坊闲话或「宫禁密闻」里借古讽今、翻出余波！

每条 20–65 字，半文言白话或带明末童谣/打油诗质感。输出单个 JSON 对象：
{
  "items": [
    { "source": "京师茶坊", "text": "..." },
    { "source": "江南清议", "text": "..." },
    { "source": "九边军谣", "text": "..." }
  ]
}`

  const userPrompt = `${summarizeStateForPrompt(state)}

【变法成法与阻力动态】：${reforms.promptSummary}
【流寇战线与已陷重镇】：${rebel.promptSummary}
【朝堂政令通达与漕运】：${efficiency.promptSummary}；江南漕运命脉 ${canal}/100${canal < 45 ? '（断漕告警）' : ''}

${formatMemoriesForPrompt(recentMemories)}

本季要闻：${recentEvents.join('；') || '诸事平稳，暗流涌动'}
最近三条起居注：${state.chronicle.slice(0, 3).map((c) => c.text).join('；')}`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { useFastModel: true, jsonMode: true, temperature: 0.85, maxTokens: 520 },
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
  const reforms = collectReformSnapshot(state)
  const rebel = describeRebelTrajectory(state)
  const efficiency = describeExecutionEfficiency(state)
  const dramaticMemories = selectHistoricalDramaMemories(state, 3)
  const canal = Math.round(state.grainCanalHealth ?? 70)

  const startTurn = getScenarioDef(state.scenarioId ?? 'tianqi_accession').startTurn
  const executedText =
    state.executedMinisterNames.length > 0
      ? `据史册，先后诛杀重臣 ${state.executedMinisterNames.join('、')} 等 ${state.executedMinisterNames.length} 人，朝野震悚。`
      : '史册未载诛杀重臣之事。'

  const policyNotes: string[] = []
  if (reforms.enactedNames.length > 0) {
    policyNotes.push(
      `先后成法「${reforms.enactedNames.join('」「')}」共 ${reforms.enactedNames.length} 项新政`,
    )
  }
  if (reforms.activeDetails.length > 0) {
    policyNotes.push(`尚有${reforms.activeDetails.slice(0, 2).join('、')}在阻力拉锯之中`)
  }
  if (reforms.abortedNames.length > 0) {
    policyNotes.push(`而「${reforms.abortedNames.join('」「')}」终因掣肘中途罢止`)
  }
  let policySentence = policyNotes.length > 0
    ? `临危变法，${policyNotes.join('，')}。`
    : '守成维艰，五大变法无一竟功。'
  if (state.secretPeaceActive) policySentence += '朝廷遣使与关外款议缓兵。'
  // A late start comes with southern reserves. They do not prove that this
  // emperor issued a relocation decree.
  if (state.southernPrep >= 55) policySentence += `留都筹备已达 ${state.southernPrep}%。`

  const canalSentence =
    canal < 45
      ? `大运河漕运命脉枯竭至 ${canal}/100，京辽屡陷粮荒。`
      : canal >= 75
        ? `江南漕运命脉尚保 ${canal}/100，粮船犹能北济神京。`
        : `江南漕运命脉余 ${canal}/100，转输颇为吃紧。`

  const dramaLines: string[] = []
  for (const m of dramaticMemories) {
    const kindLabel = MEMORY_KIND_LABELS[m.kind] ?? '朝野旧闻'
    dramaLines.push(`- [${m.dateLabel} · ${kindLabel}] ${m.summary}`)
  }
  if (state.customRescriptHistory.length > 0) {
    const quotes = state.customRescriptHistory
      .slice(0, 3)
      .map((r) => `「${r.rescript}」`)
      .join('、')
    dramaLines.push(`- [御笔手泽] 帝喜亲批奏章，起居注犹存其锋芒数则：${quotes}。`)
  }

  const dramaSection =
    dramaLines.length > 0
      ? `\n\n【名场面与君臣旧账考】\n${dramaLines.join('\n')}`
      : ''

  return `《明史 · 毅宗本纪》（御案实录版）

【本纪正文】
帝讳由检，光宗第五子也。天启七年秋八月即皇帝位，改明年为崇祯元年。初御极，内有逆珰专权，外有建奴窥边，兼以小冰河严灾迭起、陕豫赤地千里。

本卷自${formatImperialDate(startTurn)}起，迄于${formatImperialDate(state.turn)}，共推演 ${scenarioDuration(state)} 季。${policySentence}${rebel.biographyProse}${canalSentence}${efficiency.biographyProse}${executedText}终局之际，太仓存银 ${Math.round(state.fiscal.taicang)} 万两，内帑 ${Math.round(state.fiscal.neitang)} 万两，天下民心 ${state.peopleMorale}，后金压力 ${state.qingPressure}，中原流寇声势 ${state.rebelStrength}。${dramaSection}

【终局实录 · ${ending?.title ?? '未竟之业'}（${ending?.templeName ?? '明思宗'}）】
${ending?.summary ?? ''}

【史官赞曰】
${ending?.historicalEpitaph ?? '呜呼！明之亡非一日之故，然人主一念之差、用舍之际，岂不重哉！'}
帝勤政（${state.emperor.diligence}）而多疑（${state.emperor.suspicion}），威望（${state.emperor.prestige}）与朝野寒心（${state.chillingEffect}）并存。变法成法 ${reforms.enactedNames.length} 项，终局政令通达率 ${efficiency.pct}%。后之览者，当知大明一局，按倒葫芦起来瓢之苦也。`
}

/**
 * Layer 4b: Streams a bespoke classical-vernacular 《明史·毅宗本纪》 biography
 * reflecting the player's actual reign, completed reforms, rebel campaign route,
 * court execution efficiency, dramatic long-term court memories, and handwritten rescripts.
 */
export async function streamMingBiography(
  config: AIConfig,
  state: GameState,
  onDelta: (chunk: string) => void,
  onReset?: () => void,
): Promise<{ text: string; usedAI: boolean }> {
  if (!isAIConfigured(config) || !config.layers.historian) {
    const fallback = buildFallbackMingBiography(state)
    onReset?.()
    onDelta(fallback)
    return { text: fallback, usedAI: false }
  }

  const reforms = collectReformSnapshot(state)
  const rebel = describeRebelTrajectory(state)
  const efficiency = describeExecutionEfficiency(state)
  const canal = Math.round(state.grainCanalHealth ?? 70)
  const dramaticMemories = selectHistoricalDramaMemories(state, 6)

  const dramaticMemoriesText =
    dramaticMemories.length > 0
      ? dramaticMemories
          .map(
            (m) =>
              `- [${m.dateLabel}｜${MEMORY_KIND_LABELS[m.kind] ?? '朝野旧闻'}｜铭记度${m.weight}/10] ${m.summary}`,
          )
          .join('\n')
      : '（本局未积下重大君臣血怨旧账）'

  const keyChronicles = state.chronicle
    .slice(0, 28)
    .reverse()
    .map((c) => `[${c.dateLabel}] ${c.text}`)
    .join('\n')

  const customRescripts =
    state.customRescriptHistory.length > 0
      ? state.customRescriptHistory
          .slice(0, 6)
          .map((r) => `- ${r.dateLabel} 批《${r.memorialTitle}》：「${r.rescript}」（${r.validity}）${r.receipt ? `；当时实办 ${r.receipt}` : ''}`)
          .join('\n')
      : '（本局未留亲笔自由朱批）'

  const systemPrompt = `你是《明史》总纂史官，请为刚刚通关《崇祯模拟器》的玩家撰写一篇专属的《明史 · 毅宗本纪》与「史官赞曰」。
【风格与史料铁律】：
1. 采用“半文言史书笔法 + 犀利精准的历史洞察 + 结尾适度明末冷幽默”，读起来酣畅淋漓、极具收藏分享价值。
2. 必须紧密写入并评点以下 6 项真实史料（绝不空泛泛谈）：
   - 本局推演时长、达成的具体结局与庙号谥号；
   - **已完成变法清单**（及推进受阻/中途夭折的新政，点明新政如何改写或拖垮了大明国运）；
   - **流寇攻陷的重镇节点**与双线战局、江南漕运命脉；
   - **朝堂政令通达率**（点评诸臣究竟是令行禁止，还是阳奉阴违、门户倾轧让天子孤立无援）；
   - **最具戏剧性的 2–3 桩君臣旧账记忆**（如杀良将、令重臣顶缸、君王失信、变法激斗、秘密款议等，细写入【名场面与君臣旧账考】）；
   - 诛杀过的重臣名单，以及**务必引用 1–3 句玩家亲手写过的自由朱批原话**（若有的话）加以辛辣或慨叹点评！
3. 篇幅 500–850 字，分段清晰（包含【本纪正文】【名场面与君臣旧账考】【史官赞曰】三部分），不要输出 Markdown 代码块。`

  const userPrompt = `【达成结局】：${state.ending?.title}（${state.ending?.subtitle}）
【庙号谥号】：${state.ending?.templeName}
【终局实录】${state.ending?.summary ?? ''} 须依实录及最后战线写结局，防线崩溃不得擅补京师城破、入城战。
【本局起讫】：${formatImperialDate(getScenarioDef(state.scenarioId ?? 'tianqi_accession').startTurn)}至${formatImperialDate(state.turn)}（共推演 ${scenarioDuration(state)} 季）
【终局国势】：
${summarizeStateForPrompt(state)}

【已完成变法清单与变法成败】：
${reforms.promptSummary}（密议款和：${state.secretPeaceActive ? '曾启' : '未启'}；南迁筹备：${state.southernPrep}）

【流寇攻陷重镇与战线轨迹】：
${rebel.promptSummary}

【朝堂政令通达率与江南漕运命脉】：
${efficiency.promptSummary}；江南漕运命脉 ${canal}/100

【本局最具戏剧性君臣旧账录（按时序）】：
${dramaticMemoriesText}

【魏忠贤实况】${weiRecord(state)}。据实用词，交印、系狱或身故均不得写作伏诛。
【史册诛杀重臣录，含剧本开始前的旧事】：${state.executedMinisterNames.join('、') || '无一人被斩'}

【玩家亲笔自由朱批摘录】：
${customRescripts}

【本局重要起居注节选】：
${keyChronicles}

请挥毫撰写这篇独一无二的《明史 · 毅宗本纪》！`

  const cause = capitalCollapse(state)?.cause
  const checkFront = cause === 'central_rebel_collapse' || cause === 'liaodong_qing_collapse'
  try {
    const full = await streamChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      checkFront ? () => {} : onDelta,
      { temperature: 0.82, maxTokens: 1800 },
    )
    if (checkFront &&
        /城破钟鸣|京师(?:城破|陷落|失守|沦陷|已?陷)|攻破京师|广宁门(?:洞开|失守)|血战德胜门|闯军入京/.test(full)) {
      throw new Error('本纪所记入城战与终局实录不符')
    }
    if (checkFront) onDelta(full)
    return { text: full, usedAI: true }
  } catch {
    const fallback = buildFallbackMingBiography(state)
    onReset?.()
    onDelta(fallback)
    return { text: fallback, usedAI: false }
  }
}
