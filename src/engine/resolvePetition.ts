import { cloneGameState, computeExecutionEfficiency, executeActions } from './actions'
import {
  applyCabinetDraftReaction,
  applyRemonstranceOutcome,
  choiceBlockReason,
  evaluateCabinetDraft,
  withdrawObsoletePetition,
} from './cabinetDraft'
import { formatImperialDate } from './dateUtils'
import { evaluateEndings } from './endings'
import { advanceEventChainAfterResolution } from './eventChains'
import type { GameState, Memorial, MemorialChoice, PendingRemonstrance } from './types'

// Both the player and the simulator arrive here after checking the live ticket.
// The simulator must pay the same political costs when it overrides a remonstrance.
export function resolvePetition(
  game: GameState,
  target: Memorial,
  choice: MemorialChoice,
  override?: { pending: PendingRemonstrance; mode: 'force' | 'cane' },
) {
  const blocked = choiceBlockReason(game, target, choice)
  if (blocked || target.resolved || game.ending) throw new Error(blocked || '本折已结。')
  const advice = evaluateCabinetDraft(game, target)
  const obsolete = choice.id === withdrawObsoletePetition.id
  const report = obsolete
    ? { state: cloneGameState(game), effectSummaries: [], warnings: [] }
    : executeActions(game, choice.actions, { provenByAudit: target.audited && choice.requiresAudited })
  const nextState = report.state
  const remOutcome = override && applyRemonstranceOutcome(nextState, override.pending, override.mode)
  const reaction = applyCabinetDraftReaction(nextState, advice, choice, {
    skipRemonstrancePenalty: Boolean(override),
  })
  if (!obsolete) nextState.executionEfficiency = computeExecutionEfficiency(nextState)
  const prefix = !override ? '' : override.mode === 'cane' ? '廷杖强行·' : '中旨强压·'
  const suffix = !override ? '' : override.mode === 'cane'
    ? ' （午门廷杖封驳言官，满朝震栗）' : ' （发中旨强压六科封驳）'
  nextState.memorials = nextState.memorials.map(m => m.id !== target.id ? m : {
    ...m,
    resolved: true,
    chosenLabel: prefix + choice.stampText,
    resolutionResponse: choice.responseText + (remOutcome ? `（${remOutcome.summary}）` : ''),
    resolutionEffects: [
      ...report.effectSummaries,
      ...(remOutcome ? [remOutcome.summary] : []),
      ...(reaction ? [reaction] : []),
      ...report.warnings,
    ],
  })
  nextState.chronicle.unshift({
    id: `dec_${nextState.turn}_${Date.now()}`,
    turn: nextState.turn,
    dateLabel: formatImperialDate(nextState.turn),
    category: target.isHistorical ? 'historical' : 'decree',
    text: (obsolete ? '《' + target.title + '》' : '') + choice.chronicleText + suffix,
  })
  nextState.chronicle = nextState.chronicle.slice(0, 160)
  const chainProgress = advanceEventChainAfterResolution(nextState, target, {
    obsolete,
    decisionLabel: choice.label,
    outcomeSummary: choice.responseText,
    branchTag: choice.chainBranch,
    usedAuditReveal: Boolean(choice.requiresAudited),
  })
  nextState.ending = evaluateEndings(nextState)
  return { nextState, chainProgress, report, remOutcome }
}
