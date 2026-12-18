import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_CONFIG } from '../src/ai/client'
import {
  buildInitialMinisterStances,
  computeAudienceBreakthroughs,
  concludeAudienceByDecree,
  runAudienceRound,
} from '../src/ai/courtOrchestrator'
import { WhitelistedActionSchema } from '../src/ai/schemas'
import { executeActions } from '../src/engine/actions'
import {
  buildChainMemorialOffline,
  EVENT_CHAIN_TEMPLATES,
  spawnEventChain,
} from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { resolveQuarter } from '../src/engine/turnResolver'
import type { ActiveAudience, GameState } from '../src/engine/types'
import { buildExportMarkdown } from '../src/utils/exportRenderer'

describe('Phase 4C Deep Polish — Audience Breakthroughs, All 6 Event Chains & Turn History Analytics', () => {
  it('unlocks reform yield under pressure but requires confrontation for low-chilling confiscation', async () => {
    const state = createInitialGameState('standard')
    state.reforms.commercial_tax.status = 'pushing'
    state.reforms.commercial_tax.progress = 35
    state.reforms.commercial_tax.resistance = 55
    state.ministers.qian_qianyi.status = 'active'

    const participantIds = ['wei_zhongxian', 'qian_qianyi', 'bi_ziyan']
    const stances = buildInitialMinisterStances(state, participantIds)
    stances.wei_zhongxian = { label: '额汗松口', pressure: 82, side: 'support' }
    stances.qian_qianyi = { label: '心虚退让', pressure: 78, side: 'evade' }
    stances.bi_ziyan = { label: '犯颜死谏', pressure: 80, side: 'oppose' }

    const audience: ActiveAudience = {
      topic: '乾清宫清查库银与商税廷议',
      context: '诸臣争执不下',
      participantIds,
      round: 3,
      maxRounds: 8,
      messages: [],
      fallbackDecrees: [],
      isThinking: false,
      concluded: false,
      courtTension: 78,
      ministerStances: stances,
    }

    expect(computeAudienceBreakthroughs(state, audience).some(b => b.kind === 'confess_seize')).toBe(false)
    state.flags.saboteur_exposed_wei_zhongxian = true
    state.ministers.wei_zhongxian.sabotageCount = 3
    const round = await runAudienceRound(DEFAULT_AI_CONFIG, state, audience, '当面质证', { targetMinisterId: 'wei_zhongxian' })
    audience.messages = round.newMessages
    audience.ministerStances = round.stanceUpdates
    const breakthroughs = computeAudienceBreakthroughs(state, audience)
    expect(breakthroughs.length).toBeGreaterThanOrEqual(2)
    expect(breakthroughs.length).toBeLessThanOrEqual(3)
    expect(breakthroughs[0]?.kind).toBe('confess_seize')
    expect(breakthroughs[0]?.ministerId).toBe('wei_zhongxian')

    // Executing the Wei Zhongxian confess_seize breakthrough must leverage 4A exposed-evidence low chilling (+4)
    const rep = executeActions(state, breakthroughs[0]!.actions)
    expect(rep.state.ministers.wei_zhongxian.status).toBe('imprisoned')
    expect(rep.state.chillingEffect - state.chillingEffect).toBe(4)
    expect(rep.state.emperor.prestige).toBe(state.emperor.prestige + 3)
  })

  it('accurately detects absurd_magic and overreach_fiscal validity in offline audience conclusions', async () => {
    const state = createInitialGameState('standard')
    state.fiscal.taicang = 5
    state.fiscal.neitang = 5
    const audience: ActiveAudience = {
      topic: '边饷告急廷议',
      context: '边军欠饷',
      participantIds: ['bi_ziyan', 'huang_liji'],
      round: 2,
      maxRounds: 8,
      messages: [],
      fallbackDecrees: [],
      isThinking: false,
      concluded: false,
    }

    const magicRes = await concludeAudienceByDecree(
      { ...DEFAULT_AI_CONFIG, enabled: false },
      state,
      audience,
      '朕要变出一亿两白银并用核弹轰平关外！',
    )
    expect(magicRes.validity).toBe('absurd_magic')

    const overreachRes = await concludeAudienceByDecree(
      { ...DEFAULT_AI_CONFIG, enabled: false },
      state,
      audience,
      '立刻大肆拨银重赏九边将士！',
    )
    expect(overreachRes.validity).toBe('overreach_fiscal')

    const validRes = await concludeAudienceByDecree(
      { ...DEFAULT_AI_CONFIG, enabled: false },
      state,
      audience,
      '着户部核查军饷虚冒，整顿贪墨！',
    )
    expect(validRes.validity).toBe('valid')
  })

  it('renders bespoke 3-stage branching memorials for all 6 named event chains with schema-valid actions', () => {
    const base = createInitialGameState('standard')
    base.turn = 8
    expect(EVENT_CHAIN_TEMPLATES.length).toBe(6)

    for (const tpl of EVENT_CHAIN_TEMPLATES) {
      const chain = spawnEventChain(base, tpl)
      for (const stage of [1, 2, 3] as const) {
        chain.currentStage = stage
        chain.branchTag = stage === 2 ? 'iron_fist' : 'initial'
        const mem = buildChainMemorialOffline(base, chain)
        // Must NOT fall back to the generic template's title pattern
        expect(mem.title).not.toContain('地方异动急递疏')
        expect(mem.title).not.toContain('余波发酵与派系博弈疏')
        expect(mem.title).not.toContain('尘埃落定总奏疏')
        expect(mem.choices.length).toBeGreaterThanOrEqual(2)
        for (const ch of mem.choices) {
          for (const act of ch.actions) {
            const parsed = WhitelistedActionSchema.safeParse(act)
            expect(parsed.success, `${tpl.templateId} stage ${stage} choice ${ch.id}`).toBe(true)
          }
        }
      }
    }
  })

  it('records quarterly turnHistory, backfills legacy saves on migrate, and exports trend table in Markdown', () => {
    const init = createInitialGameState('standard')
    expect(init.turnHistory?.length).toBe(1)
    expect(init.turnHistory?.[0]?.turn).toBe(1)

    const t2 = resolveQuarter(init)
    const t3 = resolveQuarter(t2)
    expect(t3.turnHistory?.length).toBe(3)
    expect(t3.turnHistory?.map((h) => h.turn)).toEqual([1, 2, 3])

    // Legacy save without turnHistory migrates cleanly
    const legacy = structuredClone(t3) as GameState
    delete legacy.turnHistory
    const migrated = migrateGameState(legacy)
    expect(migrated.turnHistory?.length).toBe(1)
    expect(migrated.turnHistory?.[0]?.turn).toBe(t3.turn)

    // Export Markdown includes trend trajectory table
    const md = buildExportMarkdown(t3, { kind: 'reign_report' })
    expect(md).toContain('国运')
    expect(md).toContain('|')
  })
})
