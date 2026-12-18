import { OFFICE_LABELS } from './dateUtils'
import type { GameState, Memorial } from './types'

// A silence in an old save is not evidence that the western posts were cut.
export function shaanxiPostsCut({ flags }: GameState) {
  return !!flags.li_zicheng_unemployed && !flags.shaanxi_saved_early &&
    !flags.shaanxi_posts_preserved && !flags.shaanxi_posts_restored
}

export function zhengTitle(state: GameState): string {
  if (state.flags.zheng_fleet_commissioned) return '东南海师总兵'
  const office = state.ministers.zheng_zhilong?.office
  if (office) return OFFICE_LABELS[office]
  return state.flags.zheng_recruited ? '福建海防游击' : '闽海商首'
}

export function earlierOrders(state: GameState): string {
  const posts = shaanxiPostsCut(state)
    ? '全国裁驿已行，陕西可议复设。'
    : '陕西驿道仍在，军报截失须另查缘故，不得写裁驿失业或请求复设。'
  const zheng = state.flags.zheng_fleet_commissioned
    ? '郑芝龙已授东南海师总兵，只议履约、税引或海防。'
    : state.flags.zheng_recruited || state.ministers.zheng_zhilong?.office
      ? `郑芝龙已授${zhengTitle(state)}，不得再招安。`
      : '郑芝龙未授海防官衔。'
  return posts + zheng
}

// Generation can start before another decree is issued. Recheck the text at delivery.
export function contradictsEarlierOrders(state: GameState, m: Memorial): boolean {
  const text = [m.title, m.content, m.auditReport, m.groundTruth.summary,
    ...m.choices.flatMap(c => [c.label, c.stampText, c.description, c.responseText, c.chronicleText])].join('\n')
  if ((state.flags.zheng_recruited || state.ministers.zheng_zhilong?.office) && /郑芝龙|郑氏/.test(text) &&
      (/招安|招抚|收编郑|递[呈交]?降表|请抚|乞抚|授.{0,8}游击/.test(text) ||
       (state.flags.zheng_fleet_commissioned && /求封|乞封|授.{0,10}总兵|海防游击/.test(text)))) return true
  if (!shaanxiPostsCut(state) && /陕|秦晋|关中/.test(text) &&
      /裁驿后|裁撤.{0,10}驿|复设.{0,10}驿|裁驿.{0,8}失业|失业驿卒/.test(text)) return true
  return false
}
