import { TACTIC_METADATA } from '../engine/battles'
import { formatImperialDate } from '../engine/dateUtils'
import { getImperialMandate } from '../engine/mandates'
import { countEnactedReforms, REFORM_IDS } from '../engine/reforms'
import { getScenarioDef, scenarioDuration } from '../engine/scenarios'
import { historyForReport } from '../engine/turnResolver'
import type { BattleReportRecord, GameState, TurnSnapshot } from '../engine/types'
import { REBEL_NODE_LABELS, REBEL_ROUTE_ORDER, REGION_LABELS } from '../engine/warfare'
import type { ScrollExportKind } from '../store/gameStore'

export interface ScrollExportOptions {
  kind: ScrollExportKind
  maxChronicleEntries?: number
  includeCustomRescripts?: boolean
  includeMemories?: boolean
  includeChains?: boolean
  battleReportId?: string | null
}

export interface ScrollRenderMetrics {
  logicalWidth: number
  logicalHeight: number
  pixelWidth: number
  pixelHeight: number
  entryCount: number
  title: string
}

const VICTORY_TIER_META: Record<
  BattleReportRecord['outcome']['victoryTier'],
  { label: string; badge: string; accent: string }
> = {
  decisive_victory: { label: '大明大捷', badge: '大捷', accent: '#48b88a' },
  marginal_victory: { label: '苦战奏捷', badge: '险胜', accent: '#d8ab55' },
  stalemate: { label: '鏖战相持', badge: '相持', accent: '#c98a4a' },
  defeat: { label: '兵败告急', badge: '败绩', accent: '#d85549' },
}

const CHRONICLE_CAT_LABEL: Record<string, string> = {
  historical: '正史',
  decree: '御批',
  military: '军情',
  fiscal: '户部',
  personnel: '吏部',
  audience: '廷议',
  reform: '变法',
  gazette: '京报',
}

const CANVAS_TREND_CHART_HEIGHT = 282

interface CanvasTrendSeriesSpec {
  key: 'taicang' | 'peopleMorale' | 'qingPressure' | 'rebelStrength' | 'chillingEffect'
  label: string
  color: string
}

const CANVAS_TREND_SERIES: readonly CanvasTrendSeriesSpec[] = [
  { key: 'taicang', label: '太仓银', color: '#b67b14' },
  { key: 'peopleMorale', label: '天下民心', color: '#1d7a55' },
  { key: 'qingPressure', label: '后金压力', color: '#b72b22' },
  { key: 'rebelStrength', label: '流寇声势', color: '#c86919' },
  { key: 'chillingEffect', label: '朝野寒心', color: '#5b449e' },
]

/**
 * Samples up to maxPoints chronological key turning-point snapshots from turnHistory,
 * always keeping first/last turns plus major crises/peaks and filling largest timeline gaps.
 */
export function sampleTurnHistory(history: TurnSnapshot[], maxPoints = 8): TurnSnapshot[] {
  if (!Array.isArray(history) || history.length === 0) return []
  const target = Math.max(2, Math.floor(maxPoints))
  if (history.length <= target) return history.slice()

  const selected = new Set<number>([0, history.length - 1])

  const findExtremeIndex = (
    selector: (snap: TurnSnapshot) => number,
    mode: 'max' | 'min',
  ): number => {
    let bestIdx = 0
    let bestVal = selector(history[0])
    for (let i = 1; i < history.length; i += 1) {
      const val = selector(history[i])
      if ((mode === 'max' && val > bestVal) || (mode === 'min' && val < bestVal)) {
        bestVal = val
        bestIdx = i
      }
    }
    return bestIdx
  }

  const extremeCandidates = [
    findExtremeIndex((s) => s.qingPressure, 'max'),
    findExtremeIndex((s) => s.rebelStrength, 'max'),
    findExtremeIndex((s) => s.taicang, 'min'),
    findExtremeIndex((s) => s.peopleMorale, 'min'),
    findExtremeIndex((s) => s.taicang, 'max'),
    findExtremeIndex((s) => s.chillingEffect, 'max'),
  ]

  // Keep up to (target - 2) slots for extremes while preserving room for even timeline coverage
  const extremeLimit = Math.max(2, target - 2)
  for (const idx of extremeCandidates) {
    if (selected.size >= extremeLimit) break
    selected.add(idx)
  }

  // Fill remaining slots by bisecting the largest timeline gap
  while (selected.size < target) {
    const sorted = Array.from(selected).sort((a, b) => a - b)
    let bestGap = 0
    let insertIdx = -1
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const gap = sorted[i + 1] - sorted[i]
      if (gap > bestGap && gap > 1) {
        bestGap = gap
        insertIdx = Math.floor((sorted[i] + sorted[i + 1]) / 2)
      }
    }
    if (insertIdx < 0 || selected.has(insertIdx)) break
    selected.add(insertIdx)
  }

  return Array.from(selected)
    .sort((a, b) => a - b)
    .map((idx) => history[idx])
}

/**
 * Visually wraps CJK + ASCII prose into balanced lines based on display width units
 * (CJK char = 1.0 unit, ASCII = 0.56 unit), avoiding orphan leading punctuation.
 */
export function wrapCjkText(text: string, maxUnitsPerLine: number): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n')
  const lines: string[] = []
  const noLineStart = new Set(['，', '。', '、', '；', '：', '！', '？', '」', '』', '）', '》', '.', ',', '!', '?', ')'])

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('')
      continue
    }
    let current = ''
    let units = 0
    for (const ch of para) {
      const charUnits = ch.charCodeAt(0) > 0x7f ? 1 : 0.56
      if (units + charUnits > maxUnitsPerLine && current.length > 0 && !noLineStart.has(ch)) {
        lines.push(current)
        current = ch
        units = charUnits
      } else {
        current += ch
        units += charUnits
      }
    }
    if (current) lines.push(current)
  }

  return lines.length > 0 ? lines : ['']
}

export function resolveBattleReportForExport(
  state: GameState,
  battleReportId?: string | null,
): BattleReportRecord | null {
  const reports = state.battleReports ?? []
  if (battleReportId) {
    const found = reports.find((r) => r.id === battleReportId || r.battleId === battleReportId)
    if (found) return found
  }
  if (reports.length > 0) return reports[0]
  if (state.activeBattle?.resolved && state.activeBattle.result) {
    return {
      id: `active_${state.activeBattle.id}`,
      battleId: state.activeBattle.id,
      turn: state.turn,
      dateLabel: formatImperialDate(state.turn),
      title: state.activeBattle.title,
      subtitle: state.activeBattle.subtitle,
      theater: state.activeBattle.theater,
      enemyType: state.activeBattle.enemyType,
      enemyName: state.activeBattle.enemyName,
      outcome: state.activeBattle.result,
    }
  }
  return null
}

/**
 * Generates a rich Markdown archive for Chronicle, Reign Report, Battle Dispatch, or Ending Biography.
 */
export function buildExportMarkdown(
  state: GameState,
  options: ScrollExportOptions,
): string {
  const dateLabel = formatImperialDate(state.turn)
  const history = historyForReport(state)
  const scenario = getScenarioDef(state.scenarioId ?? 'tianqi_accession')
  const mandate = getImperialMandate(state.mandate)
  const enacted = countEnactedReforms(state)
  const effPct = Math.round((state.executionEfficiency ?? 0.85) * 100)

  if (options.kind === 'battle') {
    const rep = resolveBattleReportForExport(state, options.battleReportId)
    if (!rep) {
      return `# 大明兵部战报\n\n> 截至 ${dateLabel}，本局尚未爆发五大标志性会战。`
    }
    const tier = VICTORY_TIER_META[rep.outcome.victoryTier]
    const tactic = TACTIC_METADATA[rep.outcome.tactic]
    return [
      `# 《大明兵部八百里急递战报》—— ${rep.title}`,
      '',
      `> **战果定评**：${tier.label} ｜ **时间**：${rep.dateLabel}（第 ${rep.turn} 季）｜ **战区**：${REGION_LABELS[rep.theater]}`,
      `> **挂帅主将**：${rep.outcome.commanderName} ｜ **战法**：${tactic.label} ｜ **内臣监军**：${rep.outcome.eunuchSupervised ? '已遣司礼监监军' : '赐尚方宝剑专任'}`,
      `> **兵力对比**：大明官军 **${rep.outcome.mingPower}** vs ${rep.enemyName} **${rep.outcome.enemyPower}**`,
      '',
      `## 战局总评`,
      rep.outcome.summary,
      '',
      `## 三阶段战况实录`,
      ...rep.outcome.phases.map((p, idx) => `${idx + 1}. ${p}`),
      '',
      `## 战后朝局与边防后果`,
      ...rep.outcome.effectSummaries.map((e) => `- ${e}`),
      '',
      `---`,
      `*大明兵部职方司谨录 · 崇祯模拟器 V3.2*`,
    ].join('\n')
  }

  const maxEntries = options.maxChronicleEntries ?? 24
  const entries = state.chronicle.slice(0, maxEntries).reverse()
  const lines: string[] = [
    options.kind === 'ending' && state.ending
      ? `# 《明史 · 毅宗本纪》—— ${state.ending.title}`
      : options.kind === 'reign_report'
        ? `# 《大明治乱战报》—— ${dateLabel}`
        : `# 《大明崇祯朝起居注》—— 迄于 ${dateLabel}`,
    '',
    `> **剧本**：${scenario.title} ｜ **遗诏**：${mandate.title} ｜ **难度**：${state.difficulty === 'hell' ? '历史炼狱' : '历史压迫'}${state.ironman ? ' ｜ **铁人鉴证**' : ''}`,
    `> **推演**：共 ${scenarioDuration(state)} 季（${dateLabel}）｜ **成法变法**：${enacted}/5 ｜ **已决大战**：${(state.battleReports ?? []).length} 场`,
    '',
    `## 大明核心国势一览`,
    `- **太仓 / 内帑**：${Math.round(state.fiscal.taicang)} 万两 / ${Math.round(state.fiscal.neitang)} 万两（漏银率 ${Math.round(state.fiscal.corruptionRate * 100)}%）`,
    `- **民心 / 威望 / 龙体**：${state.peopleMorale} / ${state.emperor.prestige} / ${state.emperor.health}`,
    `- **猜忌 / 朝野寒心 / 政令通达**：${state.emperor.suspicion} / ${state.chillingEffect} / ${effPct}%`,
    `- **后金压力 / 流寇声势 / 江南漕运**：${state.qingPressure} / ${state.rebelStrength} / ${Math.round(state.grainCanalHealth ?? 70)}`,
    `- **流寇战线**：主锋抵「${REBEL_NODE_LABELS[state.rebelCampaign.currentNode]}」，已陷重镇：${
      state.rebelCampaign.nodesFallen.length > 0
        ? state.rebelCampaign.nodesFallen.map((n) => REBEL_NODE_LABELS[n]).join(' → ')
        : '尚无重镇陷落'
    }`,
    '',
    `## 五大变法进境`,
    ...REFORM_IDS.map((id) => {
      const r = state.reforms[id]
      const status =
        r.status === 'enacted'
          ? '已成法'
          : r.status === 'pushing'
            ? `推进中 ${r.progress}%（阻力 ${r.resistance}）`
            : r.status === 'stalled'
              ? `受阻停滞 ${r.progress}%`
              : '未启'
      return `- **${r.name}**：${status}`
    }),
  ]

  if (options.kind === 'ending' && state.ending) {
    lines.push(
      '',
      `## 终局评赞 · ${state.ending.title}（${state.ending.templeName}）`,
      state.aiBiography || state.ending.historicalEpitaph || state.ending.summary,
    )
  }

  if (
    (options.kind === 'reign_report' || options.kind === 'ending') &&
    history.length >= 2
  ) {
    const sampled = sampleTurnHistory(history, 8)
    lines.push(
      '',
      `## 历季国运关键拐点（共录 ${history.length} 季，摘录 ${sampled.length} 处）`,
      '',
      '| 纪年（季次） | 太仓银（万两） | 天下民心 | 后金压力 | 流寇声势 | 朝野寒心 | 江南漕运 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...sampled.map(
        (s) =>
          `| ${s.dateLabel}（第${s.turn}季） | ${Math.round(s.taicang)} | ${Math.round(s.peopleMorale)} | ${Math.round(s.qingPressure)} | ${Math.round(s.rebelStrength)} | ${Math.round(s.chillingEffect)} | ${Math.round(s.grainCanalHealth)} |`,
      ),
    )
  }

  if (options.includeChains !== false && (state.activeEventChains ?? []).length > 0) {
    lines.push('', `## 跨季连环事件链`)
    for (const ch of state.activeEventChains ?? []) {
      lines.push(
        `- **《${ch.title}》**（${ch.dismissed ? '奉旨撤案' : ch.resolved ? '已定案' : `第 ${ch.currentStage}/${ch.maxStages} 回进行中`}，张力 ${ch.tension}）`,
      )
    }
  }

  if ((state.battleReports ?? []).length > 0) {
    lines.push('', `## 重大决战实录`)
    for (const b of state.battleReports ?? []) {
      lines.push(
        `- **[${b.dateLabel}] ${b.title}**（${VICTORY_TIER_META[b.outcome.victoryTier].label} · ${b.outcome.commanderName} · 明 ${b.outcome.mingPower} vs 敌 ${b.outcome.enemyPower}）`,
      )
    }
  }

  if (options.includeCustomRescripts !== false && state.customRescriptHistory.length > 0) {
    lines.push('', `## 帝王亲笔朱批摘录`)
    for (const r of state.customRescriptHistory.slice(0, 8)) {
      lines.push(`- **[${r.dateLabel}] 《${r.memorialTitle}》**：「${r.rescript}」`)
    }
  }

  if (options.includeMemories && (state.courtMemories ?? []).length > 0) {
    lines.push('', `## 君臣旧账录`)
    for (const m of (state.courtMemories ?? []).slice(0, 8)) {
      lines.push(`- **[${m.dateLabel} · 权重 ${m.weight}/10]** ${m.summary}`)
    }
  }

  lines.push('', `## 史官起居注编年（节选 ${entries.length} 则）`)
  for (const c of entries) {
    lines.push(`- **[${c.dateLabel}]** ${c.isCustomRescript ? '【亲笔朱批】' : ''}${c.text}`)
  }

  lines.push('', `---`, `*大明太史院谨录 · 崇祯模拟器 V3.2*`)
  return lines.join('\n')
}

/**
 * Generates a concise copy-ready share snippet for social apps / chat groups.
 */
export function buildShareSummaryText(
  state: GameState,
  options: ScrollExportOptions,
): string {
  const dateLabel = formatImperialDate(state.turn)
  const enacted = countEnactedReforms(state)
  const effPct = Math.round((state.executionEfficiency ?? 0.85) * 100)

  if (options.kind === 'battle') {
    const rep = resolveBattleReportForExport(state, options.battleReportId)
    if (rep) {
      const tier = VICTORY_TIER_META[rep.outcome.victoryTier]
      return `【崇祯模拟器 · 兵部战报】${rep.dateLabel}「${rep.title}」${tier.label}！主帅 ${rep.outcome.commanderName}（明军 ${rep.outcome.mingPower} vs ${rep.enemyName} ${rep.outcome.enemyPower}）— ${rep.outcome.summary}`
    }
  }

  const head =
    state.ending
      ? `【崇祯模拟器 · 终局战报】达成「${state.ending.title}」（${state.ending.templeName}），迄于 ${dateLabel}（推演 ${scenarioDuration(state)} 季）`
      : `【崇祯模拟器 · 大明起居注】迄于 ${dateLabel}（推演 ${scenarioDuration(state)} 季）`

  return `${head}${state.ironman ? ' [铁人鉴证]' : ''}｜太仓 ${Math.round(state.fiscal.taicang)} 万｜民心 ${state.peopleMorale}｜清压 ${state.qingPressure} / 寇势 ${state.rebelStrength}｜漕运 ${Math.round(state.grainCanalHealth ?? 70)}｜政令 ${effPct}%｜变法成法 ${enacted}/5｜诛臣 ${state.executedMinisterNames.length} 人`
}

function computeCanvasLogicalHeight(
  state: GameState,
  options: ScrollExportOptions,
): { height: number; entryCount: number; title: string } {
  if (options.kind === 'battle') {
    const rep = resolveBattleReportForExport(state, options.battleReportId)
    if (!rep) return { height: 760, entryCount: 0, title: '兵部决战战报' }
    const phaseLines = rep.outcome.phases.reduce(
      (sum, p) => sum + wrapCjkText(p, 36).length * 24 + 26,
      0,
    )
    const effectRows = Math.ceil(Math.max(1, rep.outcome.effectSummaries.length) / 2) * 34
    return {
      height: Math.max(820, 490 + phaseLines + effectRows + 120),
      entryCount: rep.outcome.phases.length,
      title: rep.title,
    }
  }

  const hasTrendChart =
    (options.kind === 'reign_report' || options.kind === 'ending') &&
    historyForReport(state).length >= 2
  const trendHeight = hasTrendChart ? CANVAS_TREND_CHART_HEIGHT : 0

  if (options.kind === 'ending') {
    const bioText = state.aiBiography || state.ending?.historicalEpitaph || state.ending?.summary || ''
    const bioLines = wrapCjkText(bioText, 38)
    const height = Math.max(980 + trendHeight, 560 + trendHeight + bioLines.length * 25 + 160)
    return {
      height,
      entryCount: bioLines.length,
      title: state.ending ? `明史本纪·${state.ending.title}` : '大明治乱本纪',
    }
  }

  if (options.kind === 'reign_report') {
    const battles = (state.battleReports ?? []).slice(0, 5)
    const chains = (state.activeEventChains ?? []).slice(0, 4)
    const highlights = state.chronicle.slice(0, 6)
    const height =
      690 +
      trendHeight +
      battles.length * 46 +
      chains.length * 40 +
      highlights.reduce(
        (sum, c) => sum + wrapCjkText(`[${c.dateLabel}] ${c.text}`, 36).length * 22 + 16,
        0,
      ) +
      150
    return {
      height: Math.max(960 + trendHeight, height),
      entryCount: highlights.length,
      title: `大明治乱战报·${formatImperialDate(state.turn)}`,
    }
  }

  // Default: Chronicle Long Scroll
  const maxEntries = options.maxChronicleEntries ?? 18
  const entries = state.chronicle.slice(0, maxEntries)
  let h = 510 // masthead + KPI grid + reforms ribbon
  for (const c of entries) {
    const lines = wrapCjkText(c.text, 35)
    h += lines.length * 23 + 30
  }
  if (options.includeCustomRescripts !== false && state.customRescriptHistory.length > 0) {
    h += 54
    for (const r of state.customRescriptHistory.slice(0, 4)) {
      h += wrapCjkText(`${r.memorialTitle}：「${r.rescript}」`, 36).length * 21 + 22
    }
  }
  if (options.includeMemories && (state.courtMemories ?? []).length > 0) {
    h += 54
    for (const m of (state.courtMemories ?? []).slice(0, 4)) {
      h += wrapCjkText(m.summary, 36).length * 21 + 22
    }
  }
  h += 130 // footer colophon
  return {
    height: Math.max(880, h),
    entryCount: entries.length,
    title: `大明起居注·${formatImperialDate(state.turn)}`,
  }
}

export function estimateScrollMetrics(
  state: GameState,
  options: ScrollExportOptions,
): ScrollRenderMetrics {
  const logicalWidth = 860
  const { height, entryCount, title } = computeCanvasLogicalHeight(state, options)
  return {
    logicalWidth,
    logicalHeight: height,
    pixelWidth: logicalWidth * 2,
    pixelHeight: height * 2,
    entryCount,
    title,
  }
}

function drawSealStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lines: string[],
  bgColor = '#9b241d',
  textColor = '#fcf0db',
): void {
  ctx.save()
  ctx.fillStyle = bgColor
  ctx.strokeStyle = '#d49a6a'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 4)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = textColor
  ctx.font = '700 15px "Noto Serif SC", "Songti SC", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lineH = h / (lines.length + 0.4)
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x + w / 2, y + lineH * (idx + 0.72))
  })
  ctx.restore()
}

function drawKeyFretFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkTheme: boolean,
): void {
  const outerBorder = darkTheme ? '#a37b3c' : '#8c6936'
  const innerBorder = darkTheme ? 'rgba(218, 174, 98, 0.45)' : 'rgba(155, 42, 34, 0.45)'

  ctx.strokeStyle = outerBorder
  ctx.lineWidth = 4
  ctx.strokeRect(18, 18, w - 36, h - 36)

  ctx.strokeStyle = innerBorder
  ctx.lineWidth = 1.4
  ctx.strokeRect(28, 28, w - 56, h - 56)

  // Corner Ming geometric ornaments
  const corners: Array<[number, number, number, number]> = [
    [28, 28, 1, 1],
    [w - 28, 28, -1, 1],
    [28, h - 28, 1, -1],
    [w - 28, h - 28, -1, -1],
  ]
  ctx.strokeStyle = darkTheme ? '#e5bc69' : '#9b241d'
  ctx.lineWidth = 2.2
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath()
    ctx.moveTo(cx, cy + dy * 18)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx + dx * 18, cy)
    ctx.moveTo(cx + dx * 6, cy + dy * 12)
    ctx.lineTo(cx + dx * 6, cy + dy * 6)
    ctx.lineTo(cx + dx * 12, cy + dy * 6)
    ctx.stroke()
  }
}

/**
 * Renders an antique Xuan-paper (古卷宣纸) 5-series empire fortune line chart block on Canvas 2D.
 * Consumes exactly CANVAS_TREND_CHART_HEIGHT logical pixels and returns the next y cursor.
 */
function drawAntiqueTrendChart(
  ctx: CanvasRenderingContext2D,
  history: TurnSnapshot[],
  x: number,
  y: number,
  w: number,
  darkTheme: boolean,
  serif: string,
  sans: string,
): number {
  const taicangCap = Math.max(
    120,
    ...history.map((snap) => Math.max(0, Math.round(snap.taicang))),
  )
  const lastSnap = history[history.length - 1]

  ctx.save()

  // Section Title
  ctx.fillStyle = darkTheme ? '#e5bc69' : '#9b241d'
  ctx.font = `700 16px ${serif}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(
    `【崇祯朝国运兴衰折线图】（共录 ${history.length} 季 · 太仓标尺 0–${taicangCap} 万两）`,
    x,
    y,
  )

  const boxX = x
  const boxY = y + 14
  const boxW = w
  const boxH = 240

  // Antique Xuan-paper parchment surface
  const paperGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH)
  paperGrad.addColorStop(0, '#fbf3e2')
  paperGrad.addColorStop(0.55, '#f5e7cc')
  paperGrad.addColorStop(1, '#eee0c0')
  ctx.fillStyle = paperGrad
  ctx.fillRect(boxX, boxY, boxW, boxH)

  // Subtle vertical 朱丝栏 ruling lines inside parchment box
  ctx.strokeStyle = 'rgba(155, 36, 29, 0.065)'
  ctx.lineWidth = 1
  for (let rx = boxX + 58; rx < boxX + boxW - 30; rx += 68) {
    ctx.beginPath()
    ctx.moveTo(rx, boxY + 6)
    ctx.lineTo(rx, boxY + boxH - 6)
    ctx.stroke()
  }

  // Outer antique bronze border & inner vermilion hairline frame
  ctx.strokeStyle = darkTheme ? '#c4984a' : '#8c6936'
  ctx.lineWidth = 1.6
  ctx.strokeRect(boxX, boxY, boxW, boxH)

  ctx.strokeStyle = 'rgba(155, 36, 29, 0.34)'
  ctx.lineWidth = 0.9
  ctx.strokeRect(boxX + 4, boxY + 4, boxW - 8, boxH - 8)

  // Top Legend Strip (5 curves + latest actual value)
  const legendY = boxY + 23
  const colW = (boxW - 32) / CANVAS_TREND_SERIES.length
  CANVAS_TREND_SERIES.forEach((series, idx) => {
    const lx = boxX + 18 + idx * colW
    ctx.strokeStyle = series.color
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(lx, legendY - 4)
    ctx.lineTo(lx + 14, legendY - 4)
    ctx.stroke()

    ctx.fillStyle = series.color
    ctx.beginPath()
    ctx.arc(lx + 7, legendY - 4, 2.5, 0, Math.PI * 2)
    ctx.fill()

    const val = Math.round(lastSnap[series.key])
    const valStr = series.key === 'taicang' ? `${val}万` : `${val}`
    ctx.fillStyle = '#3b291a'
    ctx.font = `600 11.5px ${sans}`
    ctx.textAlign = 'left'
    ctx.fillText(series.label, lx + 19, legendY)

    ctx.fillStyle = series.color
    ctx.font = `700 11.5px ${sans}`
    ctx.fillText(valStr, lx + 69, legendY)
  })

  // Plot geometry
  const plotX = boxX + 44
  const plotY = boxY + 42
  const plotW = boxW - 102
  const plotH = 158
  const plotBottom = plotY + plotH

  ctx.fillStyle = 'rgba(139, 98, 52, 0.05)'
  ctx.fillRect(plotX, plotY, plotW, plotH)

  const toX = (idx: number) => plotX + (idx / Math.max(1, history.length - 1)) * plotW
  const toY = (norm: number) => {
    const clamped = Math.min(100, Math.max(0, norm))
    return plotBottom - (clamped / 100) * plotH
  }
  const getNorm = (snap: TurnSnapshot, key: CanvasTrendSeriesSpec['key']) =>
    key === 'taicang' ? (Math.max(0, snap.taicang) / taicangCap) * 100 : snap[key]

  // Dashed horizontal grid lines + left (0-100) & right (太仓万两) axes
  const ticks = [0, 25, 50, 75, 100]
  for (const tick of ticks) {
    const gy = toY(tick)
    const isMajor = tick === 0 || tick === 50 || tick === 100
    ctx.save()
    ctx.strokeStyle = isMajor ? 'rgba(132, 92, 46, 0.34)' : 'rgba(132, 92, 46, 0.16)'
    ctx.lineWidth = 1
    if (tick > 0) ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(plotX, gy)
    ctx.lineTo(plotX + plotW, gy)
    ctx.stroke()
    ctx.restore()

    if (isMajor) {
      ctx.fillStyle = '#6d543c'
      ctx.font = `500 10.5px ${sans}`
      ctx.textAlign = 'right'
      ctx.fillText(String(tick), plotX - 7, gy + 3.5)

      const taicangTick = Math.round((taicangCap * tick) / 100)
      ctx.fillStyle = '#9c6812'
      ctx.textAlign = 'left'
      ctx.fillText(`${taicangTick}万`, plotX + plotW + 7, gy + 3.5)
    }
  }

  // Midpoint subtle vertical guide
  const midIdx = history.length >= 3 ? Math.floor((history.length - 1) / 2) : null
  if (midIdx !== null) {
    ctx.save()
    ctx.strokeStyle = 'rgba(132, 92, 46, 0.18)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 4])
    ctx.beginPath()
    ctx.moveTo(toX(midIdx), plotY)
    ctx.lineTo(toX(midIdx), plotBottom)
    ctx.stroke()
    ctx.restore()
  }

  // Subtle translucent fill under Taicang silver curve
  ctx.beginPath()
  history.forEach((snap, idx) => {
    const px = toX(idx)
    const py = toY(getNorm(snap, 'taicang'))
    if (idx === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.lineTo(toX(history.length - 1), plotBottom)
  ctx.lineTo(toX(0), plotBottom)
  ctx.closePath()
  ctx.fillStyle = 'rgba(182, 123, 20, 0.1)'
  ctx.fill()

  // Draw all 5 mineral-ink curves
  for (const series of CANVAS_TREND_SERIES) {
    ctx.strokeStyle = series.color
    ctx.lineWidth = series.key === 'taicang' ? 2.4 : 2.0
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    history.forEach((snap, idx) => {
      const px = toX(idx)
      const py = toY(getNorm(snap, series.key))
      if (idx === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.stroke()

    // Terminal highlight dot
    const endX = toX(history.length - 1)
    const endY = toY(getNorm(lastSnap, series.key))
    ctx.fillStyle = series.color
    ctx.strokeStyle = '#fbf3e2'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(endX, endY, 3.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  // Bottom X-axis era labels (start, midpoint, end)
  const axisLabelY = boxY + 220
  ctx.fillStyle = '#5a432d'
  ctx.font = `600 11px ${sans}`
  ctx.textAlign = 'left'
  ctx.fillText(history[0].dateLabel, plotX, axisLabelY)

  if (midIdx !== null) {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#7a6044'
    ctx.fillText(history[midIdx].dateLabel, toX(midIdx), axisLabelY)
  }

  ctx.textAlign = 'right'
  ctx.fillStyle = '#9b241d'
  ctx.font = `700 11px ${sans}`
  ctx.fillText(lastSnap.dateLabel, plotX + plotW, axisLabelY)

  ctx.restore()
  return y + CANVAS_TREND_CHART_HEIGHT
}

/**
 * Renders a crisp 2x Retina Ming-aesthetic scroll or military dispatch poster directly onto an HTMLCanvasElement.
 */
export function renderScrollToCanvas(
  canvas: HTMLCanvasElement,
  state: GameState,
  options: ScrollExportOptions,
): ScrollRenderMetrics {
  const metrics = estimateScrollMetrics(state, options)
  const scale = 2
  const W = metrics.logicalWidth
  const H = metrics.logicalHeight

  canvas.width = W * scale
  canvas.height = H * scale

  const ctx = canvas.getContext('2d')
  if (!ctx) return metrics

  ctx.save()
  ctx.scale(scale, scale)

  const serif = '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif'
  const sans = '"Noto Sans SC", "PingFang SC", system-ui, sans-serif'
  const darkTheme = options.kind === 'battle' || options.kind === 'reign_report'

  // 1. Background parchment OR obsidian lacquer
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H)
  if (darkTheme) {
    bgGrad.addColorStop(0, '#16110e')
    bgGrad.addColorStop(0.5, '#1e1712')
    bgGrad.addColorStop(1, '#120d0b')
  } else {
    bgGrad.addColorStop(0, '#faf2e1')
    bgGrad.addColorStop(0.5, '#f3e5ca')
    bgGrad.addColorStop(1, '#ead7b4')
  }
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  // Subtle vertical Ming manuscript ruling lines (朱丝栏)
  if (!darkTheme) {
    ctx.strokeStyle = 'rgba(159, 43, 34, 0.055)'
    ctx.lineWidth = 1
    for (let x = 70; x < W - 60; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, 34)
      ctx.lineTo(x, H - 34)
      ctx.stroke()
    }
  }

  drawKeyFretFrame(ctx, W, H, darkTheme)

  const inkPrimary = darkTheme ? '#f5ead6' : '#251912'
  const inkSecondary = darkTheme ? '#d2bea0' : '#4f3a29'
  const inkMuted = darkTheme ? '#a38d72' : '#7a634b'
  const accentRed = darkTheme ? '#e85f52' : '#9b241d'
  const accentGold = darkTheme ? '#e5bc69' : '#9c6e26'

  const dateLabel = formatImperialDate(state.turn)
  const history = historyForReport(state)
  const scenario = getScenarioDef(state.scenarioId ?? 'tianqi_accession')
  const mandate = getImperialMandate(state.mandate)
  const effPct = Math.round((state.executionEfficiency ?? 0.85) * 100)
  const enactedCount = countEnactedReforms(state)

  if (options.kind === 'battle') {
    const rep = resolveBattleReportForExport(state, options.battleReportId)
    // Header Banner
    ctx.fillStyle = 'rgba(155, 36, 29, 0.22)'
    ctx.fillRect(46, 48, W - 92, 118)
    ctx.strokeStyle = 'rgba(229, 188, 105, 0.4)'
    ctx.lineWidth = 1
    ctx.strokeRect(46, 48, W - 92, 118)

    ctx.fillStyle = accentGold
    ctx.font = `600 13px ${sans}`
    ctx.fillText('大明兵部职方清吏司 · 八百里急递御前战报', 68, 78)

    ctx.fillStyle = inkPrimary
    ctx.font = `700 30px ${serif}`
    ctx.fillText(rep ? rep.title : '尚无已决标志性会战', 68, 116)

    ctx.fillStyle = inkSecondary
    ctx.font = `400 14px ${sans}`
    ctx.fillText(
      rep
        ? `${rep.dateLabel} · 战区：${REGION_LABELS[rep.theater]} · 来敌：${rep.enemyName}`
        : `截至 ${dateLabel}，可在兵部军机或边防危急时发起五大历史决战`,
      68,
      146,
    )

    if (rep) {
      const tier = VICTORY_TIER_META[rep.outcome.victoryTier]
      drawSealStamp(ctx, W - 126, 66, 62, 62, [tier.badge.slice(0, 1), tier.badge.slice(1) || '捷'], '#9b241d')

      // Commander & Tactic strip
      let y = 192
      const cards = [
        { k: '挂帅主将', v: rep.outcome.commanderName },
        { k: '钦定战法', v: TACTIC_METADATA[rep.outcome.tactic].label.split(' · ')[0] },
        { k: '监军制衡', v: rep.outcome.eunuchSupervised ? '司礼监太监监军' : '尚方宝剑专任' },
        { k: '战果定评', v: tier.label },
      ]
      const cardW = (W - 92 - 24) / 4
      cards.forEach((c, idx) => {
        const cx = 46 + idx * (cardW + 8)
        ctx.fillStyle = 'rgba(38, 30, 23, 0.92)'
        ctx.fillRect(cx, y, cardW, 66)
        ctx.strokeStyle = 'rgba(200, 154, 75, 0.35)'
        ctx.strokeRect(cx, y, cardW, 66)
        ctx.fillStyle = inkMuted
        ctx.font = `500 12px ${sans}`
        ctx.fillText(c.k, cx + 12, y + 23)
        ctx.fillStyle = idx === 3 ? tier.accent : inkPrimary
        ctx.font = `700 16px ${serif}`
        ctx.fillText(c.v, cx + 12, y + 48)
      })

      // Force Comparison Duel Bar
      y += 90
      ctx.fillStyle = accentGold
      ctx.font = `700 15px ${serif}`
      ctx.fillText(
        `临阵军力对比：大明官军 ${rep.outcome.mingPower}  vs  ${rep.enemyName} ${rep.outcome.enemyPower}`,
        46,
        y,
      )
      y += 14
      const totalP = Math.max(1, rep.outcome.mingPower + rep.outcome.enemyPower)
      const mingW = Math.round(((W - 92) * rep.outcome.mingPower) / totalP)
      ctx.fillStyle = '#3f9c74'
      ctx.fillRect(46, y, mingW, 20)
      ctx.fillStyle = '#a8332a'
      ctx.fillRect(46 + mingW, y, W - 92 - mingW, 20)
      ctx.strokeStyle = '#e5bc69'
      ctx.strokeRect(46, y, W - 92, 20)

      // Summary Box
      y += 42
      ctx.fillStyle = 'rgba(229, 188, 105, 0.1)'
      ctx.fillRect(46, y, W - 92, 58)
      ctx.fillStyle = '#f5dc93'
      ctx.font = `600 15px ${serif}`
      const sumLines = wrapCjkText(rep.outcome.summary, 38)
      sumLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, 62, y + 25 + idx * 22)
      })

      // 3-Phase Battle Narrative
      y += 84
      ctx.fillStyle = accentGold
      ctx.font = `700 16px ${serif}`
      ctx.fillText('【三阶段战况推演实录】', 46, y)
      y += 18
      for (const phase of rep.outcome.phases) {
        const pLines = wrapCjkText(phase, 36)
        const boxH = pLines.length * 24 + 20
        ctx.fillStyle = 'rgba(28, 22, 17, 0.9)'
        ctx.fillRect(46, y, W - 92, boxH)
        ctx.fillStyle = accentRed
        ctx.fillRect(46, y, 4, boxH)
        ctx.fillStyle = inkPrimary
        ctx.font = `400 15px ${serif}`
        pLines.forEach((ln, li) => {
          ctx.fillText(ln, 62, y + 24 + li * 24)
        })
        y += boxH + 10
      }

      // Aftermath Tags
      y += 12
      ctx.fillStyle = accentGold
      ctx.font = `700 15px ${serif}`
      ctx.fillText('【战后影响】', 46, y)
      y += 16
      rep.outcome.effectSummaries.forEach((eff, idx) => {
        const col = idx % 2
        const row = Math.floor(idx / 2)
        const bx = 46 + col * ((W - 92) / 2 + 6)
        const by = y + row * 34
        const bw = (W - 92) / 2 - 6
        ctx.fillStyle = 'rgba(200, 154, 75, 0.14)'
        ctx.fillRect(bx, by, bw, 26)
        ctx.fillStyle = inkPrimary
        ctx.font = `500 13px ${sans}`
        ctx.fillText(`• ${eff.slice(0, 26)}`, bx + 10, by + 17)
      })
    }
  } else {
    // Masthead for Chronicle / Reign Report / Ending Poster
    const mainTitle =
      options.kind === 'ending' && state.ending
        ? `明史 · 毅宗本纪（${state.ending.title}）`
        : options.kind === 'reign_report'
          ? '大明治乱综合战报'
          : '大明崇祯朝 · 起居注长卷'

    ctx.fillStyle = accentRed
    ctx.font = `700 13px ${sans}`
    ctx.fillText(
      `${scenario.title} · ${mandate.title} · ${state.difficulty === 'hell' ? '历史炼狱' : '历史压迫'}${state.ironman ? ' · 铁人鉴证' : ''}`,
      52,
      74,
    )

    ctx.fillStyle = inkPrimary
    ctx.font = `700 32px ${serif}`
    ctx.fillText(mainTitle, 52, 114)

    ctx.fillStyle = inkSecondary
    ctx.font = `500 14px ${sans}`
    const subtitleLine =
      options.kind === 'ending' && state.ending
        ? `庙号谥号：${state.ending.templeName} ｜ 迄于 ${dateLabel}（推演 ${scenarioDuration(state)} 季）`
        : `起于${formatImperialDate(scenario.startTurn)} · 迄于 ${dateLabel}（推演 ${scenarioDuration(state)} 季）｜ 太史院实录`
    ctx.fillText(subtitleLine, 52, 144)

    // Imperial Vermilion Seal on Top Right
    drawSealStamp(
      ctx,
      W - 122,
      58,
      62,
      62,
      state.ironman ? ['铁人', '鉴证'] : ['崇祯', '御览'],
      '#9b241d',
    )

    // Divider line
    ctx.strokeStyle = darkTheme ? 'rgba(229, 188, 105, 0.45)' : 'rgba(155, 36, 29, 0.35)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(52, 162)
    ctx.lineTo(W - 52, 162)
    ctx.stroke()

    // 6-KPI Empire Telemetry Ribbon
    let y = 178
    const kpis = [
      { k: '太仓 / 内帑', v: `${Math.round(state.fiscal.taicang)} / ${Math.round(state.fiscal.neitang)} 万` },
      { k: '民心 / 威望', v: `${state.peopleMorale} / ${state.emperor.prestige}` },
      { k: '清压 / 寇势', v: `${state.qingPressure} / ${state.rebelStrength}` },
      { k: '大运河漕运', v: `${Math.round(state.grainCanalHealth ?? 70)} / 100` },
      { k: '政令通达率', v: `${effPct}%` },
      { k: '五大变法成法', v: `${enactedCount} / 5 项` },
    ]
    const kpiW = (W - 104 - 20) / 3
    kpis.forEach((item, idx) => {
      const col = idx % 3
      const row = Math.floor(idx / 3)
      const kx = 52 + col * (kpiW + 10)
      const ky = y + row * 58
      ctx.fillStyle = darkTheme ? 'rgba(35, 27, 21, 0.92)' : 'rgba(139, 98, 52, 0.08)'
      ctx.fillRect(kx, ky, kpiW, 50)
      ctx.strokeStyle = darkTheme ? 'rgba(200, 154, 75, 0.32)' : 'rgba(139, 98, 52, 0.28)'
      ctx.strokeRect(kx, ky, kpiW, 50)
      ctx.fillStyle = inkMuted
      ctx.font = `500 11px ${sans}`
      ctx.fillText(item.k, kx + 10, ky + 19)
      ctx.fillStyle = inkPrimary
      ctx.font = `700 16px ${serif}`
      ctx.fillText(item.v, kx + 10, ky + 40)
    })

    // Reforms & Rebel Route Strip
    y += 130
    ctx.fillStyle = accentGold
    ctx.font = `700 13px ${sans}`
    ctx.fillText('五大中兴变法：', 52, y)
    let rx = 148
    ctx.font = `600 11px ${sans}`
    for (const rId of REFORM_IDS) {
      const r = state.reforms[rId]
      const label = `${r.shortName}${r.status === 'enacted' ? '✓' : r.status === 'pushing' ? ` ${r.progress}%` : ''}`
      const tagW = Math.ceil(ctx.measureText(label).width) + 14
      if (rx + tagW > W - 52) break
      ctx.fillStyle =
        r.status === 'enacted'
          ? 'rgba(54, 146, 108, 0.22)'
          : r.status === 'pushing'
            ? 'rgba(200, 154, 75, 0.2)'
            : 'rgba(120, 100, 80, 0.12)'
      ctx.fillRect(rx, y - 14, tagW, 21)
      ctx.fillStyle = r.status === 'enacted' ? (darkTheme ? '#6fdcb1' : '#1d6b4d') : inkSecondary
      ctx.fillText(label, rx + 7, y)
      rx += tagW + 6
    }

    y += 30
    ctx.fillStyle = accentGold
    ctx.font = `700 13px ${sans}`
    ctx.fillText('中原流寇路线：', 52, y)
    let nx = 148
    for (const node of REBEL_ROUTE_ORDER) {
      const fallen = state.rebelCampaign.nodesFallen.includes(node)
      const current = state.rebelCampaign.currentNode === node
      const lbl = REBEL_NODE_LABELS[node].slice(0, 2)
      ctx.fillStyle = fallen
        ? 'rgba(175, 45, 38, 0.85)'
        : current
          ? 'rgba(218, 155, 58, 0.35)'
          : 'rgba(120, 100, 80, 0.14)'
      ctx.fillRect(nx, y - 14, 54, 21)
      ctx.fillStyle = fallen ? '#fff5eb' : current ? accentRed : inkMuted
      ctx.font = `700 11px ${sans}`
      ctx.fillText(fallen ? `${lbl}陷` : current ? `${lbl}危` : lbl, nx + 7, y)
      nx += 64
    }

    y += 28
    ctx.strokeStyle = darkTheme ? 'rgba(200, 154, 75, 0.3)' : 'rgba(155, 36, 29, 0.25)'
    ctx.beginPath()
    ctx.moveTo(52, y)
    ctx.lineTo(W - 52, y)
    ctx.stroke()
    y += 30

    if (options.kind === 'ending') {
      if (history.length >= 2) {
        y = drawAntiqueTrendChart(ctx, history, 52, y, W - 104, darkTheme, serif, sans)
      }
      ctx.fillStyle = accentRed
      ctx.font = `700 17px ${serif}`
      ctx.fillText('【明史 · 毅宗本纪 实录】', 52, y)
      y += 28
      const bio = state.aiBiography || state.ending?.historicalEpitaph || state.ending?.summary || ''
      const bioLines = wrapCjkText(bio, 38)
      ctx.fillStyle = inkPrimary
      ctx.font = `400 15px ${serif}`
      for (const ln of bioLines) {
        if (ln.startsWith('【')) {
          ctx.fillStyle = accentRed
          ctx.font = `700 16px ${serif}`
        } else {
          ctx.fillStyle = inkPrimary
          ctx.font = `400 15px ${serif}`
        }
        ctx.fillText(ln, 56, y)
        y += 25
      }
    } else if (options.kind === 'reign_report') {
      if (history.length >= 2) {
        y = drawAntiqueTrendChart(ctx, history, 52, y, W - 104, darkTheme, serif, sans)
      }
      // Battle records
      ctx.fillStyle = accentGold
      ctx.font = `700 16px ${serif}`
      ctx.fillText(`【重大决战战绩】（已决 ${(state.battleReports ?? []).length} 场 · 诛臣 ${state.executedMinisterNames.length} 人）`, 52, y)
      y += 24
      const battles = (state.battleReports ?? []).slice(0, 5)
      if (battles.length === 0) {
        ctx.fillStyle = inkMuted
        ctx.font = `400 13px ${sans}`
        ctx.fillText('尚无已决标志性会战记录。', 56, y)
        y += 26
      } else {
        for (const b of battles) {
          const tier = VICTORY_TIER_META[b.outcome.victoryTier]
          ctx.fillStyle = 'rgba(35, 27, 21, 0.92)'
          ctx.fillRect(52, y - 14, W - 104, 34)
          ctx.fillStyle = tier.accent
          ctx.font = `700 13px ${sans}`
          ctx.fillText(`[${tier.badge}]`, 62, y + 6)
          ctx.fillStyle = inkPrimary
          ctx.font = `600 14px ${serif}`
          ctx.fillText(`${b.dateLabel} · ${b.title}（${b.outcome.commanderName}｜明 ${b.outcome.mingPower} vs 敌 ${b.outcome.enemyPower}）`, 114, y + 6)
          y += 44
        }
      }

      // Event Chains
      y += 8
      ctx.fillStyle = accentGold
      ctx.font = `700 16px ${serif}`
      ctx.fillText(`【连环事件链脉络】（已启 ${(state.activeEventChains ?? []).length} 桩）`, 52, y)
      y += 24
      const chains = (state.activeEventChains ?? []).slice(0, 4)
      if (chains.length === 0) {
        ctx.fillStyle = inkMuted
        ctx.font = `400 13px ${sans}`
        ctx.fillText('朝局暗流尚在蓄势，跨季事件链将于后续季次陆续展开。', 56, y)
        y += 26
      } else {
        for (const ch of chains) {
          ctx.fillStyle = 'rgba(200, 154, 75, 0.12)'
          ctx.fillRect(52, y - 14, W - 104, 30)
          ctx.fillStyle = inkPrimary
          ctx.font = `600 13px ${serif}`
          ctx.fillText(
            `《${ch.title}》 — ${ch.dismissed ? '奉旨撤案' : ch.resolved ? '已定案结卷' : `第 ${ch.currentStage}/${ch.maxStages} 回演进中`}（张力 ${ch.tension}）`,
            64,
            y + 5,
          )
          y += 38
        }
      }

      // Recent Highlights
      y += 10
      ctx.fillStyle = accentGold
      ctx.font = `700 16px ${serif}`
      ctx.fillText('【近季朝政大事纪要】', 52, y)
      y += 24
      for (const c of state.chronicle.slice(0, 6)) {
        const wrapped = wrapCjkText(`[${c.dateLabel}] ${c.text}`, 36)
        ctx.fillStyle = inkSecondary
        ctx.font = `400 14px ${serif}`
        for (const ln of wrapped) {
          ctx.fillText(ln, 58, y)
          y += 22
        }
        y += 8
      }
    } else {
      // Full Chronicle Long Scroll
      const maxEntries = options.maxChronicleEntries ?? 18
      const entries = state.chronicle.slice(0, maxEntries).reverse()
      ctx.fillStyle = accentRed
      ctx.font = `700 17px ${serif}`
      ctx.fillText(`【史官起居注编年】（共录 ${entries.length} 则）`, 52, y)
      y += 28

      const spineX = 64
      const timelineTop = y - 6
      let timelineBottom = timelineTop

      for (const c of entries) {
        const catLabel = c.isCustomRescript ? '朱批' : (CHRONICLE_CAT_LABEL[c.category] ?? '政事')
        const lines = wrapCjkText(c.text, 35)

        // Node dot
        ctx.fillStyle = c.isCustomRescript || c.category === 'historical' ? accentRed : accentGold
        ctx.beginPath()
        ctx.arc(spineX, y - 4, 4.5, 0, Math.PI * 2)
        ctx.fill()

        // Date + category header
        ctx.fillStyle = accentRed
        ctx.font = `700 13px ${sans}`
        ctx.fillText(c.dateLabel, 82, y)

        ctx.fillStyle = 'rgba(155, 36, 29, 0.14)'
        ctx.fillRect(216, y - 13, 42, 18)
        ctx.fillStyle = accentRed
        ctx.font = `700 11px ${sans}`
        ctx.fillText(catLabel, 224, y)

        y += 20
        ctx.fillStyle = inkPrimary
        ctx.font = `400 14.5px ${serif}`
        for (const ln of lines) {
          ctx.fillText(ln, 82, y)
          y += 23
        }
        timelineBottom = y - 10
        y += 10
      }

      // Draw continuous vertical timeline spine behind nodes
      ctx.strokeStyle = 'rgba(155, 36, 29, 0.3)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(spineX, timelineTop)
      ctx.lineTo(spineX, Math.max(timelineTop, timelineBottom))
      ctx.stroke()

      if (options.includeCustomRescripts !== false && state.customRescriptHistory.length > 0) {
        y += 14
        ctx.fillStyle = accentRed
        ctx.font = `700 16px ${serif}`
        ctx.fillText('【御笔亲批手泽摘录】', 52, y)
        y += 24
        for (const r of state.customRescriptHistory.slice(0, 4)) {
          const rLines = wrapCjkText(`[${r.dateLabel}] 《${r.memorialTitle}》：「${r.rescript}」`, 36)
          ctx.fillStyle = inkSecondary
          ctx.font = `400 14px ${serif}`
          for (const ln of rLines) {
            ctx.fillText(ln, 62, y)
            y += 21
          }
          y += 8
        }
      }

      if (options.includeMemories && (state.courtMemories ?? []).length > 0) {
        y += 12
        ctx.fillStyle = accentRed
        ctx.font = `700 16px ${serif}`
        ctx.fillText('【君臣旧账录】', 52, y)
        y += 24
        for (const m of (state.courtMemories ?? []).slice(0, 4)) {
          const mLines = wrapCjkText(`[${m.dateLabel} · 权重${m.weight}] ${m.summary}`, 36)
          ctx.fillStyle = inkSecondary
          ctx.font = `400 14px ${serif}`
          for (const ln of mLines) {
            ctx.fillText(ln, 62, y)
            y += 21
          }
          y += 8
        }
      }
    }
  }

  // Footer Colophon
  const footerY = H - 56
  ctx.strokeStyle = darkTheme ? 'rgba(200, 154, 75, 0.35)' : 'rgba(155, 36, 29, 0.32)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(52, footerY - 22)
  ctx.lineTo(W - 52, footerY - 22)
  ctx.stroke()

  ctx.fillStyle = inkMuted
  ctx.font = `500 12px ${sans}`
  ctx.fillText(`大明太史院谨录 · 崇祯模拟器 V3.2 · ${dateLabel}`, 52, footerY)

  ctx.textAlign = 'right'
  ctx.fillStyle = accentGold
  ctx.font = `600 12px ${serif}`
  ctx.fillText('「君非亡国之君，臣多误国之臣」', W - 52, footerY)

  ctx.restore()
  return metrics
}

export function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string): void {
  const url = canvas.toDataURL('image/png')
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
}

export function downloadTextFile(content: string, filename: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
