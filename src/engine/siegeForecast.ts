import { executeActions, SILVER_TIERS } from './actions'
import { resolveDecisiveBattle } from './battles'
import { capitalCollapse, evaluateEndings } from './endings'
import { settlePlayerQuarter } from './quarter'
import type { GameState } from './types'

export const transferOrder = { type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' } as const
export const gatesOrder = { type: 'FORTIFY_REGION', region: 'jingji', tier: 'small' } as const
export const MIN_DISBURSEMENT = 10

export function transferAmount(game: GameState) {
  return Math.min(SILVER_TIERS[transferOrder.tier], Math.round(game.fiscal.neitang))
}

export function openingBattleForecast(game: GameState, choice: 'hold' | 'transfer' | 'fortify') {
  if (game.ending || game.activeBattle || game.rebelCampaign.currentNode !== 'beijing_gate') return null
  if (choice !== 'hold' && game.actionPoints < 1) return null
  if (choice === 'transfer' && game.fiscal.neitang < MIN_DISBURSEMENT) return null
  if (choice === 'fortify' && Math.round(game.fiscal.taicang) < MIN_DISBURSEMENT) return null

  // No UI flags, saves, AI calls or pending actions are touched in these branches.
  const order = choice === 'transfer' ? transferOrder : gatesOrder
  const issued = choice === 'hold' ? game : executeActions(game, [order]).state
  if (issued !== game) issued.actionPoints--
  const immediateEnding = evaluateEndings(issued)
  const settled = immediateEnding ? issued : settlePlayerQuarter(issued)
  const battle = settled.activeBattle
  // With the capital undefended, the next battle may be on another front.
  const fight = battle && !settled.ending
    ? resolveDecisiveBattle(settled, battle, {
        commanderId: battle.defaultCommanderId, tactic: 'encircle', eunuchSupervised: false,
      })
    : null
  const final = fight?.state ?? settled
  const ending = immediateEnding ?? evaluateEndings(final)
  const collapse = capitalCollapse(final)
  return {
    issuedControl: issued.regions.jingji.control,
    issuedProgress: issued.rebelCampaign.currentNode === 'beijing_gate' ? issued.rebelCampaign.nodeProgress : null,
    treasuryDelta: issued.fiscal.taicang - game.fiscal.taicang,
    settledControl: settled.regions.jingji.control,
    finalControl: final.regions.jingji.control,
    battleId: battle?.id,
    battleTitle: battle?.title,
    tier: fight?.outcome.victoryTier,
    collapse,
    ending: ending?.title,
  }
}
