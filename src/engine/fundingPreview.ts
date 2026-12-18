import { exactPaymentBlock, executeActions, getMilitaryCosts, SILVER_TIERS } from './actions'
import { donationReceipt, GUANNING_DONATION } from './chainOrders'
import { arrearsTotal } from './payroll'
import { isZhouEstate, storyFunds } from './storyFunds'
import type { GameState, WhitelistedAction } from './types'

// Reuse the actual preceding receipts, including collection losses and transfers.
// A decree is only a proposal here. Do not modify the live treasury or the army.
export function fundingPreview(state: GameState, actions: readonly WhitelistedAction[]): string[] {
  return actions.flatMap((_, i) => fundingAt(state, actions, i))
}

export function fundingAt(state: GameState, actions: readonly WhitelistedAction[], i: number): string[] {
  const a = actions[i]
  if (a.type === 'SETTLE_STORY_FUNDS' || isZhouEstate(a)) {
    const live = i ? executeActions(state, actions.slice(0, i)).state : state
    const plan = storyFunds(live, a.type === 'SETTLE_STORY_FUNDS' ? a.purpose : 'zhou_estate', state)
    return [plan.blocked || plan.preview]
  }
  if (a.type !== 'RELIEF_DISASTER' && a.type !== 'FUND_ARMY' && a.type !== 'FORTIFY_REGION' &&
      a.type !== 'TRANSFER_NEITANG_TO_TAICANG' &&
      a.type !== 'DRILL_ARMY' && a.type !== 'DELIVER_GUANNING_DONATION') return []
  const live = i ? executeActions(state, actions.slice(0, i)).state : state
  const invalid = exactPaymentBlock(live, a, state)
  if (invalid) return [invalid]
  if (a.type === 'TRANSFER_NEITANG_TO_TAICANG') {
    const { neitang, taicang } = live.fiscal
    const amount = a.amount ?? SILVER_TIERS[a.tier]
    const paid = Math.min(amount, neitang)
    return [`拨内帑补太仓 ${paid} 万两，内帑 ${neitang} → ${neitang - paid} 万两，太仓 ${taicang} → ${taicang + paid} 万两。` +
      (amount > paid ? `原拟 ${amount} 万两，尚缺 ${amount - paid} 万两。` : '')]
  }
  if (a.type === 'DELIVER_GUANNING_DONATION') {
    const paid = Math.min(GUANNING_DONATION, arrearsTotal(live.armies.guanning))
    return [donationReceipt(paid)]
  }
  const costs = getMilitaryCosts(a.tier)
  const [purpose, cost] = a.type === 'RELIEF_DISASTER' ? [live.regions[a.region].shortName + (a.purpose === 'quarantine' ? '隔离施药' : '赈灾'), a.amount ?? costs.relief]
    : a.type === 'FUND_ARMY' ? [live.armies[a.army].shortName + '补饷', a.amount ?? costs.fund]
    : a.type === 'FORTIFY_REGION' ? [live.regions[a.region].shortName + '城防', costs.fortify]
    : [live.armies[a.army].shortName + '整训', costs.drill]
  const cash = Math.max(0, Math.round(live.fiscal.taicang))
  const paid = Math.min(cash, cost)
  const shortfall = cost - paid
  const remaining = cash - paid
  const status = !paid ? '太仓无银，须先筹款。' : shortfall ? '仅能部分办理。' : '足额。'
  const lines = [`${purpose}应拨 ${cost} 万两，实拨 ${paid} 万两，缺 ${shortfall} 万两，太仓余 ${remaining} 万两。${status}`]
  if (a.type === 'RELIEF_DISASTER' && a.region === 'jingji') {
    const gate = getMilitaryCosts('small').fortify
    if (remaining < gate) lines.push(`加固九门全额需 ${gate} 万两，尚缺 ${gate - remaining} 万两。` +
      (live.fiscal.neitang > 0 ? '可先拨内帑济太仓，或改拟。' : '可改拟或另筹银两。'))
  }
  return lines
}
