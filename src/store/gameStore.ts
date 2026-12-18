import { create } from 'zustand'
import { DEFAULT_AI_CONFIG, isAIConfigured, resolveEffectiveProxyMode } from '../ai/client'
import {
  buildInitialMinisterStances,
  computeAudienceBreakthroughs,
  concludeAudienceByDecree,
  INTERJECTION_TONE_META,
  previewAudienceTicket,
  runAudienceRound,
} from '../ai/courtOrchestrator'
import { generateAIGazette, streamMingBiography } from '../ai/historian'
import { extractEmergentChain, generateAIDynamicMemorial } from '../ai/memorialGenerator'
import { judgeCustomRescript, judgeTicket, rescriptActions } from '../ai/rescriptJudge'
import { reviewRescript, type RescriptReview } from '../ai/rescriptReview'
import { SHARED_MAGIC_CHEAT_PATTERN } from '../ai/schemas'
import { canServe } from '../engine/personnel'
import { affirmativeClauses, decreeKey, isAuditOnly } from '../ai/decreeIntent'
import { soundEngine } from '../audio/soundEngine'
import { isOnboardingDismissed } from '../components/OnboardingTour'
import { applyCourtOrder, type CourtOrder } from '../engine/courtPolitics'
import { computeRegionGarrisonPower } from '../engine/warfare'
import { cloneGameState, computeCorruptionRate, computeExecutionEfficiency, executeActions, orderBlockReason } from '../engine/actions'
import { buildActiveBattle, getEligibleBattleTemplates, resolveDecisiveBattle } from '../engine/battles'
import {
  applyAudienceCabinetReaction,
  applyCustomRescriptCabinetReaction,
  applyRemonstranceOutcome,
  buildPendingRemonstrance,
  choiceBlockReason,
  deskChoices,
  evaluateCabinetDraft,
  memorialOrderBlockReason,
  staleMemorialReason,
  withdrawObsoletePetition,
} from '../engine/cabinetDraft'
import { clamp, formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import { evaluateEndings } from '../engine/endings'
import { fundingPreview } from '../engine/fundingPreview'
import { resolvePetition } from '../engine/resolvePetition'
import { advanceEventChainAfterResolution } from '../engine/eventChains'
import { createInitialGameState } from '../engine/initialState'
import { getImperialMandate } from '../engine/mandates'
import { migrateGameState } from '../engine/migrate'
import { countEnactedReforms } from '../engine/reforms'
import { getScenarioDef } from '../engine/scenarios'
import { openQuarterDesk, pendingPetitionCount, settlePlayerQuarter } from '../engine/quarter'
import type {
  ActiveAudience,
  AIConfig,
  AudienceBreakthroughDecree,
  AudienceMessage,
  BattleId,
  BattleTactic,
  Difficulty,
  EndingResult,
  GameState,
  ImperialMandateId,
  InterjectionTone,
  Memorial,
  MemorialChoice,
  PendingRemonstrance,
  RegionId,
  RemonstranceResolutionMode,
  ScenarioId,
  WhitelistedAction,
} from '../engine/types'
import { useCodexStore } from './codexStore'
import {
  clearPreviousQuarterSnapshot,
  deleteManualSlot,
  getPreviousQuarterMeta,
  listManualSlotMetas,
  listMilestoneMetas,
  loadFromManualSlot,
  loadMilestoneSnapshot,
  loadPreviousQuarterSnapshot,
  recordMilestoneSnapshotIfEligible,
  savePreviousQuarterSnapshot,
  saveToManualSlot,
  type ManualSlotId,
  type SaveSlotMeta,
} from './saveSlots'

export type ScrollExportKind = 'chronicle' | 'reign_report' | 'battle' | 'ending'

const SAVE_STORAGE_KEY = 'chongzhen_sim_save_v1'
const AI_CONFIG_STORAGE_KEY = 'chongzhen_sim_ai_config_v1'

function playEndingSound(ending: EndingResult): void {
  if (ending.tier === 'triumph' || ending.tier === 'secret') {
    soundEngine.play('triumph')
  } else {
    soundEngine.play('bell')
  }
}

function loadSavedAIConfig(): AIConfig {
  if (typeof window === 'undefined') return DEFAULT_AI_CONFIG
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY)
    if (!raw) return DEFAULT_AI_CONFIG
    const parsed = JSON.parse(raw) as Partial<AIConfig>
    const merged: AIConfig = {
      ...DEFAULT_AI_CONFIG,
      ...parsed,
      layers: {
        ...DEFAULT_AI_CONFIG.layers,
        ...parsed.layers,
      },
    }
    const mode = resolveEffectiveProxyMode(merged)
    merged.proxyMode = mode
    merged.useDevProxy = mode === 'dev_proxy'
    return merged
  } catch {
    return DEFAULT_AI_CONFIG
  }
}

function persistAIConfig(config: AIConfig): void {
  if (typeof window === 'undefined') return
  try {
    const toStore: AIConfig = config.sessionOnlyKey ? { ...config, apiKey: '' } : config
    window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(toStore))
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedGame(): GameState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as GameState
    if (parsed && typeof parsed.turn === 'number' && parsed.fiscal && parsed.emperor) {
      return migrateGameState(parsed)
    }
    return null
  } catch {
    return null
  }
}

function persistGame(state: GameState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage quota errors
  }
}

// A different save can have the same turn, memorial ids and emperor.
function resetPendingWork() {
  return {
    isRescriptPending: false,
    isPregeneratingMemorial: false,
    isStreamingBiography: false,
    activeAudience: null,
    pendingRemonstrance: null,
    toasts: [],
  }
}

export interface ToastNotice {
  id: string
  tone: 'info' | 'success' | 'warn' | 'crimson' | 'gold'
  text: string
}

function syncCodexAndNotify(
  prevEndingPresent: boolean,
  nextState: GameState,
  pushToast: (tone: ToastNotice['tone'], text: string) => void,
): void {
  const codexStore = useCodexStore.getState()
  const newlyUnlocked =
    !prevEndingPresent && nextState.ending
      ? codexStore.recordEnding(nextState)
      : codexStore.syncRunProgress(nextState)
  for (const title of newlyUnlocked) {
    pushToast('gold', `🏆 解锁成就：${title}`)
  }
}

interface GameStore {
  screen: 'title' | 'playing'
  runId: number
  hasSavedGame: boolean
  game: GameState
  aiConfig: AIConfig

  selectedMemorialId: string | null
  selectedRegionId: RegionId
  activeAudience: ActiveAudience | null
  pendingRemonstrance: PendingRemonstrance | null
  isRescriptPending: boolean
  isPregeneratingMemorial: boolean
  isStreamingBiography: boolean
  showAISettings: boolean
  showChronicle: boolean
  showQuarterModal: boolean
  showCodex: boolean
  showSaveManager: boolean
  showOnboarding: boolean
  showScrollExport: boolean
  scrollExportKind: ScrollExportKind
  scrollExportBattleId: string | null
  manualSlots: Record<ManualSlotId, SaveSlotMeta | null>
  previousQuarterMeta: SaveSlotMeta | null
  milestoneMetas: SaveSlotMeta[]
  toasts: ToastNotice[]

  // Navigation & Save lifecycle
  startNewGame: (
    difficulty: Difficulty,
    mandate?: ImperialMandateId,
    ironman?: boolean,
    scenarioId?: ScenarioId,
  ) => void
  continueSavedGame: () => void
  returnToTitle: () => void
  exportSaveJson: () => string
  importSaveJson: (jsonText: string) => boolean
  saveGameToSlot: (slotId: ManualSlotId, customLabel?: string) => boolean
  loadGameFromSlot: (slotId: ManualSlotId) => boolean
  removeManualSlot: (slotId: ManualSlotId) => void
  rollbackPreviousQuarter: () => boolean
  loadMilestoneSave: (id: string) => boolean
  refreshSaveMetas: () => void

  // UI controls
  selectMemorial: (id: string) => void
  selectRegion: (id: RegionId) => void
  setShowAISettings: (v: boolean) => void
  setShowChronicle: (v: boolean) => void
  setShowQuarterModal: (v: boolean) => void
  setShowCodex: (v: boolean) => void
  setShowSaveManager: (v: boolean) => void
  setShowOnboarding: (v: boolean) => void
  openScrollExport: (kind?: ScrollExportKind, battleReportId?: string | null) => void
  closeScrollExport: () => void
  updateAIConfig: (patch: Partial<AIConfig>) => void
  pushToast: (tone: ToastNotice['tone'], text: string) => void
  dismissToast: (id: string) => void

  // Core Gameplay Actions
  issueCourtOrder: (order: CourtOrder) => void
  auditMemorial: (memorialId: string) => void
  resolveMemorialChoice: (memorialId: string, choice: MemorialChoice) => void
  requestResolveMemorialChoice: (memorialId: string, choice: MemorialChoice) => boolean
  resolveRemonstrance: (mode: RemonstranceResolutionMode) => boolean
  cancelRemonstrance: () => void
  prepareCustomRescript: (memorialId: string, text: string) => Promise<RescriptReview | null>
  submitCustomRescript: (memorialId: string, text: string, review?: RescriptReview) => Promise<void>
  executeImperialDecree: (
    label: string,
    apCost: number,
    actions: WhitelistedAction[],
    chronicleText: string,
    category?: GameState['chronicle'][number]['category'],
  ) => void

  // V3.0 Decisive Battle Command
  triggerDecisiveBattle: (battleId: BattleId) => void
  commitActiveBattle: (options: {
    commanderId: string | null
    tactic: BattleTactic
    eunuchSupervised: boolean
  }) => void
  dismissActiveBattle: () => void

  // Layer 2: Court Audience / V3.2 Free-Interjection Court Debate
  openMemorialAudience: (memorial: Memorial) => void
  summonCustomAudience: (topic: string, participantIds: string[]) => void
  setAudienceTargetMinister: (ministerId: string | null) => void
  speakInAudience: (
    emperorLine: string,
    options?: { tone?: InterjectionTone; interrupt?: boolean },
  ) => Promise<void>
  triggerAutonomousDebate: () => Promise<void>
  advanceAudienceQueue: () => void
  flushAudienceQueue: () => void
  concludeAudiencePreset: (decreeIdx: number) => void
  concludeAudienceBreakthrough: (breakthrough: AudienceBreakthroughDecree) => void
  prepareAudienceFreeform: (text: string) => Promise<AudienceDraft | null>
  concludeAudienceFreeform: (finalDecreeText: string, prepared?: AudienceDraft) => Promise<void>
  closeAudience: () => void

  // Turn Progression & Layer 3/4 Async Pipelines
  advanceQuarter: () => void
  regenerateBiography: () => Promise<void>
}

const initialSaved = loadSavedGame()
const initialGame = initialSaved ?? createInitialGameState('standard')

export interface AudienceDraft {
  text: string
  runId: number
  audience: ActiveAudience
  game: GameState
  result: Awaited<ReturnType<typeof concludeAudienceByDecree>>
  instructions: string[]
}

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'title',
  runId: 1,
  hasSavedGame: Boolean(initialSaved),
  game: initialGame,
  aiConfig: loadSavedAIConfig(),

  selectedMemorialId: initialGame.memorials[0]?.id ?? null,
  selectedRegionId: 'liaodong',
  activeAudience: null,
  pendingRemonstrance: null,
  isRescriptPending: false,
  isPregeneratingMemorial: false,
  isStreamingBiography: false,
  showAISettings: false,
  showChronicle: false,
  showQuarterModal: false,
  showCodex: false,
  showSaveManager: false,
  showOnboarding: false,
  showScrollExport: false,
  scrollExportKind: 'chronicle',
  scrollExportBattleId: null,
  manualSlots: listManualSlotMetas(),
  previousQuarterMeta: getPreviousQuarterMeta(),
  milestoneMetas: listMilestoneMetas(),
  toasts: [],

  pushToast: (tone, text) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, tone, text }] }))
    setTimeout(
      () => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
      },
      tone === 'gold' ? 6000 : 4500,
    )
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  refreshSaveMetas: () =>
    set({
      manualSlots: listManualSlotMetas(),
      previousQuarterMeta: getPreviousQuarterMeta(),
      milestoneMetas: listMilestoneMetas(),
    }),

  startNewGame: (
    difficulty,
    mandate = 'canonical_crisis',
    ironman = false,
    scenarioId = 'tianqi_accession',
  ) => {
    const fresh = createInitialGameState(difficulty, mandate, ironman, scenarioId)
    persistGame(fresh)
    clearPreviousQuarterSnapshot()
    useCodexStore.getState().recordRunStarted(fresh)
    soundEngine.play('decree')
    const nextRunId = get().runId + 1
    set({
      screen: 'playing',
      runId: nextRunId,
      ...resetPendingWork(),
      hasSavedGame: true,
      game: fresh,
      selectedMemorialId: fresh.memorials[0]?.id ?? null,
      selectedRegionId: scenarioId === 'jiashen_100_days' ? 'jingji' : 'liaodong',
      showQuarterModal: false,
      showChronicle: false,
      showCodex: false,
      showSaveManager: false,
      showOnboarding: !isOnboardingDismissed(),
      previousQuarterMeta: null,
    })
    const mandateDef = getImperialMandate(mandate)
    const scenDef = getScenarioDef(scenarioId)
    const mandateHint = mandate === 'canonical_crisis' ? '' : `【${mandateDef.title}】`
    const ironmanHint = ironman ? '【铁人鉴证】' : ''
    const scenHint = scenarioId === 'tianqi_accession' ? '' : `【${scenDef.title}】`
    get().pushToast(
      'info',
      difficulty === 'hell'
        ? `已开启「历史炼狱」${scenHint}${ironmanHint}${mandateHint}：${formatImperialDate(fresh.turn)}，大明危在旦夕。`
        : `${scenHint}${ironmanHint}${mandateHint}${formatImperialDate(fresh.turn)}，乾清宫灯火通明。`,
    )
    // Silently pre-generate an AI dynamic memorial for next turn if AI Layer 3 is active
    const { aiConfig } = get()
    if (isAIConfigured(aiConfig) && aiConfig.layers.memorials) {
      set({ isPregeneratingMemorial: true })
      void generateAIDynamicMemorial(aiConfig, fresh, fresh.turn + 1)
        .then((mem) => {
          set((s) => {
            if (s.runId !== nextRunId || s.game.turn !== fresh.turn) {
              return s
            }
            if (!mem) return { isPregeneratingMemorial: false }
            return {
              isPregeneratingMemorial: false,
              game: {
                ...s.game,
                pregeneratedMemorials: [...s.game.pregeneratedMemorials, mem].slice(0, 2),
              },
            }
          })
        })
        .catch(() => set(s => s.runId === nextRunId && s.game.turn === fresh.turn
          ? { isPregeneratingMemorial: false } : s))
    }
  },

  triggerDecisiveBattle: (battleId) => {
    const { game } = get()
    if (game.ending || game.activeBattle) return
    if (game.actionPoints < 1) {
      get().pushToast('warn', '本季政令点不足（需 1 点发起御前点将决战）')
      return
    }
    if (!getEligibleBattleTemplates(game).some(b => b.id === battleId)) {
      get().pushToast('warn', '战局已变，此战当前不可发起。')
      return
    }
    const battle = buildActiveBattle(game, battleId)
    if (!battle) return
    if (!computeRegionGarrisonPower(game, battle.theater)) {
      get().pushToast('warn', '此处无可用驻军，待援军抵达后再点将。')
      return
    }
    soundEngine.play('drum')
    const nextState = cloneGameState(game)
    nextState.actionPoints = Math.max(0, nextState.actionPoints - 1)
    nextState.activeBattle = battle
    persistGame(nextState)
    set({ game: nextState })
  },

  commitActiveBattle: (options) => {
    const { game } = get()
    if (!game.activeBattle || game.activeBattle.resolved) return
    if (!computeRegionGarrisonPower(game, game.activeBattle.theater)) {
      get().pushToast('warn', '战区已无可用驻军，请先撤回军令。')
      return
    }
    const { state: resolved, outcome } = resolveDecisiveBattle(game, game.activeBattle, options)
    const ending = evaluateEndings(resolved)
    if (ending) resolved.ending = ending

    if (resolved.ending) {
      playEndingSound(resolved.ending)
    } else if (outcome.victoryTier === 'decisive_victory') {
      soundEngine.play('triumph')
    } else if (outcome.victoryTier === 'defeat') {
      soundEngine.play('bell')
    } else {
      soundEngine.play('drum')
    }

    persistGame(resolved)
    set({ game: resolved })
    get().pushToast(
      outcome.victoryTier === 'defeat' ? 'crimson' : 'gold',
      outcome.summary,
    )
    syncCodexAndNotify(Boolean(game.ending), resolved, get().pushToast)
    if (resolved.ending) {
      void get().regenerateBiography()
    }
  },

  dismissActiveBattle: () => {
    const { game } = get()
    if (!game.activeBattle) return
    soundEngine.play('paper')
    const nextState = { ...game, activeBattle: null }
    persistGame(nextState)
    set({ game: nextState })
  },

  continueSavedGame: () => {
    const saved = loadSavedGame()
    if (!saved) {
      get().startNewGame('standard')
      return
    }
    soundEngine.play('paper')
    set((s) => ({
      screen: 'playing',
      runId: s.runId + 1,
      ...resetPendingWork(),
      game: saved,
      selectedMemorialId:
        saved.memorials.find((m) => !m.resolved)?.id ?? saved.memorials[0]?.id ?? null,
      showSaveManager: false,
      showOnboarding: false,
    }))
  },

  returnToTitle: () =>
    set((s) => ({
      screen: 'title',
      runId: s.runId + 1,
      ...resetPendingWork(),
      showQuarterModal: false,
      showOnboarding: false,
    })),

  exportSaveJson: () => JSON.stringify(get().game, null, 2),

  importSaveJson: (jsonText) => {
    const { screen, game } = get()
    if (screen === 'playing' && game.ironman) {
      get().pushToast('warn', '铁人鉴证模式运行中禁止导入外部存档覆盖进度！')
      return false
    }
    try {
      const parsed = JSON.parse(jsonText) as GameState
      if (!parsed || typeof parsed.turn !== 'number' || !parsed.fiscal || !parsed.emperor) {
        return false
      }
      const migrated = migrateGameState(parsed)
      // Imported external JSON cannot forge Ironman verification status
      if (migrated.ironman) {
        migrated.ironman = false
      }
      persistGame(migrated)
      set((s) => ({
        screen: 'playing',
        runId: s.runId + 1,
        ...resetPendingWork(),
        hasSavedGame: true,
        game: migrated,
        selectedMemorialId:
          migrated.memorials.find((m) => !m.resolved)?.id ?? migrated.memorials[0]?.id ?? null,
        showQuarterModal: false,
      }))
      get().pushToast('success', `已导入存档：${formatImperialDate(migrated.turn)}`)
      return true
    } catch {
      return false
    }
  },

  saveGameToSlot: (slotId, customLabel) => {
    const { game } = get()
    if (game.ironman) {
      get().pushToast('warn', '铁人鉴证模式无需手动多槽存档，进度已自动封存。')
      return false
    }
    const meta = saveToManualSlot(slotId, game, customLabel)
    if (!meta) {
      get().pushToast('warn', '浏览器存储空间不足，存档失败！')
      return false
    }
    set({ manualSlots: listManualSlotMetas() })
    get().pushToast('success', `已封存入御档库：${meta.label}`)
    return true
  },

  loadGameFromSlot: (slotId) => {
    const { screen, game } = get()
    if (screen === 'playing' && game.ironman) {
      get().pushToast('warn', '铁人鉴证模式运行中禁止中途读档！')
      return false
    }
    const loaded = loadFromManualSlot(slotId)
    if (!loaded) {
      get().pushToast('warn', '该槽位为空或数据已损坏')
      return false
    }
    persistGame(loaded)
    set((s) => ({
      screen: 'playing',
      runId: s.runId + 1,
      ...resetPendingWork(),
      hasSavedGame: true,
      game: loaded,
      selectedMemorialId:
        loaded.memorials.find((m) => !m.resolved)?.id ?? loaded.memorials[0]?.id ?? null,
      showQuarterModal: false,
      showOnboarding: false,
    }))
    get().pushToast('success', `已展阅御档：${formatImperialDate(loaded.turn)}（第 ${loaded.turn} 季）`)
    return true
  },

  removeManualSlot: (slotId) => {
    deleteManualSlot(slotId)
    set({ manualSlots: listManualSlotMetas() })
    get().pushToast('info', '已清空该档位记录')
  },

  rollbackPreviousQuarter: () => {
    const { game } = get()
    if (game.ironman) {
      get().pushToast('warn', '铁人鉴证模式已锁定上季回档！')
      return false
    }
    const prev = loadPreviousQuarterSnapshot()
    if (!prev) {
      get().pushToast('warn', '尚无可供回退的上季快照')
      return false
    }
    persistGame(prev)
    clearPreviousQuarterSnapshot()
    set({
      screen: 'playing',
      runId: get().runId + 1,
      ...resetPendingWork(),
      hasSavedGame: true,
      game: prev,
      selectedMemorialId:
        prev.memorials.find((m) => !m.resolved)?.id ?? prev.memorials[0]?.id ?? null,
      showQuarterModal: false,
      previousQuarterMeta: null,
    })
    get().pushToast('gold', `时光倒流：已退回至 ${formatImperialDate(prev.turn)}（第 ${prev.turn} 季）`)
    return true
  },

  loadMilestoneSave: (id) => {
    const { screen, game } = get()
    if (screen === 'playing' && game.ironman) {
      get().pushToast('warn', '铁人鉴证模式禁止中途读档重演历史节点！')
      return false
    }
    const loaded = loadMilestoneSnapshot(id)
    if (!loaded) {
      get().pushToast('warn', '未找到该历史节点快照')
      return false
    }
    persistGame(loaded)
    set({
      screen: 'playing',
      runId: get().runId + 1,
      ...resetPendingWork(),
      hasSavedGame: true,
      game: loaded,
      selectedMemorialId:
        loaded.memorials.find((m) => !m.resolved)?.id ?? loaded.memorials[0]?.id ?? null,
      showQuarterModal: false,
      showOnboarding: false,
    })
    get().pushToast('gold', `已载入史实节点：${formatImperialDate(loaded.turn)}`)
    return true
  },

  selectMemorial: (id) => set({ selectedMemorialId: id }),
  selectRegion: (id) => set({ selectedRegionId: id }),
  setShowAISettings: (v) => set({ showAISettings: v }),
  setShowChronicle: (v) => set({ showChronicle: v }),
  setShowQuarterModal: (v) => set({ showQuarterModal: v }),
  setShowCodex: (v) => set({ showCodex: v }),
  setShowSaveManager: (v) => {
    if (v) {
      get().refreshSaveMetas()
    }
    set({ showSaveManager: v })
  },
  setShowOnboarding: (v) => set({ showOnboarding: v }),
  openScrollExport: (kind = 'chronicle', battleReportId = null) =>
    set({
      showScrollExport: true,
      scrollExportKind: kind,
      scrollExportBattleId: battleReportId,
    }),
  closeScrollExport: () => set({ showScrollExport: false }),

  updateAIConfig: (patch) => {
    const next: AIConfig = {
      ...get().aiConfig,
      ...patch,
      layers: {
        ...get().aiConfig.layers,
        ...patch.layers,
      },
    }
    if (patch.proxyMode) {
      next.useDevProxy = patch.proxyMode === 'dev_proxy'
    } else if (typeof patch.useDevProxy === 'boolean') {
      next.proxyMode = patch.useDevProxy ? 'dev_proxy' : 'direct'
    }
    persistAIConfig(next)
    set({ aiConfig: next })
  },

  issueCourtOrder: (order) => {
    const { game, isRescriptPending, activeAudience, pendingRemonstrance } = get()
    if (game.ending || isRescriptPending || activeAudience || pendingRemonstrance) return
    const next = cloneGameState(game)
    const result = applyCourtOrder(next, order)
    if ('error' in result) {
      get().pushToast('warn', result.error)
      return
    }
    next.fiscal.corruptionRate = computeCorruptionRate(next)
    next.executionEfficiency = computeExecutionEfficiency(next)
    next.chronicle.unshift({
      id: `court_${game.turn}_${order.type}_${Date.now()}`,
      turn: game.turn, dateLabel: formatImperialDate(game.turn), category: 'personnel', text: result.text,
    })
    next.chronicle = next.chronicle.slice(0, 160)
    soundEngine.play('paper')
    persistGame(next)
    set({ game: next })
    get().pushToast('info', result.text)
  },

  auditMemorial: (memorialId) => {
    const { game } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.audited || target.resolved || game.ending) return
    const stale = staleMemorialReason(game, target)
    if (stale) { get().pushToast('warn', stale); return }
    if (game.fiscal.neitang < 8) {
      get().pushToast('warn', '内帑不足 8 万两，东厂番子无银暗访！')
      return
    }

    soundEngine.play('audit')
    const report = executeActions(game, [
      { type: 'LAUNCH_SECRET_AUDIT', targetDesc: target.title.slice(0, 14), costNeitang: true },
    ])
    const nextState = report.state
    nextState.memorials = nextState.memorials.map((m) =>
      m.id === memorialId ? { ...m, audited: true } : m,
    )
    persistGame(nextState)
    set({ game: nextState })
    get().pushToast('crimson', '东厂锦衣卫已呈上朱红密报，请速览实情！')
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
  },

  cancelRemonstrance: () => set({ pendingRemonstrance: null }),

  requestResolveMemorialChoice: (memorialId, choice) => {
    const { game } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.resolved || game.ending) return false
    const reason = choiceBlockReason(game, target, choice)
    if (reason) {
      get().pushToast('warn', reason)
      return false
    }

    const draftAdvice = evaluateCabinetDraft(game, target)
    const pending = buildPendingRemonstrance(game, target, draftAdvice, choice)
    if (pending) {
      soundEngine.play('bell')
      set({ pendingRemonstrance: pending })
      get().pushToast('crimson', `【六科封驳】${pending.censorTitle}封还诏书，请圣上决断！`)
      return false
    }

    get().resolveMemorialChoice(memorialId, choice)
    return true
  },

  resolveRemonstrance: (mode) => {
    const { pendingRemonstrance, game } = get()
    if (!pendingRemonstrance) return false

    const target = game.memorials.find((m) => m.id === pendingRemonstrance.memorialId)
    if (!target || target.resolved || game.ending || staleMemorialReason(game, target)) {
      set({ pendingRemonstrance: null })
      return false
    }

    if (mode === 'audience') {
      const blocked = choiceBlockReason(game, target, pendingRemonstrance.choice)
      if (blocked) {
        get().pushToast('warn', blocked)
        return false
      }
      set({ pendingRemonstrance: null })
      // Open a free court audience including Grand Secretary, sender, and a Donglin critic
      const gsId = game.offices.grand_secretary
      const criticId = ['liu_zongzhou', 'han_kuang', 'ni_yuanlu', 'fan_jingwen'].find(
        (id) =>
          canAttendAudience(game, id) &&
          id !== target.senderId &&
          id !== gsId,
      )
      const participants = Array.from(
        new Set([gsId, target.senderId, criticId].filter((id): id is string => Boolean(id && game.ministers[id]))),
      )
      const remonMemorial: Memorial = {
        ...target,
        audienceSeed: {
          topic: `六科封驳公议：${target.title}`,
          context: `${pendingRemonstrance.censorTitle}就拟旨「${pendingRemonstrance.choice.label}」封还诏书：${pendingRemonstrance.censorSpeech}`,
          participantIds: [...participants, ...(target.audienceSeed?.participantIds ?? [])],
          fallbackExchanges: [
            {
              speakerId: criticId ?? target.senderId,
              speakerName: (criticId ? game.ministers[criticId]?.name : undefined) ?? pendingRemonstrance.censorTitle,
              mood: '激愤抗辩',
              content: pendingRemonstrance.censorSpeech,
            },
            ...(target.audienceSeed?.fallbackExchanges ?? []),
          ],
          fallbackDecrees: [
            {
              label: `仍行原旨：${pendingRemonstrance.choice.label}`,
              description: pendingRemonstrance.choice.description,
              actions: pendingRemonstrance.choice.actions,
              outcomeText: `廷议之后，陛下力排众议仍行「${pendingRemonstrance.choice.label}」。`,
            },
            ...(target.audienceSeed?.fallbackDecrees ?? []).filter(d => d.label !== pendingRemonstrance.choice.label),
          ],
        },
      }
      get().openMemorialAudience(remonMemorial)
      if (get().activeAudience) get().pushToast('gold', '已将封驳诸臣召入乾清宫暖阁，当廷公决是非！')
      return false
    }

    if (mode === 'revise') {
      const nextState = cloneGameState(game)
      const res = applyRemonstranceOutcome(nextState, pendingRemonstrance, 'revise')
      nextState.chronicle = [
        {
          id: `rem_${nextState.turn}_${Date.now()}`,
          turn: nextState.turn,
          dateLabel: formatImperialDate(nextState.turn),
          category: 'decree' as const,
          text: `${pendingRemonstrance.censorTitle}封驳《${target.title}》原拟诏书，帝准改票重拟。`,
        },
        ...nextState.chronicle,
      ].slice(0, 160)
      soundEngine.play('paper')
      persistGame(nextState)
      set({ game: nextState, pendingRemonstrance: null })
      get().pushToast('info', res.summary)
      return false
    }

    const reason = choiceBlockReason(game, target, pendingRemonstrance.choice)
    if (reason) {
      set({ pendingRemonstrance: null })
      get().pushToast('warn', reason)
      return false
    }

    const prevEnacted = countEnactedReforms(game)
    const { nextState, chainProgress, remOutcome } = resolvePetition(game, target, pendingRemonstrance.choice, {
      pending: pendingRemonstrance, mode,
    })

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else if (countEnactedReforms(nextState) > prevEnacted || chainProgress?.completedNow) {
      soundEngine.play('triumph')
    } else if (mode === 'cane') {
      soundEngine.play('drum')
    } else {
      soundEngine.play('stamp')
    }

    persistGame(nextState)
    set({ game: nextState, pendingRemonstrance: null })
    if (remOutcome) get().pushToast(mode === 'cane' ? 'crimson' : 'warn', remOutcome.summary)
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
    return true
  },

  resolveMemorialChoice: (memorialId, choice) => {
    const { game } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.resolved || game.ending || choiceBlockReason(game, target, choice)) return

    const prevEnacted = countEnactedReforms(game)
    const { nextState, chainProgress, report } = resolvePetition(game, target, choice)

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else if (countEnactedReforms(nextState) > prevEnacted || chainProgress?.completedNow) {
      soundEngine.play('triumph')
    } else {
      soundEngine.play('stamp')
    }

    persistGame(nextState)
    set({ game: nextState, pendingRemonstrance: null })

    if (choice.id === withdrawObsoletePetition.id) {
      get().pushToast('info', chainProgress ? '原折已撤回，连环案本回留待下季再核。' : choice.responseText)
    } else if (chainProgress && choice.chainBranch === 'return_for_review') {
      get().pushToast('info', '原议已驳回，连环案本回留待下季再核。')
    } else if (chainProgress) {
      get().pushToast(
        'gold',
        chainProgress.completedNow
          ? `📜 连环大案《${chainProgress.chain.title}》三回尘埃落定！`
          : `🔗 事件链《${chainProgress.chain.title}》推进至第 ${chainProgress.chain.currentStage}/${chainProgress.chain.maxStages} 回，下季将承接此断！`,
      )
    } else if (report.warnings.length > 0) {
      get().pushToast('warn', report.warnings[0])
    } else if (report.effectSummaries[0]) {
      get().pushToast('info', report.effectSummaries[0])
    }

    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)

    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  prepareCustomRescript: async (memorialId, text) => {
    const clean = text.trim().slice(0, 180)
    const { game, aiConfig, runId, isRescriptPending } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!clean || !target || target.resolved || game.ending || isRescriptPending) return null
    const stale = staleMemorialReason(game, target)
    if (stale) { get().pushToast('warn', stale); return null }
    set({ isRescriptPending: true })
    try {
      const result = await judgeCustomRescript(aiConfig, game, target, clean)
      if (get().runId !== runId || !get().game.memorials.includes(target)) return null
      const review = reviewRescript(get().game, runId, target, clean, result)
      if (typeof review === 'string') {
        get().pushToast('warn', review)
        return null
      }
      if (!review.auditOnly && game.actionPoints < 1) {
        get().pushToast('warn', '本季政令点已尽，仍可点选内阁签条或遣东厂密查。')
        return null
      }
      return review
    } catch {
      if (get().runId === runId) get().pushToast('warn', '未能拟旨，原折保留，请再试。')
      return null
    } finally {
      if (get().runId === runId) set({ isRescriptPending: false })
    }
  },

  submitCustomRescript: async (memorialId, text, review) => {
    const draft = review ?? await get().prepareCustomRescript(memorialId, text)
    if (!draft) return
    const { game: currentGame, runId } = get()
    const target = currentGame.memorials.find((m) => m.id === memorialId)
    const clean = text.trim().slice(0, 180)
    if (draft.runId !== runId || draft.text !== clean || draft.target !== target ||
        !target || target.resolved || staleMemorialReason(currentGame, target) ||
        currentGame.ending || (!draft.auditOnly && currentGame.actionPoints < 1)) {
      get().pushToast('warn', '案情已变，请重新拟旨。')
      return
    }
    if (draft.auditOnly) {
      get().auditMemorial(memorialId)
      return
    }
    try {
      const { judgment, usedAI, errorNote, matchedChoice } = draft.result
      if (matchedChoice && !deskChoices(currentGame, target).includes(matchedChoice) &&
          judgeTicket(currentGame, target, clean)?.matchedChoice !== matchedChoice) {
        get().pushToast('warn', '原签已变，请重新核旨。')
        return
      }
      const currentReview = reviewRescript(currentGame, runId, target, clean, draft.result)
      if (typeof currentReview === 'string' || currentReview.instructions.join('\n') !== draft.instructions.join('\n')) {
        get().pushToast('warn', typeof currentReview === 'string' ? currentReview : '钱粮或案情已变，请重新拟旨核对。')
        return
      }
      const draftAdvice = evaluateCabinetDraft(currentGame, target)
      const prevEnacted = countEnactedReforms(currentGame)
      // Script-only flags and appointments must come from the live, eligible ticket.
      const actions = rescriptActions(draft.result)
      const blocked = orderBlockReason(currentGame, actions)
      if (blocked) { get().pushToast('warn', blocked); return }
      const report = executeActions(currentGame, actions, { provenByAudit: target.audited && matchedChoice?.requiresAudited })
      if (nothingEnacted(report, get().pushToast)) return
      const nextState = report.state

      // 1B: Direct Imperial Rescript ("中旨直发") privilege: bypasses Six-Office remonstrance
      // at the cost of 1 Action Point plus political backlash from bypassing cabinet drafts.
      nextState.actionPoints = Math.max(0, nextState.actionPoints - 1)
      nextState.emperor.stubbornness = Math.min(100, nextState.emperor.stubbornness + 3)
      nextState.chillingEffect = Math.min(100, nextState.chillingEffect + 4)
      nextState.factions.donglin.satisfaction = Math.max(
        0,
        nextState.factions.donglin.satisfaction - 4,
      )

      const cabinetFeedback =
        !currentReview.keepOpen && judgment.validity !== 'absurd_magic'
          ? applyCustomRescriptCabinetReaction(nextState, draftAdvice, matchedChoice?.label ?? affirmativeClauses(clean), actions, matchedChoice?.id)
          : null
      nextState.executionEfficiency = computeExecutionEfficiency(nextState)

      nextState.memorials = nextState.memorials.map((m) =>
        m.id === memorialId && !currentReview.keepOpen
          ? {
              ...m,
              resolved: true,
              chosenLabel: judgment.stampSummary,
              customRescript: clean,
              audited: m.audited || actions.some((a) => a.type === 'LAUNCH_SECRET_AUDIT'),
              resolutionResponse: judgment.ministerResponse,
              resolutionEffects: [
                usedAI ? '【AI 司礼监亲译】' : '【本地司礼监规则解析】',
                '【御笔手批另耗】政令点 -1、刚愎 +3、寒心 +4、东林满意 -4',
                ...report.effectSummaries,
                ...(cabinetFeedback ? [cabinetFeedback] : []),
                ...report.warnings,
              ],
            }
          : m,
      )

      nextState.customRescriptHistory = [
        {
          turn: nextState.turn,
          dateLabel: formatImperialDate(nextState.turn),
          memorialTitle: target.title,
          rescript: clean,
          receipt: [
            ...(matchedChoice && target.chainMeta ? [matchedChoice.responseText] : []),
            ...report.effectSummaries, ...report.warnings,
            ...(currentReview.keepOpen ? ['当时原折仍待批。'] : []),
            ...(target.chainMeta && !matchedChoice ? ['本案未断，下季复奏本回。'] : []),
            ...(cabinetFeedback ? [cabinetFeedback] : []),
          ].map(line => line.replace(/[。；]$/, '')).join('；'),
          validity: judgment.validity,
        },
        ...nextState.customRescriptHistory,
      ].slice(0, 40)

      nextState.chronicle = [
        {
          id: `cres_${nextState.turn}_${Date.now()}`,
          turn: nextState.turn,
          dateLabel: formatImperialDate(nextState.turn),
          category: 'decree' as const,
          text: [judgment.chronicleNote, draft.result.plan && matchedChoice?.chronicleText,
            ...report.effectSummaries.filter(line => /万两|处斩|处决/.test(line)),
            currentReview.keepOpen ? '本旨另办，原折仍待批。' : '',
          ].filter(Boolean).join(' '),
          isCustomRescript: true,
        },
        ...nextState.chronicle,
      ].slice(0, 160)

      const chainProgress = advanceEventChainAfterResolution(nextState, target, {
        decisionLabel: matchedChoice?.label ?? `御笔亲批「${affirmativeClauses(clean)}」`,
        branchTag: matchedChoice && (matchedChoice.chainBranch ?? (matchedChoice.requiresAudited ? 'audit_reveal' : 'pragmatic')),
        usedAuditReveal: Boolean(matchedChoice?.requiresAudited),
        outcomeSummary: judgment.ministerResponse,
        isCustomRescript: true,
      })

      const ending = evaluateEndings(nextState)
      if (ending) nextState.ending = ending

      if (nextState.ending) {
        playEndingSound(nextState.ending)
      } else if (countEnactedReforms(nextState) > prevEnacted || chainProgress?.completedNow) {
        soundEngine.play('triumph')
      } else if (judgment.validity === 'absurd_magic') {
        soundEngine.play('bell')
      } else {
        soundEngine.play('stamp')
      }

      persistGame(nextState)
      set({ game: nextState, pendingRemonstrance: null })

      if (judgment.validity === 'absurd_magic') {
        get().pushToast('crimson', '圣旨违背天道时局，遭户部与司礼监惊恐婉拒！')
      } else if (currentReview.keepOpen) {
        get().pushToast('info', report.effectSummaries.join('。') + '。原折仍待裁决。')
      } else if (chainProgress?.chain.dismissed || chainProgress?.chain.lastReview) {
        get().pushToast('info', chainProgress.chain.dismissed ? '奉旨撤案，不再续奏。' : chainProgress.chain.lastReview!)
      } else if (chainProgress) {
        get().pushToast(
          'gold',
          chainProgress.completedNow
            ? `📜 御笔亲批终结连环大案《${chainProgress.chain.title}》！`
            : `🔗 亲笔朱批已写入事件链《${chainProgress.chain.title}》，下季将据实演化续回！`,
        )
      } else if (errorNote) {
        get().pushToast('warn', errorNote)
      } else {
        get().pushToast(
          'success',
          usedAI ? `AI 已转译朱批：「${judgment.stampSummary}」` : `御批已落盘：「${judgment.stampSummary}」`,
        )
      }

      syncCodexAndNotify(Boolean(currentGame.ending), nextState, get().pushToast)

      if (nextState.ending) {
        void get().regenerateBiography()
      }
    } catch {
      get().pushToast('warn', '朱批处理异常，请重试。')
    }
  },

  executeImperialDecree: (label, apCost, actions, chronicleText, category = 'decree') => {
    const { game } = get()
    if (game.ending) return
    if (game.actionPoints < apCost) {
      get().pushToast('warn', `本季勤政行动点不足（需 ${apCost} 点，余 ${game.actionPoints} 点）`)
      return
    }
    const prevEnacted = countEnactedReforms(game)
    const blocked = orderBlockReason(game, actions)
    if (blocked) { get().pushToast('warn', blocked); return }
    const report = executeActions(game, actions)
    if (nothingEnacted(report, get().pushToast)) return
    const nextState = report.state
    nextState.actionPoints = Math.max(0, nextState.actionPoints - apCost)
    nextState.chronicle = [
      {
        id: `pol_${nextState.turn}_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category,
        text: chronicleText,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else if (countEnactedReforms(nextState) > prevEnacted) {
      soundEngine.play('triumph')
    } else if (category === 'military') {
      soundEngine.play('drum')
    } else if (category === 'fiscal') {
      soundEngine.play('coin')
    } else {
      soundEngine.play('decree')
    }

    persistGame(nextState)
    const { activeAudience, pendingRemonstrance } = get()
    const pending = pendingRemonstrance && nextState.memorials.find(m => m.id === pendingRemonstrance.memorialId)
    set({
      game: nextState,
      activeAudience: activeAudience && isAudienceCurrent(nextState, activeAudience) ? activeAudience : null,
      pendingRemonstrance: pending && !staleMemorialReason(nextState, pending) ? pendingRemonstrance : null,
    })
    get().pushToast(
      report.warnings.length > 0 ? 'warn' : 'info',
      report.warnings[0] ?? `${label}：${report.effectSummaries.join('；') || '圣旨已行'}`,
    )
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  openMemorialAudience: (memorial) => {
    const { game } = get()
    if (game.ending || !canDiscussMemorial(game, memorial.id)) {
      get().pushToast('warn', '此折已不宜召对，请返回御案查看最新案情。')
      return
    }
    const seed = memorial.audienceSeed
    const invited = seed?.participantIds ?? [memorial.senderId, ...Object.values(game.offices)]
    const participantIds = [...new Set(invited)]
      .filter((id): id is string => Boolean(id && canAttendAudience(game, id)))
      .slice(0, seed ? undefined : 3)
    if (!participantIds.length) {
      get().pushToast('warn', '所召臣工均无法入殿，请另择处置。')
      return
    }
    soundEngine.play('decree')

    const openingMessages = seed
      ? seed.fallbackExchanges.filter((ex) => participantIds.includes(ex.speakerId)).map((ex, idx) => {
          const m = game.ministers[ex.speakerId]
          return {
            id: `open_${idx}`,
            role: 'minister' as const,
            speakerId: ex.speakerId,
            speakerName: ex.speakerName,
            speakerTitle: m?.office ? OFFICE_LABELS[m.office] : '殿前重臣',
            faction: m?.faction,
            mood: ex.mood,
            content: ex.content,
          }
        })
      : [
          {
            id: 'open_0',
            role: 'narrator' as const,
            speakerName: '司礼监宣召',
            content: `众重臣奉召入乾清宫暖阁，就「${memorial.title}」一案跪候圣问。`,
          },
        ]

    const initialTension = clamp(
      36 + (memorial.urgency === 'crisis' ? 16 : 6) + Math.round(game.chillingEffect * 0.18),
      20,
      85,
    )

    set({
      activeAudience: {
        topic: seed?.topic ?? `平台召对：${memorial.title}`,
        context: seed?.context ?? memorial.content,
        sourceMemorialId: memorial.id,
        participantIds,
        round: 1,
        maxRounds: 8,
        messages: openingMessages,
        fallbackDecrees: seed?.fallbackDecrees.filter(d => {
          const ticket = sourceTicket(memorial, d)
          return !(ticket && choiceBlockReason(game, memorial, ticket)) && !memorialOrderBlockReason(game, memorial, d.actions)
        }) ?? [],
        isThinking: false,
        concluded: false,
        targetMinisterId: null,
        courtTension: initialTension,
        ministerStances: buildInitialMinisterStances(game, participantIds),
        pendingQueue: [],
        interruptedCount: 0,
        debateSummaryNote: '诸臣已列班就位，陛下可点名质询、令纵臣互辩，或随时拍案插话打断。',
      },
    })
  },

  summonCustomAudience: (topic, participantIds) => {
    const { game } = get()
    if (game.ending) return
    const validIds = [...new Set(participantIds)].filter((id) => canAttendAudience(game, id))
    if (!validIds.length) {
      get().pushToast('warn', '所召臣工均无法入殿，请重新点名。')
      return
    }
    if (game.actionPoints < 1) {
      get().pushToast('warn', '本季行动点已耗尽，无法再行平台召对！')
      return
    }
    soundEngine.play('decree')
    const nextState = cloneGameState(game)
    nextState.actionPoints -= 1
    persistGame(nextState)

    const names = validIds.map((id) => nextState.ministers[id].name).join('、')
    set({
      game: nextState,
      activeAudience: {
        topic,
        context: `陛下特召 ${names} 入乾清宫暖阁廷议「${topic}」，众臣各怀心思，静候天子发问。`,
        participantIds: validIds,
        round: 1,
        maxRounds: 8,
        messages: [
          {
            id: 'summon_0',
            role: 'narrator',
            speakerName: '乾清宫暖阁',
            content: `${names} 奉急召趋步入殿，叩首山呼万岁，屏息静候陛下垂询「${topic}」。`,
          },
        ],
        fallbackDecrees: [
          {
            label: '切责诸臣共克时艰、各自领命退班',
            description: '微增威望并令朝堂暂归肃静',
            actions: [
              { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 },
              { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 },
            ],
            outcomeText: '众臣齐呼谨遵圣谕，怀着各自算盘鱼贯退朝。',
          },
        ],
        isThinking: false,
        concluded: false,
        targetMinisterId: null,
        courtTension: clamp(34 + Math.round(nextState.chillingEffect * 0.2), 20, 80),
        ministerStances: buildInitialMinisterStances(nextState, validIds),
        pendingQueue: [],
        interruptedCount: 0,
        debateSummaryNote: '暖阁辩论已启：点击左侧重臣可点名逼问，亦可按「纵臣互辩」冷眼观战。',
      },
    })
  },

  setAudienceTargetMinister: (ministerId) => {
    set((s) => {
      if (!s.activeAudience || s.activeAudience.concluded) return {}
      if (ministerId && !s.activeAudience.participantIds.includes(ministerId)) return {}
      return {
        activeAudience: {
          ...s.activeAudience,
          targetMinisterId: ministerId,
        },
      }
    })
  },

  advanceAudienceQueue: () => {
    set((s) => {
      const aud = s.activeAudience
      if (!aud || !aud.pendingQueue || aud.pendingQueue.length === 0) return {}
      const [nextMsg, ...rest] = aud.pendingQueue
      soundEngine.play('paper')
      return {
        activeAudience: {
          ...aud,
          ...showReplies(aud, [nextMsg]),
          pendingQueue: rest,
        },
      }
    })
  },

  flushAudienceQueue: () => {
    set((s) => {
      const aud = s.activeAudience
      if (!aud || !aud.pendingQueue || aud.pendingQueue.length === 0) return {}
      return {
        activeAudience: {
          ...aud,
          ...showReplies(aud, aud.pendingQueue),
          pendingQueue: [],
        },
      }
    })
  },

  speakInAudience: async (emperorLine, options) => {
    const clean = emperorLine.trim()
    const { activeAudience, game } = get()
    if (!clean || !canActInAudience(game, activeAudience)) return

    const tone: InterjectionTone = options?.tone ?? 'normal'
    const hadPending = (activeAudience.pendingQueue?.length ?? 0) > 0
    const isInterrupt = Boolean(options?.interrupt || hadPending)
    const last = activeAudience.messages.at(-1)
    const lastMinisterMsg = last?.role === 'minister' ? last : undefined
    const interruptedMinisterName = isInterrupt
      ? lastMinisterMsg?.speakerName ?? activeAudience.pendingQueue?.find(m => m.role === 'minister')?.speakerName ?? null
      : null
    const targetMinister = activeAudience.targetMinisterId
      ? game.ministers[activeAudience.targetMinisterId]
      : null

    let baseMessages = activeAudience.messages
    if (isInterrupt && lastMinisterMsg && !lastMinisterMsg.confessionFor) {
      soundEngine.play('stamp')
      baseMessages = baseMessages.map((m) =>
        m.id === lastMinisterMsg.id ? { ...m, interrupted: true } : m,
      )
      baseMessages = [
        ...baseMessages,
        {
          id: `int_cue_${Date.now()}`,
          role: 'narrator',
          speakerName: '殿前突震',
          content: `（${lastMinisterMsg.speakerName}话音未落，龙案忽闻一声惊堂重拍，陛下骤然插话喝断！）`,
        },
      ]
    } else if (tone === 'slam_table') {
      soundEngine.play('drum')
    }

    const updatedAudience: ActiveAudience = {
      ...activeAudience,
      isThinking: true,
      pendingQueue: [],
      interruptedCount: (activeAudience.interruptedCount ?? 0) + (isInterrupt ? 1 : 0),
      messages: [
        ...baseMessages,
        {
          id: `emp_${Date.now()}`,
          role: 'emperor',
          speakerName: '崇祯皇帝（朕）',
          tone,
          targetMinisterName: targetMinister?.name,
          mood: INTERJECTION_TONE_META[tone].label,
          content: clean,
        },
      ],
    }
    await resolveAudienceRound(get, set, updatedAudience, clean, {
      tone,
      targetMinisterId: activeAudience.targetMinisterId,
      interruptedMinisterName,
    })
  },

  triggerAutonomousDebate: async () => {
    const { activeAudience, game } = get()
    if (!canActInAudience(game, activeAudience)) return

    const heard = showReplies(activeAudience, activeAudience.pendingQueue ?? [])
    const updatedAudience: ActiveAudience = {
      ...activeAudience,
      ministerStances: heard.ministerStances,
      isThinking: true,
      messages: [
        ...heard.messages,
        {
          id: `obs_${Date.now()}`,
          role: 'narrator',
          speakerName: '御前旁听',
          content: '陛下端坐龙椅默然不语，挥手示意诸臣自辩是非——殿中顿起唇枪舌剑！',
        },
      ],
      pendingQueue: [],
    }
    await resolveAudienceRound(
      get,
      set,
      updatedAudience,
      '（陛下默然旁听，令诸臣自行激辩）',
      {
        tone: 'observe',
        targetMinisterId: activeAudience.targetMinisterId,
        autonomousClash: true,
      },
    )
  },

  concludeAudiencePreset: (decreeIdx) => {
    const { activeAudience, game } = get()
    if (!canActInAudience(game, activeAudience)) return
    const decree = activeAudience.fallbackDecrees[decreeIdx]
    if (!decree) return

    const sourceMem = activeAudience.sourceMemorialId
      ? game.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    const draftAdvice = sourceMem ? evaluateCabinetDraft(game, sourceMem) : null
    const ticket = sourceMem && sourceTicket(sourceMem, decree)
    const blocked = sourceMem
      ? (ticket && choiceBlockReason(game, sourceMem, ticket)) || memorialOrderBlockReason(game, sourceMem, decree.actions)
      : orderBlockReason(game, decree.actions)
    if (blocked) { get().pushToast('warn', blocked); return }
    const report = executeActions(game, decree.actions, { provenByAudit: sourceMem?.audited && ticket?.requiresAudited })
    if (nothingEnacted(report, get().pushToast)) return
    const nextState = report.state
    const cabinetNote = draftAdvice
      ? applyAudienceCabinetReaction(nextState, draftAdvice, decree.actions)
      : null
    nextState.executionEfficiency = computeExecutionEfficiency(nextState)
    const allEffects = [
      ...report.effectSummaries,
      ...(cabinetNote ? [cabinetNote] : []),
      ...report.warnings,
    ]
    if (activeAudience.sourceMemorialId) {
      nextState.memorials = nextState.memorials.map((m) =>
        m.id === activeAudience.sourceMemorialId
          ? {
              ...m,
              resolved: true,
              chosenLabel: `廷议圣裁 · ${decree.label}`,
              resolutionResponse: decree.outcomeText,
              resolutionEffects: allEffects,
            }
          : m,
      )
    }
    if (sourceMem) {
      advanceEventChainAfterResolution(nextState, sourceMem, {
        decisionLabel: `廷议圣裁：${decree.label}`,
        outcomeSummary: decree.outcomeText,
        branchTag: ticket?.chainBranch,
        usedAuditReveal: Boolean(ticket?.requiresAudited),
      })
    }
    nextState.chronicle = [
      {
        id: `aud_fin_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: 'audience' as const,
        text: `御前廷议「${activeAudience.topic}」，帝决断「${decree.label}」。`,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else {
      soundEngine.play('stamp')
    }

    persistGame(nextState)
    set({
      game: nextState,
      pendingRemonstrance: null,
      activeAudience: {
        ...activeAudience,
        pendingQueue: [],
        concluded: true,
        finalSummary: `${decree.outcomeText}${allEffects.length ? `\n\n【朝局变动】${allEffects.join('；')}` : ''}`,
      },
    })
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  concludeAudienceBreakthrough: (selection) => {
    const { activeAudience, game } = get()
    if (!canActInAudience(game, activeAudience)) return
    const breakthrough = computeAudienceBreakthroughs(game, activeAudience).find(b => b.id === selection.id)
    if (!breakthrough) return

    const sourceMem = activeAudience.sourceMemorialId
      ? game.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    // Rewards for other matters do not decide this petition or advance its chain.
    const decidesPetition = sourceMem && !sourceMem.chainMeta && breakthrough.resolvesPetition
    const draftAdvice = decidesPetition ? evaluateCabinetDraft(game, sourceMem) : null
    const blocked = orderBlockReason(game, breakthrough.actions)
    if (blocked) { get().pushToast('warn', blocked); return }
    const report = executeActions(game, breakthrough.actions, { provenByAudit: breakthrough.kind === 'confess_seize' })
    if (nothingEnacted(report, get().pushToast)) return
    const nextState = report.state
    nextState.audienceRewardTurns = { ...nextState.audienceRewardTurns, [breakthrough.id]: game.turn }
    const pendingNote = sourceMem && !decidesPetition ? '原折尚未裁决，请回御案另批。' : ''
    const cabinetNote = draftAdvice
      ? applyAudienceCabinetReaction(nextState, draftAdvice, breakthrough.actions)
      : null
    nextState.executionEfficiency = computeExecutionEfficiency(nextState)
    const allEffects = [
      `【廷议圣裁】${breakthrough.label}`,
      ...report.effectSummaries,
      ...(cabinetNote ? [cabinetNote] : []),
      ...report.warnings,
    ]

    if (decidesPetition) {
      nextState.memorials = nextState.memorials.map((m) =>
        m.id === sourceMem.id
          ? {
              ...m,
              resolved: true,
              chosenLabel: breakthrough.label,
              resolutionResponse: breakthrough.outcomeText,
              resolutionEffects: allEffects,
            }
          : m,
      )
    }

    nextState.chronicle = [
      {
        id: `aud_brk_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: 'audience' as const,
        text: breakthrough.kind === 'confess_seize'
          ? `${breakthrough.outcomeText}追赃 ${nextState.fiscal.neitang - game.fiscal.neitang} 万两归入内帑。`
          : `御前廷议，帝下旨「${breakthrough.label}」。${pendingNote ? '原折留待另议。' : ''}`,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else {
      soundEngine.play('triumph')
    }

    persistGame(nextState)
    set({
      game: nextState,
      pendingRemonstrance: null,
      activeAudience: {
        ...activeAudience,
        pendingQueue: [],
        concluded: true,
        finalSummary: `${breakthrough.outcomeText}${pendingNote}\n\n【朝局变动】${allEffects.join('；')}`,
      },
    })
    get().pushToast('gold', `⚡ 廷议破防圣裁落地：${breakthrough.label}`)
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  prepareAudienceFreeform: async (value) => {
    const { activeAudience: original, game, runId, aiConfig } = get()
    const text = value.trim()
    if (!text || !canActInAudience(game, original)) return null
    const pending = { ...original, messages: [...original.messages], isThinking: true }
    const finish = beginAudienceRequest(get, set, pending)
    try {
      const result = await concludeAudienceByDecree(aiConfig, game, pending, text, runId)
      const reason = result.needsRevision || (!result.review && !result.actions.length ? '未拟出可执行的旨意，请改拟。' : '') ||
        orderBlockReason(game, result.actions)
      const active = finish(reason || undefined)
      if (!active) return null
      const audience = { ...active, isThinking: false }
      set({ activeAudience: audience })
      if (game !== get().game) { get().pushToast('warn', '案情已变，请重新核旨。'); return null }
      const monetary = result.actions.every(a => a.type === 'TRANSFER_NEITANG_TO_TAICANG' ||
        a.type === 'FUND_ARMY' || a.type === 'RELIEF_DISASTER')
      const instructions = result.review?.instructions ?? (monetary
        ? fundingPreview(game, result.actions) : executeActions(game, result.actions).effectSummaries)
      if (!instructions.length) { get().pushToast('warn', '未能核实旨意，请改拟。'); return null }
      return { text, runId, audience, game, result, instructions }
    } catch {
      finish('圣裁复诵未能送达，请改拟。')
      return null
    }
  },

  concludeAudienceFreeform: async (finalDecreeText, prepared) => {
    const { activeAudience: original, aiConfig, game, runId } = get()
    const clean = original?.sourceMemorialId ? finalDecreeText.trim().slice(0, 180) : finalDecreeText.trim()
    if (!clean || !canActInAudience(game, original)) return

    if (prepared && (prepared.game !== game || prepared.runId !== runId || prepared.audience !== original || prepared.text !== clean)) {
      get().pushToast('warn', '廷议或旨意已变，请重新拟旨。')
      return
    }

    const auditSource = () => {
      const id = original.sourceMemorialId
      const source = get().game.memorials.find(m => m.id === id)
      if (!source || source.audited) {
        get().pushToast('warn', source ? '此折已有密报，请另拟圣裁。' : '请回御案选定一折，再遣东厂密查。')
        return
      }
      get().auditMemorial(source.id)
      if (get().game.memorials.some(m => m.id === id && m.audited)) {
        set({ activeAudience: null, selectedMemorialId: source.id })
      }
    }
    if (!SHARED_MAGIC_CHEAT_PATTERN.test(clean) && previewAudienceTicket(game, original, clean, runId) === undefined) {
      const exact = original.fallbackDecrees.filter(d => decreeKey(d.label) === decreeKey(clean))
      if (exact.length === 1) {
        get().concludeAudiencePreset(original.fallbackDecrees.indexOf(exact[0]))
        return
      }
      if (!exact.length && isAuditOnly(clean)) {
        auditSource()
        return
      }
    }

    const pending: ActiveAudience = {
      ...original,
      messages: [...original.messages],
      pendingQueue: [],
      isThinking: true,
    }
    const finish = beginAudienceRequest(get, set, pending)
    let res: Awaited<ReturnType<typeof concludeAudienceByDecree>>
    try {
      res = prepared?.result ?? await concludeAudienceByDecree(aiConfig, game, pending, clean, runId)
    } catch {
      finish('廷议圣裁未能送达，请重新拟旨。')
      return
    }
    const activeAudience = finish(res.needsRevision || (!res.review && !res.actions.length ? '未拟出可执行的圣裁，请改拟。' : undefined))
    if (!activeAudience) return
    const validity = res.validity ?? 'valid'
    const currentGame = get().game
    const sourceMem = activeAudience.sourceMemorialId
      ? currentGame.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    if (res.review && sourceMem) {
      // A written ruling on the original petition is a direct rescript, including
      // the same action point, cabinet feedback, chain branch and chronicle.
      await get().submitCustomRescript(sourceMem.id, clean, res.review)
      if (get().activeAudience !== activeAudience) return
      const resolved = get().game.memorials.find(m => m.id === sourceMem.id && m.resolved)
      if (!resolved && res.review.keepOpen && get().game !== currentGame) {
        set({ activeAudience: null, selectedMemorialId: sourceMem.id })
        return
      }
      const effects = resolved?.resolutionEffects?.join('；')
      set({
        activeAudience: {
          ...activeAudience, isThinking: false, concluded: Boolean(resolved),
          finalSummary: resolved ? `${resolved.resolutionResponse}${effects ? `\n\n【朝局变动】${effects}` : ''}` : undefined,
        },
      })
      return
    }
    const draftAdvice = sourceMem ? evaluateCabinetDraft(currentGame, sourceMem) : null
    if (res.actions.some(a => a.type === 'LAUNCH_SECRET_AUDIT')) {
      set({ activeAudience: { ...activeAudience, isThinking: false } })
      if (res.actions.length === 1) auditSource()
      else get().pushToast('warn', '请先单批密查，待呈报后再行裁决。')
      return
    }
    const blocked = orderBlockReason(currentGame, res.actions)
    if (blocked) { finish(blocked); return }
    const report = executeActions(currentGame, res.actions)
    if (!report.effectSummaries.length && report.warnings.length) {
      finish(report.warnings[0])
      return
    }
    const nextState = report.state
    const cabinetNote =
      draftAdvice && validity !== 'absurd_magic'
        ? applyAudienceCabinetReaction(nextState, draftAdvice, res.actions)
        : null
    nextState.executionEfficiency = computeExecutionEfficiency(nextState)
    const allEffects = [
      ...report.effectSummaries,
      ...(cabinetNote ? [cabinetNote] : []),
      ...report.warnings,
    ]

    if (activeAudience.sourceMemorialId) {
      nextState.memorials = nextState.memorials.map((m) =>
        m.id === activeAudience.sourceMemorialId
          ? {
              ...m,
              resolved: true,
              chosenLabel: validity === 'absurd_magic' ? '荒诞圣裁（搁置）' : '廷议御裁',
              customRescript: clean,
              resolutionResponse: res.outcomeSummary,
              resolutionEffects: allEffects,
            }
          : m,
      )
    }
    if (sourceMem) {
      advanceEventChainAfterResolution(nextState, sourceMem, {
        decisionLabel: `廷议御裁「${affirmativeClauses(clean)}」`,
        outcomeSummary: res.outcomeSummary,
        isCustomRescript: true,
      })
    }

    nextState.customRescriptHistory = [
      {
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        memorialTitle: activeAudience.topic,
        rescript: clean,
        receipt: allEffects.join('；'),
        validity,
      },
      ...nextState.customRescriptHistory,
    ].slice(0, 40)

    nextState.chronicle = [
      {
        id: `aud_ai_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: 'audience' as const,
        text: [res.chronicleNote, ...report.effectSummaries.filter(line => /万两|处斩|处决/.test(line))].join(' '),
        isCustomRescript: true,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else if (validity === 'absurd_magic') {
      soundEngine.play('bell')
    } else {
      soundEngine.play('stamp')
    }

    persistGame(nextState)
    set({
      game: nextState,
      pendingRemonstrance: null,
      activeAudience: {
        ...activeAudience,
        pendingQueue: [],
        isThinking: false,
        concluded: true,
        finalSummary: `${res.outcomeSummary}${allEffects.length ? `\n\n【朝局变动】${allEffects.join('；')}` : ''}`,
      },
    })
    if (validity === 'absurd_magic') {
      get().pushToast('crimson', '廷议圣裁违背天道时局，满朝惊骇失色！')
    }
    syncCodexAndNotify(Boolean(currentGame.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  closeAudience: () => set({ activeAudience: null }),

  advanceQuarter: () => {
    const { game, aiConfig, isRescriptPending, activeAudience, runId: currentRunId } = get()
    if (game.ending) return
    if (get().pendingRemonstrance || (activeAudience && !activeAudience.concluded)) {
      get().pushToast('warn', '请先处理或退出封驳、廷议，再结束本季。')
      return
    }
    if (isRescriptPending) {
      get().pushToast('warn', '司礼监正在誊录御批或廷议尚未落笔，请稍候片刻再结束本季')
      return
    }

    // Preserve previous-quarter rollback snapshot before settling (unless Ironman mode is active)
    let nextRollbackMeta = get().previousQuarterMeta
    if (!game.ironman) {
      nextRollbackMeta = savePreviousQuarterSnapshot(game)
    }

    const unresolvedCount = pendingPetitionCount(game)
    if (unresolvedCount > 0) {
      get().pushToast('warn', `尚有 ${unresolvedCount} 本奏折留中未批，勤政与威望微降。`)
    }
    const resolvedState = settlePlayerQuarter(game)

    // Auto-record historical milestone snapshots right before major crises
    const newMilestone = recordMilestoneSnapshotIfEligible(game, resolvedState)

    openQuarterDesk(resolvedState)

    // Play contextual settlement audio feedback
    const quarterEvents = resolvedState.lastQuarterSummary?.events ?? []
    if (resolvedState.ending) {
      playEndingSound(resolvedState.ending)
    } else if (
      quarterEvents.some((e) =>
        /(陷落|沦陷|破长城|断绝|哗变|逼京|复炽|复叛)/.test(e),
      )
    ) {
      soundEngine.play('drum')
    } else if (quarterEvents.some((e) => e.includes('变法告成'))) {
      soundEngine.play('triumph')
    } else {
      soundEngine.play('coin')
    }

    persistGame(resolvedState)
    set({
      game: resolvedState,
      activeAudience: null,
      isPregeneratingMemorial: false,
      selectedMemorialId: resolvedState.memorials[0]?.id ?? null,
      pendingRemonstrance: null,
      showQuarterModal: !resolvedState.ending,
      previousQuarterMeta: nextRollbackMeta,
      milestoneMetas: newMilestone ? listMilestoneMetas() : get().milestoneMetas,
    })

    if (newMilestone) {
      get().pushToast('gold', `📜 皇史宬已自动留存快照：${newMilestone.label}`)
    }

    syncCodexAndNotify(Boolean(game.ending), resolvedState, get().pushToast)

    if (resolvedState.ending) {
      void get().regenerateBiography()
      return
    }

    const settledTurn = resolvedState.turn

    // Async Layer 4a: Generate fresh AI Jingbao / Dibao rumors without blocking!
    if (isAIConfigured(aiConfig) && aiConfig.layers.historian) {
      const summaryEvents = resolvedState.lastQuarterSummary?.events ?? []
      void generateAIGazette(aiConfig, resolvedState, summaryEvents).then((aiItems) => {
        if (!aiItems) return
        set((s) => {
          if (s.runId !== currentRunId || s.game.turn !== settledTurn) return s
          const updated = {
            ...s.game,
            gazette: aiItems,
            lastQuarterSummary: s.game.lastQuarterSummary
              ? { ...s.game.lastQuarterSummary, gazette: aiItems }
              : null,
          }
          persistGame(updated)
          return { game: updated }
        })
      })
    }

    // Async Layer 3: Silently pre-generate 1 dynamic memorial (or active chain sequel!) for NEXT quarter
    if (
      isAIConfigured(aiConfig) &&
      aiConfig.layers.memorials &&
      resolvedState.pregeneratedMemorials.length < 1
    ) {
      set({ isPregeneratingMemorial: true })
      void generateAIDynamicMemorial(aiConfig, resolvedState, resolvedState.turn + 1)
        .then((mem) => {
          set((s) => {
            if (s.runId !== currentRunId || s.game.turn !== settledTurn) {
              return s
            }
            if (!mem) return { isPregeneratingMemorial: false }
            const emergent = extractEmergentChain(mem)
            const cleanMem: Memorial = { ...mem }
            const existingChains = s.game.activeEventChains ?? []
            const nextChains =
              emergent && !existingChains.some((c) => c.id === emergent.id)
                ? [...existingChains, emergent]
                : existingChains
            const updated: GameState = {
              ...s.game,
              activeEventChains: nextChains,
              pregeneratedMemorials: [...s.game.pregeneratedMemorials, cleanMem].slice(0, 2),
            }
            persistGame(updated)
            return { game: updated, isPregeneratingMemorial: false }
          })
        })
        .catch(() => set(s => s.runId === currentRunId && s.game.turn === settledTurn
          ? { isPregeneratingMemorial: false } : s))
    }
  },

  regenerateBiography: async () => {
    const { game, aiConfig, runId: startRunId } = get()
    if (!game.ending) return
    set({
      isStreamingBiography: true,
      game: { ...game, aiBiography: '' },
    })

    let acc = ''
    await streamMingBiography(
      aiConfig,
      game,
      (chunk) => {
        if (get().runId !== startRunId) return
        acc += chunk
        set((s) => ({
          game: { ...s.game, aiBiography: acc },
        }))
      },
      () => {
        acc = ''
      },
    )

    if (get().runId !== startRunId) return
    const finalState = { ...get().game, aiBiography: acc }
    persistGame(finalState)
    set({ game: finalState, isStreamingBiography: false })
  },
}))

// The opening audience uses shorter captions than the desk. Bind both
// variants to the original eligibility checks, including pre-R5 saves.
function sourceTicket(memorial: Memorial, decree: ActiveAudience['fallbackDecrees'][number]) {
  if (memorial.id.startsWith('hist_wei_probe_')) {
    const ruling = decree.actions.find(a => a.type === 'SET_FLAG')
    if (ruling?.flag === 'wei_lulled') return memorial.choices.find(c => c.id === 'wei_lull')
    if (ruling?.flag === 'wei_struck_early') return memorial.choices.find(c => c.id === 'wei_strike_now')
  }
  return memorial.choices.find(c => c.label === decree.label || `仍行原旨：${c.label}` === decree.label)
}

function nothingEnacted(report: ReturnType<typeof executeActions>, toast: GameStore['pushToast']) {
  if (report.effectSummaries.length || !report.warnings.length) return false
  toast('warn', report.warnings[0])
  return true
}

function canAttendAudience(game: GameState, id: string): boolean {
  return canServe(game.ministers[id], game.turn)
}

function canDiscussMemorial(game: GameState, id: string): boolean {
  const source = game.memorials.find((m) => m.id === id)
  return !!source && !source.resolved && source.turn === game.turn && !staleMemorialReason(game, source)
}

function isAudienceCurrent(game: GameState, audience: ActiveAudience): boolean {
  return !game.ending && !audience.concluded &&
    (!audience.sourceMemorialId || canDiscussMemorial(game, audience.sourceMemorialId)) &&
    audience.participantIds.every((id) => canAttendAudience(game, id))
}

function canActInAudience(game: GameState, audience: ActiveAudience | null): audience is ActiveAudience {
  return Boolean(audience && !audience.isThinking && isAudienceCurrent(game, audience))
}

type SetAudience = (changes: Pick<GameStore, 'activeAudience'>) => void

function beginAudienceRequest(get: () => GameStore, set: SetAudience, pending: ActiveAudience) {
  const { runId, game: { turn } } = get()
  set({ activeAudience: pending })
  return (warning?: string) => {
    const current = get()
    const audience = current.activeAudience
    // Each request has a fresh transcript. Selecting the next speaker keeps it,
    // while closing and reopening the very same memorial replaces it.
    if (!audience?.isThinking || audience.messages !== pending.messages) return null
    if (current.runId !== runId || current.game.turn !== turn || !isAudienceCurrent(current.game, audience)) {
      set({ activeAudience: null })
      return null
    }
    if (warning) {
      set({ activeAudience: { ...audience, isThinking: false } })
      current.pushToast('warn', warning)
      return null
    }
    return audience
  }
}

function showReplies(audience: ActiveAudience, replies: AudienceMessage[]) {
  const ministerStances = { ...audience.ministerStances }
  for (const msg of replies) {
    if (msg.role !== 'minister' || !msg.speakerId || !msg.stanceAfter) continue
    const heard = audience.messages.some(m => m.speakerId === msg.speakerId && m.confessionFor && !m.interrupted)
    ministerStances[msg.speakerId] = heard
      ? { ...msg.stanceAfter, pressure: Math.max(75, msg.stanceAfter.pressure), label: '当庭招认' }
      : msg.stanceAfter
  }
  return { messages: [...audience.messages, ...replies], ministerStances }
}

async function resolveAudienceRound(
  get: () => GameStore,
  set: SetAudience,
  pending: ActiveAudience,
  line: string,
  options: Parameters<typeof runAudienceRound>[4],
): Promise<void> {
  const { aiConfig, game } = get()
  const finish = beginAudienceRequest(get, set, pending)
  let result: Awaited<ReturnType<typeof runAudienceRound>>
  try {
    result = await runAudienceRound(aiConfig, game, pending, line, options)
  } catch {
    finish('廷议应答未能送达，请重新垂询。')
    return
  }
  const audience = finish()
  if (!audience) return
  const [firstReply, ...queuedReplies] = result.newMessages.filter(
    (m) => m.role !== 'minister' || (m.speakerId && audience.participantIds.includes(m.speakerId)),
  )
  soundEngine.play('paper')
  set({
    activeAudience: {
      ...audience,
      round: audience.round + 1,
      isThinking: false,
      courtTension: clamp((audience.courtTension ?? 40) + result.tensionDelta, 0, 100),
      ...showReplies(audience, firstReply ? [firstReply] : []),
      debateSummaryNote: result.debateNote ?? audience.debateSummaryNote,
      pendingQueue: queuedReplies,
    },
  })
  if (result.errorNote) get().pushToast('warn', result.errorNote)
}
