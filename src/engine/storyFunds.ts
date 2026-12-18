import { effectiveArrears } from './payroll'
import { previewReformFunding } from './reforms'
import type { GameState, WhitelistedAction } from './types'
import { computeRegionGarrisonPower, getStationedArmies } from './warfare'

type Purpose = Extract<WhitelistedAction, { type: 'SETTLE_STORY_FUNDS' }>['purpose'] | 'zhou_estate'

export function isZhouEstate(a: WhitelistedAction) {
  return a.type === 'DISCIPLINE_MINISTER' && a.ministerId === 'zhou_kui' &&
    a.measure === 'confiscate' && a.purpose === 'zhou_estate'
}

export function zhouEstateBalance(state: GameState) {
  return state.flags.zhou_kui_raid ? 52 - 30 : 52
}

export function fundingPosition(opening: GameState, live: GameState, treasury: 'neitang' | 'taicang') {
  const label = treasury === 'taicang' ? '太仓' : '内帑'
  const cash = live.fiscal[treasury]
  const occupied = opening.fiscal[treasury] - cash
  const current = `${label}现有 ${opening.fiscal[treasury]} 万两`
  if (!occupied) return current
  return current + (occupied > 0 ? `，前项拟占用 ${occupied} 万两` : `，前项拟净入 ${-occupied} 万两`) +
    `，此项可用 ${cash} 万两`
}

// The historical victory ticket must meet exactly the same test as an ordinary sortie.
export function liaodongAttack(state: GameState) {
  const garrison = computeRegionGarrisonPower(state, 'liaodong')
  const armies = getStationedArmies(state, 'liaodong').filter(a => a.strength > 0)
  const commander = state.offices.liaodong_commander
  const ability = commander ? state.ministers[commander]?.ability ?? 45 : 45
  const score = Math.round((garrison * 0.55 + ability * 0.45 + Math.round(state.westernTech * 0.12)) / 10)
  const reason = garrison === 0 ? '辽东无可用驻军' : garrison < 25 ? '辽东兵力不足'
    : effectiveArrears(armies) > 4 ? '辽东驻军平均欠饷逾四个月'
    : score < 7 ? '辽东军力与统帅调度不足' : ''
  return { garrison, reason }
}

// These are fixed, named remittances with signed receipts. They neither use the
// generic levy tiers nor create a second deposit in a later quarter.
export function storyFunds(state: GameState, purpose: Purpose, opening = state) {
  const cash = state.fiscal.taicang
  const balance = fundingPosition(opening, state, 'taicang')
  const plan = { taicangDelta: 0, relief: 0, preview: '', receipt: '', blocked: '' }
  if (purpose === 'four_cities') {
    const cost = 30
    const figures = `${balance}，四城行粮火药需 ${cost} 万两`
    const { reason } = liaodongAttack(state)
    if (cash < cost) plan.blocked = `${figures}，尚缺 ${cost - cash} 万两。请先筹款或改议围守。`
    else if (reason) plan.blocked = `${figures}。但${reason}，请先整军或暂缓攻城。`
    plan.taicangDelta = -cost
    plan.preview = `${figures}，足额拨付后余 ${cash - cost} 万两，不抵欠饷。`
    plan.receipt = `四城行粮火药实拨 ${cost} 万两，辽东军前收讫，太仓余 ${cash - cost} 万两。`
  } else if (purpose === 'macau_guns') {
    const price = 28
    // ADVANCE_REFORM settles this separate item after the purchase.
    const reform = state.reforms.western_firearms.status === 'enacted' ? 0 :
      previewReformFunding(state, 'western_firearms', 'push', 'small').cost
    const total = price + reform
    const figures = `${balance}，购炮需 ${price} 万两` +
      (cash < price ? `，单项尚缺 ${price - cash} 万两。` : '，炮款足额。') +
      (reform ? `西学火器变法另需 ${reform} 万两` : '西学火器已成法，免另费') + `，合计 ${total} 万两`
    if (cash < total) plan.blocked = `${figures}，共缺 ${total - cash} 万两。两项均未拨付。`
    plan.taicangDelta = -price
    plan.preview = `${figures}，两项拨付后余 ${cash - total} 万两。`
    plan.receipt = `澳门购炮实拨 ${price} 万两，太仓余 ${cash - price} 万两。`
  } else if (purpose === 'kitchen') {
    const disaster = state.regions.jingji.disaster
    plan.relief = Math.min(4, disaster)
    const relief = `京畿灾情 ${disaster} → ${disaster - plan.relief}。`
    plan.preview = `减膳省银 12 万两，全数直拨京畿粥棚。内帑不留，${relief}`
    plan.receipt = `减膳省银 12 万两，京畿粥棚实收 12 万两，内帑留存 0 万两，待拨 0 万两。${relief}`
  } else {
    const amount = purpose === 'zhou_one' ? 1 : purpose === 'zhou_ten' ? 10 :
      purpose === 'zhou_raid' ? 30 : zhouEstateBalance(state)
    if (state.flags.confiscated_zhou_kui || state.ministers.zhou_kui?.confiscated) {
      plan.blocked = '周府财产已抄没，不能重收。'
    } else if (purpose === 'zhou_raid' && state.flags.zhou_kui_raid) {
      plan.blocked = '周府三十万两已按密账入库，不能重收。'
    }
    const source = purpose === 'zhou_one' ? '周奎认捐' : purpose === 'zhou_ten' ? '周奎限十日应缴' :
      purpose === 'zhou_estate' && state.flags.zhou_kui_raid ? '周府原账 52 万两，前已抄入 30 万两，今抄余银' : '周府按账抄没'
    const paid = purpose === 'zhou_ten' ? '十日限内实缴' : purpose === 'zhou_one' ? '实缴' : '实起'
    plan.taicangDelta = amount
    plan.preview = `${source} ${amount} 万两，预计本季交库 ${amount} 万两。其他勋贵跟捐未定，不计入库。`
    plan.receipt = `${source} ${amount} 万两，${paid} ${amount} 万两，其他勋贵跟捐 0 万两，损耗 0 万两，在途 0 万两，太仓实入 ${amount} 万两。`
  }
  return plan
}
