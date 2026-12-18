import { fundingPreview } from '../engine/fundingPreview'
import type { GameState, Memorial } from '../engine/types'

const accounts = [
  {
    id: /^(?:palace_zhou_kui|hist_zhou_kui)_/, name: '周府助饷',
    subject: /周奎|周府|国丈|嘉定伯|跟捐/, local: /勋贵|捐饷|助饷|捐输|认捐|十日|抄没/,
    receipt: /^(?:周奎认捐|周奎限十日应缴|周府按账抄没|周府原账)/,
  },
  {
    id: /^hist_sun_four_cities_/, name: '四城行粮火药',
    subject: /四城|行粮|火药/, local: /反攻|进兵|攻城|兵力/,
    receipt: /^四城行粮火药实拨/,
  },
  {
    id: /^palace_frugality_/, name: '减膳赈粥',
    subject: /减膳|粥棚|光禄寺/, local: /赈粥|省银|施粥|节用/,
    receipt: /^减膳省银/,
  },
  {
    id: /^palace_macau_guns_/, name: '澳门购炮',
    subject: /购炮|买炮|炮款|澳门|红夷炮/, local: /变法|火器|大炮/,
    receipt: /^(?:澳门购炮实拨|强力推进「西学火器)/,
  },
]

// Financial questions about a named case take priority over general questions
// about the treasury or Guanning's unrelated direct donation.
export function storyFundingAnswer(state: GameState, current: Memorial | undefined, topic: string) {
  if (!/银|万两|款|捐|领|拨|入库|收讫|收到|到账|到帐|实收|缺|差|多少|几何|几万|够不够/.test(topic)) return
  const account = accounts.find(a => a.subject.test(topic)) ??
    accounts.find(a => current && a.id.test(current.id) &&
      (a.local.test(topic) || /^(?:还|尚|共)?(?:缺|差|需|要|实收|实缴|实领)/.test(topic)))
  if (!account) return
  const m = current && account.id.test(current.id) ? current : state.memorials.find(p => account.id.test(p.id))
  if (!m || m.resolved) {
    const receipts = m?.resolutionEffects?.filter(line => account.receipt.test(line))
    return receipts?.length ? '本季' + account.name + '回执如下。' + receipts.join('。')
      : '本季未见' + account.name + '的收讫凭据，不能按拟议数报作实收。'
  }
  const estimates = m.choices.filter(c => !c.requiresAudited || m.audited)
    .flatMap(c => fundingPreview(state, c.actions))
  if (estimates.length) return account.name + '尚未落印，以下是原签拟办数。' + [...new Set(estimates)].join('')
}
