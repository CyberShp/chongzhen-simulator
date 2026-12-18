import type { ArmyState, GameState } from './types'

export const PAYROLL_RESERVE = 20
const LEGACY_MONTHLY_LIMIT = 11
// A legacy save could start with 18 months in arrears, plus up to 80 quarters.
const MAX_CAMPAIGN_MONTHS = 18 + 80 * 3

export function quarterlyWages(army: ArmyState): number {
  return army.strength > 0 ? army.quarterlyCost : 0
}

// Bill in whole 万两. Split the rounding remainder across the three months.
function monthDue(cost: number, month: number): number {
  return Math.round(cost * (month + 1) / 3) - Math.round(cost * month / 3)
}

// Old saves and opening scenarios recorded only months. Keep their original
// small emergency grant (22 万 for up to two months) sufficient for two bills.
export function unpaidWages(army: ArmyState): number[] {
  const bills = army.unpaidWages
  if (Array.isArray(bills) && bills.length === army.arrearsMonths &&
      bills.every(v => Number.isSafeInteger(v) && v > 0)) return [...bills]
  const months = Math.max(0, Math.min(MAX_CAMPAIGN_MONTHS, Math.floor(army.arrearsMonths)))
  return Array.from({ length: months }, (_, i) => Math.min(LEGACY_MONTHLY_LIMIT, monthDue(army.quarterlyCost, i)))
}

export function arrearsTotal(army: ArmyState): number {
  return unpaidWages(army).reduce((total, bill) => total + bill, 0)
}

// Keep the old combat penalty ceiling, without erasing wages owed past it.
export function effectiveArrears(armies: ArmyState[]): number {
  const strength = armies.reduce((sum, army) => sum + army.strength, 0)
  const weighted = armies.reduce((sum, army) => sum + army.strength * Math.min(18, army.arrearsMonths), 0)
  return weighted / Math.max(1, strength)
}

export function settleArmyDebt(army: ArmyState, bills: number[]): void {
  army.unpaidWages = bills
  army.arrearsMonths = bills.length
}

// Preserve the tier's limit on months relieved. Any remainder is a bonus
// to soldiers. A partially paid month stays on the books at its actual balance.
export function payArmyDebt(army: ArmyState, silver: number, maxMonths: number): number {
  const bills = unpaidWages(army)
  let remaining = silver
  for (let i = 0; i < maxMonths && bills.length && remaining; i++) {
    const paid = Math.min(remaining, bills[0])
    remaining -= paid
    bills[0] -= paid
    if (!bills[0]) bills.shift()
  }
  settleArmyDebt(army, bills)
  return silver - remaining
}

export function planPayroll(state: GameState, silverAfterCivilCosts: number) {
  const rows = Object.values(state.armies)
    .filter(army => army.strength > 0)
    .sort((a, b) => b.arrearsMonths - a.arrearsMonths || b.strength - a.strength || a.id.localeCompare(b.id))
    .map(army => ({
      id: army.id, name: army.shortName, due: quarterlyWages(army), bills: unpaidWages(army),
      paid: 0, newMonths: 0, repaid: 0,
    }))

  // Pay one month across the field before starting the next one. The longest
  // unpaid units receive priority. Commit only silver actually available.
  let cash = Math.max(0, silverAfterCivilCosts)
  for (let month = 0; month < 3; month++) {
    for (const row of rows) {
      const due = monthDue(row.due, month)
      const paid = Math.min(due, cash)
      row.paid += paid
      cash -= paid
      if (paid < due) {
        row.bills.push(due - paid)
        row.newMonths++
      }
    }
  }
  let repaid = 0
  for (const row of rows) {
    const oldest = row.bills[0]
    if (!oldest || cash - oldest < PAYROLL_RESERVE) continue
    row.bills.shift()
    row.repaid = oldest
    cash -= oldest
    repaid += oldest
  }
  const due = rows.reduce((sum, row) => sum + row.due, 0)
  return { rows, due, repaid }
}
