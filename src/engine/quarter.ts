import { assembleTurnMemorials } from '../data/fallbackMemorials'
import { executeActions } from './actions'
import { staleMemorialReason } from './personnel'
import { resolveQuarter } from './turnResolver'
import type { GameState } from './types'

export function pendingPetitionCount(game: GameState): number {
  return game.memorials.filter(m => !m.resolved && !staleMemorialReason(game, m)).length
}

// A projection can settle a copy without drawing new petitions or touching a save.
export function settlePlayerQuarter(game: GameState): GameState {
  const working = pendingPetitionCount(game) > 0 ? executeActions(game, [
    { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
    { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -3 },
  ]).state : game
  return resolveQuarter(working)
}

// In both the UI and a simulated run, the new desk exists before the first battle.
export function openQuarterDesk(state: GameState): void {
  if (state.ending) return
  const next = assembleTurnMemorials(state)
  state.memorials = next.memorials
  state.triggeredEventIds = [...state.triggeredEventIds, ...next.newlyTriggeredEventIds]
  state.triggeredSideMemorialIds = [...(state.triggeredSideMemorialIds ?? []), ...next.newlyTriggeredSideMemorialIds]
  state.activeEventChains = [...(state.activeEventChains ?? []), ...next.newlySpawnedChains]
  state.pregeneratedMemorials = state.pregeneratedMemorials.slice(next.consumedPregeneratedCount)
}
