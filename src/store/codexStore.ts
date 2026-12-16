import { create } from 'zustand'
import { ACHIEVEMENTS_CATALOG, ENDINGS_CATALOG_BY_ID } from '../data/codexCatalog'
import type {
  CodexEndingUnlock,
  Difficulty,
  EndingId,
  GameState,
  MetaCodexState,
} from '../engine/types'

export const CODEX_STORAGE_KEY = 'chongzhen_sim_codex_v1'

export function createInitialCodexState(): MetaCodexState {
  return {
    version: 1,
    totalRuns: 0,
    bestSurvivalTurn: 0,
    unlockedEndings: {},
    encounteredMinisterIds: [],
    unlockedAchievements: [],
  }
}

function canUseLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function dedupeStrings(items: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item)
      result.push(item)
    }
  }
  return result
}

function isValidEndingId(value: string): value is EndingId {
  return Object.prototype.hasOwnProperty.call(ENDINGS_CATALOG_BY_ID, value)
}

function sanitizeDifficulty(value: unknown): Difficulty {
  return value === 'hell' ? 'hell' : 'standard'
}

export function loadSavedCodex(): MetaCodexState {
  const fallback = createInitialCodexState()
  if (!canUseLocalStorage()) return fallback
  try {
    const raw = window.localStorage.getItem(CODEX_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<MetaCodexState> | null
    if (!parsed || typeof parsed !== 'object') return fallback

    const unlockedEndings: Partial<Record<EndingId, CodexEndingUnlock>> = {}
    if (parsed.unlockedEndings && typeof parsed.unlockedEndings === 'object') {
      for (const [key, entry] of Object.entries(parsed.unlockedEndings)) {
        if (!isValidEndingId(key) || !entry || typeof entry !== 'object') continue
        const rec = entry as Partial<CodexEndingUnlock>
        unlockedEndings[key] = {
          id: key,
          firstDate: typeof rec.firstDate === 'string' && rec.firstDate ? rec.firstDate : '',
          bestTurn: typeof rec.bestTurn === 'number' && Number.isFinite(rec.bestTurn) ? Math.max(0, Math.floor(rec.bestTurn)) : 0,
          count: typeof rec.count === 'number' && Number.isFinite(rec.count) ? Math.max(1, Math.floor(rec.count)) : 1,
          difficulty: sanitizeDifficulty(rec.difficulty),
        }
      }
    }

    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      totalRuns:
        typeof parsed.totalRuns === 'number' && Number.isFinite(parsed.totalRuns)
          ? Math.max(0, Math.floor(parsed.totalRuns))
          : 0,
      bestSurvivalTurn:
        typeof parsed.bestSurvivalTurn === 'number' && Number.isFinite(parsed.bestSurvivalTurn)
          ? Math.max(0, Math.floor(parsed.bestSurvivalTurn))
          : 0,
      unlockedEndings,
      encounteredMinisterIds: Array.isArray(parsed.encounteredMinisterIds)
        ? dedupeStrings(parsed.encounteredMinisterIds)
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? dedupeStrings(parsed.unlockedAchievements)
        : [],
    }
  } catch {
    return fallback
  }
}

function persistCodex(codex: MetaCodexState): void {
  if (!canUseLocalStorage()) return
  try {
    window.localStorage.setItem(CODEX_STORAGE_KEY, JSON.stringify(codex))
  } catch {
    // ignore storage quota errors
  }
}

function clearPersistedCodex(): void {
  if (!canUseLocalStorage()) return
  try {
    window.localStorage.removeItem(CODEX_STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function collectStartingActiveMinisterIds(state: GameState): string[] {
  const ids: string[] = []
  const ministers = state.ministers ?? {}

  for (const ministerId of Object.values(state.offices ?? {})) {
    if (ministerId && ministers[ministerId]) {
      ids.push(ministerId)
    }
  }
  for (const minister of Object.values(ministers)) {
    if (minister.status === 'active' || minister.office !== null) {
      ids.push(minister.id)
    }
  }
  return dedupeStrings(ids)
}

function collectEncounteredMinisterIds(state: GameState): string[] {
  const ids: string[] = []
  const ministers = state.ministers ?? {}
  const isKnownMinister = (id: string | undefined | null): id is string =>
    typeof id === 'string' && Object.prototype.hasOwnProperty.call(ministers, id)

  for (const ministerId of Object.values(state.offices ?? {})) {
    if (isKnownMinister(ministerId)) ids.push(ministerId)
  }

  for (const minister of Object.values(ministers)) {
    if (minister.office !== null || minister.status !== 'idle') {
      ids.push(minister.id)
    }
  }

  for (const memorial of state.memorials ?? []) {
    if (isKnownMinister(memorial.senderId)) ids.push(memorial.senderId)
    if (isKnownMinister(memorial.groundTruth?.involvedMinisterId)) {
      ids.push(memorial.groundTruth.involvedMinisterId)
    }
    for (const participantId of memorial.audienceSeed?.participantIds ?? []) {
      if (isKnownMinister(participantId)) ids.push(participantId)
    }
  }

  for (const memory of state.courtMemories ?? []) {
    for (const involvedId of memory.involvedIds ?? []) {
      if (isKnownMinister(involvedId)) ids.push(involvedId)
    }
  }

  return dedupeStrings(ids)
}

function evaluateNewAchievements(
  state: GameState,
  alreadyUnlocked: readonly string[],
): { unlockedIds: string[]; newlyUnlockedTitles: string[] } {
  const unlockedSet = new Set(alreadyUnlocked)
  const nextUnlockedIds = [...alreadyUnlocked]
  const newlyUnlockedTitles: string[] = []

  for (const achievement of ACHIEVEMENTS_CATALOG) {
    if (unlockedSet.has(achievement.id)) continue
    let earned = false
    try {
      earned = achievement.check(state)
    } catch {
      earned = false
    }
    if (earned) {
      unlockedSet.add(achievement.id)
      nextUnlockedIds.push(achievement.id)
      newlyUnlockedTitles.push(achievement.title)
    }
  }

  return { unlockedIds: nextUnlockedIds, newlyUnlockedTitles }
}

export interface CodexStore {
  codex: MetaCodexState
  recordRunStarted: (state: GameState) => void
  syncRunProgress: (state: GameState) => string[]
  recordEnding: (state: GameState) => string[]
  resetCodex: () => void
}

export const useCodexStore = create<CodexStore>((set, get) => ({
  codex: loadSavedCodex(),

  recordRunStarted: (state) => {
    const prev = get().codex
    const startingMinisters = collectStartingActiveMinisterIds(state)
    const mergedMinisters = dedupeStrings([...prev.encounteredMinisterIds, ...startingMinisters])
    const next: MetaCodexState = {
      ...prev,
      totalRuns: prev.totalRuns + 1,
      bestSurvivalTurn: Math.max(prev.bestSurvivalTurn, state.turn),
      encounteredMinisterIds: mergedMinisters,
    }
    persistCodex(next)
    set({ codex: next })
  },

  syncRunProgress: (state) => {
    const prev = get().codex
    const nextBestTurn = Math.max(prev.bestSurvivalTurn, state.turn)
    const encountered = collectEncounteredMinisterIds(state)
    const mergedMinisters = dedupeStrings([...prev.encounteredMinisterIds, ...encountered])
    const { unlockedIds, newlyUnlockedTitles } = evaluateNewAchievements(
      state,
      prev.unlockedAchievements,
    )

    const changed =
      nextBestTurn !== prev.bestSurvivalTurn ||
      mergedMinisters.length !== prev.encounteredMinisterIds.length ||
      newlyUnlockedTitles.length > 0

    if (!changed) return []

    const next: MetaCodexState = {
      ...prev,
      bestSurvivalTurn: nextBestTurn,
      encounteredMinisterIds: mergedMinisters,
      unlockedAchievements: unlockedIds,
    }
    persistCodex(next)
    set({ codex: next })
    return newlyUnlockedTitles
  },

  recordEnding: (state) => {
    const ending = state.ending
    if (!ending) {
      return get().syncRunProgress(state)
    }

    const prev = get().codex
    const existing = prev.unlockedEndings[ending.id]
    const reachedTurn = Math.max(state.turn, ending.triggeredTurn)
    const nextBestTurn = Math.max(prev.bestSurvivalTurn, reachedTurn)

    const updatedUnlock: CodexEndingUnlock = {
      id: ending.id,
      firstDate: existing?.firstDate || todayIsoDate(),
      bestTurn: Math.max(existing?.bestTurn ?? 0, reachedTurn),
      count: (existing?.count ?? 0) + 1,
      difficulty:
        existing?.difficulty === 'hell' || state.difficulty === 'hell' ? 'hell' : 'standard',
    }

    const encountered = collectEncounteredMinisterIds(state)
    const mergedMinisters = dedupeStrings([...prev.encounteredMinisterIds, ...encountered])
    const { unlockedIds, newlyUnlockedTitles } = evaluateNewAchievements(
      state,
      prev.unlockedAchievements,
    )

    const next: MetaCodexState = {
      ...prev,
      bestSurvivalTurn: nextBestTurn,
      unlockedEndings: {
        ...prev.unlockedEndings,
        [ending.id]: updatedUnlock,
      },
      encounteredMinisterIds: mergedMinisters,
      unlockedAchievements: unlockedIds,
    }
    persistCodex(next)
    set({ codex: next })
    return newlyUnlockedTitles
  },

  resetCodex: () => {
    const fresh = createInitialCodexState()
    clearPersistedCodex()
    set({ codex: fresh })
  },
}))
