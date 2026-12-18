import { describe, expect, it } from 'vitest'
import { checkEligibleDecisiveBattle, getEligibleBattleTemplates, previewDecisiveBattle, resolveDecisiveBattle } from '../src/engine/battles'
import { formatImperialDate, turnToDate } from '../src/engine/dateUtils'
import { createInitialGameState } from '../src/engine/initialState'
import { IMPERIAL_MANDATES, mandateFunds } from '../src/engine/mandates'
import { getScenarioDef, scenarioFunds } from '../src/engine/scenarios'

const starts = [
  ['tianqi_accession', 1, '天启七年 · 仲秋', [85, 130], [55, 95]],
  ['chongzhen_year9', 36, '崇祯九年 · 盛夏', [68, 105], [42, 75]],
  ['jiashen_100_days', 64, '崇祯十六年 · 盛夏', [28, 68], [18, 42]],
] as const

for (const [id, turn, dateLabel, standard, hell] of starts) {
  for (const difficulty of ['standard', 'hell'] as const) {
    describe(`${id} / ${difficulty}`, () => {
      const [silver, privateSilver] = difficulty === 'hell' ? hell : standard
      const base = createInitialGameState(difficulty, 'canonical_crisis', false, id)
      it.each(IMPERIAL_MANDATES)('$id matches the selection, journal and snapshot', ({ id: mandate }) => {
        const game = createInitialGameState(difficulty, mandate, false, id)
        const scenario = getScenarioDef(id)
        expect(scenario.startTurn).toBe(turn)
        expect(formatImperialDate(turn)).toBe(dateLabel)
        expect(game).toMatchObject({ turn, ...turnToDate(turn), mandate, scenarioId: id })
        if (turn === 64) expect(scenario.title).toMatch(/十六年夏.*推演/)
        const preview = mandateFunds(scenarioFunds(id, difficulty), mandate)
        expect(game.fiscal).toMatchObject(preview)
        expect(game.turnHistory?.[0]).toMatchObject({ turn, dateLabel, taicang: preview.taicang })
        expect(game.chronicle.some((entry) => entry.id.startsWith('mandate_'))).toBe(mandate !== 'canonical_crisis')
        for (const entry of [...game.chronicle, ...game.courtMemories]) {
          expect(entry).toMatchObject({ turn, dateLabel })
        }

        const xu = game.ministers.xu_guangqi
        const earnsBonus = turn === 1 && mandate === 'western_enlightenment'
        expect(xu.loyalty).toBe(base.ministers.xu_guangqi.loyalty + (earnsBonus ? 6 : 0))
        if (turn > 1) {
          expect(xu.status).toBe('dead')
          expect(game.courtMemories.flatMap((memory) => memory.involvedIds)).not.toContain('xu_guangqi')
        }

        switch (mandate) {
          case 'canonical_crisis':
            expect(preview).toEqual({ taicang: silver, neitang: privateSilver })
            break
          case 'fiscal_reformer':
            expect(preview.taicang).toBe(silver + 30)
            expect(game.grainCanalHealth).toBe(base.grainCanalHealth + 6)
            break
          case 'western_enlightenment':
            expect(preview.taicang).toBe(Math.max(10, silver - 12))
            expect(game.westernTech).toBe(base.westernTech + 22)
            expect(game.armies.guanning.strength).toBe(base.armies.guanning.strength + 6)
            break
          case 'iron_eunuch_purge':
            expect(preview.neitang).toBe(privateSilver + 45)
            expect(game.emperor.prestige).toBe(base.emperor.prestige + 10)
            expect(game.chillingEffect).toBe(base.chillingEffect + 14)
            break
          case 'southern_contingency':
            expect(preview).toEqual({ taicang: silver + 15, neitang: privateSilver + 15 })
            expect(game.southernPrep).toBe(base.southernPrep + 28)
            expect(game.regions.liaodong.qingThreat).toBe(base.qingPressure + 6)
            break
        }
      })
    })
  }
}

describe('甲申战局', () => {
  const start = () => createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
  const orders = { tactic: 'fortify', eunuchSupervised: false, commanderId: null } as const

  it('自动和手动均优先解京师之围，不再援救失守的洛阳', () => {
    const game = start()
    expect(checkEligibleDecisiveBattle(game)?.id).toBe('beijing_siege')
    const manual = getEligibleBattleTemplates(game, 'liaodong').map((tpl) => tpl.id)
    expect(manual[0]).toBe('beijing_siege')
    expect(manual).not.toContain('luoyang_relief')
    game.resolvedBattleIds = ['beijing_siege']
    expect(getEligibleBattleTemplates(game).some((tpl) => tpl.id === 'beijing_siege')).toBe(false)
    expect(checkEligibleDecisiveBattle(game)?.id).toBe('ningjin_defense')
  })

  it('京师空防时不自动触发，不能结算旧战局', () => {
    const game = start()
    const battle = checkEligibleDecisiveBattle(game)!
    game.armies.jingying.strength = 0
    expect(getEligibleBattleTemplates(game, 'liaodong')[0].id).toBe('ningjin_defense')
    expect(getEligibleBattleTemplates(game, 'jingji')[0].id).toBe('beijing_siege')
    expect(checkEligibleDecisiveBattle(game)?.id).not.toBe('beijing_siege')
    expect(() => resolveDecisiveBattle(game, battle, orders)).toThrow('无可用驻军')
  })

  it('已故候选人与名单外臣工均不能计入战力或获得忠诚', () => {
    const game = start()
    const battle = checkEligibleDecisiveBattle(game)!
    const former = battle.defaultCommanderId!
    game.ministers[former].status = 'dead'
    expect(battle.candidateCommanderIds).not.toContain('wang_chengen')
    const fallback = previewDecisiveBattle(game, battle, orders)
    for (const commanderId of [former, 'wang_chengen']) {
      const invalid = { ...orders, commanderId }
      expect(previewDecisiveBattle(game, battle, invalid)).toEqual(fallback)
      const { outcome, state } = resolveDecisiveBattle(game, battle, invalid)
      expect(outcome.mingPower).toBe(fallback.mingPower)
      expect(outcome.commanderName).toBe('御前临时督阵诸将')
      expect(state.ministers[commanderId].loyalty).toBe(game.ministers[commanderId].loyalty)
    }
  })
})
