import { describe, expect, it } from 'vitest'
import {
  computeExecutionEfficiency,
  executeActions,
  getActiveAllySynergies,
} from '../src/engine/actions'
import {
  applyAudienceCabinetReaction,
  applyCustomRescriptCabinetReaction,
  applyRemonstranceOutcome,
  buildPendingRemonstrance,
  evaluateCabinetDraft,
  getAuditVerdict,
} from '../src/engine/cabinetDraft'
import { createInitialGameState } from '../src/engine/initialState'
import { tickMinisterLifecycle } from '../src/engine/ministerLifecycle'
import { buildEfficiencyBreakdown } from '../src/engine/telemetry'
import { resolveQuarter } from '../src/engine/turnResolver'
import type { Memorial, MemorialChoice } from '../src/engine/types'

describe('Phase 4A Deep Polish — Court, Lifecycle, Cabinet Draft & Six-Office Remonstrance', () => {
  it('closes the exposed saboteur loop with reduced chilling, +25% silver, prestige gain, and flag reset', () => {
    const base = createInitialGameState('standard')
    const targetId = 'cui_chengxiu' // active in war office, integrity 14

    const withoutEvidence = executeActions(base, [
      { type: 'DISCIPLINE_MINISTER', ministerId: targetId, measure: 'confiscate' },
    ])

    const withEvidenceState = structuredClone(base)
    withEvidenceState.flags[`saboteur_exposed_${targetId}`] = true
    withEvidenceState.ministers[targetId].sabotageCount = 3
    const withEvidence = executeActions(withEvidenceState, [
      { type: 'DISCIPLINE_MINISTER', ministerId: targetId, measure: 'confiscate' },
    ])

    expect(withEvidence.state.fiscal.neitang).toBeGreaterThan(withoutEvidence.state.fiscal.neitang)
    expect(withEvidence.state.chillingEffect - base.chillingEffect).toBe(4)
    expect(withoutEvidence.state.chillingEffect - base.chillingEffect).toBe(14)
    expect(withEvidence.state.emperor.prestige).toBe(base.emperor.prestige + 3)
    expect(withEvidence.state.flags[`saboteur_exposed_${targetId}`]).toBe(false)
    expect(withEvidence.state.ministers[targetId].sabotageCount).toBe(0)
    expect(withEvidence.effectSummaries[0]).toContain('凭东厂铁证')
  })

  it('supports full Jinyiwei prison lifecycle: imprison -> pardon or re-appoint or execute', () => {
    const base = createInitialGameState('standard')
    const imprisoned = executeActions(base, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'imprison' },
    ]).state
    expect(imprisoned.ministers.bi_ziyan.status).toBe('imprisoned')
    expect(imprisoned.offices.revenue).toBeNull()

    // Pardon path
    const pardoned = executeActions(imprisoned, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'pardon' },
    ])
    expect(pardoned.state.ministers.bi_ziyan.status).toBe('idle')
    expect(pardoned.state.chillingEffect).toBeLessThan(imprisoned.chillingEffect)
    expect(pardoned.state.ministers.bi_ziyan.loyalty).toBeGreaterThan(imprisoned.ministers.bi_ziyan.loyalty)
    expect(pardoned.state.courtMemories[0]?.kind).toBe('heroic_save')

    // Rescue & re-appoint straight from prison
    const rescued = executeActions(imprisoned, [
      { type: 'APPOINT_MINISTER', ministerId: 'bi_ziyan', office: 'revenue' },
    ])
    expect(rescued.state.ministers.bi_ziyan.status).toBe('active')
    expect(rescued.state.offices.revenue).toBe('bi_ziyan')

    // Execute directly in prison
    const executed = executeActions(imprisoned, [
      { type: 'DISCIPLINE_MINISTER', ministerId: 'bi_ziyan', measure: 'execute' },
    ])
    expect(executed.state.ministers.bi_ziyan.status).toBe('executed')
    expect(executed.state.executedMinisterNames).toContain('毕自严')
  })

  it('grants ally synergy efficiency bonus while growing dominant clique influence over quarters', () => {
    const state = createInitialGameState('standard')
    // Clear rivals and stack pragmatist allies: xu_guangqi + bi_ziyan + yuan_chonghuan
    state.offices.grand_secretary = 'xu_guangqi'
    state.ministers.xu_guangqi.status = 'active'
    state.ministers.xu_guangqi.office = 'grand_secretary'
    state.offices.revenue = 'bi_ziyan'
    state.offices.liaodong_commander = 'yuan_chonghuan'
    state.offices.director_ceremonial = 'wang_chengen'
    state.ministers.wang_chengen.status = 'active'
    state.ministers.wang_chengen.office = 'director_ceremonial'
    state.ministers.wei_zhongxian.status = 'idle'
    state.ministers.wei_zhongxian.office = null
    state.offices.war = null
    state.ministers.cui_chengxiu.status = 'idle'
    state.ministers.cui_chengxiu.office = null

    const allies = getActiveAllySynergies(state)
    expect(allies.length).toBeGreaterThanOrEqual(2)

    const effWithAllies = computeExecutionEfficiency(state)
    const breakdown = buildEfficiencyBreakdown(state)
    expect(breakdown.lines.some((l) => l.label.includes('同朝同党协同'))).toBe(true)

    // Remove allies from Xu Guangqi and verify efficiency drops
    const noAllyState = structuredClone(state)
    for (const m of Object.values(noAllyState.ministers)) {
      m.allies = []
    }
    expect(effWithAllies).toBeGreaterThan(computeExecutionEfficiency(noAllyState))

    // Quarterly settlement should nudge dominant ally faction influence upward
    state.factions.pragmatists.influence = 71
    const next = resolveQuarter(state)
    expect(next.factions.pragmatists.influence).toBeGreaterThanOrEqual(73)
  })

  it('triggers expanded minister lifecycle arcs (rebel commander mutiny, pragmatist resignation, talent unlock notice)', () => {
    const state = createInitialGameState('standard')
    state.turn = 14
    state.chillingEffect = 60
    state.armies.qinjun.arrearsMonths = 10
    state.ministers.yang_he.loyalty = 20
    const events: string[] = []
    tickMinisterLifecycle(state, events)

    expect(state.ministers.yang_he.status).toBe('defected')
    expect(state.offices.rebel_commander).toBeNull()
    expect(events.some((e) => e.includes('剿贼') || e.includes('兵变') || e.includes('倒戈'))).toBe(true)
    // Turn 14 unlocks Sun Chuanting talent notice cleanly without being blocked
    expect(events.some((e) => e.includes('才俊候补') && e.includes('孙传庭'))).toBe(true)
  })

  it('surfaces Grand Secretary personal bias, audit verdicts, interactive Six-Office remonstrance, and custom rescript/audience reactions', () => {
    const state = createInitialGameState('standard')
    state.factions.donglin.influence = 65
    // Put Wen Tiren in Grand Secretary, and make Qian Qianyi (his rival) the memorial sender
    state.offices.grand_secretary = 'wen_tiren'
    state.ministers.wen_tiren.status = 'active'
    state.ministers.wen_tiren.office = 'grand_secretary'
    state.ministers.huang_liji.status = 'idle'
    state.ministers.huang_liji.office = null

    const harshChoice: MemorialChoice = {
      id: 'c_harsh',
      label: '严斥钱谦益并加征江南商税',
      stampText: '严办征商',
      description: '压制东林并强制加税',
      tone: 'harsh',
      actions: [
        { type: 'POLICY_TOGGLE', policy: 'commercial_tax', value: true },
        { type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: -1, tier: 'medium' },
      ],
      responseText: '商税强推。',
      chronicleText: '行商税。',
    }
    const softChoice: MemorialChoice = {
      id: 'c_soft',
      label: '宽宥江南士绅并暂缓商税',
      stampText: '宽宥缓征',
      description: '顺从东林清议',
      tone: 'compromise',
      actions: [{ type: 'FACTION_SHIFT', faction: 'donglin', stat: 'satisfaction', sign: 1, tier: 'small' }],
      responseText: '东林称善。',
      chronicleText: '缓商税。',
    }
    const memorial: Memorial = {
      id: 'mem_test_4a',
      turn: 4,
      title: '请停江南商税疏',
      senderId: 'qian_qianyi',
      senderName: '钱谦益',
      senderTitle: '礼部侍郎',
      senderFaction: 'donglin',
      category: 'fiscal',
      urgency: 'urgent',
      isHistorical: false,
      isAiGenerated: false,
      content: '江南商税扰民，伏乞收回成命。',
      groundTruth: {
        distortion: 'partisan_slander',
        summary: '实为江南士绅护产。',
        severity: 'medium',
        recommendedActionHint: '核实税额',
      },
      audited: true,
      auditReport: '东厂查获江南士绅串联抗税。',
      choices: [softChoice, harshChoice],
      resolved: false,
    }

    const advice = evaluateCabinetDraft(state, memorial)
    expect(advice.recommendedChoiceId).toBe('c_harsh')
    expect(advice.personalBiasNote).toContain('政敌')

    const verdict = getAuditVerdict(memorial)
    expect(verdict.code).toBe('partisan_slander')
    expect(verdict.label).toBe('查获党同诬陷')

    const pending = buildPendingRemonstrance(state, memorial, advice, harshChoice)
    expect(pending).not.toBeNull()
    expect(pending?.censorTitle).toContain('户科')

    // Test cane vs revise outcomes
    const caneState = structuredClone(state)
    const caneRes = applyRemonstranceOutcome(caneState, pending!, 'cane')
    expect(caneRes.shouldExecuteChoice).toBe(true)
    expect(caneState.factions.donglin.influence).toBe(state.factions.donglin.influence - 6)
    expect(caneState.chillingEffect).toBe(state.chillingEffect + 12)

    const reviseState = structuredClone(state)
    const reviseRes = applyRemonstranceOutcome(reviseState, pending!, 'revise')
    expect(reviseRes.shouldExecuteChoice).toBe(false)
    expect(reviseState.factions.donglin.satisfaction).toBe(state.factions.donglin.satisfaction + 5)

    // Custom rescript and audience cabinet reactions
    const customState = structuredClone(state)
    const customNote = applyCustomRescriptCabinetReaction(
      customState,
      advice,
      '严办抗税绅商，推行商税！',
      harshChoice.actions,
    )
    expect(customNote).toBeTruthy()

    const audState = structuredClone(state)
    const audNote = applyAudienceCabinetReaction(audState, advice, softChoice.actions)
    expect(audNote).toBeTruthy()
  })
})
