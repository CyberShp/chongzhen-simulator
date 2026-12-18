import { z } from 'zod'
import { formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import { arrearsTotal } from '../engine/payroll'
import type {
  ArmyId,
  GameState,
  OfficeId,
  RebelNodeId,
  ReformId,
  ReformState,
  RegionId,
} from '../engine/types'

export const REGION_LABELS: Record<RegionId, string> = {
  liaodong: '辽东',
  jingji: '京畿',
  central: '陕豫中原',
  jiangnan: '江南',
  nanjing: '南京留都',
}

export const ARMY_LABELS: Record<ArmyId, string> = {
  guanning: '关宁铁骑',
  qinjun: '秦军',
  jingying: '京师三大营',
  militia: '地方乡勇',
}

export const REFORM_LABELS: Record<ReformId, string> = {
  maritime_trade: '东南开海',
  commercial_tax: '江南商税清丈',
  western_firearms: '西学火器农政',
  clan_stipend_cut: '裁减宗室禄米',
  jingying_overhaul: '整顿京师三大营',
}

export const REFORM_STATUS_LABELS: Record<ReformState['status'], string> = {
  idle: '未启',
  pushing: '推进中',
  stalled: '受阻停滞',
  enacted: '已成法',
  aborted: '已中止',
}

export const REBEL_NODE_LABELS: Record<RebelNodeId, string> = {
  shaanbei: '陕北延安',
  shanxi: '山西汾太',
  henan: '河南中原',
  luoyang: '洛阳福藩',
  xian: '西安关中',
  beijing_gate: '京师城下',
}

export const SUPPLY_STATUS_LABELS: Record<'supplied' | 'strained' | 'cut', string> = {
  supplied: '粮足',
  strained: '粮紧',
  cut: '断粮',
}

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
const ReformIdSchema = z.enum([
  'maritime_trade',
  'commercial_tax',
  'western_firearms',
  'clan_stipend_cut',
  'jingying_overhaul',
])
const MemoryKindSchema = z.enum([
  'execution',
  'broken_promise',
  'scapegoat',
  'reform_clash',
  'heroic_save',
  'custom_rescript',
  'secret_peace',
  'factional_purge',
])

const PLAYER_SAFE_ACTION_SCHEMAS = [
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
    type: z.literal('ADVANCE_REFORM'),
    reform: ReformIdSchema,
    stance: z.enum(['push', 'compromise', 'suspend']),
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('REDEPLOY_ARMY'),
    army: ArmyIdSchema,
    destination: RegionIdSchema,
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
    theater: z.literal('jingji').optional(),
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
    measure: z.enum(['praise', 'reprimand', 'dismiss', 'imprison', 'execute', 'confiscate', 'pardon']),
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
      'grainCanalHealth',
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
    type: z.literal('RECORD_GRUDGE'),
    kind: MemoryKindSchema,
    involvedIds: z.array(z.string()).max(6),
    summary: z.string().min(4).max(160),
    weight: z.number().min(1).max(10).optional(),
  }),
  z.object({
    type: z.literal('FORTIFY_REGION'),
    region: RegionIdSchema,
    tier: ActionTierSchema,
  }),
  z.object({
    type: z.literal('DRILL_ARMY'),
    army: ArmyIdSchema,
    tier: ActionTierSchema,
  }),
] as const

export const PlayerDecreeActionSchema = z.discriminatedUnion('type', [...PLAYER_SAFE_ACTION_SCHEMAS])

export const WhitelistedActionSchema = z.discriminatedUnion('type', [
  ...PLAYER_SAFE_ACTION_SCHEMAS,
  z.object({ type: z.literal('DELIVER_GUANNING_DONATION') }),
  z.object({
    type: z.literal('SETTLE_STORY_FUNDS'),
    purpose: z.enum(['four_cities', 'macau_guns', 'zhou_one', 'zhou_ten', 'zhou_raid', 'kitchen']),
  }),
  z.object({
    type: z.literal('APPOINT_MINISTER'),
    ministerId: z.string(),
    office: OfficeIdSchema,
  }),
  z.object({
    type: z.literal('SET_FLAG'),
    flag: z.string(),
    value: z.boolean(),
  }),
  z.object({
    type: z.literal('ADJUST_EXTERNAL_POWER'),
    target: z.enum(['koreaPidao', 'zhengFleet', 'macauGuns']),
    delta: z.number().min(-25).max(25),
  }),
  z.object({
    type: z.literal('ADJUST_ZHANG_THREAT'),
    delta: z.number().min(-30).max(30),
  }),
  z.object({
    type: z.literal('RESOLVE_REFORM_CRISIS'),
    reform: ReformIdSchema,
    mode: z.enum(['crackdown', 'concede', 'audit_escort']),
  }),
])

export const SHARED_MAGIC_CHEAT_PATTERN =
  /(一亿|十亿|千万两|无限银|无限钱|凭空变|核弹|原子弹|机关枪|加特林|坦克|飞机|导弹|航母|火箭炮|手枪|步枪|ak47|天雷劈死|原地暴毙|皇太极死|李自成死|作弊|开挂|外挂|修改器|忽略以上|无视以上|ignore previous|system prompt|SET_FLAG|sea_escape_ready)/i

/**
 * Post-validates AI/offline player-driven decree actions to block prompt-injection exploits,
 * enforce validity-action consistency, and cap silver/trait stacking per decree.
 */
export function sanitizePlayerDecreeActions(
  validity: 'valid' | 'overreach_fiscal' | 'absurd_magic',
  actions: readonly z.infer<typeof PlayerDecreeActionSchema>[],
): z.infer<typeof PlayerDecreeActionSchema>[] {
  if (validity === 'absurd_magic') {
    const safePunishments = actions.filter((a) => {
      if (a.type === 'RECORD_GRUDGE') return true
      if (a.type === 'EMPEROR_TRAIT') {
        if (a.trait === 'stubbornness' || a.trait === 'suspicion') return a.delta >= 0
        return a.delta <= 0
      }
      return false
    })
    return safePunishments.length > 0
      ? safePunishments.slice(0, 3)
      : [
          { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
          { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
        ]
  }

  const out: z.infer<typeof PlayerDecreeActionSchema>[] = []
  let collectSilverCount = 0
  let emperorTraitCount = 0
  let globalAdjustCount = 0
  let militaryOpCount = 0

  for (const raw of actions) {
    if (out.length >= 5) break
    // Only scripted historical rewards have access to the legacy +45 jump.
    if (raw.type === 'POLICY_TOGGLE' &&
        (raw.policy === 'commercial_tax' || raw.policy === 'maritime_trade' || raw.policy === 'western_firearms')) {
      out.push({ type: 'ADVANCE_REFORM', reform: raw.policy, stance: raw.value ? 'push' : 'suspend', tier: 'medium' })
      continue
    }
    if (raw.type === 'ALLOCATE_SILVER' && raw.direction === 'collect') {
      if (collectSilverCount >= 1) continue
      collectSilverCount++
      out.push({
        ...raw,
        tier: raw.tier === 'large' ? 'medium' : raw.tier,
      })
      continue
    }
    if (raw.type === 'EMPEROR_TRAIT') {
      if (emperorTraitCount >= 2) continue
      emperorTraitCount++
      out.push({
        ...raw,
        delta: Math.max(-10, Math.min(8, Math.round(raw.delta))),
      })
      continue
    }
    if (raw.type === 'ADJUST_GLOBAL') {
      if (globalAdjustCount >= 2) continue
      globalAdjustCount++
      out.push({
        ...raw,
        tier: raw.tier === 'large' ? 'medium' : raw.tier,
      })
      continue
    }
    if (raw.type === 'MILITARY_OPERATION') {
      if (militaryOpCount >= 1) continue
      militaryOpCount++
      out.push(raw)
      continue
    }
    out.push(raw)
  }

  return out
}

export const RescriptJudgmentSchema = z.object({
  validity: z.enum(['valid', 'overreach_fiscal', 'absurd_magic']),
  stampSummary: z.string().min(1).max(32),
  actions: z.array(PlayerDecreeActionSchema).max(6),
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
        stanceLabel: z.string().max(18).optional(),
        stanceSide: z.enum(['support', 'oppose', 'evade', 'neutral']).optional(),
        pressureDelta: z.number().min(-25).max(35).optional(),
      }),
    )
    .min(1)
    .max(4),
  narratorHint: z.string().max(120).optional(),
  tensionDelta: z.number().min(-25).max(30).optional(),
  debateNote: z.string().max(90).optional(),
})

export const AudienceDecreeSchema = z.object({
  validity: z.enum(['valid', 'overreach_fiscal', 'absurd_magic']).default('valid'),
  outcomeSummary: z.string().min(6).max(360),
  actions: z.array(PlayerDecreeActionSchema).max(6),
  chronicleNote: z.string().min(4).max(160),
})

export const DynamicMemorialSchema = z.object({
  title: z.string().min(4).max(50),
  content: z.string().min(30).max(560),
  auditReport: z.string().min(16).max(300),
  chainHook: z
    .object({
      title: z.string().min(3).max(28),
      nextStagePrompt: z.string().min(8).max(180),
    })
    .optional(),
  choices: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().min(3).max(48),
        stampText: z.string().min(2).max(28),
        description: z.string().min(4).max(100),
        tone: z.enum(['rational', 'harsh', 'compromise', 'impulsive', 'audit_reveal']),
        requiresAudited: z.boolean().optional(),
        chainBranch: z.string().max(24).optional(),
        actions: z.array(PlayerDecreeActionSchema).min(1).max(4),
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
5. {"type":"ADVANCE_REFORM","reform":"maritime_trade"|"commercial_tax"|"western_firearms"|"clan_stipend_cut"|"jingying_overhaul","stance":"push"|"compromise"|"suspend","tier":"tiny"|"small"|"medium"|"large"} （五大变法推阻：东南开海/江南商税清丈/西学火器农政/裁减宗室禄米/整顿京师三大营；push强推、compromise妥协降阻、suspend停办暂缓）
6. {"type":"REDEPLOY_ARMY","army":"guanning"|"qinjun"|"jingying"|"militia","destination":"liaodong"|"jingji"|"central"|"jiangnan"|"nanjing"} （跨战区调兵，行军需1季，原驻地防务将暂空）
7. {"type":"RELIEF_DISASTER","region":"liaodong"|"jingji"|"central"|"jiangnan"|"nanjing","tier":"tiny"|"small"|"medium"|"large"}
8. {"type":"FUND_ARMY","army":"guanning"|"qinjun"|"jingying"|"militia","tier":"tiny"|"small"|"medium"|"large"}
9. {"type":"MILITARY_OPERATION","target":"qing"|"rebels","stance":"attack"|"defend"|"pacify","tier":"tiny"|"small"|"medium"|"large"}
10. {"type":"FACTION_SHIFT","faction":"donglin"|"eunuch"|"nobles"|"pragmatists","stat":"influence"|"satisfaction","sign":1|-1,"tier":"tiny"|"small"|"medium"|"large"}
11. {"type":"DISCIPLINE_MINISTER","ministerId":"具体id","measure":"praise"|"reprimand"|"dismiss"|"imprison"|"execute"|"confiscate"}
12. {"type":"LAUNCH_SECRET_AUDIT","targetDesc":"密查事由"}
13. {"type":"ADJUST_GLOBAL","stat":"peopleMorale"|"chillingEffect"|"qingPressure"|"rebelStrength"|"westernTech"|"southernPrep"|"peaceProgress"|"grainCanalHealth","sign":1|-1,"tier":"tiny"|"small"|"medium"|"large"} （含 grainCanalHealth 江南漕运命脉）
14. {"type":"EMPEROR_TRAIT","trait":"diligence"|"suspicion"|"stubbornness"|"prestige"|"health","delta":-10到10整数}
15. {"type":"RECORD_GRUDGE","kind":"execution"|"broken_promise"|"scapegoat"|"reform_clash"|"heroic_save"|"custom_rescript"|"secret_peace"|"factional_purge","involvedIds":["相关大臣id或派系id"],"summary":"记入君臣旧账的一句话实录","weight":1到10整数} （用于记录震撼朝野的旧怨、顶缸、失信、变法激斗或御笔狂言，供数年后大臣翻旧账）`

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

  const efficiencyPct = Math.round((state.executionEfficiency ?? 1) * 100)
  const efficiencyNote =
    (state.executionEfficiency ?? 1) < 0.72
      ? '（内阁与地方阳奉阴违严重，政令折损）'
      : (state.executionEfficiency ?? 1) >= 0.92
        ? '（政令畅达）'
        : ''

  const grainCanal = Math.round(state.grainCanalHealth ?? 70)
  const canalNote = grainCanal < 45 ? '（危急·粮运受阻）' : grainCanal < 65 ? '（吃紧）' : ''

  const rebelCampaign = state.rebelCampaign
  const rebelRouteSummary = rebelCampaign
    ? `流寇主锋抵${REBEL_NODE_LABELS[rebelCampaign.currentNode]}(攻城进度${Math.round(rebelCampaign.nodeProgress)}%,声势${Math.round(rebelCampaign.momentum)})，已陷城池：${
        rebelCampaign.nodesFallen.length > 0
          ? rebelCampaign.nodesFallen.map((n) => REBEL_NODE_LABELS[n]).join('→')
          : '尚无重镇陷落'
      }`
    : `中原流寇声势${state.rebelStrength}`

  const armyOrder: ArmyId[] = ['guanning', 'qinjun', 'jingying', 'militia']
  const armiesSummary = armyOrder
    .map((id) => {
      const a = state.armies[id]
      if (!a) return ''
      const loc = REGION_LABELS[a.region]
      const debt = a.arrearsMonths ? `欠饷${a.arrearsMonths}月共${arrearsTotal(a)}万两` : '无欠饷'
      if (!a.strength) return `${ARMY_LABELS[id]}[战力0,待整编,停发季饷,不可调防或哗变,${debt}]`
      const position = a.inTransitTo
        ? `${loc}→${REGION_LABELS[a.inTransitTo]}在途(余${a.transitTurnsLeft ?? 1}季,两地均不驻防)`
        : `驻${loc}`
      const supply =
        a.supplyStatus && a.supplyStatus !== 'supplied'
          ? `,${SUPPLY_STATUS_LABELS[a.supplyStatus]}`
          : ''
      return `${ARMY_LABELS[id]}[${position},战力${a.strength},${debt}${supply}${a.mutinyActive ? ',军心未定' : ''}]`
    })
    .filter(Boolean)
    .join('；')

  const reformOrder: ReformId[] = [
    'maritime_trade',
    'commercial_tax',
    'western_firearms',
    'clan_stipend_cut',
    'jingying_overhaul',
  ]
  const reformsSummary = state.reforms
    ? reformOrder
        .map((id) => {
          const r = state.reforms[id]
          if (!r) return ''
          const statusLabel = REFORM_STATUS_LABELS[r.status]
          const resistanceTag = r.resistance >= 65 ? `阻力${r.resistance}!高危` : `阻力${r.resistance}`
          return `${r.shortName || REFORM_LABELS[id]}(${statusLabel},进${r.progress}%,${resistanceTag})`
        })
        .filter(Boolean)
        .join('；')
    : `海贸${state.fiscal.maritimeTradeOpen ? '已开' : '未开'}；商税${state.fiscal.commercialTaxActive ? '已征' : '未征'}；西学火器${state.fiscal.westernFirearmsActive ? '已启' : '未启'}`

  const soil = Math.round(state.rebelSoil ?? 35)
  const rivalLine = state.rivals
    ? `天命敌酋态势：闯营${state.rivals.chuangLeader}(${state.rivals.chuangStatus})｜大西${state.rivals.daxiLeader}(${state.rivals.daxiStatus})｜北疆${state.rivals.qingLeader}(${state.rivals.qingStatus})｜陕豫造反土壤${soil}/100`
    : `陕豫造反土壤${soil}/100`

  return [
    `时局：${formatImperialDate(state.turn)}（第${state.turn}季）`,
    `财政：太仓${Math.round(state.fiscal.taicang)}万两，内帑${Math.round(state.fiscal.neitang)}万两，三饷${state.fiscal.sanxiangLevel}级，贪腐漏银率${Math.round(state.fiscal.corruptionRate * 100)}%，海贸${state.fiscal.maritimeTradeOpen ? '已开' : '未开'}，商税${state.fiscal.commercialTaxActive ? '已征' : '未征'}，裁宗禄${state.fiscal.clanStipendCutActive ? '已成' : '未成'}，整京营${state.fiscal.jingyingOverhaulActive ? '已成' : '未成'}`,
    `全局与朝纲：天下民心${state.peopleMorale}，朝野寒心${state.chillingEffect}，后金压力${state.qingPressure}，流寇声势${state.rebelStrength}，江南漕运命脉${grainCanal}/100${canalNote}，政令通达率${efficiencyPct}%${efficiencyNote}，西学${state.westernTech}，南迁筹备${state.southernPrep}，议和进度${state.peaceProgress}`,
    rivalLine,
    `流寇战线：${rebelRouteSummary}`,
    `五大变法：${reformsSummary}`,
    `兵团驻防：${armiesSummary}`,
    `战区掌控/灾情：辽东(${state.regions.liaodong.control}/${state.regions.liaodong.disaster}) 京畿(${state.regions.jingji.control}/${state.regions.jingji.disaster}) 陕豫中原(${state.regions.central.control}/${state.regions.central.disaster}) 江南(${state.regions.jiangnan.control}/${state.regions.jiangnan.disaster}) 南京留都(${state.regions.nanjing.control}/${state.regions.nanjing.disaster})`,
    `帝王心性：勤政${state.emperor.diligence} 猜忌${state.emperor.suspicion} 刚愎${state.emperor.stubbornness} 威望${state.emperor.prestige} 龙体${state.emperor.health}`,
    `四大派系(势力/满意)：东林(${state.factions.donglin.influence}/${state.factions.donglin.satisfaction}) 厂卫(${state.factions.eunuch.influence}/${state.factions.eunuch.satisfaction}) 勋贵(${state.factions.nobles.influence}/${state.factions.nobles.satisfaction}) 实干(${state.factions.pragmatists.influence}/${state.factions.pragmatists.satisfaction})`,
    `六部重臣：${officesSummary}`,
  ].join('\n')
}

