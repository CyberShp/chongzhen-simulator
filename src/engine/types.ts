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
}

export interface FactionState {
  id: FactionId
  name: string
  shortName: string
  description: string
  influence: number // 0-100
  satisfaction: number // 0-100
}

export interface FiscalState {
  taicang: number // 太仓银（万两）
  neitang: number // 内帑银（万两）
  sanxiangLevel: 0 | 1 | 2 | 3 // 0=停征 1=辽饷 2=辽+剿 3=三饷全征
  maritimeTradeOpen: boolean // 开海征商
  commercialTaxActive: boolean // 江南商税改革
  westernFirearmsActive: boolean // 西洋火器/农政改制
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
  arrearsMonths: number // 欠饷月数（0-18）
  loyalty: number // 0-100
  morale: number // 0-100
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
  | {
      type: 'ALLOCATE_SILVER'
      treasury: 'taicang' | 'neitang'
      direction: 'spend' | 'collect'
      tier: ActionTier
      reason?: string
    }
  | {
      type: 'TRANSFER_NEITANG_TO_TAICANG'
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
      type: 'RELIEF_DISASTER'
      region: RegionId
      tier: ActionTier
    }
  | {
      type: 'FUND_ARMY'
      army: ArmyId
      tier: ActionTier
    }
  | {
      type: 'MILITARY_OPERATION'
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
      ministerId?: string
      office?: OfficeId
      measure: 'praise' | 'reprimand' | 'dismiss' | 'imprison' | 'execute' | 'confiscate'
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
      sign: 1 | -1
      tier: ActionTier
    }
  | {
      type: 'EMPEROR_TRAIT'
      trait: keyof EmperorTraits
      delta: number
    }
  | {
      type: 'SET_FLAG'
      flag: string
      value: boolean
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
  stampText: string // 朱批短词，如「照准」「驳回」「着拿问」
  description: string
  tone: 'rational' | 'harsh' | 'compromise' | 'impulsive' | 'audit_reveal'
  actions: WhitelistedAction[]
  responseText: string
  chronicleText: string
  requiresHighSuspicion?: boolean // 猜忌 >= 62 才显现的冲动朱批
  blockedByHighSuspicion?: boolean // 猜忌 >= 75 时被灰置锁定
  requiresAudited?: boolean // 必须厂卫密查识破真相后才解锁的诛心选项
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

export interface Memorial {
  id: string
  turn: number
  title: string
  senderId: string
  senderName: string
  senderTitle: string
  senderFaction: FactionId
  category: 'historical' | 'fiscal' | 'military' | 'disaster' | 'factional' | 'diplomacy'
  urgency: 'normal' | 'urgent' | 'crisis'
  isHistorical: boolean
  isAiGenerated: boolean
  content: string
  groundTruth: GroundTruthFact
  audited: boolean
  auditReport: string
  choices: MemorialChoice[]
  audienceSeed?: AudienceSeed
  resolved: boolean
  chosenLabel?: string
  customRescript?: string
  resolutionResponse?: string
  resolutionEffects?: string[]
}

export interface ChronicleEntry {
  id: string
  turn: number
  dateLabel: string
  category: 'decree' | 'military' | 'fiscal' | 'personnel' | 'historical' | 'gazette' | 'audience'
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
  templeName: string // 庙号/谥号考评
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
  validity: 'valid' | 'overreach_fiscal' | 'absurd_magic'
}

export interface GameState {
  version: number
  difficulty: Difficulty
  turn: number // 1 = 天启七年秋(1627), 2 = 天启七年冬, 3 = 崇祯元年春(1628)... 67 = 崇祯十七年春(1644), max 80
  maxTurns: number
  year: number
  season: Season
  climateSeverity: number // 1-5 小冰河烈度
  actionPoints: number
  maxActionPoints: number

  fiscal: FiscalState
  emperor: EmperorTraits
  peopleMorale: number // 0-100 天下民心
  chillingEffect: number // 0-100 朝野寒心度（频繁易帅/诛杀累积）
  qingPressure: number // 0-100 后金/大清压力
  rebelStrength: number // 0-100 中原流寇声势
  westernTech: number // 0-100 西学火器与农政进度
  southernPrep: number // 0-100 南迁留都筹备度
  peaceProgress: number // 0-100 秘密议和进度
  secretPeaceActive: boolean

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
  | 'openai'
  | 'openrouter'
  | 'ollama'
  | 'custom'

export interface AIConfig {
  enabled: boolean
  preset: AIProviderPresetId
  baseUrl: string
  apiKey: string
  model: string
  fastModel: string
  useDevProxy: boolean
  sessionOnlyKey: boolean
  layers: {
    rescript: boolean // Layer 1 自由朱批
    audience: boolean // Layer 2 平台召对/御前廷议
    memorials: boolean // Layer 3 动态奏折与春秋笔法
    historian: boolean // Layer 4 每季邸报与终局明史本纪
  }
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
}
