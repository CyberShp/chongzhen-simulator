import { describe, expect, it } from 'vitest'
import { ENDINGS_CATALOG_BY_ID } from '../src/data/codexCatalog'
import { computeCorruptionRate, computeExecutionEfficiency } from '../src/engine/actions'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { activateReformBenefits } from '../src/engine/reforms'
import {
  buildCanalBreakdown,
  buildCorruptionBreakdown,
  buildEfficiencyBreakdown,
  buildEmperorBreakdown,
  buildFinanceBreakdown,
  buildWarfareBreakdown,
} from '../src/engine/telemetry'
import { estimateQuarterlyFinance } from '../src/engine/turnResolver'
import {
  clearPreviousQuarterSnapshot,
  deleteManualSlot,
  getPreviousQuarterMeta,
  listManualSlotMetas,
  listMilestoneMetas,
  loadFromManualSlot,
  loadMilestoneSnapshot,
  loadPreviousQuarterSnapshot,
  recordMilestoneSnapshotIfEligible,
  savePreviousQuarterSnapshot,
  saveToManualSlot,
  type StorageLike,
} from '../src/store/saveSlots'
import { useWindowStore } from '../src/store/windowStore'

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

describe('V2.7 Polish, Telemetry Formulas, Multi-Slot Saves & Ironman Mode', () => {
  it('fixes clan_stipend_cut chronicle saving text to match actual 12万两 settlement saving', () => {
    const state = createInitialGameState('standard')
    const before = estimateQuarterlyFinance(state)
    const msg = activateReformBenefits(state, 'clan_stipend_cut')
    const after = estimateQuarterlyFinance(state)

    expect(before.expense - after.expense).toBe(12)
    expect(msg).toContain('12 万两')
    expect(state.chronicle[0]?.text).toContain('十二万两')
    expect(state.chronicle[0]?.text).not.toContain('十六万两')
  })

  it('keeps codexCatalog ending unlock hints synchronized with endings.ts thresholds', () => {
    expect(ENDINGS_CATALOG_BY_ID.chongzhen_revival.unlockHint).toContain('≥ 3 项中兴变法')
    expect(ENDINGS_CATALOG_BY_ID.western_modernization.unlockHint).toContain('88')
    expect(ENDINGS_CATALOG_BY_ID.western_modernization.unlockHint).toContain('84')
    expect(ENDINGS_CATALOG_BY_ID.hongwu_reborn.unlockHint).toContain('3 名重臣')
    expect(ENDINGS_CATALOG_BY_ID.hongwu_reborn.unlockHint).toContain('68')
    expect(ENDINGS_CATALOG_BY_ID.hollow_court.unlockHint).toContain('62')
    expect(ENDINGS_CATALOG_BY_ID.hollow_court.unlockHint).toContain('25 万两')
    expect(ENDINGS_CATALOG_BY_ID.dongning_sea.unlockHint).toContain('第 28 季')
    expect(ENDINGS_CATALOG_BY_ID.southern_ming.unlockHint).toContain('漕运 ≥ 45')
  })

  it('computes accurate Paradox-style telemetry breakdowns matching core engine formulas', () => {
    const state = createInitialGameState('standard', 'fiscal_reformer')
    activateReformBenefits(state, 'clan_stipend_cut')
    state.fiscal.maritimeTradeOpen = true
    state.grainCanalHealth = 38

    const fin = estimateQuarterlyFinance(state)
    const finTip = buildFinanceBreakdown(state)
    expect(finTip.headline).toContain(`+${fin.income}`)
    expect(finTip.headline).toContain(`-${fin.expense}`)
    expect(finTip.lines.some((l) => l.label.includes('裁减宗室禄米节流') && l.value === '+12 万')).toBe(
      true,
    )

    const corr = computeCorruptionRate(state)
    const corrTip = buildCorruptionBreakdown(state)
    expect(corrTip.headline).toContain(`${Math.round(corr * 100)}%`)

    const eff = computeExecutionEfficiency(state)
    const effTip = buildEfficiencyBreakdown(state)
    expect(effTip.headline).toContain(`${Math.round(eff * 100)}%`)

    const canalTip = buildCanalBreakdown(state)
    expect(canalTip.headline).toContain('38/100')
    expect(canalTip.tip).toContain('告急')

    const warTip = buildWarfareBreakdown(state)
    expect(warTip.headline).toContain(`${state.qingPressure}`)
    expect(warTip.headline).toContain(`${state.rebelStrength}`)

    const empTip = buildEmperorBreakdown(state)
    expect(empTip.headline).toContain(`龙体 ${state.emperor.health}`)
  })

  it('manages 5 manual save slots, previous-quarter rollback, and milestone snapshots cleanly', () => {
    const storage = createMemoryStorage()
    const s1 = createInitialGameState('standard', 'western_enlightenment', false)
    s1.turn = 9
    s1.fiscal.taicang = 123

    const savedMeta = saveToManualSlot('slot_2', s1, '己巳前夕备份', storage)
    expect(savedMeta).not.toBeNull()
    expect(savedMeta?.label).toBe('己巳前夕备份')
    expect(savedMeta?.taicang).toBe(123)

    const metas = listManualSlotMetas(storage)
    expect(metas.slot_1).toBeNull()
    expect(metas.slot_2?.mandate).toBe('western_enlightenment')

    const loaded = loadFromManualSlot('slot_2', storage)
    expect(loaded).not.toBeNull()
    expect(loaded?.turn).toBe(9)
    expect(loaded?.fiscal.taicang).toBe(123)

    expect(deleteManualSlot('slot_2', storage)).toBe(true)
    expect(listManualSlotMetas(storage).slot_2).toBeNull()

    // Previous quarter rollback lifecycle
    savePreviousQuarterSnapshot(s1, storage)
    expect(getPreviousQuarterMeta(storage)?.turn).toBe(9)
    const rolled = loadPreviousQuarterSnapshot(storage)
    expect(rolled?.turn).toBe(9)
    clearPreviousQuarterSnapshot(storage)
    expect(getPreviousQuarterMeta(storage)).toBeNull()

    // Milestone auto-snapshots
    const s2 = structuredClone(s1)
    s2.turn = 10
    const ms1 = recordMilestoneSnapshotIfEligible(s1, s2, storage)
    expect(ms1?.id).toBe('ms_jisi_crisis')
    expect(listMilestoneMetas(storage).length).toBe(1)
    const loadedMs = loadMilestoneSnapshot('ms_jisi_crisis', storage)
    expect(loadedMs?.turn).toBe(9)

    // Rebel Luoyang siege milestone
    const s3 = structuredClone(s2)
    s3.rebelCampaign.currentNode = 'luoyang'
    const ms2 = recordMilestoneSnapshotIfEligible(s2, s3, storage)
    expect(ms2?.id).toBe('ms_luoyang_siege')
    expect(listMilestoneMetas(storage).length).toBe(2)
  })

  it('preserves ironman flag through creation & migration and skips milestone auto-snapshots', () => {
    const storage = createMemoryStorage()
    const iron = createInitialGameState('hell', 'iron_eunuch_purge', true)
    expect(iron.ironman).toBe(true)

    const migrated = migrateGameState(iron)
    expect(migrated.ironman).toBe(true)

    const legacy = createInitialGameState('standard')
    delete legacy.ironman
    expect(migrateGameState(legacy).ironman).toBe(false)

    const nextTurn = structuredClone(iron)
    nextTurn.turn = 10
    iron.turn = 9
    expect(recordMilestoneSnapshotIfEligible(iron, nextTurn, storage)).toBeNull()
    expect(listMilestoneMetas(storage).length).toBe(0)
  })

  it('clamps off-screen floating windows back into viewport bounds', () => {
    const store = useWindowStore.getState()
    store.resetLayout()
    store.moveWindow('memorial', 99999, 99999)
    const afterMove = useWindowStore.getState().windows.memorial
    expect(afterMove.x).toBeLessThan(1440)
    expect(afterMove.y).toBeLessThan(900)

    store.clampAllToViewport()
    const afterClamp = useWindowStore.getState().windows.memorial
    expect(afterClamp.x).toBeGreaterThanOrEqual(8)
    expect(afterClamp.y).toBeGreaterThanOrEqual(58)
  })
})
