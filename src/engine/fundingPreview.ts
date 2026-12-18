import { executeActions, getMilitaryCosts } from './actions'
import { donationReceipt, GUANNING_DONATION } from './chainOrders'
import { arrearsTotal } from './payroll'
import type { GameState, WhitelistedAction } from './types'

// Reuse the actual preceding receipts, including collection losses and transfers.
// A decree is only a proposal here. Do not modify the live treasury or the army.
export function fundingPreview(state: GameState, actions: readonly WhitelistedAction[]): string[] {
  return actions.flatMap((_, i) => fundingAt(state, actions, i))
}

export function fundingAt(state: GameState, actions: readonly WhitelistedAction[], i: number): string[] {
  const a = actions[i]
  if (a.type !== 'RELIEF_DISASTER' && a.type !== 'FUND_ARMY' && a.type !== 'FORTIFY_REGION' &&
      a.type !== 'DRILL_ARMY' && a.type !== 'DELIVER_GUANNING_DONATION') return []
  const live = i ? executeActions(state, actions.slice(0, i)).state : state
  if (a.type === 'DELIVER_GUANNING_DONATION') {
    const paid = Math.min(GUANNING_DONATION, arrearsTotal(live.armies.guanning))
    return [donationReceipt(paid)]
  }
  const costs = getMilitaryCosts(a.tier)
  const [purpose, cost] = a.type === 'RELIEF_DISASTER' ? [live.regions[a.region].shortName + '赈灾', costs.relief]
    : a.type === 'FUND_ARMY' ? [live.armies[a.army].shortName + '补饷', costs.fund]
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
