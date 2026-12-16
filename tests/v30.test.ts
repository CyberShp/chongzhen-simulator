import { describe, expect, it } from 'vitest'
import { WhitelistedActionSchema } from '../src/ai/schemas'
import { MINISTER_PORTRAIT_SPECS, getMinisterPortraitSpec } from '../src/data/ministerPortraits'
import { createInitialMinisters } from '../src/data/ministers'
import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { executeActions } from '../src/engine/actions'
import {
  BATTLE_TEMPLATES,
  buildActiveBattle,
  checkEligibleDecisiveBattle,
  resolveDecisiveBattle,
} from '../src/engine/battles'
import { applyCabinetDraftReaction, evaluateCabinetDraft } from '../src/engine/cabinetDraft'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { tickMinisterLifecycle } from '../src/engine/ministerLifecycle'
import { HISTORICAL_SCENARIOS } from '../src/engine/scenarios'
import { resolveQuarter } from '../src/engine/turnResolver'
import type { GameState, Memorial } from '../src/engine/types'
import { computeGrainCanalHealth } from '../src/engine/warfare'

describe('V3.0 Systems — 1. Minister Gongbi Portraits & Cabinet Draft (内阁票拟与六科封驳)', () => {
  it('provides bespoke Gongbi portrait specs for all 30 historical ministers and safe fallback', () => {
    const ministers = createInitialMinisters()
    const ids = Object.keys(ministers)
    expect(ids.length).toBeGreaterThanOrEqual(30)

    for (const id of ids) {
      const spec = MINISTER_PORTRAIT_SPECS[id]
      expect(spec, `Missing bespoke portrait spec for ${id}`).toBeDefined()
      expect(spec.sealChar.length).toBe(1)
      expect(spec.robeColor).toMatch(/^#[0-9a-fA-F]{6}$/)
      expect(getMinisterPortraitSpec(id)).toBe(spec)
    }

    const fallback = getMinisterPortraitSpec('unknown_minister_id')
    expect(fallback.sealChar).toBe('臣')
  })

  it('differentiates Grand Secretary drafts (Wen Tiren vs Xu Guangqi vs vacant) and composes Six-Office remonstrance', () => {
    const sampleMemorial: Memorial = {
      id: 'test_draft_mem',
      turn: 12,
      title: '火器商税与严刑考核疏',
      senderId: 'xu_guangqi',
      senderName: '徐光启',
      senderTitle: '礼部尚书',
      senderFaction: 'pragmatists',
      category: 'reform',
      urgency: 'normal',
      isHistorical: false,
      isAiGenerated: false,
      content: '请议红夷火器筹饷与严惩推诿官员。',
      groundTruth: {
        distortion: 'honest',
        summary: '实情奏报。',
        severity: 'medium',
        recommendedActionHint: '酌情圣裁。',
      },
      audited: false,
      auditReport: '属实。',
      resolved: false,
      choices: [
        {
          id: 'choice_western',
          label: '大力推行西学火器与开海练兵',
          stampText: '准推西学火器练兵',
          description: '推升西学火器与实干派。',
          tone: 'rational',
          actions: [
            { type: 'ADVANCE_REFORM', reform: 'western_firearms', stance: 'push', tier: 'small' },
          ],
          responseText: '火器局大兴。',
          chronicleText: '帝兴西学火器。',
        },
        {
          id: 'choice_harsh_tax',
          label: '严办推诿诸官并加派三饷商税',
          stampText: '严办申饬并加征三饷',
          description: '严厉加税并拿问不法。',
          tone: 'harsh',
          actions: [
            { type: 'ADJUST_SANXIANG', delta: 1 },
            { type: 'POLICY_TOGGLE', policy: 'commercial_tax', value: true },
          ],
          responseText: '严旨已发。',
          chronicleText: '帝严办并加派。',
        },
      ],
    }

    // 1. Xu Guangqi favors Western firearms & pragmatic reform
    const xuState = createInitialGameState('standard')
    xuState.offices.grand_secretary = 'xu_guangqi'
    xuState.ministers.xu_guangqi.status = 'active'
    xuState.factions.donglin.influence = 65
    const xuAdvice = evaluateCabinetDraft(xuState, sampleMemorial)
    expect(xuAdvice.secretaryId).toBe('xu_guangqi')
    expect(xuAdvice.recommendedChoiceId).toBe('choice_western')
    expect(xuAdvice.remonstranceChoiceIds).toContain('choice_harsh_tax')
    expect(xuAdvice.remonstranceChoiceIds).not.toContain('choice_western')

    // Overriding strong Xu Guangqi AND picking remonstrance choice should trigger BOTH reactions!
    const xuLoyaltyBefore = xuState.ministers.xu_guangqi.loyalty
    const prestigeBefore = xuState.emperor.prestige
    const donglinSatBefore = xuState.factions.donglin.satisfaction
    const combinedNote = applyCabinetDraftReaction(xuState, xuAdvice, sampleMemorial.choices[1])
    expect(combinedNote).toContain('未采首辅徐光启票拟')
    expect(combinedNote).toContain('六科言官封驳')
    expect(xuState.ministers.xu_guangqi.loyalty).toBe(xuLoyaltyBefore - 3)
    expect(xuState.emperor.prestige).toBe(prestigeBefore - 2)
    expect(xuState.factions.donglin.satisfaction).toBe(donglinSatBefore - 3)

    // 2. Wen Tiren favors harsh/blameshifting choice & gains +2 loyalty when followed
    const wenState = createInitialGameState('standard')
    wenState.offices.grand_secretary = 'wen_tiren'
    wenState.ministers.wen_tiren.status = 'active'
    wenState.factions.donglin.influence = 64
    const wenAdvice = evaluateCabinetDraft(wenState, sampleMemorial)
    expect(wenAdvice.secretaryId).toBe('wen_tiren')
    expect(wenAdvice.recommendedChoiceId).toBe('choice_harsh_tax')
    const wenLoyaltyBefore = wenState.ministers.wen_tiren.loyalty
    const followAndRemonstrate = applyCabinetDraftReaction(
      wenState,
      wenAdvice,
      sampleMemorial.choices[1],
    )
    expect(followAndRemonstrate).toContain('顺采首辅温体仁票拟')
    expect(followAndRemonstrate).toContain('六科言官封驳')
    expect(wenState.ministers.wen_tiren.loyalty).toBe(wenLoyaltyBefore + 2)

    // 3. Vacant Grand Secretary
    const vacantState = createInitialGameState('standard')
    vacantState.offices.grand_secretary = null
    const vacantAdvice = evaluateCabinetDraft(vacantState, sampleMemorial)
    expect(vacantAdvice.secretaryId).toBeNull()
    expect(vacantAdvice.recommendedChoiceId).toBeNull()
  })
})

describe('V3.0 Systems — 2. Living Minister Lifecycle (边将倒戈 / 清流挂印 / 厂卫暗报 / 老臣凋零)', () => {
  it('triggers frontier commander defection under severe arrears, low loyalty, and chilling terror', () => {
    const state = createInitialGameState('standard')
    state.turn = 16
    state.offices.liaodong_commander = 'zu_dashou'
    state.ministers.zu_dashou.status = 'active'
    state.ministers.zu_dashou.office = 'liaodong_commander'
    state.ministers.zu_dashou.loyalty = 20
    state.armies.guanning.arrearsMonths = 10
    state.chillingEffect = 65
    const qingBefore = state.qingPressure
    const events: string[] = []

    tickMinisterLifecycle(state, events)

    expect(state.ministers.zu_dashou.status).toBe('defected')
    expect(state.offices.liaodong_commander).toBeNull()
    expect(state.qingPressure).toBe(Math.min(100, qingBefore + 12))
    expect(events.some((e) => e.includes('边将倒戈') && e.includes('祖大寿'))).toBe(true)
    expect(state.courtMemories.some((m) => m.involvedIds.includes('zu_dashou'))).toBe(true)
  })

  it('triggers upright Donglin scholar resignation under extreme suspicion and Donglin collapse', () => {
    const state = createInitialGameState('standard')
    state.turn = 14
    state.emperor.suspicion = 88
    state.factions.donglin.satisfaction = 14
    state.offices.grand_secretary = 'liu_zongzhou'
    state.ministers.liu_zongzhou.status = 'active'
    state.ministers.liu_zongzhou.office = 'grand_secretary'
    state.ministers.liu_zongzhou.loyalty = 40
    const events: string[] = []

    tickMinisterLifecycle(state, events)

    expect(state.ministers.liu_zongzhou.status).toBe('dismissed')
    expect(state.offices.grand_secretary).toBeNull()
    expect(events.some((e) => e.includes('清流挂印') && e.includes('刘宗周'))).toBe(true)
  })

  it('exposes chronic saboteurs once and delays elder statesman passing when well-treated', () => {
    const state = createInitialGameState('standard')
    state.turn = 26
    state.offices.grand_secretary = 'wen_tiren'
    state.ministers.wen_tiren.status = 'active'
    state.ministers.wen_tiren.sabotageCount = 3
    state.ministers.wen_tiren.integrity = 35
    // Keep Xu Guangqi high loyalty & gentle court -> should delay passing from Turn 26 to Turn 34
    state.ministers.xu_guangqi.status = 'active'
    state.ministers.xu_guangqi.loyalty = 90
    state.chillingEffect = 28

    const events1: string[] = []
    tickMinisterLifecycle(state, events1)
    expect(state.flags.saboteur_exposed_wen_tiren).toBe(true)
    expect(events1.some((e) => e.includes('厂卫暗报') && e.includes('温体仁'))).toBe(true)
    expect(state.ministers.xu_guangqi.status).toBe('active')

    // At Turn 34 Xu Guangqi passes peacefully
    state.turn = 34
    const events2: string[] = []
    tickMinisterLifecycle(state, events2)
    expect(state.ministers.xu_guangqi.status).toBe('dead')
    expect(events2.some((e) => e.includes('老臣凋零') && e.includes('徐光启'))).toBe(true)
  })
})

describe('V3.0 Systems — 3. Five Iconic Decisive Battles (大型会战指令台)', () => {
  it('builds all 5 iconic battles and triggers/skips via resolvedBattleIds', () => {
    expect(BATTLE_TEMPLATES).toHaveLength(5)
    const state = createInitialGameState('standard')
    state.turn = 30
    state.qingPressure = 72
    state.rebelStrength = 70

    for (const tpl of BATTLE_TEMPLATES) {
      const built = buildActiveBattle(state, tpl.id)
      expect(built).not.toBeNull()
      expect(built?.candidateCommanderIds.length).toBeGreaterThanOrEqual(2)
      expect(built?.resolved).toBe(false)
    }

    const first = checkEligibleDecisiveBattle(state)
    expect(first?.id).toBe('ningjin_defense')

    state.resolvedBattleIds = ['ningjin_defense']
    const second = checkEligibleDecisiveBattle(state)
    expect(second?.id).toBe('songjin_clash')
  })

  it('applies transparent math for eunuch supervision (-11 power), fortify firearms bonus, and decisive victory consequences', () => {
    const base = createInitialGameState('standard')
    base.turn = 14
    base.qingPressure = 68
    base.westernTech = 60
    base.externalPowers = { koreaPidao: 60, zhengFleet: 45, macauGuns: 60 }
    base.armies.guanning.strength = 88
    base.armies.guanning.morale = 84

    const battle = buildActiveBattle(base, 'ningjin_defense')!
    expect(battle).not.toBeNull()

    // Compare unsupervised vs eunuch-supervised under encircle
    const clean = resolveDecisiveBattle(base, battle, {
      commanderId: 'yuan_chonghuan',
      tactic: 'encircle',
      eunuchSupervised: false,
    })
    const supervised = resolveDecisiveBattle(base, battle, {
      commanderId: 'yuan_chonghuan',
      tactic: 'encircle',
      eunuchSupervised: true,
    })
    expect(clean.outcome.mingPower - supervised.outcome.mingPower).toBe(11)
    expect(supervised.state.emperor.suspicion).toBeLessThan(clean.state.emperor.suspicion)
    expect(supervised.state.factions.eunuch.influence).toBeGreaterThan(
      clean.state.factions.eunuch.influence,
    )
    expect(supervised.outcome.phases[1]).toContain('监军太监')

    // Compare fortify vs encircle with high westernTech + macauGuns (firearms bonus amplified 1.65x)
    const fortified = resolveDecisiveBattle(base, battle, {
      commanderId: 'yuan_chonghuan',
      tactic: 'fortify',
      eunuchSupervised: false,
    })
    expect(fortified.outcome.mingPower).toBeGreaterThan(clean.outcome.mingPower)
    expect(fortified.outcome.victoryTier).toBe('decisive_victory')
    expect(fortified.state.qingPressure).toBe(base.qingPressure - 20)
    expect(fortified.state.resolvedBattleIds).toContain('ningjin_defense')
    expect(fortified.state.activeBattle?.resolved).toBe(true)
    expect(fortified.state.chronicle[0]?.text).toContain('宁锦防线大保卫战')
  })
})

describe('V3.0 Systems — 4. Palace Storyline, Geopolitics, Dual-Rebel & Three Historical Scenarios', () => {
  it('validates all 8 handcrafted palace memorials have unique IDs, valid senders, and schema-legal actions', () => {
    expect(PALACE_MEMORIALS).toHaveLength(8)
    const ids = new Set(PALACE_MEMORIALS.map((m) => m.id))
    expect(ids.size).toBe(8)

    const base = createInitialGameState('standard')
    const validMinisters = new Set(Object.keys(base.ministers))

    for (const entry of PALACE_MEMORIALS) {
      const probe = structuredClone(base)
      probe.turn = entry.minTurn + 2
      const mem = entry.build(probe)
      expect(validMinisters.has(mem.senderId), `Invalid sender ${mem.senderId} in ${entry.id}`).toBe(
        true,
      )
      expect(mem.choices.length).toBeGreaterThanOrEqual(2)
      for (const ch of mem.choices) {
        for (const act of ch.actions) {
          expect(
            WhitelistedActionSchema.safeParse(act).success,
            `Illegal action in ${entry.id}/${ch.id}: ${JSON.stringify(act)}`,
          ).toBe(true)
        }
        const res = executeActions(probe, ch.actions)
        expect(Number.isFinite(res.state.fiscal.taicang)).toBe(true)
        expect(Number.isFinite(res.state.emperor.prestige)).toBe(true)
      }
    }
  })

  it('supports ADJUST_EXTERNAL_POWER (Zheng sea escape & Macau firearms) and Zhang Xianzhong canal pressure', () => {
    const base = createInitialGameState('standard')
    base.externalPowers = { koreaPidao: 30, zhengFleet: 52, macauGuns: 20 }
    base.zhangXianzhongThreat = 20
    const techBefore = base.westernTech
    const canalLowZhang = computeGrainCanalHealth(base)

    const r1 = executeActions(base, [
      { type: 'ADJUST_EXTERNAL_POWER', target: 'zhengFleet', delta: 16 },
      { type: 'ADJUST_EXTERNAL_POWER', target: 'macauGuns', delta: 24 },
      { type: 'ADJUST_ZHANG_THREAT', delta: 60 }, // safely clamped to +30 per action
    ])

    expect(r1.state.externalPowers?.zhengFleet).toBe(68)
    expect(r1.state.flags.sea_escape_ready).toBe(true)
    expect(r1.state.externalPowers?.macauGuns).toBe(44)
    expect(r1.state.westernTech).toBeGreaterThan(techBefore)
    expect(r1.state.zhangXianzhongThreat).toBe(50)

    const r2 = executeActions(r1.state, [{ type: 'ADJUST_ZHANG_THREAT', delta: 30 }])
    expect(r2.state.zhangXianzhongThreat).toBe(80)

    // Compare canal health with high Zhang Xianzhong threat vs low threat (holding zhengFleet equal)
    const lowZhangClone = structuredClone(r2.state)
    lowZhangClone.zhangXianzhongThreat = 10
    expect(computeGrainCanalHealth(r2.state)).toBeLessThan(computeGrainCanalHealth(lowZhangClone))
    expect(canalLowZhang).toBeGreaterThan(0)
  })

  it('initializes all 3 historical scenarios accurately and migrates legacy saves cleanly', () => {
    expect(HISTORICAL_SCENARIOS).toHaveLength(3)

    const s1 = createInitialGameState('standard', 'canonical_crisis', false, 'tianqi_accession')
    expect(s1.turn).toBe(1)
    expect(s1.scenarioId).toBe('tianqi_accession')
    expect(s1.ministers.wei_zhongxian.status).toBe('active')

    const s2 = createInitialGameState('standard', 'canonical_crisis', false, 'chongzhen_year9')
    expect(s2.turn).toBe(36)
    expect(s2.scenarioId).toBe('chongzhen_year9')
    expect(s2.offices.grand_secretary).toBe('wen_tiren')
    expect(s2.offices.liaodong_commander).toBe('hong_chengchou')
    expect(s2.offices.rebel_commander).toBe('lu_xiangsheng')
    expect(s2.ministers.wei_zhongxian.status).toBe('executed')
    expect(s2.ministers.xu_guangqi.status).toBe('dead')
    expect(s2.rebelCampaign.currentNode).toBe('henan')
    expect(s2.triggeredEventIds).toContain('evt_jisi_crisis')
    expect(s2.gazette[0]?.text).not.toContain('魏公公')
    const s2Next = resolveQuarter(s2)
    expect(s2Next.turn).toBe(37)

    const s3 = createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
    expect(s3.turn).toBe(64)
    expect(s3.scenarioId).toBe('jiashen_100_days')
    expect(s3.offices.grand_secretary).toBe('fan_jingwen')
    expect(s3.offices.liaodong_commander).toBe('wu_sangui')
    expect(s3.offices.rebel_commander).toBe('sun_chuanting')
    expect(s3.rebelCampaign.currentNode).toBe('beijing_gate')
    expect(s3.flags.sea_escape_ready).toBe(true)
    expect(s3.gazette[0]?.text).toContain('大顺')
    const eligibleAt64 = checkEligibleDecisiveBattle(s3)
    expect(eligibleAt64).not.toBeNull()
    const s3Next = resolveQuarter(s3)
    expect(s3Next.turn).toBe(65)

    // Verify migrateGameState backfills V3.0 fields onto legacy saves without mutating input
    const legacy = structuredClone(s1) as unknown as Record<string, unknown>
    delete legacy.scenarioId
    delete legacy.zhangXianzhongThreat
    delete legacy.externalPowers
    delete legacy.resolvedBattleIds
    delete legacy.activeBattle
    const migrated = migrateGameState(legacy as unknown as GameState)
    expect(legacy.externalPowers).toBeUndefined()
    expect(migrated.scenarioId).toBe('tianqi_accession')
    expect(migrated.zhangXianzhongThreat).toBeTypeOf('number')
    expect(migrated.externalPowers?.koreaPidao).toBeTypeOf('number')
    expect(migrated.externalPowers?.zhengFleet).toBeTypeOf('number')
    expect(migrated.externalPowers?.macauGuns).toBeTypeOf('number')
    expect(migrated.resolvedBattleIds).toEqual([])
    expect(migrated.activeBattle).toBeNull()
  })
})
