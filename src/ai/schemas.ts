import { z } from 'zod'
import { formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import type { GameState, OfficeId } from '../engine/types'

const ActionTierSchema = z.enum(['tiny', 'small', 'medium', 'large'])
const FactionIdSchema = z.enum(['donglin', 'eunuch', 'nobles', 'pragmatists'])
const OfficeIdSchema = z.enum([
  'grand_secretary',
  'revenue',
  'war',
  'liaodong_commander',
  'rebel_commander',
  'director_ceremonial',
])
const RegionIdSchema = z.enum(['liaodong', 'jingji', 'central', 'jiangnan', 'nanjing'])
const ArmyIdSchema = z.enum(['guanning', 'qinjun', 'jingying', 'militia'])

export const WhitelistedActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ALLOCATE_SILVER'),
    treasury: z.enum(['taicang', 'neitang']),
    direction: z.enum(['spend', 'collect']),
    tier: ActionTierSchema,
    reason: z.string().optional(),
  }),
  z.object({
    type: z.literal('TRANSFER_NEITANG_TO_TAICANG'),
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('ADJUST_SANXIANG'),
    delta: z.union([z.literal(-1), z.literal(1)]),
  }),
  z.object({
    type: z.literal('POLICY_TOGGLE'),
    policy: z.enum([
      'maritime_trade',
      'commercial_tax',
      'western_firearms',
      'secret_peace',
      'southern_prep',
      'issue_paper_money',
    ]),
    value: z.boolean(),
  }),
  z.object({
    type: z.literal('RELIEF_DISASTER'),
    region: RegionIdSchema,
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('FUND_ARMY'),
    army: ArmyIdSchema,
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('MILITARY_OPERATION'),
    target: z.enum(['qing', 'rebels']),
    stance: z.enum(['attack', 'defend', 'pacify']),
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('FACTION_SHIFT'),
    faction: FactionIdSchema,
    stat: z.enum(['influence', 'satisfaction']),
    sign: z.union([z.literal(1), z.literal(-1)]),
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('DISCIPLINE_MINISTER'),
    ministerId: z.string().optional(),
    office: OfficeIdSchema.optional(),
    measure: z.enum(['praise', 'reprimand', 'dismiss', 'imprison', 'execute', 'confiscate']),
  }),
  z.object({
    type: z.literal('APPOINT_MINISTER'),
    ministerId: z.string(),
    office: OfficeIdSchema,
  }),
  z.object({
    type: z.literal('LAUNCH_SECRET_AUDIT'),
    targetDesc: z.string(),
    costNeitang: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('ADJUST_GLOBAL'),
    stat: z.enum([
      'peopleMorale',
      'chillingEffect',
      'qingPressure',
      'rebelStrength',
      'westernTech',
      'southernPrep',
      'peaceProgress',
    ]),
    sign: z.union([z.literal(1), z.literal(-1)]),
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('EMPEROR_TRAIT'),
    trait: z.enum(['diligence', 'suspicion', 'stubbornness', 'prestige', 'health']),
    delta: z.number().min(-10).max(10),
  }),
  z.object({
    type: z.literal('SET_FLAG'),
    flag: z.string(),
    value: z.boolean(),
  }),
])

export const RescriptJudgmentSchema = z.object({
  validity: z.enum(['valid', 'overreach_fiscal', 'absurd_magic']),
  stampSummary: z.string().min(1).max(32),
  actions: z.array(WhitelistedActionSchema).max(6),
  ministerResponse: z.string().min(4).max(400),
  chronicleNote: z.string().min(4).max(160),
})

export type RescriptJudgment = z.infer<typeof RescriptJudgmentSchema>

export const AudienceRoundSchema = z.object({
  speeches: z
    .array(
      z.object({
        speakerId: z.string(),
        mood: z.string().max(32),
        content: z.string().min(4).max(260),
      }),
    )
    .min(1)
    .max(4),
  narratorHint: z.string().max(120).optional(),
})

export const AudienceDecreeSchema = z.object({
  validity: z.enum(['valid', 'overreach_fiscal', 'absurd_magic']).default('valid'),
  outcomeSummary: z.string().min(6).max(360),
  actions: z.array(WhitelistedActionSchema).max(6),
  chronicleNote: z.string().min(4).max(160),
})

export const DynamicMemorialSchema = z.object({
  title: z.string().min(4).max(50),
  content: z.string().min(30).max(480),
  auditReport: z.string().min(16).max(260),
  choices: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().min(3).max(48),
        stampText: z.string().min(2).max(28),
        description: z.string().min(4).max(100),
        tone: z.enum(['rational', 'harsh', 'compromise', 'impulsive', 'audit_reveal']),
        requiresAudited: z.boolean().optional(),
        actions: z.array(WhitelistedActionSchema).min(1).max(4),
        responseText: z.string().min(6).max(220),
        chronicleText: z.string().min(4).max(120),
      }),
    )
    .min(2)
    .max(4),
})

export const GazetteSchema = z.object({
  items: z
    .array(
      z.object({
        source: z.enum(['京师茶坊', '江南清议', '九边军谣', '宫禁密闻']),
        text: z.string().min(6).max(110),
      }),
    )
    .min(2)
    .max(4),
})

export const ACTION_CATALOG_PROMPT = `合法白名单指令 (actions 数组，每条必须严格匹配以下 type 与字段，严禁编造其他字段或超出档位)：
1. {"type":"ALLOCATE_SILVER","treasury":"taicang"|"neitang","direction":"spend"|"collect","tier":"tiny"|"small"|"medium"|"large"}
2. {"type":"TRANSFER_NEITANG_TO_TAICANG","tier":"tiny"|"small"|"medium"|"large"}
3. {"type":"ADJUST_SANXIANG","delta":1|-1}
4. {"type":"POLICY_TOGGLE","policy":"maritime_trade"|"commercial_tax"|"western_firearms"|"secret_peace"|"southern_prep"|"issue_paper_money","value":true|false}
5. {"type":"RELIEF_DISASTER","region":"liaodong"|"jingji"|"central"|"jiangnan"|"nanjing","tier":"tiny"|"small"|"medium"|"large"}
6. {"type":"FUND_ARMY","army":"guanning"|"qinjun"|"jingying"|"militia","tier":"tiny"|"small"|"medium"|"large"}
7. {"type":"MILITARY_OPERATION","target":"qing"|"rebels","stance":"attack"|"defend"|"pacify","tier":"tiny"|"small"|"medium"|"large"}
8. {"type":"FACTION_SHIFT","faction":"donglin"|"eunuch"|"nobles"|"pragmatists","stat":"influence"|"satisfaction","sign":1|-1,"tier":"tiny"|"small"|"medium"|"large"}
9. {"type":"DISCIPLINE_MINISTER","ministerId":"具体id","measure":"praise"|"reprimand"|"dismiss"|"imprison"|"execute"|"confiscate"}
10. {"type":"LAUNCH_SECRET_AUDIT","targetDesc":"密查事由"}
11. {"type":"ADJUST_GLOBAL","stat":"peopleMorale"|"chillingEffect"|"qingPressure"|"rebelStrength"|"westernTech"|"southernPrep"|"peaceProgress","sign":1|-1,"tier":"tiny"|"small"|"medium"|"large"}
12. {"type":"EMPEROR_TRAIT","trait":"diligence"|"suspicion"|"stubbornness"|"prestige"|"health","delta":-10到10整数}`

/**
 * Compact, high-signal empire snapshot for LLM prompts.
 */
export function summarizeStateForPrompt(state: GameState): string {
  const officesSummary = (Object.keys(state.offices) as OfficeId[])
    .map((o) => {
      const mid = state.offices[o]
      const m = mid ? state.ministers[mid] : null
      return `${OFFICE_LABELS[o]}:${m ? `${m.name}(id:${m.id},廉${m.integrity},忠${m.loyalty})` : '空缺'}`
    })
    .join('；')

  return [
    `时局：${formatImperialDate(state.turn)}（第${state.turn}季）`,
    `财政：太仓${Math.round(state.fiscal.taicang)}万两，内帑${Math.round(state.fiscal.neitang)}万两，三饷${state.fiscal.sanxiangLevel}级，贪腐漏银率${Math.round(state.fiscal.corruptionRate * 100)}%，海贸${state.fiscal.maritimeTradeOpen ? '已开' : '未开'}，商税${state.fiscal.commercialTaxActive ? '已征' : '未征'}`,
    `全局：天下民心${state.peopleMorale}，朝野寒心${state.chillingEffect}，后金压力${state.qingPressure}，流寇声势${state.rebelStrength}，西学${state.westernTech}，南迁筹备${state.southernPrep}，议和进度${state.peaceProgress}`,
    `军情：关宁(战力${state.armies.guanning.strength},欠饷${state.armies.guanning.arrearsMonths}月)，秦军(战力${state.armies.qinjun.strength},欠饷${state.armies.qinjun.arrearsMonths}月)，京营(战力${state.armies.jingying.strength})`,
    `战区掌控/灾情：辽东(${state.regions.liaodong.control}/${state.regions.liaodong.disaster}) 京畿(${state.regions.jingji.control}/${state.regions.jingji.disaster}) 陕豫中原(${state.regions.central.control}/${state.regions.central.disaster}) 江南(${state.regions.jiangnan.control}/${state.regions.jiangnan.disaster})`,
    `帝王心性：勤政${state.emperor.diligence} 猜忌${state.emperor.suspicion} 刚愎${state.emperor.stubbornness} 威望${state.emperor.prestige} 龙体${state.emperor.health}`,
    `四大派系(势力/满意)：东林(${state.factions.donglin.influence}/${state.factions.donglin.satisfaction}) 厂卫(${state.factions.eunuch.influence}/${state.factions.eunuch.satisfaction}) 勋贵(${state.factions.nobles.influence}/${state.factions.nobles.satisfaction}) 实干(${state.factions.pragmatists.influence}/${state.factions.pragmatists.satisfaction})`,
    `六部重臣：${officesSummary}`,
  ].join('\n')
}
