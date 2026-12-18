import { orderBlockReason, SOUTHERN_PREP_COST } from '../engine/actions'
import { choiceBlockReason, evaluateCabinetDraft, staleMemorialReason } from '../engine/cabinetDraft'
import { fundingAt, fundingPreview } from '../engine/fundingPreview'
import { previewReformFunding } from '../engine/reforms'
import { operationRegion } from '../engine/warfare'
import type { GameState, Memorial } from '../engine/types'
import { rescriptActions, type RescriptJudgeResult } from './rescriptJudge'
import { ARMY_LABELS, REFORM_LABELS, REGION_LABELS, type RescriptJudgment } from './schemas'

export interface RescriptReview {
  runId: number
  target: Memorial
  text: string
  result: RescriptJudgeResult
  auditOnly: boolean
  keepOpen: boolean
  instructions: string[]
}

// Keep receipts in dispatch order, without disclosing the hidden dossier.
function describe(state: GameState, actions: RescriptJudgment['actions'], i: number): string | string[] {
  const a = actions[i]
  switch (a.type) {
    case 'DISCIPLINE_MINISTER': {
      const id = a.ministerId ?? (a.office && state.offices[a.office])
      const verb = { execute: '处决', imprison: '下狱', dismiss: '罢官', confiscate: '抄家下狱',
        pardon: '赦免', praise: '嘉奖', reprimand: '申斥' }[a.measure]
      return `${verb} · ${(id && state.ministers[id]?.name) || '所指臣工不在任'}`
    }
    case 'LAUNCH_SECRET_AUDIT': return '遣东厂密查本折，支内帑 8 万两'
    case 'ADVANCE_REFORM': {
      const label = { push: '推行', compromise: '缓推', suspend: '停办' }[a.stance] + REFORM_LABELS[a.reform]
      if (a.stance === 'suspend' || state.reforms[a.reform].status === 'enacted') return label
      const { cost } = previewReformFunding(state, a.reform, a.stance, a.tier)
      return label + `，需太仓 ${cost} 万两，不足按实拨折减`
    }
    case 'REDEPLOY_ARMY': return `${ARMY_LABELS[a.army]}调往${REGION_LABELS[a.destination]}`
    case 'RELIEF_DISASTER':
    case 'FUND_ARMY':
    case 'FORTIFY_REGION':
    case 'DRILL_ARMY': return fundingAt(state, actions, i)
    case 'ALLOCATE_SILVER': return (a.treasury === 'taicang' ? '太仓' : '内帑') + (a.direction === 'collect' ? '征收' : '拨银')
    case 'TRANSFER_NEITANG_TO_TAICANG': return fundingAt(state, actions, i)
    case 'ADJUST_SANXIANG': return a.delta > 0 ? '加派三饷' : '减免三饷'
    case 'MILITARY_OPERATION': return operationRegion(a) === 'jingji' ? '固守京师九门' : (a.target === 'qing' ? '对后金' : '对流寇') + { attack: '进剿', defend: '固守', pacify: '招抚' }[a.stance]
    case 'POLICY_TOGGLE': {
      const name = { ...REFORM_LABELS, secret_peace: '秘密议和', southern_prep: '南迁筹备', issue_paper_money: '发行宝钞' }[a.policy]
      return (a.value ? '启动' : '停止') + name + (a.value && a.policy === 'southern_prep' ? `，需太仓 ${SOUTHERN_PREP_COST} 万两` : '')
    }
    case 'RECORD_GRUDGE': return '记入君臣旧账'
    case 'FACTION_SHIFT': return state.factions[a.faction].shortName + (a.stat === 'satisfaction' ? '满意' : '势力') + (a.sign > 0 ? '上升' : '下降')
    case 'EMPEROR_TRAIT': return { diligence: '勤政', suspicion: '猜忌', stubbornness: '刚愎', prestige: '威望', health: '龙体' }[a.trait] + (a.delta > 0 ? '增加' : '减少')
    case 'ADJUST_GLOBAL': return { peopleMorale: '民心', chillingEffect: '寒心', qingPressure: '后金威胁', rebelStrength: '流寇声势',
      westernTech: '西学', southernPrep: '南迁筹备', peaceProgress: '和议进度', grainCanalHealth: '漕运' }[a.stat] + (a.sign > 0 ? '上升' : '下降')
  }
}

export function reviewRescript(state: GameState, runId: number, target: Memorial, text: string, result: RescriptJudgeResult): RescriptReview | string {
  const { matchedChoice, judgment } = result
  const stale = staleMemorialReason(state, target)
  if (stale) return stale
  const actions = rescriptActions(result)
  const audits = actions.filter((a) => a.type === 'LAUNCH_SECRET_AUDIT')
  if (!matchedChoice && !actions.length) return result.usedAI ? '未拟出可执行的旨意，请改拟。' : judgment.ministerResponse
  const blocked = matchedChoice ? choiceBlockReason(state, target, { ...matchedChoice, actions }, result.plan?.ticketAt) : orderBlockReason(state, actions)
  if (blocked) {
    if (!blocked.startsWith('太仓无银')) return blocked
    return fundingPreview(state, actions).join('') || blocked
  }
  if (!matchedChoice && audits.length) {
    if (target.audited) return '本折已有密报，请阅后另拟批法。'
    if (state.fiscal.neitang < 8) return '内帑不足 8 万两，未遣东厂，原折保留。'
    if (actions.length > 1) return '请先单批密查，待呈报后再行裁决。'
  }
  const auditOnly = !matchedChoice && actions.length === 1 && audits.length === 1
  const instructions: string[] = []
  if (matchedChoice) {
    const index = result.plan?.ticketAt ?? 0
    const signature = [`照「${matchedChoice.stampText}」办理`, matchedChoice.description]
    const preceding = actions.slice(0, index).flatMap((_, i) => fundingAt(state, actions, i))
    instructions.push(...preceding, ...signature)
    for (const [i, action] of actions.entries()) {
      if (i < index) continue
      if (action.type === 'DISCIPLINE_MINISTER' && action.measure === 'execute') {
        const id = action.ministerId ?? (action.office && state.offices[action.office])
        const person = id && state.ministers[id]
        if (person) instructions.push(person.name + (person.status === 'imprisoned' ? '，系狱' : '') + ' → 处决。人命不可挽回，请核定刑名。')
      }
      instructions.push(...fundingAt(state, actions, i))
    }
  } else instructions.push(...judgment.actions.flatMap((_, i) => describe(state, judgment.actions, i)))
  const transferOnly = actions.every(a => a.type === 'TRANSFER_NEITANG_TO_TAICANG')
  const unrelated = target.id.startsWith('hist_capital_plague_') && actions.every(a =>
    a.type === 'TRANSFER_NEITANG_TO_TAICANG' || a.type === 'FUND_ARMY' ||
    (a.type === 'RELIEF_DISASTER' && a.region !== 'jingji'))
  const keepOpen = !matchedChoice && !target.chainMeta && (transferOnly || unrelated)
  if (keepOpen) instructions.push((transferOnly ? '本旨仅调款' : '本旨未办京师疫案') + '，原折尚未裁决，仍留御案。')
  if (matchedChoice) {
    const advice = evaluateCabinetDraft(state, target)
    if (advice.recommendedChoiceId) {
      const agrees = advice.recommendedChoiceId === matchedChoice.id
      const extra = result.plan?.orders.length ? '另加的钱粮调度出自手批。' : ''
      instructions.push('原折' + (agrees ? '采纳' : '未采纳') + '首辅' + advice.secretaryName + '的票拟。' + extra)
    }
  }
  if (target.chainMeta && !auditOnly && !matchedChoice) {
    instructions.push('这道旨未裁定本案，下季仍奏本回。')
  }
  return { runId, target, text, result, auditOnly, keepOpen, instructions }
}
