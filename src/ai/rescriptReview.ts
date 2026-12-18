import { getMilitaryCosts, orderBlockReason, SOUTHERN_PREP_COST } from '../engine/actions'
import { choiceBlockReason, staleMemorialReason } from '../engine/cabinetDraft'
import { previewReformFunding } from '../engine/reforms'
import { operationRegion } from '../engine/warfare'
import type { GameState, Memorial } from '../engine/types'
import type { RescriptJudgeResult } from './rescriptJudge'
import { ARMY_LABELS, REFORM_LABELS, REGION_LABELS, type RescriptJudgment } from './schemas'

export interface RescriptReview {
  runId: number
  target: Memorial
  text: string
  result: RescriptJudgeResult
  auditOnly: boolean
  instructions: string[]
}

// Describe the actual orders, without simulating the outcome or leaking the hidden dossier.
function describe(state: GameState, a: RescriptJudgment['actions'][number]): string {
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
    case 'RELIEF_DISASTER': return `${REGION_LABELS[a.region]}赈灾，需太仓 ${getMilitaryCosts(a.tier).relief} 万两`
    case 'FUND_ARMY': return `${ARMY_LABELS[a.army]}补饷，需太仓 ${getMilitaryCosts(a.tier).fund} 万两`
    case 'FORTIFY_REGION': return `${REGION_LABELS[a.region]}筑防，需太仓 ${getMilitaryCosts(a.tier).fortify} 万两`
    case 'DRILL_ARMY': return `整训${ARMY_LABELS[a.army]}，需太仓 ${getMilitaryCosts(a.tier).drill} 万两`
    case 'ALLOCATE_SILVER': return (a.treasury === 'taicang' ? '太仓' : '内帑') + (a.direction === 'collect' ? '征收' : '拨银')
    case 'TRANSFER_NEITANG_TO_TAICANG': return '拨内帑补太仓'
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
  const actions = judgment.actions
  const audits = actions.filter((a) => a.type === 'LAUNCH_SECRET_AUDIT')
  if (!matchedChoice && !actions.length) return result.usedAI ? '未拟出可执行的旨意，请改拟。' : judgment.ministerResponse
  const blocked = matchedChoice ? choiceBlockReason(state, target, matchedChoice) : orderBlockReason(state, actions)
  if (blocked) return blocked
  if (!matchedChoice && audits.length) {
    if (target.audited) return '本折已有密报，请阅后另拟批法。'
    if (state.fiscal.neitang < 8) return '内帑不足 8 万两，未遣东厂，原折保留。'
    if (actions.length > 1) return '请先单批密查，待呈报后再行裁决。'
  }
  const auditOnly = !matchedChoice && actions.length === 1 && audits.length === 1
  const instructions = matchedChoice
    ? [`照「${matchedChoice.stampText}」办理`, matchedChoice.description]
    : actions.map((a) => describe(state, a))
  return { runId, target, text, result, auditOnly, instructions }
}
