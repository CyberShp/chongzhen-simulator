import { describe, expect, it } from 'vitest'
import { extractJsonObject } from '../src/ai/client'
import { fallbackJudgeRescript } from '../src/ai/rescriptJudge'
import { RescriptJudgmentSchema } from '../src/ai/schemas'
import { createInitialGameState } from '../src/engine/initialState'

describe('AI Layer Schemas, JSON Extractor & Anti-Cheat Gate', () => {
  it('extracts clean JSON even when wrapped in <think> reasoning tags and markdown fences', () => {
    const messyOutput = `<think>先分析陛下朱批，再构造 JSON</think>
\`\`\`json
{
  "validity": "valid",
  "stampSummary": "着发内帑救急",
  "actions": [
    { "type": "TRANSFER_NEITANG_TO_TAICANG", "tier": "medium" }
  ],
  "ministerResponse": "户部尚书叩首泣谢圣恩，太仓顿时稍舒。",
  "chronicleNote": "帝自发内帑贴补太仓。"
}
\`\`\``

    const obj = extractJsonObject(messyOutput)
    const validated = RescriptJudgmentSchema.parse(obj)
    expect(validated.validity).toBe('valid')
    expect(validated.actions[0].type).toBe('TRANSFER_NEITANG_TO_TAICANG')
  })

  it('rejects out-of-whitelist or out-of-range AI actions via Zod schema', () => {
    const forgedPayload = {
      validity: 'valid',
      stampSummary: '赐银一亿',
      actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 9999 }],
      ministerResponse: '臣领旨。',
      chronicleNote: '作弊。',
    }
    expect(() => RescriptJudgmentSchema.parse(forgedPayload)).toThrow()
  })

  it('blocks absurd/magic custom rescripts in local fallback judge', () => {
    const state = createInitialGameState('standard')
    const mem = state.memorials[0]
    const judged = fallbackJudgeRescript(state, mem, '朕下旨凭空变出一亿两白银，并用核弹轰平沈阳！')
    expect(judged.validity).toBe('absurd_magic')
    expect(judged.actions.every((a) => a.type === 'EMPEROR_TRAIT')).toBe(true)
  })

  it('parses V2.5 reform and cross-region redeployment directives in offline fallback judge', () => {
    const state = createInitialGameState('standard')
    const mem = state.memorials[0]

    const reformJudged = fallbackJudgeRescript(state, mem, '着全力强推江南商税清丈与裁减宗室禄米！')
    expect(reformJudged.validity).toBe('valid')
    expect(reformJudged.actions.some((a) => a.type === 'ADVANCE_REFORM' && a.reform === 'commercial_tax')).toBe(true)
    expect(reformJudged.actions.some((a) => a.type === 'ADVANCE_REFORM' && a.reform === 'clan_stipend_cut')).toBe(true)

    const redeployJudged = fallbackJudgeRescript(state, mem, '急诏关宁铁骑火速驰援中原剿寇！')
    expect(redeployJudged.validity).toBe('valid')
    expect(
      redeployJudged.actions.some(
        (a) => a.type === 'REDEPLOY_ARMY' && a.army === 'guanning' && a.destination === 'central',
      ),
    ).toBe(true)
  })
})

