import { create } from 'zustand'
import { DEFAULT_AI_CONFIG, isAIConfigured, resolveEffectiveProxyMode } from '../ai/client'
import {
  buildInitialMinisterStances,
  concludeAudienceByDecree,
  INTERJECTION_TONE_META,
  runAudienceRound,
} from '../ai/courtOrchestrator'
import { generateAIGazette, streamMingBiography } from '../ai/historian'
import { extractEmergentChain, generateAIDynamicMemorial } from '../ai/memorialGenerator'
import { judgeCustomRescript } from '../ai/rescriptJudge'
import { soundEngine } from '../audio/soundEngine'
import { isOnboardingDismissed } from '../components/OnboardingTour'
import { assembleTurnMemorials } from '../data/fallbackMemorials'
import { cloneGameState, executeActions } from '../engine/actions'
import { buildActiveBattle, resolveDecisiveBattle } from '../engine/battles'
import {
  applyAudienceCabinetReaction,
  applyCabinetDraftReaction,
  applyCustomRescriptCabinetReaction,
  applyRemonstranceOutcome,
  buildPendingRemonstrance,
  evaluateCabinetDraft,
} from '../engine/cabinetDraft'
import { clamp, formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import { evaluateEndings } from '../engine/endings'
import { advanceEventChainAfterResolution } from '../engine/eventChains'
import { createInitialGameState } from '../engine/initialState'
import { getImperialMandate } from '../engine/mandates'
import { migrateGameState } from '../engine/migrate'
import { countEnactedReforms } from '../engine/reforms'
import { getScenarioDef } from '../engine/scenarios'
import { resolveQuarter } from '../engine/turnResolver'
import type {
  ActiveAudience,
  AIConfig,
  AudienceBreakthroughDecree,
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
  auditMemorial: (memorialId: string) => void
  resolveMemorialChoice: (memorialId: string, choice: MemorialChoice) => void
  requestResolveMemorialChoice: (memorialId: string, choice: MemorialChoice) => boolean
  resolveRemonstrance: (mode: RemonstranceResolutionMode) => boolean
  cancelRemonstrance: () => void
  submitCustomRescript: (memorialId: string, text: string) => Promise<void>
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
  concludeAudienceFreeform: (finalDecreeText: string) => Promise<void>
  closeAudience: () => void

  // Turn Progression & Layer 3/4 Async Pipelines
  advanceQuarter: () => void
  regenerateBiography: () => Promise<void>
}

const initialSaved = loadSavedGame()
const initialGame = initialSaved ?? createInitialGameState('standard')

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
      hasSavedGame: true,
      game: fresh,
      selectedMemorialId: fresh.memorials[0]?.id ?? null,
      selectedRegionId: scenarioId === 'jiashen_100_days' ? 'jingji' : 'liaodong',
      activeAudience: null,
      pendingRemonstrance: null,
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
              return { isPregeneratingMemorial: false }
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
        .catch(() => set({ isPregeneratingMemorial: false }))
    }
  },

  triggerDecisiveBattle: (battleId) => {
    const { game } = get()
    if (game.ending || game.activeBattle) return
    if (game.actionPoints < 1) {
      get().pushToast('warn', '本季政令点不足（需 1 点发起御前点将决战）')
      return
    }
    const battle = buildActiveBattle(game, battleId)
    if (!battle) return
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
      game: saved,
      selectedMemorialId:
        saved.memorials.find((m) => !m.resolved)?.id ?? saved.memorials[0]?.id ?? null,
      activeAudience: null,
      showSaveManager: false,
      showOnboarding: false,
    }))
  },

  returnToTitle: () =>
    set((s) => ({
      screen: 'title',
      runId: s.runId + 1,
      activeAudience: null,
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
        hasSavedGame: true,
        game: migrated,
        selectedMemorialId:
          migrated.memorials.find((m) => !m.resolved)?.id ?? migrated.memorials[0]?.id ?? null,
        activeAudience: null,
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
      hasSavedGame: true,
      game: loaded,
      selectedMemorialId:
        loaded.memorials.find((m) => !m.resolved)?.id ?? loaded.memorials[0]?.id ?? null,
      activeAudience: null,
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
      hasSavedGame: true,
      game: prev,
      selectedMemorialId:
        prev.memorials.find((m) => !m.resolved)?.id ?? prev.memorials[0]?.id ?? null,
      activeAudience: null,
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
      hasSavedGame: true,
      game: loaded,
      selectedMemorialId:
        loaded.memorials.find((m) => !m.resolved)?.id ?? loaded.memorials[0]?.id ?? null,
      activeAudience: null,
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

  auditMemorial: (memorialId) => {
    const { game } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.audited) return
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
    if (!target || target.resolved) return false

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
    if (!target || target.resolved) {
      set({ pendingRemonstrance: null })
      return false
    }

    if (mode === 'audience') {
      set({ pendingRemonstrance: null })
      // Open a free court audience including Grand Secretary, sender, and a Donglin critic
      const gsId = game.offices.grand_secretary
      const criticId = ['liu_zongzhou', 'han_kuang', 'ni_yuanlu', 'fan_jingwen'].find(
        (id) =>
          game.ministers[id] &&
          (game.ministers[id].status === 'active' || game.ministers[id].status === 'idle') &&
          id !== target.senderId &&
          id !== gsId,
      )
      const participants = Array.from(
        new Set([gsId, target.senderId, criticId].filter((id): id is string => Boolean(id && game.ministers[id]))),
      )
      const remonMemorial: Memorial = {
        ...target,
        audienceSeed: target.audienceSeed ?? {
          topic: `六科封驳公议：${target.title}`,
          context: `${pendingRemonstrance.censorTitle}就拟旨「${pendingRemonstrance.choice.label}」封还诏书：${pendingRemonstrance.censorSpeech}`,
          participantIds: participants.length > 0 ? participants : [target.senderId],
          fallbackExchanges: [
            {
              speakerId: criticId ?? target.senderId,
              speakerName: (criticId ? game.ministers[criticId]?.name : undefined) ?? pendingRemonstrance.censorTitle,
              mood: '激愤抗辩',
              content: pendingRemonstrance.censorSpeech,
            },
          ],
          fallbackDecrees: [
            {
              label: `仍行原旨：${pendingRemonstrance.choice.label}`,
              description: pendingRemonstrance.choice.description,
              actions: pendingRemonstrance.choice.actions,
              outcomeText: `廷议之后，陛下力排众议仍行「${pendingRemonstrance.choice.label}」。`,
            },
          ],
        },
      }
      get().openMemorialAudience(remonMemorial)
      get().pushToast('gold', '已将封驳诸臣召入乾清宫暖阁，当廷公决是非！')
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

    // 'force' or 'cane' -> apply remonstrance confrontation effects and execute the choice
    const draftAdvice = evaluateCabinetDraft(game, target)
    const prevEnacted = countEnactedReforms(game)
    const choice = pendingRemonstrance.choice
    const report = executeActions(game, choice.actions)
    const nextState = report.state
    const remOutcome = applyRemonstranceOutcome(nextState, pendingRemonstrance, mode)
    const draftReaction = applyCabinetDraftReaction(nextState, draftAdvice, choice, {
      skipRemonstrancePenalty: true,
    })
    const combinedEffects = [
      ...report.effectSummaries,
      remOutcome.summary,
      ...(draftReaction ? [draftReaction] : []),
      ...report.warnings,
    ]
    nextState.memorials = nextState.memorials.map((m) =>
      m.id === target.id
        ? {
            ...m,
            resolved: true,
            chosenLabel:
              mode === 'cane' ? `廷杖强行·${choice.stampText}` : `中旨强压·${choice.stampText}`,
            resolutionResponse: `${choice.responseText}（${remOutcome.summary}）`,
            resolutionEffects: combinedEffects,
          }
        : m,
    )
    const choiceCat: 'historical' | 'decree' = target.isHistorical ? 'historical' : 'decree'
    nextState.chronicle = [
      {
        id: `dec_${nextState.turn}_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: choiceCat,
        text: `${choice.chronicleText} ${mode === 'cane' ? '（午门廷杖封驳言官，满朝震栗）' : '（发中旨强压六科封驳）'}`,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const chainProgress = advanceEventChainAfterResolution(nextState, target, {
      decisionLabel: choice.label,
      outcomeSummary: choice.responseText,
      branchTag: choice.chainBranch,
      usedAuditReveal: Boolean(choice.requiresAudited),
    })

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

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
    get().pushToast(mode === 'cane' ? 'crimson' : 'warn', remOutcome.summary)
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
    return true
  },

  resolveMemorialChoice: (memorialId, choice) => {
    const { game } = get()
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.resolved) return

    const draftAdvice = evaluateCabinetDraft(game, target)
    const prevEnacted = countEnactedReforms(game)
    const report = executeActions(game, choice.actions)
    const nextState = report.state
    const draftReaction = applyCabinetDraftReaction(nextState, draftAdvice, choice)
    const combinedEffects = [
      ...report.effectSummaries,
      ...(draftReaction ? [draftReaction] : []),
      ...report.warnings,
    ]
    nextState.memorials = nextState.memorials.map((m) =>
      m.id === memorialId
        ? {
            ...m,
            resolved: true,
            chosenLabel: choice.stampText,
            resolutionResponse: choice.responseText,
            resolutionEffects: combinedEffects,
          }
        : m,
    )
    const choiceCat: 'historical' | 'decree' = target.isHistorical ? 'historical' : 'decree'
    nextState.chronicle = [
      {
        id: `dec_${nextState.turn}_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: choiceCat,
        text: choice.chronicleText,
      },
      ...nextState.chronicle,
    ].slice(0, 160)

    const chainProgress = advanceEventChainAfterResolution(nextState, target, {
      decisionLabel: choice.label,
      outcomeSummary: choice.responseText,
      branchTag: choice.chainBranch,
      usedAuditReveal: Boolean(choice.requiresAudited),
    })

    const ending = evaluateEndings(nextState)
    if (ending) nextState.ending = ending

    if (nextState.ending) {
      playEndingSound(nextState.ending)
    } else if (countEnactedReforms(nextState) > prevEnacted || chainProgress?.completedNow) {
      soundEngine.play('triumph')
    } else {
      soundEngine.play('stamp')
    }

    persistGame(nextState)
    set({ game: nextState, pendingRemonstrance: null })

    if (chainProgress) {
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

  submitCustomRescript: async (memorialId, text) => {
    const clean = text.trim().slice(0, 180)
    if (!clean) return
    const { game, aiConfig, runId: startRunId } = get()
    if (game.ending) return
    const target = game.memorials.find((m) => m.id === memorialId)
    if (!target || target.resolved) return
    if (game.actionPoints < 1) {
      get().pushToast('warn', '亲笔中旨直发需消耗 1 点政令，本季政令点已耗尽（仍可批阅内阁票拟签条）')
      return
    }
    const startTurn = game.turn

    set({ isRescriptPending: true, pendingRemonstrance: null })
    try {
      const { judgment, usedAI, errorNote } = await judgeCustomRescript(
        aiConfig,
        game,
        target,
        clean,
      )
      const latest = get()
      const currentGame = latest.game
      const liveTarget = currentGame.memorials.find((m) => m.id === memorialId)
      if (
        latest.runId !== startRunId ||
        currentGame.turn !== startTurn ||
        currentGame.ending ||
        !liveTarget ||
        liveTarget.resolved
      ) {
        set({ isRescriptPending: false })
        return
      }
      const draftAdvice = evaluateCabinetDraft(currentGame, liveTarget)
      const prevEnacted = countEnactedReforms(currentGame)
      const report = executeActions(currentGame, judgment.actions)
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
        judgment.validity !== 'absurd_magic'
          ? applyCustomRescriptCabinetReaction(nextState, draftAdvice, clean, judgment.actions)
          : null

      nextState.memorials = nextState.memorials.map((m) =>
        m.id === memorialId
          ? {
              ...m,
              resolved: true,
              chosenLabel: judgment.stampSummary,
              customRescript: clean,
              resolutionResponse: judgment.ministerResponse,
              resolutionEffects: [
                usedAI ? '【AI 司礼监亲译】' : '【本地司礼监规则解析】',
                '【中旨直发·越过票拟】政令点 -1、刚愎 +3、寒心 +4、东林不满 -4',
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
          text: judgment.chronicleNote,
          isCustomRescript: true,
        },
        ...nextState.chronicle,
      ].slice(0, 160)

      const chainProgress = advanceEventChainAfterResolution(nextState, target, {
        decisionLabel: `御笔亲批：${clean}`,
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
      set({ game: nextState, isRescriptPending: false })

      if (judgment.validity === 'absurd_magic') {
        get().pushToast('crimson', '圣旨违背天道时局，遭户部与司礼监惊恐婉拒！')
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
      set({ isRescriptPending: false })
      get().pushToast('warn', '朱批处理异常，请重试。')
    }
  },

  executeImperialDecree: (label, apCost, actions, chronicleText, category = 'decree') => {
    const { game } = get()
    if (game.actionPoints < apCost) {
      get().pushToast('warn', `本季勤政行动点不足（需 ${apCost} 点，余 ${game.actionPoints} 点）`)
      return
    }
    const prevEnacted = countEnactedReforms(game)
    const report = executeActions(game, actions)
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
    set({ game: nextState })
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
    soundEngine.play('decree')
    const seed = memorial.audienceSeed
    const participantIds = seed
      ? seed.participantIds.filter((id) => Boolean(game.ministers[id]))
      : [
          memorial.senderId,
          ...Object.values(game.offices).filter((id): id is string => Boolean(id && id !== memorial.senderId)),
        ].slice(0, 3)

    const openingMessages = seed
      ? seed.fallbackExchanges.map((ex, idx) => {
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
        fallbackDecrees: seed?.fallbackDecrees ?? [],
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
    if (game.actionPoints < 1) {
      get().pushToast('warn', '本季行动点已耗尽，无法再行平台召对！')
      return
    }
    soundEngine.play('decree')
    const nextState = cloneGameState(game)
    nextState.actionPoints -= 1
    persistGame(nextState)

    const validIds = participantIds.filter((id) => Boolean(nextState.ministers[id]))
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
      if (!s.activeAudience) return {}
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
          messages: [...aud.messages, nextMsg],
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
          messages: [...aud.messages, ...aud.pendingQueue],
          pendingQueue: [],
        },
      }
    })
  },

  speakInAudience: async (emperorLine, options) => {
    const clean = emperorLine.trim()
    const { activeAudience, aiConfig, game } = get()
    if (!clean || !activeAudience || activeAudience.isThinking || activeAudience.concluded) return

    const tone: InterjectionTone = options?.tone ?? 'normal'
    const hadPending = (activeAudience.pendingQueue?.length ?? 0) > 0
    const isInterrupt = Boolean(options?.interrupt || hadPending)
    const lastMinisterMsg = [...activeAudience.messages]
      .reverse()
      .find((m) => m.role === 'minister')
    const interruptedMinisterName = isInterrupt ? (lastMinisterMsg?.speakerName ?? null) : null
    const targetMinister = activeAudience.targetMinisterId
      ? game.ministers[activeAudience.targetMinisterId]
      : null

    let baseMessages = activeAudience.messages
    if (isInterrupt && lastMinisterMsg) {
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
    set({ activeAudience: updatedAudience })

    const result = await runAudienceRound(aiConfig, game, updatedAudience, clean, {
      tone,
      targetMinisterId: activeAudience.targetMinisterId,
      interruptedMinisterName,
    })
    soundEngine.play('paper')

    const [firstReply, ...queuedReplies] = result.newMessages
    set((s) => {
      if (!s.activeAudience) return {}
      return {
        activeAudience: {
          ...s.activeAudience,
          round: s.activeAudience.round + 1,
          isThinking: false,
          courtTension: clamp((s.activeAudience.courtTension ?? 40) + result.tensionDelta, 0, 100),
          ministerStances: result.stanceUpdates,
          debateSummaryNote: result.debateNote ?? s.activeAudience.debateSummaryNote,
          messages: firstReply
            ? [...s.activeAudience.messages, firstReply]
            : s.activeAudience.messages,
          pendingQueue: queuedReplies,
        },
      }
    })
    if (result.errorNote) {
      get().pushToast('warn', result.errorNote)
    }
  },

  triggerAutonomousDebate: async () => {
    const { activeAudience, aiConfig, game } = get()
    if (!activeAudience || activeAudience.isThinking || activeAudience.concluded) return

    const updatedAudience: ActiveAudience = {
      ...activeAudience,
      isThinking: true,
      messages: [
        ...activeAudience.messages,
        ...(activeAudience.pendingQueue ?? []),
        {
          id: `obs_${Date.now()}`,
          role: 'narrator',
          speakerName: '御前旁听',
          content: '陛下端坐龙椅默然不语，挥手示意诸臣自辩是非——殿中顿起唇枪舌剑！',
        },
      ],
      pendingQueue: [],
    }
    set({ activeAudience: updatedAudience })

    const result = await runAudienceRound(
      aiConfig,
      game,
      updatedAudience,
      '（陛下默然旁听，令诸臣自行激辩）',
      {
        tone: 'observe',
        targetMinisterId: activeAudience.targetMinisterId,
        autonomousClash: true,
      },
    )
    soundEngine.play('paper')
    const [firstReply, ...queuedReplies] = result.newMessages
    set((s) => {
      if (!s.activeAudience) return {}
      return {
        activeAudience: {
          ...s.activeAudience,
          round: s.activeAudience.round + 1,
          isThinking: false,
          courtTension: clamp((s.activeAudience.courtTension ?? 40) + result.tensionDelta, 0, 100),
          ministerStances: result.stanceUpdates,
          debateSummaryNote: result.debateNote ?? s.activeAudience.debateSummaryNote,
          messages: firstReply
            ? [...s.activeAudience.messages, firstReply]
            : s.activeAudience.messages,
          pendingQueue: queuedReplies,
        },
      }
    })
    if (result.errorNote) {
      get().pushToast('warn', result.errorNote)
    }
  },

  concludeAudiencePreset: (decreeIdx) => {
    const { activeAudience, game } = get()
    if (!activeAudience || activeAudience.concluded || game.ending) return
    const decree = activeAudience.fallbackDecrees[decreeIdx]
    if (!decree) return

    const sourceMem = activeAudience.sourceMemorialId
      ? game.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    const draftAdvice = sourceMem ? evaluateCabinetDraft(game, sourceMem) : null
    const report = executeActions(game, decree.actions)
    const nextState = report.state
    const cabinetNote = draftAdvice
      ? applyAudienceCabinetReaction(nextState, draftAdvice, decree.actions)
      : null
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
              chosenLabel: `廷议圣裁：${decree.label.slice(0, 14)}`,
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
      })
    }
    nextState.chronicle = [
      {
        id: `aud_fin_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: 'audience' as const,
        text: `御前廷议「${activeAudience.topic.slice(0, 18)}」，帝决断：${decree.label}。`,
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

  concludeAudienceBreakthrough: (breakthrough) => {
    const { activeAudience, game } = get()
    if (!activeAudience || activeAudience.concluded) return

    const sourceMem = activeAudience.sourceMemorialId
      ? game.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    const draftAdvice = sourceMem ? evaluateCabinetDraft(game, sourceMem) : null
    const report = executeActions(game, breakthrough.actions)
    const nextState = report.state
    const cabinetNote = draftAdvice
      ? applyAudienceCabinetReaction(nextState, draftAdvice, breakthrough.actions)
      : null
    const allEffects = [
      `【御前破防红利】${breakthrough.ministerName}承压失守，圣上趁势定案`,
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
              chosenLabel: `御前逼供：${breakthrough.label.slice(0, 14)}`,
              resolutionResponse: breakthrough.outcomeText,
              resolutionEffects: allEffects,
            }
          : m,
      )
    }
    if (sourceMem) {
      advanceEventChainAfterResolution(nextState, sourceMem, {
        decisionLabel: `廷议破防圣裁：${breakthrough.label}`,
        outcomeSummary: breakthrough.outcomeText,
        usedAuditReveal: breakthrough.kind === 'confess_seize',
      })
    }

    nextState.chronicle = [
      {
        id: `aud_brk_${Date.now()}`,
        turn: nextState.turn,
        dateLabel: formatImperialDate(nextState.turn),
        category: 'audience' as const,
        text: `御前廷议逼问${breakthrough.ministerName}破防，帝趁势敕行「${breakthrough.label}」。`,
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
        finalSummary: `${breakthrough.outcomeText}${allEffects.length ? `\n\n【朝局变动】${allEffects.join('；')}` : ''}`,
      },
    })
    get().pushToast('gold', `⚡ 廷议破防圣裁落地：${breakthrough.label}`)
    syncCodexAndNotify(Boolean(game.ending), nextState, get().pushToast)
    if (nextState.ending) {
      void get().regenerateBiography()
    }
  },

  concludeAudienceFreeform: async (finalDecreeText) => {
    const clean = finalDecreeText.trim()
    const { activeAudience, aiConfig, game } = get()
    if (!clean || !activeAudience || activeAudience.isThinking) return

    set({
      activeAudience: {
        ...activeAudience,
        messages: [...activeAudience.messages, ...(activeAudience.pendingQueue ?? [])],
        pendingQueue: [],
        isThinking: true,
      },
    })

    const res = await concludeAudienceByDecree(aiConfig, game, activeAudience, clean)
    const validity = res.validity ?? 'valid'
    const currentGame = get().game
    const sourceMem = activeAudience.sourceMemorialId
      ? currentGame.memorials.find((m) => m.id === activeAudience.sourceMemorialId)
      : undefined
    const draftAdvice = sourceMem ? evaluateCabinetDraft(currentGame, sourceMem) : null
    const report = executeActions(currentGame, res.actions)
    const nextState = report.state
    const cabinetNote =
      draftAdvice && validity !== 'absurd_magic'
        ? applyAudienceCabinetReaction(nextState, draftAdvice, res.actions)
        : null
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
        decisionLabel: `廷议御裁：${clean}`,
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
        text: res.chronicleNote,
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
    if (isRescriptPending || activeAudience?.isThinking) {
      get().pushToast('warn', '司礼监正在誊录御批或廷议尚未落笔，请稍候片刻再结束本季')
      return
    }

    // Preserve previous-quarter rollback snapshot before settling (unless Ironman mode is active)
    let nextRollbackMeta = get().previousQuarterMeta
    if (!game.ironman) {
      nextRollbackMeta = savePreviousQuarterSnapshot(game)
    }

    // Check if any unresolved crisis memorial exists -> still allow advancing with mild penalty, or warn
    const unresolvedCount = game.memorials.filter((m) => !m.resolved).length
    let workingState = game
    if (unresolvedCount > 0) {
      const penaltyReport = executeActions(game, [
        { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
      ])
      workingState = penaltyReport.state
      get().pushToast('warn', `尚有 ${unresolvedCount} 本奏折留中未批，勤政与威望微降。`)
    }

    const resolvedState = resolveQuarter(workingState)

    // Auto-record historical milestone snapshots right before major crises
    const newMilestone = recordMilestoneSnapshotIfEligible(game, resolvedState)

    // Assemble memorials for the new turn (unless ending triggered)
    if (!resolvedState.ending) {
      const assembled = assembleTurnMemorials(resolvedState)
      resolvedState.memorials = assembled.memorials
      resolvedState.triggeredEventIds = [
        ...resolvedState.triggeredEventIds,
        ...assembled.newlyTriggeredEventIds,
      ]
      resolvedState.triggeredSideMemorialIds = [
        ...(resolvedState.triggeredSideMemorialIds ?? []),
        ...assembled.newlyTriggeredSideMemorialIds,
      ]
      if (assembled.newlySpawnedChains.length > 0) {
        resolvedState.activeEventChains = [
          ...(resolvedState.activeEventChains ?? []),
          ...assembled.newlySpawnedChains,
        ]
      }
      resolvedState.pregeneratedMemorials = resolvedState.pregeneratedMemorials.slice(
        assembled.consumedPregeneratedCount,
      )
    }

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
              return { isPregeneratingMemorial: false }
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
        .catch(() => set({ isPregeneratingMemorial: false }))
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

    if (get().runId !== startRunId) {
      set({ isStreamingBiography: false })
      return
    }
    const finalState = { ...get().game, aiBiography: acc }
    persistGame(finalState)
    set({ game: finalState, isStreamingBiography: false })
  },
}))
