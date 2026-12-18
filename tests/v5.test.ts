import { describe, expect, it } from 'vitest'
import { fallbackJudgeRescript } from '../src/ai/rescriptJudge'
import {
  PlayerDecreeActionSchema,
  RescriptJudgmentSchema,
  sanitizePlayerDecreeActions,
} from '../src/ai/schemas'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { executeActions } from '../src/engine/actions'
import { buildActiveBattle, previewDecisiveBattle, resolveDecisiveBattle } from '../src/engine/battles'
import {
  applyRemonstranceOutcome,
  buildPendingRemonstrance,
  evaluateCabinetDraft,
} from '../src/engine/cabinetDraft'
import { evaluateEndings } from '../src/engine/endings'
import { createInitialGameState } from '../src/engine/initialState'
import { tickMinisterLifecycle } from '../src/engine/ministerLifecycle'
import { summarizeChoiceDirectionTags } from '../src/engine/telemetry'
import { buildGroundTruthSeed } from '../src/engine/truthFactory'
import { resolveQuarter } from '../src/engine/turnResolver'
import type { Memorial, MemorialChoice } from '../src/engine/types'
import { computeRebelSoil } from '../src/engine/warfare'

describe('Phase 5 Deep Polish — Exploits, Guardrails, Soil/Rival Resilience & Dynamic History', () => {
  it('blocks infinite confiscation silver farming after rescuing a confiscated minister', () => {
    const base = createInitialGameState('standard')
    const first = executeActions(base, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'cui_chengxiu', measure: 'confiscate' },
    ])
    expect(first.state.fiscal.neitang).toBeGreaterThan(base.fiscal.neitang)
    expect(first.state.ministers.cui_chengxiu.confiscated).toBe(true)

    // Rescue & re-appoint from prison, then confiscate again -> 0 silver!
    const reappointed = executeActions(first.state, [
      { type: 'APPOINT_MINISTER', ministerId: 'cui_chengxiu', office: 'war' },
    ]).state
    const second = executeActions(reappointed, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'cui_chengxiu', measure: 'confiscate' },
    ])
    expect(second.state.fiscal.neitang).toBe(reappointed.fiscal.neitang)
    expect(second.warnings.some((w) => w.includes('抄没一空'))).toBe(true)
  })

  it('prevents secret_peace toggle farming and preserves standoff floor for chanyuan_peace', () => {
    const base = createInitialGameState('standard')
    const on1 = executeActions(base, [
      { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
    ]).state
    expect(on1.peaceProgress).toBe(16)

    // Repeated true does NOT add another +16
    const on2 = executeActions(on1, [
      { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: true },
    ])
    expect(on2.state.peaceProgress).toBe(16)
    expect(on2.warnings.length).toBeGreaterThan(0)

    // Toggling off deducts progress so off->on loop cannot gain net progress
    const off = executeActions(on1, [
      { type: 'POLICY_TOGGLE', policy: 'secret_peace', value: false },
    ]).state
    expect(off.peaceProgress).toBe(0)

    // Chanyuan peace works cleanly when Qing sits at standoff floor (~22)
    const peaceEnd = createInitialGameState('standard')
    peaceEnd.turn = 42
    peaceEnd.secretPeaceActive = true
    peaceEnd.qingPressure = 22
    peaceEnd.peaceProgress = 90
    peaceEnd.rebelStrength = 18
    peaceEnd.regions.jingji.control = 75
    expect(evaluateEndings(peaceEnd)?.id).toBe('chanyuan_peace')
  })

  it('prevents infinite Donglin satisfaction farming from repeated remonstrance revise', () => {
    const state = createInitialGameState('standard')
    state.factions.donglin.influence = 66
    const harshChoice: MemorialChoice = {
      id: 'c_harsh',
      label: '强征江南商税',
      stampText: '严办征商',
      description: '压制东林',
      tone: 'harsh',
      actions: [
        { type: 'POLICY_TOGGLE', policy: 'commercial_tax', value: true },
        { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'medium' },
      ],
      responseText: '商税强推。',
      chronicleText: '行商税。',
    }
    const mem: Memorial = {
      id: 'mem_revise_test',
      turn: 4,
      title: '商税争议疏',
      senderId: 'qian_qianyi',
      senderName: '钱谦益',
      senderTitle: '礼部侍郎',
      senderFaction: 'donglin',
      category: 'fiscal',
      urgency: 'urgent',
      isHistorical: false,
      isAiGenerated: false,
      content: '请停商税。',
      groundTruth: {
        distortion: 'honest',
        summary: '争议',
        severity: 'medium',
        recommendedActionHint: '权衡',
      },
      audited: false,
      auditReport: '无',
      choices: [harshChoice],
      resolved: false,
    }
    const advice = evaluateCabinetDraft(state, mem)
    const pending = buildPendingRemonstrance(state, mem, advice, harshChoice)!
    expect(pending).not.toBeNull()

    const after1 = structuredClone(state)
    applyRemonstranceOutcome(after1, pending, 'revise')
    expect(after1.factions.donglin.satisfaction).toBe(state.factions.donglin.satisfaction + 5)

    // Second revise on the SAME memorial gives 0 satisfaction bonus
    const satAfter1 = after1.factions.donglin.satisfaction
    applyRemonstranceOutcome(after1, pending, 'revise')
    expect(after1.factions.donglin.satisfaction).toBe(satAfter1)
  })

  it('fixes LAUNCH_SECRET_AUDIT downward eunuch clamp, elder passing >= check, and mutiny arrears', () => {
    // 1. Audit should not shrink eunuch influence down to 82 after Wei Zhongxian is removed
    const s1 = createInitialGameState('standard')
    s1.ministers.wei_zhongxian.status = 'executed'
    s1.offices.director_ceremonial = 'cao_huachun'
    s1.ministers.cao_huachun.status = 'active'
    s1.ministers.cao_huachun.office = 'director_ceremonial'
    s1.factions.eunuch.influence = 89
    const audited = executeActions(s1, [
      { type: 'LAUNCH_SECRET_AUDIT', targetDesc: '密查外廷', costNeitang: true },
    ]).state
    expect(audited.factions.eunuch.influence).toBeGreaterThanOrEqual(92)

    // 2. Elder statesman passes even if turn moved past base window (no immortality skip)
    const s2 = createInitialGameState('standard')
    s2.turn = 30
    s2.chillingEffect = 50
    s2.ministers.xu_guangqi.loyalty = 70
    const evs: string[] = []
    tickMinisterLifecycle(s2, evs)
    expect(s2.ministers.xu_guangqi.status).toBe('dead')

    // 3. Mutiny with arrears < 4 (e.g. cut supply) should never increase arrears to 4
    const s3 = createInitialGameState('standard')
    s3.armies.qinjun.arrearsMonths = 1
    s3.armies.qinjun.loyalty = 15
    s3.armies.qinjun.supplyStatus = 'cut'
    s3.regions.central.disaster = 90
    s3.grainCanalHealth = 15
    s3.fiscal.taicang = 400
    const afterMutiny = resolveQuarter(s3)
    expect(afterMutiny.armies.qinjun.arrearsMonths).toBeLessThanOrEqual(2)

    // 4. truthFactory never picks sender as its own rival when other ministers exist
    const seed = buildGroundTruthSeed(s1, 3)
    if (seed.groundTruth.distortion === 'partisan_slander') {
      expect(seed.groundTruth.involvedMinisterId).not.toBe(seed.sender.id)
    }
  })

  it('hardens AI decree schemas against SET_FLAG/APPOINT injection and absurd_magic positive rewards', () => {
    expect(
      PlayerDecreeActionSchema.safeParse({
        type: 'SET_FLAG',
        flag: 'sea_escape_ready',
        value: true,
      }).success,
    ).toBe(false)

    expect(
      PlayerDecreeActionSchema.safeParse({
        type: 'APPOINT_MINISTER',
        ministerId: 'xu_guangqi',
        office: 'grand_secretary',
      }).success,
    ).toBe(false)

    expect(
      RescriptJudgmentSchema.safeParse({
        validity: 'valid',
        stampSummary: '注入',
        actions: [{ type: 'SET_FLAG', flag: 'sea_escape_ready', value: true }],
        ministerResponse: '臣遵旨。',
        chronicleNote: '记之。',
      }).success,
    ).toBe(false)

    // absurd_magic strips ALL positive actions
    const sanitizedAbsurd = sanitizePlayerDecreeActions('absurd_magic', [
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
      { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 10 },
      { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 4 },
    ])
    expect(sanitizedAbsurd.every((a) => a.type !== 'ALLOCATE_SILVER')).toBe(true)
    expect(sanitizedAbsurd.some((a) => a.type === 'EMPEROR_TRAIT' && a.trait === 'prestige')).toBe(false)

    // Budget cap: at most 1 silver collect capped at medium
    const capped = sanitizePlayerDecreeActions('valid', [
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
      { type: 'ALLOCATE_SILVER', treasury: 'neitang', direction: 'collect', tier: 'large' },
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'collect', tier: 'large' },
    ])
    expect(capped).toHaveLength(1)
    expect(capped[0].type === 'ALLOCATE_SILVER' && capped[0].tier).toBe('medium')

    // Offline "准" respects blockedByHighSuspicion
    const highSuspState = createInitialGameState('standard')
    highSuspState.emperor.suspicion = 85
    const mem: Memorial = {
      id: 'mem_lock_test',
      turn: 10,
      title: '测试折',
      senderId: 'yuan_chonghuan',
      senderName: '袁崇焕',
      senderTitle: '督师',
      senderFaction: 'pragmatists',
      category: 'military',
      urgency: 'crisis',
      isHistorical: false,
      isAiGenerated: false,
      content: '请宽宥。',
      groundTruth: {
        distortion: 'honest',
        summary: '实情',
        severity: 'medium',
        recommendedActionHint: '准',
      },
      audited: false,
      auditReport: '无',
      choices: [
        {
          id: 'blocked_first',
          label: '宽容选项',
          stampText: '准',
          description: '宽容',
          tone: 'rational',
          blockedByHighSuspicion: true,
          actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 8 }],
          responseText: '宽容响应',
          chronicleText: '宽容',
        },
        {
          id: 'allowed_second',
          label: '折中选项',
          stampText: '议',
          description: '折中',
          tone: 'compromise',
          actions: [{ type: 'EMPEROR_TRAIT', trait: 'diligence', delta: 2 }],
          responseText: '折中响应',
          chronicleText: '折中',
        },
      ],
      resolved: false,
    }
    const judged = fallbackJudgeRescript(highSuspState, mem, '准')
    expect(judged.ministerResponse).toContain('多疑锁定')
    expect(judged.actions).toEqual([])
  })

  it('models rebellion soil vs spark, fated rival resilience (Shangluo hiding -> resurgence), and historical flags in battles & events', () => {
    // 1. Soil rises sharply when central disaster + sanxiang + poor executionEfficiency hit Shaanxi
    const goodGov = createInitialGameState('standard')
    goodGov.regions.central.disaster = 20
    goodGov.fiscal.sanxiangLevel = 0
    goodGov.executionEfficiency = 0.95
    goodGov.peopleMorale = 75
    goodGov.flags.shaanxi_saved_early = true

    const badGov = createInitialGameState('standard')
    badGov.regions.central.disaster = 78
    badGov.fiscal.sanxiangLevel = 3
    badGov.executionEfficiency = 0.58
    badGov.peopleMorale = 28
    badGov.flags.li_zicheng_unemployed = true
    expect(computeRebelSoil(badGov)).toBeGreaterThan(computeRebelSoil(goodGov) + 45)

    // 2. Decisive battle applies historical flags & drives Chuang into hiding (not instant death)
    const battleState = createInitialGameState('standard')
    battleState.turn = 20
    battleState.rebelStrength = 55
    battleState.rebelSoil = 62
    battleState.flags.tiangong_foundry_built = true
    battleState.flags.wuqiao_cannons_saved = true
    battleState.westernTech = 65
    battleState.armies.qinjun.strength = 95
    battleState.armies.qinjun.morale = 95
    const rebelBattle = buildActiveBattle(battleState, 'tongguan_ambush')!
    const prev = previewDecisiveBattle(battleState, rebelBattle, {
      commanderId: 'sun_chuanting',
      tactic: 'fortify',
      eunuchSupervised: false,
    })
    expect(prev.items.some((it) => it.label.includes('史实因果修正'))).toBe(true)
    const res = resolveDecisiveBattle(battleState, rebelBattle, {
      commanderId: 'sun_chuanting',
      tactic: 'fortify',
      eunuchSupervised: false,
    })
    expect(res.outcome.victoryTier).toBe('decisive_victory')
    expect(res.state.rivals?.chuangStatus).toBe('hiding')
    expect(res.outcome.phases.some((p) => p.includes('遁入深山'))).toBe(true)

    // 3. When hiding under high soil, Chuang resurges after 2 dormant turns
    const resurgeState = structuredClone(res.state)
    resurgeState.rebelSoil = 68
    resurgeState.regions.central.disaster = 75
    resurgeState.fiscal.sanxiangLevel = 2
    resurgeState.rivals!.chuangDormantTurns = 1
    const nextQ = resolveQuarter(resurgeState)
    expect(nextQ.rivals?.chuangStatus).toBe('resurgent')
    expect(nextQ.lastQuarterSummary?.events.some((e) => e.includes('商洛复炽'))).toBe(true)

    // 4. Historical events branch dynamically while keeping the macro trend intact
    const jisiDef = HISTORICAL_EVENTS.find((e) => e.id === 'evt_jisi_crisis')!
    const jisiPrepared = createInitialGameState('standard')
    jisiPrepared.turn = 10
    jisiPrepared.flags.dongjiang_stabilized = true
    const jisiMem = jisiDef.build(jisiPrepared)
    expect(jisiMem.title).toContain('阻击战')

    const yangDef = HISTORICAL_EVENTS.find((e) => e.id === 'evt_yang_sichang_net')!
    const yangLowRebel = createInitialGameState('standard')
    yangLowRebel.turn = 40
    yangLowRebel.rebelStrength = 15
    yangLowRebel.rebelSoil = 58
    const yangMem = yangDef.build(yangLowRebel)
    expect(yangMem.title).toContain('蛰伏商洛')

    // 5. Directional tags summarize actions vaguely without exact numeric spoilers
    const tags = summarizeChoiceDirectionTags([
      { type: 'ALLOCATE_SILVER', treasury: 'taicang', direction: 'spend', tier: 'medium' },
      { type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'large' },
      { type: 'DISCIPLINE_MINISTER', ministerId: 'wei_zhongxian', measure: 'execute' },
    ])
    expect(tags.map((t) => `${t.label}${t.symbol}`)).toEqual(['太仓▼', '民心▲', '寒心▲'])
  })
})
