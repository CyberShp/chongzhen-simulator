import type { ActionTier, ArmyId, ReformId, RegionId } from '../engine/types'

// Match the whole instruction. A shared word such as “东厂” is not a decree.
export function decreeKey(text: string): string {
  return text.replace(/[\s，,。.!！；;「」“”]/gu, '')
}

// The offline rules cannot resolve arbitrary Chinese negation. Ignore a
// prohibited clause as a whole rather than firing a keyword inside it.
export function affirmativeClauses(text: string): string {
  return text
    .split(/[，,。；;！!？?\n]|(?:改为|改令|但须|只须|只准|转而)/u)
    .map((part) => part.replace(/\s+/gu, ''))
    .filter((part) => part && !/(?:不(?!惜代价)|勿|毋|莫|别|甭|禁止|严禁|切忌|免于|暂缓处|暂缓斩|暂缓发|暂缓拨|停发|停拨|休要|休想|无须|无需|未准|免予|免死|免斩|缓斩|刀下留人|暂免|且慢|岂能|岂可|何必|留中|再议|再思)/u.test(part))
    .join('，')
}

export function requestsDeferral(text: string): boolean {
  return /留中|容朕再思|暂不裁决|暂不决断|暂缓裁决|改日再议|此事再议/.test(text)
}

export function requestsAudit(text: string): boolean {
  return /先查|查清|查验|调查|密查|暗查|暗访|查实|查明|彻查|核查|查办|密访/.test(text)
}

export function wantsApproval(text: string): boolean {
  return /^(?:准|准奏|恩准|照办|准如所请|依议|可行|照准|照议施行)$/.test(decreeKey(text))
}

const penalties = [
  ['execute', /凌迟|处决|处死|正法|赐死|斩|杀/],
  ['confiscate', /抄家|籍没|抄没/],
  ['imprison', /拿问|下狱|押入诏狱/],
  ['dismiss', /罢免|罢官|革职|免职|滚回家/],
] as const

// Apply the same interpretation to both the desk and the live audience.
export function disciplinaryMeasure(text: string) {
  return penalties.find(([, re]) => re.test(text))?.[0] ?? null
}

export function ambiguousDiscipline(text: string, targets: number) {
  return targets !== 1 || /若|倘|一旦|如有|查实后|再议|是否|暂缓|缓刑|斩获|斩敌|杀敌|滥杀|杀良|[？?]/.test(text)
}

// A paid investigation cannot be hidden in an order sealing the privy purse.
// Split it from any instruction to spend or move the money.
export function auditConflict(text: string): boolean {
  return requestsAudit(text) && (
    (/内帑|私银|私房/.test(text) && /封存|封库|封缄|勿动|不动|严禁|禁止|勿|毋|不得|禁动|不许|莫动|不准|不可|不拨|停拨|暂缓/.test(text)) ||
    /(?:再|另|并|随后|然后|后)(?:动用|拨|发|给|补|调|取|支|赈)|(?:拨|发|调|动用)(?:朕之?)?(?:内帑|私银|私房)(?!去向)/.test(text)
  )
}

export function isAuditOnly(text: string): boolean {
  if (auditConflict(text)) return false
  if (requestsDeferral(text) || conflictingOrders(text) || /若|倘/.test(text)) return false
  const clauses = affirmativeClauses(text).split('，')
  return clauses.some(requestsAudit) && clauses.every((clause) =>
    requestsAudit(clause) || /^(?:再|后|然后|待查明后)(?:判|裁决|定夺|议处|处置)$/.test(clause))
}

const armies: Array<[ArmyId, RegExp]> = [
  ['guanning', /关宁|辽东军|宁远军|吴三桂|山海兵/],
  ['qinjun', /秦军|陕军|潼关|孙传庭|剿匪军/],
  ['jingying', /京营|三大营|禁军|御林/],
  ['militia', /乡勇|团练|义勇|民壮/],
]
const regions: Array<[RegionId, RegExp]> = [
  ['liaodong', /辽东|山海关|宁远|关外|锦州/],
  ['jingji', /京畿|京师|北京|勤王|入卫|京城/],
  ['central', /中原|河南|陕西|洛阳|西安|陕豫|剿贼|剿寇|赈陕/],
  ['nanjing', /南京|金陵|留都|南直隶/],
  ['jiangnan', /江南|苏杭|苏州|松江|东南/],
]

const payPattern = /发饷|补饷|拨饷|犒军|(?:补发|拨付|发放|支付|拨给|发|拨).{0,8}军饷/
const reliefPattern = /赈|放粮|救灾|施粥/
const enforceBan = /(?:严申|申严|重申|维持|厉行|恢复|加强|实行|继续|严守)海禁|禁海|封港/
const liftBan = /(?:弛|解除|废止|取消|停止|废除|放宽|开放)海禁/

export function conflictingOrders(original: string): boolean {
  const yes = affirmativeClauses(original)
  if (/[？?]|是否|倘若|若是|一旦|若有|若无|如有/.test(original)) return true
  if (/暂停|停止|暂缓|停办|作罢|撤回|叫停/.test(yes) && /强推|推行|推进|试行|恢复/.test(yes)) return true
  if (/停止|暂缓|取消|暂停|叫停|废漕|断漕|停运/.test(yes) && /议和|和谈|南迁|漕运|护漕|疏浚|运河|粮船/.test(yes)) return true
  if (enforceBan.test(yes) && (liftBan.test(yes) || /(?:强推|恢复|大|即刻)开海/.test(yes))) return true
  const punishments = penalties.filter(([, re]) => re.test(yes))
  if (punishments.length > 1 || (punishments.length && /嘉奖|重用|升赏|慰勉/.test(yes))) return true
  return original.split(/[，,。；;！!\n]/).some(part => {
    if (affirmativeClauses(part)) return false
    for (const [action, targets] of [[payPattern, armies], [reliefPattern, regions]] as const) {
      if (!action.test(part) || !action.test(yes)) continue
      const explicit = targets.filter(([, re]) => re.test(part))
      if (!explicit.length || explicit.some(([, re]) => re.test(yes)) || !targets.some(([, re]) => re.test(yes))) return true
    }
    return !!disciplinaryMeasure(yes) && disciplinaryMeasure(yes) === disciplinaryMeasure(part)
  })
}

// A single offline order must have one unambiguous target. Never borrow
// the army of a different operation or guess a destination from list order.
export function militaryAndRelief(txt: string, context?: { army?: ArmyId; region?: RegionId }) {
  const pay = payPattern.test(txt)
  const relief = reliefPattern.test(txt)
  const move = /调(?!查|拨银|拨军饷|整)|回援|驰援|进驻|移防|南下|北上|入卫|赴援|增援|开拔|移师|勤王|西进|东援/.test(txt)
  const units = armies.filter(([, pattern]) => pattern.test(txt))
  const locationText = txt.replace(/辽东军|宁远军|京师三大营/g, '')
  const places = regions.filter(([, pattern]) => pattern.test(locationText))
  // Preserve the legacy 补饷 shorthand only when a memorial is open.
  const army = units[0]?.[0] ?? context?.army ?? (context && /^(?:先拨内帑，)?再?补饷$/.test(txt) ? 'guanning' : undefined)
  const region = places[0]?.[0] ?? context?.region
  if ((pay || move) && (!army || units.length > 1)) return null
  if (relief && (!region || places.length > 1)) return null
  if (move && (places.length !== 1 || (!units.length && !/大军|兵马|边军|官军|精锐|部众/.test(txt)))) return null
  if ((pay || move || relief) && /暂缓|暂停|停止|缓发|取消|减半|核减|少拨|[若倘]|是否/.test(txt)) return null
  return {
    redeploy: move && army && region ? { army, destination: region } : null,
    fund: pay ? army : undefined,
    relieve: relief ? region : undefined,
  }
}

export function detectReformCommands(
  txt: string,
  armyOrder: boolean,
): Array<{ reform: ReformId; stance: 'push' | 'compromise' | 'suspend'; tier: ActionTier }> {
  const matched: ReformId[] = []
  if (/(开海|海贸|番银|市舶)/.test(txt) || enforceBan.test(txt) || liftBan.test(txt)) matched.push('maritime_trade')
  if (/(商税|清丈|田赋清丈|工商税|江南税)/.test(txt)) matched.push('commercial_tax')
  if (/(火器|西学|红夷|大炮|农政|天工|洋炮|佛郎机)/.test(txt)) matched.push('western_firearms')
  if (/(宗禄|宗室|亲王禄|藩王|裁禄|减禄)/.test(txt)) matched.push('clan_stipend_cut')
  if (
    /(京营|三大营|空饷)/.test(txt) &&
    (!armyOrder || /(整顿|清查|空饷|裁汰|改制|核查|变法|革新|裁撤)/.test(txt))
  ) {
    matched.push('jingying_overhaul')
  }

  if (matched.length === 0) return []

  let stance: 'push' | 'compromise' | 'suspend' = 'push'
  if (/(停办|暂缓|停止|作罢|撤回|缓行|暂停|叫停|废止|罢停)/.test(txt)) {
    stance = 'suspend'
  } else if (/(妥协|安抚|折中|循序|体恤|让步|减阻|缓推|宽限|柔和)/.test(txt)) {
    stance = 'compromise'
  }

  let tier: ActionTier = 'medium'
  if (/(强推|严办|彻底|大举|全力|雷霆|死令|严令|不惜代价|铁腕)/.test(txt)) {
    tier = 'large'
  } else if (/(小试|试行|微调|略行|先试)/.test(txt)) {
    tier = 'small'
  }

  return matched.slice(0, 2).map((reform) => {
    if (reform === 'maritime_trade') {
      if (enforceBan.test(txt)) return { reform, stance: 'suspend', tier }
      if (liftBan.test(txt)) return { reform, stance: 'push', tier }
    }
    return { reform, stance, tier }
  })
}
