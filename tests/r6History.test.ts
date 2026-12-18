import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildFallbackMingBiography } from '../src/ai/historian'
import { assembleTurnMemorials } from '../src/data/fallbackMemorials'
import { HISTORICAL_EVENTS } from '../src/data/historicalEvents'
import { PALACE_MEMORIALS } from '../src/data/palaceEvents'
import { SIDE_MEMORIALS } from '../src/data/sideMemorials'
import { buildActiveBattle, getEligibleBattleTemplates, resolveDecisiveBattle } from '../src/engine/battles'
import { deskChoices } from '../src/engine/cabinetDraft'
import { formatImperialDate } from '../src/engine/dateUtils'
import { capitalCollapse, evaluateEndings } from '../src/engine/endings'
import { buildChainMemorialOffline, EVENT_CHAIN_TEMPLATES, spawnEventChain } from '../src/engine/eventChains'
import { createInitialGameState } from '../src/engine/initialState'
import { migrateGameState } from '../src/engine/migrate'
import { openQuarterDesk, settlePlayerQuarter } from '../src/engine/quarter'
import { resolvePetition } from '../src/engine/resolvePetition'
import { buildFallbackGazette } from '../src/engine/turnResolver'
import type { GameState, Memorial } from '../src/engine/types'
import { useGameStore } from '../src/store/gameStore'

const get = useGameStore.getState
const original = useGameStore.getInitialState()
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  useGameStore.setState(original, true)
})
const chain = () => get().game.activeEventChains![0]
const petition = () => get().game.memorials.find(m => m.chainMeta)!
const issue = (text: string) => get().submitCustomRescript(petition().id, text)
function enter(game: GameState, template: string) {
  const c = spawnEventChain(game, EVENT_CHAIN_TEMPLATES.find(t => t.templateId === template)!)
  game.activeEventChains = [c]
  game.memorials = [buildChainMemorialOffline(game, c)]
  useGameStore.setState({ game, toasts: [] })
}
function next() {
  const game = settlePlayerQuarter(get().game)
  openQuarterDesk(game)
  useGameStore.setState({ game })
}
function enact(game: GameState, m: Memorial, id: string) {
  game.memorials = [m]
  return resolvePetition(game, m, m.choices.find(c => c.id === id)!).nextState
}

it('王恭厂退回、密查、另调款、读档、复奏仍可凭原证下旨，至次回才另查', async () => {
  const game = createInitialGameState()
  game.turn = 18
  enter(game, 'western_foundry_intrigue')
  await issue('退回复核')
  next()
  expect(petition().content).toContain(formatImperialDate(18))
  expect(petition().content).not.toContain('昨日')
  const old = petition()
  const before = get().game.fiscal.neitang
  get().auditMemorial(old.id)
  expect(get().game.fiscal.neitang).toBe(before - 8)
  await issue('发内帑充太仓')
  expect(chain().currentStage).toBe(1)
  expect(chain().reviews?.map(r => r.kind)).toEqual(['return', 'separate'])
  const saved = migrateGameState(JSON.parse(JSON.stringify(get().game)))
  saved.pregeneratedMemorials = [{ ...old, isAiGenerated: true, auditReport: '过期改稿' }]
  useGameStore.setState({ game: saved })
  next()
  expect(petition().id).not.toBe(old.id)
  expect(petition()).toMatchObject({ audited: true, auditReport: old.auditReport })
  expect(petition().content).toContain('毋须重查')
  const current = get().game
  get().auditMemorial(petition().id)
  expect(get().game).toBe(current)
  expect(await get().prepareCustomRescript(petition().id, '密查')).toBeNull()
  current.fiscal.taicang = 100
  const auditTicket = deskChoices(current, petition()).find(c => c.requiresAudited)!
  await issue(auditTicket.stampText)
  expect(chain()).toMatchObject({ currentStage: 2, branchTag: 'audit_reveal' })
  next()
  expect(petition().audited).toBe(false)
  expect(petition().auditReport).not.toBe(old.auditReport)
})

it('生成来文留中两季保留原报、原签和证物，不重复拼接复核记录', () => {
  const game = createInitialGameState()
  game.turn = 12
  enter(game, 'western_foundry_intrigue')
  const m = petition()
  m.isAiGenerated = true
  m.title = '京中缉得洋炮假契疏'
  m.content = '昨查假契一纸。'
  m.auditReport = '监造簿中夹有朱印。'
  m.choices[2].stampText = '核验朱印！'
  get().auditMemorial(m.id)
  next()
  next()
  expect(petition()).toMatchObject({ title: m.title, audited: true, auditReport: m.auditReport })
  expect(petition().choices[2].stampText).toBe('核验朱印！')
  expect(petition().content.match(/原折照录/g)).toHaveLength(1)
  expect(chain().reviews?.map(r => r.kind)).toEqual(['hold', 'hold'])
  expect(chain().history).toHaveLength(0)
})

it('漕运退回两季，三回实历五季，候裁与案断分开入卷', async () => {
  const game = createInitialGameState()
  game.turn = 6
  game.fiscal.taicang = 999
  enter(game, 'grand_canal_syndicate')
  for (let i = 0; i < 2; i++) {
    await issue('退回复核')
    next()
  }
  expect(chain()).toMatchObject({ currentStage: 1, history: [], resolved: false })
  expect(petition().content).toMatch(/复奏 2 次.*撤案/)
  for (let i = 0; i < 2; i++) {
    await issue(petition().choices[0].stampText)
    next()
  }
  expect(petition().content).toContain('历时 5 季')
  await issue(petition().choices[0].stampText)
  expect(chain().resolved).toBe(true)
  expect(chain().reviews).toHaveLength(2)
  expect(chain().history).toHaveLength(3)
  expect(get().game.courtMemories[0].summary).toContain('共 3 回，历时 5 季')
})

it.each(['post_relief_shaanxi', 'post_audit_reveal', 'post_cut_all'])('旧旨 %s 决定陕晋来文及次回接续', id => {
  const base = createInitialGameState()
  base.turn = 6
  const m = HISTORICAL_EVENTS.find(e => e.id === 'evt_shaanxi_post_station')!.build(base)
  m.audited = true
  const s = enact(base, m, id)
  s.turn = 24
  s.fiscal.taicang = 200
  enter(s, 'shaanxi_mutiny_network')
  if (id === 'post_cut_all') expect(JSON.stringify(petition())).toContain('复设')
  else {
    expect(JSON.stringify(petition())).not.toMatch(/复设|失业驿卒|裁驿后|裁撤陕晋/)
    expect(petition().content).toContain('保全陕驿')
    s.pregeneratedMemorials = [{ ...petition(), isAiGenerated: true, title: '裁驿后陕晋旧卒流离疏' }]
    expect(assembleTurnMemorials(s).memorials[0].title).not.toContain('裁驿后')
  }
  const t = enact(s, petition(), 'ch_post_1_restore')
  const second = buildChainMemorialOffline(t, t.activeEventChains![0])
  expect(second.title).toContain('驿道复安')
  expect(JSON.stringify(second)).not.toMatch(/反间重创|哗变/)
})

const envoy = PALACE_MEMORIALS.find(e => e.id === 'palace_zheng_sea_envoy')!
const offer = SIDE_MEMORIALS.find(e => e.id === 'side_eco_zheng_zhilong_offer')!
it('御笔授郑芝龙总兵后只问履约；旧档凭有案可查的任命恢复官身', async () => {
  const s = createInitialGameState()
  s.turn = 20
  const m = envoy.build(s)
  s.memorials = [m]
  useGameStore.setState({ game: s })
  await get().submitCustomRescript(m.id, m.choices[0].stampText)
  const granted = get().game
  expect(granted.flags.zheng_fleet_commissioned).toBe(true)
  expect(envoy.condition(granted)).toBe(false)
  expect(offer.condition(granted)).toBe(true)
  const follow = offer.build(granted)
  expect(follow.title).toContain('履约')
  expect(follow.senderTitle).toBe('东南海师总兵')
  expect(JSON.stringify(follow)).not.toMatch(/递降表|海防游击/)
  const old = structuredClone(granted)
  old.flags = {}
  old.turn = 25
  old.memorials = [offer.build(old)]
  old.pregeneratedMemorials = [{ ...old.memorials[0], isAiGenerated: true }]
  const restored = migrateGameState(old)
  expect(restored.memorials[0].title).toContain('履约')
  expect(assembleTurnMemorials(restored).memorials.every(p => !p.title.includes('递降表'))).toBe(true)
  expect(old.memorials[0].title).toContain('递降表')
})

it('拒授总兵后降格再请；先授游击可晋总兵，已授总兵不再请授', () => {
  const s = createInitialGameState()
  s.turn = 20
  const declined = enact(s, envoy.build(s), 'zheng_reject_pirate')
  expect(declined.flags.zheng_recruited).toBeFalsy()
  expect(offer.build(declined).title).toMatch(/被驳.*游击/)
  const junior = enact(s, offer.build(s), 'zheng_recruit_harness')
  expect(offer.condition(junior)).toBe(false)
  expect(envoy.build(junior).content).toContain('前蒙圣恩')
  const audited = offer.build(s)
  audited.audited = true
  expect(envoy.condition(enact(s, audited, 'zheng_audit_hostage_deal'))).toBe(false)
})

it.each(['tianqi_accession', 'chongzhen_year9', 'jiashen_100_days'] as const)('家书按 %s 年号落款', scenario => {
  const s = createInitialGameState('standard', 'canonical_crisis', false, scenario)
  if (scenario === 'tianqi_accession') s.turn = 12
  const m = PALACE_MEMORIALS.find(e => e.id === 'palace_empress_zhou_counsel')!.build(s)
  expect(m.content).toContain(formatImperialDate(s.turn).replace(' · ', ''))
  expect(m.content).not.toContain('十七年如履薄冰')
})

it('同为煤山，防线瓦解保留西安战线，京师确已攻陷才写广宁门', () => {
  const s = createInitialGameState()
  s.turn = 30
  s.regions.jingji.control = 29
  s.regions.central.control = 0
  s.rebelStrength = 100
  s.rebelCampaign = { currentNode: 'xian', nodeProgress: 96, nodesFallen: ['shaanbei', 'shanxi', 'henan', 'luoyang'], momentum: 100 }
  s.ending = evaluateEndings(s)
  expect(capitalCollapse(s)?.cause).toBe('central_rebel_collapse')
  expect(s.ending?.summary).toMatch(/西安关中.*中原防线崩溃/)
  expect(buildFallbackMingBiography(s)).not.toMatch(/城破|已陷京师|广宁门/)
  s.ending!.summary = '城破钟鸣，百官无一人赴朝。'
  expect(migrateGameState(s).ending?.summary).toContain('西安关中')
  s.ending = null
  s.rebelCampaign.currentNode = 'beijing_gate'
  s.ending = evaluateEndings(s)
  expect(capitalCollapse(s)?.cause).toBe('rebel_gate_breach')
  expect(buildFallbackMingBiography(s)).toContain('广宁门洞开')
})

it('战报与地图同看主锋，广宁门实战败绩可追溯至京畿失守', () => {
  const s = createInitialGameState('standard', 'canonical_crisis', false, 'jiashen_100_days')
  s.regions.jingji.control = 20
  s.rebelCampaign.currentNode = 'xian'
  const line = getEligibleBattleTemplates(s, 'jingji').find(t => t.id === 'beijing_siege')!
  expect(line.title).toBe('京畿近郊守备战')
  expect(line.briefing).toContain('西安关中')
  expect(buildActiveBattle(s, line.id)?.title).toBe(line.title)
  s.rebelCampaign.currentNode = 'beijing_gate'
  const battle = buildActiveBattle(s, line.id)!
  const { state, outcome } = resolveDecisiveBattle(s, battle, {
    commanderId: battle.defaultCommanderId, tactic: 'encircle', eunuchSupervised: false,
  })
  expect(outcome.victoryTier).toBe('defeat')
  expect(outcome.effectSummaries.join('')).toContain('京畿掌控 20 → 10')
  expect(evaluateEndings(state)?.summary).toMatch(/广宁门一战失利.*京师失守/)
})

it('季报保留长塘报和旧事的完整收尾', () => {
  const s = createInitialGameState()
  const full = '先守九门，待军报传至京师再决定援军去向。'.repeat(3) + '已核钱粮，尚缺三万。'
  s.executionEfficiency = 1
  s.courtMemories = [{ id: 'm', turn: 1, dateLabel: formatImperialDate(1), kind: 'heroic_save', involvedIds: [], summary: full, weight: 9 }]
  const reports = buildFallbackGazette(s, [full])
  expect(reports.find(r => r.source === '九边军谣')?.text).toContain(full)
  expect(reports.find(r => r.source === '宫禁密闻')?.text).toContain(full + '」')
})
