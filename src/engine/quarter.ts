import { assembleTurnMemorials } from '../data/fallbackMemorials'
import { noteChainReview, retainPendingCase } from './eventChains'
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
  const settled = resolveQuarter(working)
  for (const m of game.memorials) {
    const meta = m.chainMeta
    if (!meta) continue
    const chain = settled.activeEventChains?.find(c => c.id === meta.chainId && !c.resolved)
    if (!chain || chain.currentStage !== meta.stage || (meta.branchTag && meta.branchTag !== chain.branchTag)) continue
    const stale = staleMemorialReason(game, m)
    if (!m.resolved && !stale) noteChainReview(chain, game.turn, 'hold')
    if (m.audited || !stale) retainPendingCase(chain, m)
  }
  return settled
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
