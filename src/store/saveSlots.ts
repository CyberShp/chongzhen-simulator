import { formatImperialDate } from '../engine/dateUtils'
import { migrateGameState } from '../engine/migrate'
import { countEnactedReforms } from '../engine/reforms'
import type { Difficulty, GameState, ImperialMandateId } from '../engine/types'

export const MANUAL_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'] as const
export type ManualSlotId = (typeof MANUAL_SLOT_IDS)[number]

export const MANUAL_SLOTS_KEY = 'chongzhen_sim_slots_v1'
export const ROLLBACK_SNAPSHOT_KEY = 'chongzhen_sim_rollback_v1'
export const MILESTONE_SNAPSHOTS_KEY = 'chongzhen_sim_milestones_v1'

export interface SaveSlotMeta {
  id: string
  label: string
  savedAt: string
  dateLabel: string
  turn: number
  difficulty: Difficulty
  mandate: ImperialMandateId
  ironman: boolean
  taicang: number
  qingPressure: number
  rebelStrength: number
  enactedReforms: number
  endingTitle?: string
}

export interface SaveSlotEntry {
  meta: SaveSlotMeta
  state: GameState
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function getStorage(custom?: StorageLike): StorageLike | null {
  if (custom) return custom
  if (typeof window === 'undefined') return null
  return window.localStorage
}

export function createSaveMeta(id: string, label: string, state: GameState): SaveSlotMeta {
  return {
    id,
    label,
    savedAt: new Date().toISOString(),
    dateLabel: formatImperialDate(state.turn),
    turn: state.turn,
    difficulty: state.difficulty,
    mandate: state.mandate,
    ironman: Boolean(state.ironman),
    taicang: Math.round(state.fiscal.taicang),
    qingPressure: state.qingPressure,
    rebelStrength: state.rebelStrength,
    enactedReforms: countEnactedReforms(state),
    endingTitle: state.ending?.title,
  }
}

function readJson<T>(storage: StorageLike | null, key: string, fallback: T): T {
  if (!storage) return fallback
  try {
    const raw = storage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(storage: StorageLike | null, key: string, value: unknown): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function readSlotMap(storage?: StorageLike): Partial<Record<ManualSlotId, SaveSlotEntry>> {
  return readJson<Partial<Record<ManualSlotId, SaveSlotEntry>>>(
    getStorage(storage),
    MANUAL_SLOTS_KEY,
    {},
  )
}

export function listManualSlotMetas(
  storage?: StorageLike,
): Record<ManualSlotId, SaveSlotMeta | null> {
  const map = readSlotMap(storage)
  return {
    slot_1: map.slot_1?.meta ?? null,
    slot_2: map.slot_2?.meta ?? null,
    slot_3: map.slot_3?.meta ?? null,
    slot_4: map.slot_4?.meta ?? null,
    slot_5: map.slot_5?.meta ?? null,
  }
}

export function saveToManualSlot(
  slotId: ManualSlotId,
  state: GameState,
  customLabel?: string,
  storage?: StorageLike,
): SaveSlotMeta | null {
  const store = getStorage(storage)
  if (!store) return null
  const map = readSlotMap(store)
  const slotNum = MANUAL_SLOT_IDS.indexOf(slotId) + 1
  const label = customLabel?.trim() || `御档 ${slotNum} · ${formatImperialDate(state.turn)}`
  const meta = createSaveMeta(slotId, label, state)
  map[slotId] = { meta, state: structuredClone(state) }
  const ok = writeJson(store, MANUAL_SLOTS_KEY, map)
  return ok ? meta : null
}

export function loadFromManualSlot(
  slotId: ManualSlotId,
  storage?: StorageLike,
): GameState | null {
  const map = readSlotMap(storage)
  const entry = map[slotId]
  if (!entry?.state || typeof entry.state.turn !== 'number') return null
  return migrateGameState(entry.state)
}

export function deleteManualSlot(slotId: ManualSlotId, storage?: StorageLike): boolean {
  const store = getStorage(storage)
  if (!store) return false
  const map = readSlotMap(store)
  if (!map[slotId]) return false
  delete map[slotId]
  return writeJson(store, MANUAL_SLOTS_KEY, map)
}

export function savePreviousQuarterSnapshot(
  state: GameState,
  storage?: StorageLike,
): SaveSlotMeta | null {
  const store = getStorage(storage)
  if (!store) return null
  const meta = createSaveMeta(
    'prev_quarter',
    `上季回档 · ${formatImperialDate(state.turn)}`,
    state,
  )
  const ok = writeJson(store, ROLLBACK_SNAPSHOT_KEY, { meta, state: structuredClone(state) })
  return ok ? meta : null
}

export function getPreviousQuarterMeta(storage?: StorageLike): SaveSlotMeta | null {
  const entry = readJson<SaveSlotEntry | null>(getStorage(storage), ROLLBACK_SNAPSHOT_KEY, null)
  return entry?.meta ?? null
}

export function loadPreviousQuarterSnapshot(storage?: StorageLike): GameState | null {
  const entry = readJson<SaveSlotEntry | null>(getStorage(storage), ROLLBACK_SNAPSHOT_KEY, null)
  if (!entry?.state || typeof entry.state.turn !== 'number') return null
  return migrateGameState(entry.state)
}

export function clearPreviousQuarterSnapshot(storage?: StorageLike): void {
  const store = getStorage(storage)
  if (!store) return
  try {
    store.removeItem(ROLLBACK_SNAPSHOT_KEY)
  } catch {
    // ignore storage errors
  }
}

export function listMilestoneMetas(storage?: StorageLike): SaveSlotMeta[] {
  const list = readJson<SaveSlotEntry[]>(getStorage(storage), MILESTONE_SNAPSHOTS_KEY, [])
  return Array.isArray(list) ? list.map((e) => e.meta) : []
}

export function loadMilestoneSnapshot(id: string, storage?: StorageLike): GameState | null {
  const list = readJson<SaveSlotEntry[]>(getStorage(storage), MILESTONE_SNAPSHOTS_KEY, [])
  const match = Array.isArray(list) ? list.find((e) => e.meta.id === id) : undefined
  if (!match?.state || typeof match.state.turn !== 'number') return null
  return migrateGameState(match.state)
}

function detectHistoricalMilestone(prevState: GameState, nextState: GameState): {
  id: string
  label: string
} | null {
  if (prevState.turn < 10 && nextState.turn >= 10) {
    return { id: 'ms_jisi_crisis', label: '史实节点 · 崇祯二年己巳之变前夜' }
  }
  if (prevState.turn < 28 && nextState.turn >= 28) {
    return { id: 'ms_mid_reign', label: '史实节点 · 崇祯七年中原危局前夜' }
  }
  if (prevState.turn < 36 && nextState.turn >= 36) {
    return { id: 'ms_dual_front', label: '史实节点 · 崇祯九年双线合围前夜' }
  }
  if (
    prevState.rebelCampaign?.currentNode !== 'luoyang' &&
    nextState.rebelCampaign?.currentNode === 'luoyang'
  ) {
    return { id: 'ms_luoyang_siege', label: '战局节点 · 洛阳福藩危局前夜' }
  }
  if (
    prevState.rebelCampaign?.currentNode !== 'xian' &&
    nextState.rebelCampaign?.currentNode === 'xian'
  ) {
    return { id: 'ms_xian_siege', label: '战局节点 · 西安大顺建号前夜' }
  }
  return null
}

/**
 * Automatically archives up to 4 historical turning-point snapshots right before entering major crises.
 */
export function recordMilestoneSnapshotIfEligible(
  prevState: GameState,
  nextState: GameState,
  storage?: StorageLike,
): SaveSlotMeta | null {
  if (prevState.ironman) return null
  const milestone = detectHistoricalMilestone(prevState, nextState)
  if (!milestone) return null

  const store = getStorage(storage)
  if (!store) return null

  const existing = readJson<SaveSlotEntry[]>(store, MILESTONE_SNAPSHOTS_KEY, [])
  const filtered = (Array.isArray(existing) ? existing : []).filter(
    (e) => e.meta.id !== milestone.id,
  )
  const meta = createSaveMeta(milestone.id, milestone.label, prevState)
  const nextList = [{ meta, state: structuredClone(prevState) }, ...filtered].slice(0, 4)
  const ok = writeJson(store, MILESTONE_SNAPSHOTS_KEY, nextList)
  return ok ? meta : null
}
