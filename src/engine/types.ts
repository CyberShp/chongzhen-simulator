export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export type Difficulty = 'standard' | 'hell'

export type FactionId = 'donglin' | 'eunuch' | 'nobles' | 'pragmatists'

export type OfficeId =
  | 'grand_secretary'
  | 'revenue'
  | 'war'
  | 'liaodong_commander'
  | 'rebel_commander'
  | 'director_ceremonial'

export type RegionId = 'liaodong' | 'jingji' | 'central' | 'jiangnan' | 'nanjing'

export type ArmyId = 'guanning' | 'qinjun' | 'jingying' | 'militia'

export type ReformId =
  | 'maritime_trade'
  | 'commercial_tax'
  | 'western_firearms'
  | 'clan_stipend_cut'
  | 'jingying_overhaul'

export type RebelNodeId =
  | 'shaanbei'
  | 'shanxi'
  | 'henan'
  | 'luoyang'
  | 'xian'
  | 'beijing_gate'

export type ImperialMandateId =
  | 'canonical_crisis'
  | 'fiscal_reformer'
  | 'western_enlightenment'
  | 'iron_eunuch_purge'
  | 'southern_contingency'

export type ScenarioId = 'tianqi_accession' | 'chongzhen_year9' | 'jiashen_100_days'

export interface ExternalPowersState {
  koreaPidao: number // 0-100 朝鲜与皮岛东江牵制力
  zhengFleet: number // 0-100 东南郑芝龙海师羁縻度
  macauGuns: number // 0-100 澳门葡商红夷火炮合作度
}

export type BattleId =
  | 'ningjin_defense'
  | 'songjin_clash'
  | 'tongguan_ambush'
  | 'luoyang_relief'
  | 'beijing_siege'

export type BattleTactic = 'fortify' | 'encircle' | 'blitz'

export interface BattleOutcome {
  victoryTier: 'decisive_victory' | 'marginal_victory' | 'stalemate' | 'defeat'
  commanderName: string
  tactic: BattleTactic
  eunuchSupervised: boolean
  mingPower: number
  enemyPower: number
  phases: string[]
  summary: string
  effectSummaries: string[]
}

export interface ActiveBattle {
  id: BattleId
  title: string
  subtitle: string
  theater: RegionId
  enemyType: 'qing' | 'rebels'
  enemyName: string
  enemyStrength: number
  briefing: string
  stakes: string
  candidateCommanderIds: string[]
  defaultCommanderId: string | null
  canAssignEunuchSupervisor: boolean
  resolved: boolean
  result?: BattleOutcome
}

export interface BattleReportRecord {
  id: string
  battleId: BattleId
  turn: number
  dateLabel: string
  title: string
  subtitle: string
  theater: RegionId
  enemyType: 'qing' | 'rebels'
  enemyName: string
  outcome: BattleOutcome
}

export type MinisterStatus =
  | 'active'
  | 'idle'
  | 'dismissed'
  | 'imprisoned'
  | 'executed'
  | 'defected'
  | 'dead'

export interface Minister {
  id: string
  name: string
  courtesyName: string
  faction: FactionId
  preferredOffices: OfficeId[]
  office: OfficeId | null
  status: MinisterStatus
  ability: number // 0-100
  integrity: number // 0-100 (廉洁度)
  loyalty: number // 0-100
  personality: string
  agenda: string
  bio: string
  availableFromTurn: number
  // V2.5 Relationship & Codex fields
  rivals?: string[]
  allies?: string[]
  historicalQuote?: string
  sabotageCount?: number
  confiscated?: boolean
}

export interface FactionState {
  id: FactionId
  name: string
  shortName: string
  description: string
  influence: number // 0-100
  satisfaction: number // 0-100
}

export type ReformCrisisMode = 'crackdown' | 'concede' | 'audit_escort'

export interface ReformCrisis {
  title: string
  summary: string
  triggeredTurn: number
}

export interface ReformState {
  id: ReformId
  name: string
  shortName: string
  description: string
  status: 'idle' | 'pushing' | 'stalled' | 'enacted' | 'aborted'
  progress: number // 0-100; 100 = enacted
  resistance: number // 0-100; >65 risks strikes/protests/sabotage
  quartersActive: number
  quarterlyCost: number
  opposingFaction: FactionId
  pendingCrisis?: ReformCrisis | null
}

export interface RebelCampaignState {
  currentNode: RebelNodeId
  nodeProgress: number // 0-100 progress toward capturing/advancing past currentNode
  nodesFallen: RebelNodeId[]
  momentum: number // 0-100
}

export interface MemoryRecord {
  id: string
  turn: number
  dateLabel: string
  kind:
    | 'execution'
    | 'broken_promise'
    | 'scapegoat'
    | 'reform_clash'
    | 'heroic_save'
    | 'custom_rescript'
    | 'secret_peace'
    | 'factional_purge'
  involvedIds: string[] // ministerIds and/or factionIds
  summary: string
  weight: number // 1-10 importance for long-term AI recall
}

export interface FiscalState {
  taicang: number // 太仓银（万两）
  neitang: number // 内帑银（万两）
  sanxiangLevel: 0 | 1 | 2 | 3 // 0=停征 1=辽饷 2=辽+剿 3=三饷全征
  maritimeTradeOpen: boolean // 开海征商（由变法完成或敕令激活）
  commercialTaxActive: boolean // 江南商税改革
  westernFirearmsActive: boolean // 西洋火器/农政改制
  clanStipendCutActive?: boolean // 裁减宗禄改革完成
  jingyingOverhaulActive?: boolean // 整顿京营改革完成
  paperMoneyInflation: number // 0-100 宝钞通胀
  corruptionRate: number // 0.05-0.55 官场贪腐漏银率
  lastQuarterIncome: number
  lastQuarterExpense: number
  lastQuarterLeak: number
}

export interface RegionState {
  id: RegionId
  name: string
  shortName: string
  control: number // 0-100 朝廷掌控度
  disaster: number // 0-100 灾荒瘟疫烈度
  taxBase: number // 秋赋基准（万两）
  rebelPresence: number // 0-100 流寇势头
  qingThreat: number // 0-100 后金/清军威胁
}

export interface ArmyState {
  id: ArmyId
  name: string
  shortName: string
  region: RegionId
  commanderOffice: OfficeId
  strength: number // 0-100 战力整编度
  quarterlyCost: number // 每季基准军饷（万两）
  arrearsMonths: number // 尚未结清的月数
  unpaidWages?: number[] // 各月尚欠万两，由旧到新（旧档仅有月数）
  mutinyActive?: boolean // 粮饷危机解除前，同一批倒戈不重复结算
  loyalty: number // 0-100
  morale: number // 0-100
  // V2.5 Cross-region Redeployment & Supply
  inTransitTo?: RegionId | null
  transitTurnsLeft?: number
  supplyStatus?: 'supplied' | 'strained' | 'cut'
}

export interface EmperorTraits {
  diligence: number // 勤政 0-100
  suspicion: number // 猜忌 0-100
  stubbornness: number // 刚愎 0-100
  prestige: number // 威望 0-100
  health: number // 龙体健康 0-100
}

export type ActionTier = 'tiny' | 'small' | 'medium' | 'large'

export type WhitelistedAction =
  | { type: 'DELIVER_GUANNING_DONATION' } // 私商案专用签，模型无权生成
  | { type: 'SETTLE_STORY_FUNDS'; purpose: 'four_cities' | 'macau_guns' | 'zhou_one' | 'zhou_ten' | 'zhou_raid' | 'kitchen' }
  | {
      type: 'ALLOCATE_SILVER'
      treasury: 'taicang' | 'neitang'
      direction: 'spend' | 'collect'
      tier: ActionTier
      reason?: string
    }
  | {
      type: 'TRANSFER_NEITANG_TO_TAICANG'
      /** Exact whole 万两 from a validated player's order. Absent on tiered AI actions. */
      amount?: number
      tier: ActionTier
    }
  | {
      type: 'ADJUST_SANXIANG'
      delta: -1 | 1
    }
  | {
      type: 'POLICY_TOGGLE'
      policy:
        | 'maritime_trade'
        | 'commercial_tax'
        | 'western_firearms'
        | 'secret_peace'
        | 'southern_prep'
        | 'issue_paper_money'
      value: boolean
    }
  | {
      type: 'ADVANCE_REFORM'
      reform: ReformId
      stance: 'push' | 'compromise' | 'suspend'
      tier: ActionTier
    }
  | {
      type: 'REDEPLOY_ARMY'
      army: ArmyId
      destination: RegionId
    }
  | {
      type: 'RELIEF_DISASTER'
      purpose?: 'quarantine'
      /** Exact whole 万两 from a validated player's order. Absent on tiered AI actions. */
      amount?: number
      region: RegionId
      tier: ActionTier
    }
  | {
      type: 'FUND_ARMY'
      /** Exact whole 万两 from a validated player's order. Absent on tiered AI actions. */
      amount?: number
      army: ArmyId
      tier: ActionTier
    }
  | {
      type: 'MILITARY_OPERATION'
      theater?: 'jingji'
      target: 'qing' | 'rebels'
      stance: 'attack' | 'defend' | 'pacify'
      tier: ActionTier
    }
  | {
      type: 'FACTION_SHIFT'
      faction: FactionId
      stat: 'influence' | 'satisfaction'
      sign: 1 | -1
      tier: ActionTier
    }
  | {
      type: 'DISCIPLINE_MINISTER'
      /** This historical decree earmarks the recorded estate for the public treasury. */
      purpose?: 'zhou_estate'
      ministerId?: string
      office?: OfficeId
      measure: 'praise' | 'reprimand' | 'dismiss' | 'imprison' | 'execute' | 'confiscate' | 'pardon'
    }
  | {
      type: 'APPOINT_MINISTER'
      ministerId: string
      office: OfficeId
    }
  | {
      type: 'LAUNCH_SECRET_AUDIT'
      targetDesc: string
      costNeitang?: boolean
    }
  | {
      type: 'ADJUST_GLOBAL'
      stat:
        | 'peopleMorale'
        | 'chillingEffect'
        | 'qingPressure'
        | 'rebelStrength'
        | 'westernTech'
        | 'southernPrep'
        | 'peaceProgress'
        | 'grainCanalHealth'
      sign: 1 | -1
      tier: ActionTier
    }
  | {
      type: 'EMPEROR_TRAIT'
      trait: keyof EmperorTraits
      delta: number
    }
  | {
      type: 'RECORD_GRUDGE'
      kind: MemoryRecord['kind']
      involvedIds: string[]
      summary: string
      weight?: number
    }
  | {
      type: 'SET_FLAG'
      flag: string
      value: boolean
    }
  | {
      type: 'ADJUST_EXTERNAL_POWER'
      target: keyof ExternalPowersState
      delta: number
    }
  | {
      type: 'ADJUST_ZHANG_THREAT'
      delta: number
    }
  | {
      type: 'RESOLVE_REFORM_CRISIS'
      reform: ReformId
      mode: ReformCrisisMode
    }
  | {
      type: 'FORTIFY_REGION'
      region: RegionId
      tier: ActionTier
    }
  | {
      type: 'DRILL_ARMY'
      army: ArmyId
      tier: ActionTier
    }

export type DistortionType =
  | 'honest'
  | 'underreport_disaster'
  | 'inflate_victory'
  | 'embezzle_request'
  | 'partisan_slander'

export interface GroundTruthFact {
  distortion: DistortionType
  summary: string
  region?: RegionId
  army?: ArmyId
  involvedMinisterId?: string
  severity: ActionTier
  recommendedActionHint: string
  truthBonusActions?: WhitelistedAction[]
}

export interface MemorialChoice {
  id: string
  label: string
  stampText: string
  description: string
  tone: 'rational' | 'harsh' | 'compromise' | 'impulsive' | 'audit_reveal'
  actions: WhitelistedAction[]
  responseText: string
  chronicleText: string
  requiresHighSuspicion?: boolean
  blockedByHighSuspicion?: boolean
  requiresAudited?: boolean
  chainBranch?: string
}

export interface EventChainHistoryStep {
  stage: number
  turn: number
  dateLabel: string
  memorialTitle: string
  playerDecision: string
  outcomeSummary: string
  branchTag: string
}

export interface MemorialEventChain {
  openedTurn?: number
  id: string
  templateId: string
  title: string
  category: Memorial['category']
  currentStage: number
  maxStages: number
  dueTurn: number
  leadMinisterId: string
  antagonistMinisterId?: string
  region?: RegionId
  army?: ArmyId
  reformId?: ReformId
  tension: number // 0-100
  branchTag: string
  nextStagePrompt?: string
  history: EventChainHistoryStep[]
  resolved: boolean
  resolutionOutcome?: string
  lastReview?: string // 退回、留中或另行下旨，未作本回案断
  reviews?: Array<{ stage: number; turn: number; kind: 'return' | 'hold' | 'separate'; note: string }>
  /** Only evidence from this exact hearing can unlock its audit choices. */
  evidence?: { stage: number; branch: string; turn: number; report: string }
  /** Generated cases have no scripted equivalent to reconstruct on resubmission. */
  pendingGenerated?: Pick<Memorial, 'turn' | 'title' | 'content' | 'choices' | 'groundTruth' | 'auditReport'>
  dismissed?: boolean
}

export interface MemorialChainMeta {
  chainId: string
  chainTitle: string
  stage: number
  maxStages: number
  previousSummary?: string
  branchTag?: string
}

export interface AudienceSeed {
  topic: string
  context: string
  participantIds: string[]
  fallbackExchanges: Array<{
    speakerId: string
    speakerName: string
    mood: string
    content: string
  }>
  fallbackDecrees: Array<{
    label: string
    description: string
    actions: WhitelistedAction[]
    outcomeText: string
  }>
}

export interface CounterReport {
  signer: string
  interest: string
  opinion: '存疑' | '采信' | '回避'
  statement: string
}

export interface Memorial {
  counterReports?: CounterReport[]
  id: string
  turn: number
  title: string
  senderId: string
  senderName: string
  senderTitle: string
  senderFaction: FactionId
  category: 'historical' | 'fiscal' | 'military' | 'disaster' | 'factional' | 'diplomacy' | 'reform'
  urgency: 'normal' | 'urgent' | 'crisis'
  isHistorical: boolean
  isAiGenerated: boolean
  content: string
  groundTruth: GroundTruthFact
  audited: boolean
  auditReport: string
  choices: MemorialChoice[]
  /** The petitioner's original request, independent of the cabinet recommendation. */
  requestedChoiceId?: string
  audienceSeed?: AudienceSeed
  chainMeta?: MemorialChainMeta
  resolved: boolean
  chosenLabel?: string
  customRescript?: string
  resolutionResponse?: string
  resolutionEffects?: string[]
}

export type RemonstranceResolutionMode = 'force' | 'cane' | 'revise' | 'audience'

export interface PendingRemonstrance {
  memorialId: string
  memorialTitle: string
  choice: MemorialChoice
  secretaryName: string
  secretarySupportsChoice: boolean
  censorTitle: string
  censorSpeech: string
  donglinInfluence: number
}

export interface ChronicleEntry {
  id: string
  turn: number
  dateLabel: string
  category:
    | 'decree'
    | 'military'
    | 'fiscal'
    | 'personnel'
    | 'historical'
    | 'gazette'
    | 'audience'
    | 'reform'
  text: string
  isCustomRescript?: boolean
}

export interface GazetteItem {
  source: '京师茶坊' | '江南清议' | '九边军谣' | '宫禁密闻'
  text: string
}

export interface QuarterSummary {
  turn: number
  dateLabel: string
  climateLabel: string
  income: number
  expense: number
  shortfall?: number
  repaid?: number
  incidentNet?: number
  leak: number
  events: string[]
  gazette: GazetteItem[]
}

export type EndingId =
  | 'jingshan_tree'
  | 'die_for_country'
  | 'southern_ming'
  | 'chongzhen_revival'
  | 'western_modernization'
  | 'hongwu_reborn'
  | 'hollow_court'
  | 'chanyuan_peace'
  | 'puppet_emperor'
  | 'dongning_sea'

export interface EndingResult {
  id: EndingId
  title: string
  subtitle: string
  templeName: string
  tier: 'tragic' | 'bittersweet' | 'triumph' | 'satire' | 'secret'
  summary: string
  historicalEpitaph: string
  triggeredTurn: number
  dateLabel: string
}

export interface CustomRescriptRecord {
  turn: number
  dateLabel: string
  memorialTitle: string
  rescript: string
  /** Execution receipt, absent in pre-R6 archives. */
  receipt?: string
  validity: 'valid' | 'overreach_fiscal' | 'absurd_magic'
}

export type ChuangRivalStatus = 'active' | 'hiding' | 'resurgent' | 'routed'
export type DaxiRivalStatus = 'active' | 'feigned_truce' | 'mutinied' | 'routed'
export type QingRivalStatus = 'frontal' | 'flanking_mongol' | 'regrouping' | 'succession_crisis'

export interface FatedRivalsState {
  chuangLeader: '高迎祥' | '李自成'
  chuangStatus: ChuangRivalStatus
  chuangDormantTurns: number
  daxiLeader: '张献忠' | '李定国'
  daxiStatus: DaxiRivalStatus
  daxiTruceTurns: number
  qingLeader: '皇太极' | '多尔衮'
  qingStatus: QingRivalStatus
}

export interface TurnSnapshot {
  turn: number
  dateLabel: string
  taicang: number
  peopleMorale: number
  qingPressure: number
  rebelStrength: number
  rebelSoil?: number
  chillingEffect: number
  prestige: number
  grainCanalHealth: number
}

export interface GameState {
  version: number
  difficulty: Difficulty
  mandate: ImperialMandateId
  ironman?: boolean
  turn: number
  maxTurns: number
  year: number
  season: Season
  climateSeverity: number
  actionPoints: number
  maxActionPoints: number

  fiscal: FiscalState
  emperor: EmperorTraits
  peopleMorale: number
  chillingEffect: number
  qingPressure: number
  rebelStrength: number
  rebelSoil?: number // 0-100 陕豫造反土壤（灾荒/三饷/政令不通导致死灰复燃根基）
  rivals?: FatedRivalsState // V5.0 天命枭雄韧性状态机
  westernTech: number
  southernPrep: number
  peaceProgress: number
  secretPeaceActive: boolean

  // V2.5 Deep Systems
  grainCanalHealth: number // 0-100 江南漕运命脉
  executionEfficiency: number // 0.45-1.05 朝堂政令通达率（受阳奉阴违与党争影响）
  reforms: Record<ReformId, ReformState>
  rebelCampaign: RebelCampaignState
  courtMemories: MemoryRecord[]
  commission?: { first: string; second: string; start: number }
  lastCollationTurn?: number
  /** Prevent collecting an audience reward repeatedly by reopening a petition. */
  audienceRewardTurns?: Record<string, number>
  protest?: { ministerId: string; subjectId: string; turn: number }
  triggeredSideMemorialIds: string[]

  // V3.0 Geopolitics, Dual-Rebel, Battles & Scenarios
  scenarioId?: ScenarioId
  zhangXianzhongThreat?: number // 0-100 张献忠湖广四川游击势头
  externalPowers?: ExternalPowersState
  resolvedBattleIds?: BattleId[]
  activeBattle?: ActiveBattle | null

  // V3.2 Event Chains & Saved Battle Reports
  activeEventChains?: MemorialEventChain[]
  completedEventChainIds?: string[]
  battleReports?: BattleReportRecord[]

  // V4.0 Historical Empire Trend Telemetry
  turnHistory?: TurnSnapshot[]

  factions: Record<FactionId, FactionState>
  regions: Record<RegionId, RegionState>
  armies: Record<ArmyId, ArmyState>
  ministers: Record<string, Minister>
  offices: Record<OfficeId, string | null>

  flags: Record<string, boolean>
  triggeredEventIds: string[]

  memorials: Memorial[]
  pregeneratedMemorials: Memorial[]
  chronicle: ChronicleEntry[]
  gazette: GazetteItem[]
  lastQuarterSummary: QuarterSummary | null
  customRescriptHistory: CustomRescriptRecord[]
  executedMinisterNames: string[]
  ending: EndingResult | null
  aiBiography: string | null
}

export interface ExecutionReport {
  state: GameState
  effectSummaries: string[]
  warnings: string[]
}

export type AIProviderPresetId =
  | 'deepseek'
  | 'gemini'
  | 'siliconflow'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'openai'
  | 'openrouter'
  | 'ollama'
  | 'lmstudio'
  | 'custom'

export type AIProxyMode = 'direct' | 'dev_proxy' | 'custom_proxy'

export interface AIProfileSlot {
  id: string
  name: string
  preset: AIProviderPresetId
  baseUrl: string
  apiKey: string
  model: string
  fastModel: string
  proxyMode: AIProxyMode
  customProxyUrl?: string
  compatNoJsonMode?: boolean
}

export interface AISessionTelemetry {
  totalCalls: number
  successCalls: number
  failedCalls: number
  retries: number
  promptTokens: number
  completionTokens: number
  totalLatencyMs: number
  lastLatencyMs: number | null
  lastError: string | null
  lastModelUsed: string | null
}

export interface AIConfig {
  enabled: boolean
  preset: AIProviderPresetId
  baseUrl: string
  apiKey: string
  model: string
  fastModel: string
  useDevProxy: boolean
  proxyMode?: AIProxyMode
  customProxyUrl?: string
  timeoutMs?: number
  maxRetries?: number
  compatNoJsonMode?: boolean
  sessionOnlyKey: boolean
  layers: {
    rescript: boolean
    audience: boolean
    memorials: boolean
    historian: boolean
  }
}

export type InterjectionTone =
  | 'normal'
  | 'slam_table'
  | 'provoke'
  | 'soothe'
  | 'whisper_probe'
  | 'observe'

export interface MinisterDebateStance {
  label: string
  pressure: number // 0-100
  side: 'support' | 'oppose' | 'evade' | 'neutral'
}

export interface AudienceMessage {
  id: string
  role: 'emperor' | 'minister' | 'narrator'
  speakerId?: string
  speakerName: string
  speakerTitle?: string
  faction?: FactionId
  mood?: string
  content: string
  interrupted?: boolean
  tone?: InterjectionTone
  targetMinisterName?: string
  // Applied when spoken, never while a reply is still in the queue.
  stanceAfter?: MinisterDebateStance
  /** Engine-issued reference to the exhibit confronted in this audience. */
  confessionFor?: string
}

export interface ActiveAudience {
  topic: string
  context: string
  sourceMemorialId?: string
  participantIds: string[]
  round: number
  maxRounds: number
  messages: AudienceMessage[]
  fallbackDecrees: AudienceSeed['fallbackDecrees']
  isThinking: boolean
  concluded: boolean
  finalSummary?: string
  // V3.2 Free-Interjection Debate State
  targetMinisterId?: string | null
  courtTension?: number // 0-100
  ministerStances?: Record<string, MinisterDebateStance>
  pendingQueue?: AudienceMessage[]
  interruptedCount?: number
  debateSummaryNote?: string
}

export interface AudienceBreakthroughDecree {
  id: string
  resolvesPetition?: boolean
  ministerId: string
  ministerName: string
  kind: 'confess_seize' | 'forced_donation' | 'yield_reform' | 'sworn_loyalty'
  label: string
  description: string
  actions: WhitelistedAction[]
  outcomeText: string
}

export interface CodexEndingUnlock {
  id: EndingId
  firstDate: string
  bestTurn: number
  count: number
  difficulty: Difficulty
}

export interface MetaCodexState {
  version: number
  totalRuns: number
  bestSurvivalTurn: number
  unlockedEndings: Partial<Record<EndingId, CodexEndingUnlock>>
  encounteredMinisterIds: string[]
  unlockedAchievements: string[]
}
