import type { OfficeId, Season } from './types'

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'] as const

export const SEASON_LABELS: Record<Season, string> = {
  spring: '仲春',
  summer: '盛夏',
  autumn: '仲秋',
  winter: '寒冬',
}

export const OFFICE_LABELS: Record<OfficeId, string> = {
  grand_secretary: '内阁首辅',
  revenue: '户部尚书',
  war: '兵部尚书',
  liaodong_commander: '辽东督师',
  rebel_commander: '五省剿匪督师',
  director_ceremonial: '司礼监掌印',
}

const CHINESE_NUMERALS = [
  '零',
  '元',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
  '十一',
  '十二',
  '十三',
  '十四',
  '十五',
  '十六',
  '十七',
  '十八',
  '十九',
  '二十',
  '二十一',
]

/**
 * Turn 1 = 1627 Autumn (天启七年 仲秋)
 * Turn 2 = 1627 Winter (天启七年 寒冬)
 * Turn 3 = 1628 Spring (崇祯元年 仲春)
 * Turn 67 = 1644 Spring (崇祯十七年 仲春)
 */
export function turnToDate(turn: number): { year: number; season: Season } {
  const zeroBased = Math.max(0, turn - 1)
  // Start at autumn (index 2 of 1627)
  const totalSeasons = 2 + zeroBased
  const yearOffset = Math.floor(totalSeasons / 4)
  const seasonIdx = totalSeasons % 4
  return {
    year: 1627 + yearOffset,
    season: SEASONS[seasonIdx],
  }
}

export function formatImperialDate(turn: number): string {
  const { year, season } = turnToDate(turn)
  const seasonLabel = SEASON_LABELS[season]
  if (year === 1627) {
    return `天启七年 · ${seasonLabel}`
  }
  const reignYear = year - 1627
  const cnYear = CHINESE_NUMERALS[reignYear] ?? String(reignYear)
  return `崇祯${cnYear}年 · ${seasonLabel}`
}

export function formatShortYear(turn: number): string {
  const { year } = turnToDate(turn)
  if (year === 1627) return '天启七年(1627)'
  const reignYear = year - 1627
  const cnYear = CHINESE_NUMERALS[reignYear] ?? String(reignYear)
  return `崇祯${cnYear}年(${year})`
}

export function getClimateForTurn(turn: number): { severity: number; label: string } {
  const { year, season } = turnToDate(turn)
  // Little Ice Age peaks around 1628-1633 and 1638-1643
  let base = 2
  if (year >= 1628 && year <= 1633) base = 3
  if (year >= 1638 && year <= 1644) base = 4
  if (year === 1640 || year === 1641 || year === 1643) base = 5
  if (year >= 1645) base = 2 // If player survives past 1644, Little Ice Age eases slightly

  if (season === 'winter') base = Math.min(5, base + 1)
  if (season === 'summer' && year >= 1628 && year <= 1643) base = Math.min(5, base + 1)

  const labels: Record<number, string> = {
    1: '风调雨顺',
    2: '微旱薄霜',
    3: '陕豫大旱',
    4: '小冰河严灾',
    5: '赤地千里·大疫并发',
  }
  return { severity: base, label: labels[base] ?? '灾异频仍' }
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}
