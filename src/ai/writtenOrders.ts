import type { ActionTier, Memorial, MemorialChoice, WhitelistedAction } from '../engine/types'
import { getMilitaryCosts } from '../engine/actions'
import { affirmativeClauses, auditConflict, conflictingOrders, decreeKey, isAuditOnly, militaryAndRelief, requestsDeferral } from './decreeIntent'

type MoneyAction = Extract<WhitelistedAction, { type: 'TRANSFER_NEITANG_TO_TAICANG' | 'FUND_ARMY' | 'RELIEF_DISASTER' }>
export interface WrittenPlan {
  orders: MoneyAction[]
  ticket?: MemorialChoice
  ticketAt: number
}

const privateFund = /内帑|私银|私房/
const sealed = /封存|封库|封缄|封锁|留存|锁存|保留|勿动|不动|禁动|禁用|严禁|禁止|毋动|不许|不得|暂缓|勿拨|莫动|不准|不可|不拨/
const transfer = /^(?:朕|着|著|命|只|准)*(?:(?:动用|动支|支取|拨出|拨付|调拨|调出|发出|取用|拨|发|从|自|取|用)(?:朕之|朕)?(?:内帑|私银|私房)(?:银)?(?:贴补急需|救急|(?:转入|拨入|拨补|充入|充实|补入|补充|接济|贴补|填补|补助|增补|济|补|充|拨给|入)(?:太仓|国库))?|(?:内帑|私银|私房)(?:转入|补充|贴补|拨入|入|济|补|充)(?:太仓|国库))$/
const units = /([零〇一二两三四五六七八九十百千\d]+)万(?:两银子|两|银)?/g
const digits = '零一二三四五六七八九'

function wholeWan(n: string): number {
  if (/^\d+$/.test(n)) return Number(n)
  n = n.replace(/两/g, '二').replace(/〇/g, '零')
  if (!/^(?:[一二三四五六七八九]千)?(?:零?[一二三四五六七八九]百)?(?:零?[一二三四五六七八九]?十)?(?:零?[一二三四五六七八九])?$/.test(n) ||
      /千[一二三四五六七八九]$|百[一二三四五六七八九]$|千[一二三四五六七八九]十/.test(n)) return NaN
  let sum = 0, value = 0
  for (const c of n) {
    const weight = { 千: 1000, 百: 100, 十: 10 }[c]
    if (weight) { sum += (value || 1) * weight; value = 0 }
    else value = digits.indexOf(c)
  }
  return sum + value
}

function scale(kind: 'fund' | 'relief', amount: number | undefined): ActionTier {
  if (amount === undefined) return 'medium'
  return (['tiny','small','medium','large'] as const).find(t => amount <= getMilitaryCosts(t)[kind]) ?? 'large'
}

const epidemic = /隔离|灭鼠|施药|汤药|治疫|救疫|防疫/
const pay = /军饷|发饷|补饷|拨饷|犒军/
const relief = /赈|放粮|救灾|施粥/
const fixedSum = /[零〇一二两三四五六七八九十百千\d](?:万|两)|半万|万元|万余/
const early = /^(?:朕|请|着|先行|然后|随后|再行|随即|即刻|立即|先|另|再|并)+/

// Reassemble literal quotations first. Punctuation, questions and prohibitions
// inside a signed ticket belong to that ticket, even after a funding order.
function splitOrders(raw: string, m?: Memorial) {
  const parts = raw.split(/[，,。；;！!\n]+|(?=再(?:拨|发|给|用|赈|准|补|救|调))/).filter(Boolean)
  const signatures = m?.choices.flatMap(c => [c.stampText, c.label]).map(decreeKey).filter(Boolean) ?? []
  const clauses: { part: string; quoted: boolean }[] = []
  for (let i = 0; i < parts.length;) {
    let end = i, part = ''
    for (let j = i; signatures.length && j < parts.length; j++) {
      const fragment = parts.slice(i, j + 1).join('，')
      const key = decreeKey(fragment)
      const body = key.replace(/^(?:先行|然后|随后|随即|先|另|再|并)/, '')
      if (!signatures.some(s => s.startsWith(key) || s.startsWith(body))) break
      if (signatures.includes(key) || signatures.includes(body)) {
        end = j + 1
        part = signatures.includes(key) ? key : body
      }
    }
    if (end > i) {
      clauses.push({ part, quoted: true })
      i = end
    } else clauses.push({ part: parts[i++], quoted: false })
  }
  return clauses
}

// This is a closed set of user-written operations. Unrecognised parts must not
// fall through to keyword or generative interpretation after a partial match.
export function writtenPlan(text: string, m?: Memorial,
  resolve?: (part: string) => MemorialChoice | string | undefined): WrittenPlan | string | undefined {
  const raw = text.trim().replace(/[０-９]/g, n => n.normalize('NFKC')).replace(/\n/g, '，').replace(/\s/g, '')
  const pieces = splitOrders(raw, m)
  const unsigned = pieces.filter(x => !x.quoted).map(x => x.part).join('，')
  if (auditConflict(unsigned)) return '密查本折须支内帑 8 万两，不能与封存或调款混办。请另旨，整道旨未发。'
  if (pieces.every(x => !x.quoted) && isAuditOnly(raw)) return
  if (m?.id.startsWith('hist_wei_downfall_') && /毋庸复抄|不再抄家|不必复抄|毋须复抄/.test(raw) && !/处决|正法|处斩/.test(raw)) {
    return '不复抄只涉及财产，未处分人犯。请另明示继续系狱、赦免或依律处决魏忠贤。'
  }
  const plague = m?.id.startsWith('hist_capital_plague_')
  const proposal = privateFund.test(raw) || fixedSum.test(raw) || (plague && epidemic.test(raw)) ||
    (pieces.length > 1 && pieces.some(x => x.quoted || /^(准如所请|准奏|依票拟|如所请|准辞)$/.test(x.part)))
  if (!proposal) return
  if (conflictingOrders(unsigned) || requestsDeferral(unsigned)) return '旨中有疑问、缓办或冲突，请分清要办与暂缓的事项。整道旨未发。'
  const orders: MoneyAction[] = []
  let ticket: MemorialChoice | undefined, ticketAt = -1
  let forbid = false
  const fail = (part: string) => '「' + part + '」未能明确核办，请写清对象和用途，银数按整数万两填写。整道旨未发。'
  for (const { part, quoted } of pieces) {
    const p = quoted ? part : part.replace(early, '').replace(/^只准/, '')
    const choice = resolve?.(p)
    if (typeof choice === 'string') return choice
    if (choice) {
      if (ticket) return '同一折有多项裁决，请只留一种。整道旨未发。'
      ticket = choice
      ticketAt = orders.length
      continue
    }
    if (quoted) return fail(part)
    if (privateFund.test(p) && (sealed.test(p) || !affirmativeClauses(p))) { forbid = true; continue }
    if (!affirmativeClauses(p) || /^(严禁|禁止|封存)/.test(p)) {
      if (/动用|支取|动支|拨付|拨出|封存/.test(p) && privateFund.test(raw)) { forbid = true; continue }
      if (/勿加派|勿扰民|勿苦民|不加派|勿抓人|莫打草惊蛇/.test(p)) continue
      return fail(part)
    }
    if (plague && epidemic.test(p)) {
      const rescue = m?.choices.find(c => c.actions.some(a => a.type === 'RELIEF_DISASTER' && a.region === 'jingji') && !c.requiresAudited)
      if (!rescue || (ticket && ticket !== rescue) || fixedSum.test(p) || privateFund.test(p) ||
          !/^(?:拨银|发银|救我京民|隔离|留养|灭鼠|广施汤药|施药|救治|救民|赈灾|救疫|防疫|治疫|施汤药|救京民|京畿|京师|百姓|与|及|并|广施)+$/.test(p.replace(/、/g, ''))) return fail(part)
      if (!ticket) { ticket = rescue; ticketAt = orders.length }
      continue
    }
    const found = [...p.matchAll(units)]
    const amount = found.length ? wholeWan(found[0][1]) : undefined
    const line = p.replace(units, '')
    if (found.length > 1 || (amount !== undefined && (!Number.isSafeInteger(amount) || amount <= 0)) ||
        /[0-9万两千百半点.余约成钱石亿]/.test(line.replace(/太仓|余党/g, '')) || /[.．]\d|[负-]/.test(raw)) return fail(part)
    const exact = amount === undefined ? {} : { amount }
    if (privateFund.test(line)) {
      if (!transfer.test(line)) return fail(part)
      orders.push({ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium', ...exact })
    } else {
      const dest = militaryAndRelief(line, m?.groundTruth)
      if (!dest || dest.redeploy || (dest.fund && dest.relieve)) return fail(part)
      if (dest.fund && pay.test(line) && /^(?:给|付|拨|发|向|补|用|太仓|银|饷|军|关宁|辽东|宁远|京营|秦军|陕军|三大营|禁军|乡勇|团练|义勇|民壮|军饷|犒军|补饷|将士|铁骑)+$/.test(line)) {
        orders.push({ type: 'FUND_ARMY', army: dest.fund, tier: scale('fund', amount), ...exact })
      } else if (dest.relieve && relief.test(line) && /^(?:拨|发|用|太仓|银|赈|济|放粮|救灾|施粥|京畿|京师|京城|辽东|河南|陕西|中原|陕豫|南京|江南|苏杭|灾民|灾|民)+$/.test(line)) {
        orders.push({ type: 'RELIEF_DISASTER', region: dest.relieve, tier: scale('relief', amount), ...exact })
      } else return fail(part)
    }
  }
  if (forbid && (orders.some(a => a.type === 'TRANSFER_NEITANG_TO_TAICANG') || ticket?.actions.some(a =>
    a.type === 'TRANSFER_NEITANG_TO_TAICANG' || (a.type === 'ALLOCATE_SILVER' && a.treasury === 'neitang')))) {
    return '内帑封存与动用相冲，未拨银。请改拟。'
  }
  if (!orders.length && !ticket) return '未奉明确拨款令，内帑未动，原案留待裁决。'
  if (orders.length > 4) return '一次至多核四笔款，请分旨。'
  return { orders, ticket, ticketAt }
}
