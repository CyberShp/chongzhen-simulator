import { describe, expect, it } from 'vitest'
import { DEFAULT_AI_CONFIG } from '../src/ai/client'
import { concludeAudienceByDecree } from '../src/ai/courtOrchestrator'
import { isAuditOnly } from '../src/ai/decreeIntent'
import { fallbackJudgeRescript, judgeCustomRescript } from '../src/ai/rescriptJudge'
import { createInitialGameState } from '../src/engine/initialState'
import type { ActiveAudience } from '../src/engine/types'

const config = { ...DEFAULT_AI_CONFIG, enabled: false }
const state = createInitialGameState('standard')
const memorial = structuredClone(state.memorials[0])
Object.assign(memorial.groundTruth, { army: 'guanning', region: 'central' })
const audience: ActiveAudience = {
  topic: '军饷', context: '', participantIds: ['wei_zhongxian', 'huang_liji'],
  round: 1, maxRounds: 3, messages: [], fallbackDecrees: [], isThinking: false, concluded: false,
}
const desk = (text: string) => fallbackJudgeRescript(state, memorial, text)
const court = (text: string) => concludeAudienceByDecree(config, state, audience, text)

describe('两处落旨同义', () => {
  it.each([
    ['给秦军发饷', { type: 'FUND_ARMY', army: 'qinjun', tier: 'medium' }],
    ['不给秦军发饷，改给京营补饷', { type: 'FUND_ARMY', army: 'jingying', tier: 'medium' }],
    ['赈江南', { type: 'RELIEF_DISASTER', region: 'jiangnan', tier: 'medium' }],
    ['南京放粮', { type: 'RELIEF_DISASTER', region: 'nanjing', tier: 'medium' }],
    ['调京营驰援辽东', { type: 'REDEPLOY_ARMY', army: 'jingying', destination: 'liaodong' }],
    ['维持海禁', { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance: 'suspend', tier: 'medium' }],
    ['废止海禁', { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance: 'push', tier: 'medium' }],
    ['暂停开海', { type: 'ADVANCE_REFORM', reform: 'maritime_trade', stance: 'suspend', tier: 'medium' }],
  ] as const)('%s', async (text, action) => {
    expect(desk(text).actions).toEqual([action])
    expect((await court(text)).actions).toEqual([action])
  })

  it.each(['先查再判', '不可斩魏忠贤，先查', '核查京营空饷', '先查魏忠贤，再定夺'])('%s 只查不判', async text => {
    expect(isAuditOnly(text)).toBe(true)
    expect(desk(text).actions.map(a => a.type)).toEqual(['LAUNCH_SECRET_AUDIT'])
    expect((await court(text)).actions).toEqual([])
  })

  it.each(['给秦军和京营发饷', '赈江南和陕西', '先查，斩魏忠贤', '暂缓给秦军发饷', '给秦军发饷，不给秦军发饷', '暂停开海，强推开海', '罢官魏忠贤，再斩魏忠贤'])('%s 不猜其一', async text => {
    expect(desk(text).actions).toEqual([])
    expect((await court(text)).needsRevision).toBeTruthy()
  })

  it('明示票文优先，封签和重名不改办首签', async () => {
    const copy = structuredClone(memorial)
    const chosen = copy.choices[1]
    chosen.stampText = '准奏'
    const judge = () => judgeCustomRescript(config, state, copy, '准奏')
    expect((await judge()).matchedChoice).toBe(chosen)
    chosen.requiresAudited = true
    expect((await judge()).judgment.actions).toEqual([])
    copy.choices[0].label = '准奏'
    expect((await judge()).judgment.actions).toEqual([])
  })

  it('同名圣裁不按顺序选，防作弊先于预设票', async () => {
    const preset = { label: '照议', description: '', actions: [], outcomeText: '领旨' }
    const conclude = (label: string) => concludeAudienceByDecree(config, state,
      { ...audience, fallbackDecrees: [{ ...preset, label }, { ...preset, label }] }, label)
    expect((await conclude('照议')).needsRevision).toBeTruthy()
    expect((await conclude('SET_FLAG')).validity).toBe('absurd_magic')
  })
})
