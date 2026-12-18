import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildFallbackMingBiography } from '../src/ai/historian'
import { previewDecisiveBattle } from '../src/engine/battles'
import { capitalCollapse, evaluateEndings } from '../src/engine/endings'
import { createInitialGameState } from '../src/engine/initialState'
import { IMPERIAL_MANDATES } from '../src/engine/mandates'
import { gatesOrder, openingBattleForecast, transferOrder } from '../src/engine/siegeForecast'
import { buildTurnSnapshot, historyForReport } from '../src/engine/turnResolver'
import { useGameStore } from '../src/store/gameStore'
import { buildExportMarkdown, buildShareSummaryText } from '../src/utils/exportRenderer'

const start = () => createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
const get = useGameStore.getState
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

describe('甲申围城推演与实战', () => {
  it('终局曲线和导出使用决战后的实数，本纪按剧本起点计时，保留季末原账', () => {
    useGameStore.setState({ game: start() })
    get().advanceQuarter()
    const { activeBattle, turnHistory } = get().game
    const settled = structuredClone(turnHistory)
    get().commitActiveBattle({ commanderId: activeBattle!.defaultCommanderId, tactic: 'encircle', eunuchSupervised: false })
    get().dismissActiveBattle()
    const game = get().game
    expect(game.ending?.triggeredTurn).toBe(65)
    const report = historyForReport(game)
    expect(report.map(s => s.turn)).toEqual([64, 65])
    const last = report[1]
    expect(last).toEqual(buildTurnSnapshot(game))
    expect(last.peopleMorale).toBeLessThan(settled![1].peopleMorale)
    expect(game.turnHistory).toEqual(settled)
    const biography = buildFallbackMingBiography(game)
    expect(biography).toContain('共推演 2 季')
    expect(biography).not.toMatch(/交织十七载|在位凡 65 季/)
    expect(buildShareSummaryText(game, { kind: 'ending' })).toContain('推演 2 季')
    expect(buildExportMarkdown(game, { kind: 'ending' })).toContain(
      `（第65季） | ${last.taicang} | ${last.peopleMorale} | ${last.qingPressure} | ${last.rebelStrength} |`,
    )
  })

  it('同为一令，同为战败，贴补太仓与修筑九门留下不同的京畿掌控', () => {
    const game = start()
    const copy = structuredClone(game)
    expect(openingBattleForecast(game, 'transfer')).toMatchObject({
      treasuryDelta: 55, issuedControl: 42, issuedProgress: 52, tier: 'defeat',
      collapse: { cause: 'jingji_fell' }, ending: '自挂东南枝·煤山绝响',
    })
    expect(openingBattleForecast(game, 'fortify')).toMatchObject({
      treasuryDelta: -18, issuedControl: 52, issuedProgress: 38, tier: 'defeat', collapse: null,
    })
    expect(game).toEqual(copy)
  })

  for (const difficulty of ['standard', 'hell'] as const) {
    it.each(IMPERIAL_MANDATES)(difficulty + ' / $id 逐项对照真实操作和结局', ({ id }) => {
      const game = createInitialGameState(difficulty, id, false, 'jiashen_100_days')
      for (const key of ['hold', 'transfer', 'fortify'] as const) {
        const prediction = openingBattleForecast(game, key)
        if (key === 'fortify' && game.fiscal.taicang < 10) {
          expect(prediction).toBeNull()
          continue
        }
        expect(prediction).toBeTruthy()
        useGameStore.setState({ game })
        if (key !== 'hold') get().executeImperialDecree(key, 1, [key === 'transfer' ? transferOrder : gatesOrder], key)
        expect(get().game.actionPoints).toBe(game.actionPoints - Number(key !== 'hold'))
        expect(get().game.fiscal.taicang).toBe(game.fiscal.taicang + prediction!.treasuryDelta)
        get().advanceQuarter()
        const q = get().game
        expect(q.regions.jingji.control).toBe(prediction!.settledControl)
        expect(q.activeBattle?.id).toBe(prediction!.battleId)
        if (q.activeBattle) {
          const options = { commanderId: q.activeBattle.defaultCommanderId, tactic: 'encircle', eunuchSupervised: false } as const
          const preview = previewDecisiveBattle(q, q.activeBattle, options)
          get().commitActiveBattle(options)
          const report = get().game.activeBattle!.result!
          expect(report.victoryTier).toBe(prediction!.tier)
          if (q.activeBattle.id === 'beijing_siege') expect(report.effectSummaries).toContain(preview.siegeImpact)
        }
        expect(get().game.regions.jingji.control).toBe(prediction!.finalControl)
        expect(get().game.ending?.title).toBe(prediction!.ending)
        expect(capitalCollapse(get().game)).toEqual(prediction!.collapse)
      }
    })
  }

  it('京营调走后预演真正触发的宁锦战役，辽东败退同样可能改写终局', () => {
    useGameStore.setState({ game: start() })
    get().executeImperialDecree('调京营', 1, [{ type: 'REDEPLOY_ARMY', army: 'jingying', destination: 'jiangnan' }], '调京营')
    expect(openingBattleForecast(get().game, 'hold')?.battleId).toBe('ningjin_defense')
    get().advanceQuarter()
    expect(get().game.activeBattle?.id).toBe('ningjin_defense')

    const g = start()
    g.armies.jingying.strength = 0
    g.qingPressure = 87
    g.regions.liaodong.control = 27
    g.armies.guanning.strength = 32
    const forecast = openingBattleForecast(g, 'hold')!
    expect(forecast).toMatchObject({ battleId: 'ningjin_defense', tier: 'defeat', collapse: { cause: 'liaodong_qing_collapse' } })
    useGameStore.setState({ game: g })
    get().advanceQuarter()
    get().commitActiveBattle({ commanderId: get().game.activeBattle!.defaultCommanderId, tactic: 'encircle', eunuchSupervised: false })
    expect(get().game.ending?.title).toBe(forecast.ending)
    expect(capitalCollapse(get().game)).toEqual(forecast.collapse)
  })

  it('银两与政令点不足时不虚构可行方案，各战区都无兵时不预演决战', () => {
    const g = start()
    g.fiscal.taicang = 10
    expect(openingBattleForecast(g, 'fortify')!.treasuryDelta).toBe(-10)
    g.fiscal.taicang = 9
    g.fiscal.neitang = 9
    expect(openingBattleForecast(g, 'fortify')).toBeNull()
    expect(openingBattleForecast(g, 'transfer')).toBeNull()
    for (const army of Object.values(g.armies)) army.strength = 0
    expect(openingBattleForecast(g, 'hold')!.tier).toBeUndefined()
    g.actionPoints = 0
    g.fiscal.neitang = g.fiscal.taicang = 100
    expect(openingBattleForecast(g, 'fortify')).toBeNull()
    expect(openingBattleForecast(g, 'transfer')).toBeNull()
    g.rebelCampaign.currentNode = 'xian'
    expect(openingBattleForecast(g, 'hold')).toBeNull()
  })

  it('掌控 12、攻城 95% 与两地防线溃败按同一门槛说明', () => {
    const g = start()
    g.regions.jingji.control = 13
    expect(evaluateEndings(g)).toBeNull()
    g.regions.jingji.control = 12
    expect(capitalCollapse(g)?.cause).toBe('jingji_fell')
    g.rebelCampaign.nodeProgress = 95
    g.regions.jingji.control = 36
    expect(evaluateEndings(g)).toBeNull()
    g.regions.jingji.control = 35
    expect(capitalCollapse(g)?.cause).toBe('rebel_gate_breach')
    g.rebelCampaign.nodeProgress = 94
    g.rebelStrength = 96
    g.regions.central.control = 10
    expect(capitalCollapse(g)?.cause).toBe('central_rebel_collapse')
    g.regions.jingji.control = 36
    g.qingPressure = 95
    g.regions.liaodong.control = 12
    expect(capitalCollapse(g)?.cause).toBe('liaodong_qing_collapse')
    expect(evaluateEndings(g)).not.toBeNull()
  })
})
