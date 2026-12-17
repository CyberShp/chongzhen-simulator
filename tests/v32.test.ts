import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AI_PROVIDER_PRESETS,
  buildModelsRequestInit,
  buildRequestInit,
  callChatCompletion,
  CLOUDFLARE_WORKER_PROXY_TEMPLATE,
  DEFAULT_AI_CONFIG,
  fetchAvailableModels,
  getAITelemetry,
  resetAITelemetry,
  resolveEffectiveProxyMode,
} from '../src/ai/client'
import {
  buildInitialMinisterStances,
  INTERJECTION_TONE_META,
  runAudienceRound,
} from '../src/ai/courtOrchestrator'
import {
  AudienceRoundSchema,
  DynamicMemorialSchema,
  WhitelistedActionSchema,
} from '../src/ai/schemas'
import { assembleTurnMemorials } from '../src/data/fallbackMemorials'
import { executeActions } from '../src/engine/actions'
import { buildActiveBattle, resolveDecisiveBattle } from '../src/engine/battles'
import {
  advanceEventChainAfterResolution,
  buildChainMemorialOffline,
  createAIEmergentChain,
  EVENT_CHAIN_TEMPLATES,
  spawnEventChain,
} from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import type { ActiveAudience, AIConfig, GameState } from '../src/engine/types'
import {
  buildExportMarkdown,
  buildShareSummaryText,
  estimateScrollMetrics,
  resolveBattleReportForExport,
  wrapCjkText,
} from '../src/utils/exportRenderer'

afterEach(() => {
  vi.restoreAllMocks()
  resetAITelemetry()
})

describe('V3.2 Systems — 1. Free-Interjection Court Debate (御前廷议自由插话辩论)', () => {
  it('initializes stances & supports targeted interrogation, mid-debate interruption, and autonomous clash offline', async () => {
    const state = createInitialGameState('standard')
    const participants = ['yuan_chonghuan', 'bi_ziyan', 'wei_zhongxian']
    const stances = buildInitialMinisterStances(state, participants)

    expect(Object.keys(stances)).toEqual(participants)
    for (const id of participants) {
      expect(stances[id].pressure).toBeGreaterThanOrEqual(10)
      expect(stances[id].pressure).toBeLessThanOrEqual(80)
    }

    const baseAudience: ActiveAudience = {
      topic: '辽东欠饷与厂卫监军之争',
      context: '关宁欠饷数月，魏忠贤欲派内臣监军。',
      participantIds: participants,
      round: 1,
      maxRounds: 8,
      messages: [],
      fallbackDecrees: [],
      isThinking: false,
      concluded: false,
      courtTension: 40,
      ministerStances: stances,
    }

    // 1. Targeted slam_table interrogation directly pressures Wei Zhongxian
    const targeted = await runAudienceRound(
      DEFAULT_AI_CONFIG,
      state,
      baseAudience,
      '魏忠贤！厂卫克扣边饷，你可知罪？',
      { tone: 'slam_table', targetMinisterId: 'wei_zhongxian' },
    )
    expect(targeted.usedAI).toBe(false)
    expect(targeted.newMessages[0]?.speakerId).toBe('wei_zhongxian')
    expect(targeted.stanceUpdates.wei_zhongxian.pressure).toBeGreaterThan(
      stances.wei_zhongxian.pressure,
    )
    expect(targeted.tensionDelta).toBe(INTERJECTION_TONE_META.slam_table.tensionDelta)

    // 2. Mid-debate interruption produces shocked reaction & higher tension
    const interrupted = await runAudienceRound(
      DEFAULT_AI_CONFIG,
      state,
      baseAudience,
      '住口！休要巧言令色！',
      { tone: 'slam_table', interruptedMinisterName: '魏忠贤' },
    )
    expect(interrupted.newMessages.some((m) => m.content.includes('住口') || m.content.includes('失言'))).toBe(true)
    expect(interrupted.tensionDelta).toBeGreaterThan(INTERJECTION_TONE_META.slam_table.tensionDelta)
    expect(interrupted.debateNote).toContain('魏忠贤')

    // 3. Autonomous minister clash (纵臣互辩) pits ministers directly against each other
    const clash = await runAudienceRound(
      DEFAULT_AI_CONFIG,
      state,
      baseAudience,
      '（旁听）',
      { autonomousClash: true, tone: 'observe' },
    )
    const ministerMsgs = clash.newMessages.filter((m) => m.role === 'minister')
    expect(ministerMsgs.length).toBeGreaterThanOrEqual(2)
    expect(clash.debateNote).toContain('激辩')

    // 4. Schema validates V3.2 enriched AI debate round payload
    const validAiRound = AudienceRoundSchema.parse({
      speeches: [
        {
          speakerId: 'wei_zhongxian',
          mood: '冷汗直冒，伏地叩首',
          content: '陛下息怒！老奴万死不敢克扣辽饷，实系户部核拨迟缓！',
          stanceLabel: '额汗松口',
          stanceSide: 'evade',
          pressureDelta: 20,
        },
      ],
      narratorHint: '魏忠贤气势已挫，趁势追问可逼其吐出内帑实情。',
      tensionDelta: 15,
      debateNote: '魏忠贤被喝断后急忙向户部甩锅。',
    })
    expect(validAiRound.speeches[0].stanceLabel).toBe('额汗松口')
  })
})

describe('V3.2 Systems — 2. Dynamic Memorial Event Chains (AI 动态奏折事件链)', () => {
  it('validates all 6 event chain templates across stages 1-3 and branches with schema-legal actions', () => {
    expect(EVENT_CHAIN_TEMPLATES).toHaveLength(6)
    const base = createInitialGameState('standard')
    base.turn = 10

    for (const tpl of EVENT_CHAIN_TEMPLATES) {
      const state = structuredClone(base)
      const chain = spawnEventChain(state, tpl)
      state.activeEventChains = [chain]

      for (const stage of [1, 2, 3]) {
        const curChain = state.activeEventChains[0]
        expect(curChain.currentStage).toBe(stage)
        const mem = buildChainMemorialOffline(state, curChain)
        expect(mem.chainMeta?.chainId).toBe(chain.id)
        expect(mem.chainMeta?.stage).toBe(stage)
        expect(mem.choices.length).toBeGreaterThanOrEqual(2)

        for (const ch of mem.choices) {
          for (const act of ch.actions) {
            expect(
              WhitelistedActionSchema.safeParse(act).success,
              `Illegal action in chain ${tpl.templateId} stage ${stage}: ${JSON.stringify(act)}`,
            ).toBe(true)
          }
          const execRes = executeActions(state, ch.actions)
          expect(Number.isFinite(execRes.state.fiscal.taicang)).toBe(true)
        }

        const picked = mem.choices[0]
        const progress = advanceEventChainAfterResolution(state, mem, {
          decisionLabel: stage === 1 ? '御笔亲批：着连夜封查并追缴私银！' : picked.label,
          outcomeSummary: picked.responseText,
          branchTag: picked.chainBranch,
          isCustomRescript: stage === 1,
        })
        expect(progress).not.toBeNull()
        if (stage < 3) {
          expect(progress?.completedNow).toBe(false)
          expect(state.activeEventChains[0].currentStage).toBe(stage + 1)
          expect(state.activeEventChains[0].dueTurn).toBe(state.turn + 1)
          state.turn += 1
        } else {
          expect(progress?.completedNow).toBe(true)
          expect(state.activeEventChains[0].resolved).toBe(true)
          expect(state.completedEventChainIds).toContain(tpl.templateId)
        }
      }
    }
  })

  it('embeds due event chains into assembleTurnMemorials and parses AI chainHook schemas', () => {
    const state = createInitialGameState('standard')
    state.turn = 6
    const chain = spawnEventChain(state, EVENT_CHAIN_TEMPLATES[0])
    chain.dueTurn = 6
    state.activeEventChains = [chain]

    const assembled = assembleTurnMemorials(state)
    expect(assembled.memorials.some((m) => m.chainMeta?.chainId === chain.id)).toBe(true)

    // Test AI emergent chain schema & creator
    const parsedAi = DynamicMemorialSchema.parse({
      title: '松江织造局匠户罢织风潮疏',
      content: '臣谨奏：松江府连月丝价暴涨，织造太监又勒索常例，数千机户罢工聚众，请陛下速裁。',
      auditReport: '东厂暗查：织造内监确有暗中倒卖官丝牟利，激起民变。',
      chainHook: {
        title: '江南织造暗账风波',
        nextStagePrompt: '若严查内监则引发司礼监反扑，若姑息则松江机户再掀大乱。',
      },
      choices: [
        {
          id: 'c1',
          label: '暂缓追查、令地方抚慰机户',
          stampText: '先安抚机户勿致生变',
          description: '稳住江南秩序但纵容积弊。',
          tone: 'compromise',
          chainBranch: 'compromise',
          actions: [{ type: 'ADJUST_GLOBAL', stat: 'peopleMorale', sign: 1, tier: 'tiny' }],
          responseText: '机户暂散，织造内监暗自窃喜。',
          chronicleText: '松江机户罢织，帝命有司抚谕之。',
        },
        {
          id: 'c2',
          label: '遣钦差严核织造账册！',
          stampText: '着严核织造私账！',
          description: '直击贪腐，但司礼监心生怨望。',
          tone: 'harsh',
          chainBranch: 'iron_fist',
          actions: [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 4 }],
          responseText: '钦差星夜南下，司礼监上下紧张万分。',
          chronicleText: '帝遣官核查松江织造贪墨。',
        },
      ],
    })
    expect(parsedAi.chainHook?.title).toBe('江南织造暗账风波')
    const emergent = createAIEmergentChain(state, assembled.memorials[0], parsedAi.chainHook!)
    expect(emergent.maxStages).toBe(3)
    expect(emergent.title).toBe('江南织造暗账风波')
  })
})

describe('V3.2 Systems — 3. Chronicle Scroll & Battle Report Exporter (起居注长图与战报导出)', () => {
  it('wraps CJK text cleanly without orphan punctuation and computes 2x Retina scroll metrics', () => {
    const sample =
      '天启七年秋八月，熹宗崩，信王朱由检入继大统，改明年为崇祯元年。此时内有逆珰专权，外有建奴窥边！'
    const lines = wrapCjkText(sample, 16)
    expect(lines.length).toBeGreaterThanOrEqual(3)
    for (const ln of lines) {
      expect(/^[，。、；：！？]/.test(ln)).toBe(false)
    }

    const base = createInitialGameState('standard')
    const battle = buildActiveBattle(base, 'ningjin_defense')!
    const { state: afterBattle } = resolveDecisiveBattle(base, battle, {
      commanderId: 'yuan_chonghuan',
      tactic: 'fortify',
      eunuchSupervised: false,
    })

    expect(afterBattle.battleReports?.length).toBe(1)
    const resolvedRep = resolveBattleReportForExport(afterBattle)
    expect(resolvedRep?.battleId).toBe('ningjin_defense')

    const mChron = estimateScrollMetrics(afterBattle, { kind: 'chronicle', maxChronicleEntries: 18 })
    const mReign = estimateScrollMetrics(afterBattle, { kind: 'reign_report' })
    const mBattle = estimateScrollMetrics(afterBattle, { kind: 'battle', battleReportId: resolvedRep?.id })

    expect(mChron.pixelWidth).toBe(mChron.logicalWidth * 2)
    expect(mChron.pixelHeight).toBe(mChron.logicalHeight * 2)
    expect(mReign.logicalHeight).toBeGreaterThanOrEqual(960)
    expect(mBattle.logicalHeight).toBeGreaterThanOrEqual(820)

    const mdChron = buildExportMarkdown(afterBattle, { kind: 'chronicle', maxChronicleEntries: 10 })
    const mdBattle = buildExportMarkdown(afterBattle, { kind: 'battle' })
    const shareBattle = buildShareSummaryText(afterBattle, { kind: 'battle' })
    const shareChron = buildShareSummaryText(afterBattle, { kind: 'chronicle' })

    expect(mdChron).toContain('《大明崇祯朝起居注》')
    expect(mdChron).toContain('宁锦防线大保卫战')
    expect(mdBattle).toContain('《大明兵部八百里急递战报》')
    expect(mdBattle).toContain('袁崇焕')
    expect(shareBattle).toContain('宁锦防线大保卫战')
    expect(shareChron).toContain('崇祯模拟器')
  })

  it('migrates legacy saves cleanly to backfill V3.2 event chains and battle reports without mutating input', () => {
    const fresh = createInitialGameState('standard')
    const legacy = structuredClone(fresh) as unknown as Record<string, unknown>
    delete legacy.activeEventChains
    delete legacy.completedEventChainIds
    delete legacy.battleReports

    const migrated = migrateGameState(legacy as unknown as GameState)
    expect(legacy.activeEventChains).toBeUndefined()
    expect(migrated.activeEventChains).toEqual([])
    expect(migrated.completedEventChainIds).toEqual([])
    expect(migrated.battleReports).toEqual([])
  })
})

describe('V3.2 Systems — 4. AI Proxy, Multi-Provider Presets, Retry Fallback & Telemetry', () => {
  it('ships 11 provider presets, Cloudflare Worker script, and resolves all 3 proxy modes accurately', () => {
    const presetIds = Object.keys(AI_PROVIDER_PRESETS)
    expect(presetIds.length).toBe(11)
    expect(presetIds).toEqual(
      expect.arrayContaining([
        'deepseek',
        'siliconflow',
        'qwen',
        'zhipu',
        'moonshot',
        'gemini',
        'openai',
        'openrouter',
        'ollama',
        'lmstudio',
        'custom',
      ]),
    )
    expect(CLOUDFLARE_WORKER_PROXY_TEMPLATE).toContain('x-target-url')

    const directCfg: AIConfig = {
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: 'sk-test',
      proxyMode: 'direct',
      useDevProxy: false,
    }
    expect(resolveEffectiveProxyMode(directCfg)).toBe('direct')
    expect(buildRequestInit(directCfg, { model: 'deepseek-chat' }).url).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    )
    expect(buildModelsRequestInit(directCfg).url).toBe('https://api.deepseek.com/v1/models')

    const devProxyCfg: AIConfig = {
      ...directCfg,
      proxyMode: 'dev_proxy',
      useDevProxy: true,
    }
    expect(resolveEffectiveProxyMode(devProxyCfg)).toBe('dev_proxy')
    const devReq = buildRequestInit(devProxyCfg, { model: 'deepseek-chat' })
    expect(devReq.url).toBe('/api/llm-proxy')
    expect((devReq.init.headers as Record<string, string>)['x-target-url']).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    )
    expect(buildModelsRequestInit(devProxyCfg).url).toBe('/api/llm-models')

    const customProxyCfg: AIConfig = {
      ...directCfg,
      proxyMode: 'custom_proxy',
      customProxyUrl: 'https://my-proxy.example.workers.dev',
    }
    expect(resolveEffectiveProxyMode(customProxyCfg)).toBe('custom_proxy')
    const customReq = buildRequestInit(customProxyCfg, { model: 'deepseek-chat' })
    expect(customReq.url).toBe('https://my-proxy.example.workers.dev')
    expect((customReq.init.headers as Record<string, string>)['x-target-url']).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    )
  })

  it('auto-falls back when response_format is rejected, retries 503, records telemetry, and discovers models', async () => {
    const cfg: AIConfig = {
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: 'sk-test-key',
      maxRetries: 1,
      timeoutMs: 10000,
    }

    // 1. Mock fetch: 1st call rejects response_format (400), 2nd call succeeds with usage metrics!
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'unsupported parameter: response_format json_object' }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"ok":true}' } }],
            usage: { prompt_tokens: 120, completion_tokens: 45 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )

    const out = await callChatCompletion(
      cfg,
      [{ role: 'user', content: '测试 JSON 回退' }],
      { jsonMode: true },
    )
    expect(out).toBe('{"ok":true}')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    // Verify 2nd call stripped response_format
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as Record<string, unknown>
    expect(secondBody.response_format).toBeUndefined()

    const tel = getAITelemetry()
    expect(tel.totalCalls).toBe(1)
    expect(tel.successCalls).toBe(1)
    expect(tel.retries).toBe(1)
    expect(tel.promptTokens).toBe(120)
    expect(tel.completionTokens).toBe(45)

    // 2. Test fetchAvailableModels
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }, { id: 'deepseek-chat' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    const discovered = await fetchAvailableModels(cfg)
    expect(discovered.ok).toBe(true)
    expect(discovered.models).toEqual(['deepseek-chat', 'deepseek-reasoner'])
  })
})
