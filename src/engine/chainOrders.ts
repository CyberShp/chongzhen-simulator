import type { Memorial, MemorialChoice } from './types'

export const GUANNING_DONATION = 10

export function donationReceipt(paid: number) {
  return `勋贵直送关宁军 ${GUANNING_DONATION} 万两，抵欠饷 ${paid} 万两，犒军 ${GUANNING_DONATION - paid} 万两。太仓、内帑均未收支。`
}

export function donationTicket(): MemorialChoice {
  return {
    id: 'ch_smug_2_deal', label: '令涉案勋贵暗捐十万两助饷，保宣大商路不断',
    stampText: '姑念旧勋，着暗捐边饷十万以赎其愆',
    description: '暂保宣大商路，涉案勋贵得以赎罪，私运仍有隐患。',
    tone: 'compromise', chainBranch: 'compromise',
    actions: [
      { type: 'DELIVER_GUANNING_DONATION' },
      { type: 'FACTION_SHIFT', faction: 'nobles', stat: 'satisfaction', sign: 1, tier: 'tiny' },
      { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -2 },
    ],
    responseText: `侯伯凑银直送关宁军，军前具领 ${GUANNING_DONATION} 万两，未入内帑。商路照旧，仍有漏网商队潜行关外。`,
    chronicleText: `帝令勋贵暗捐赎罪，关宁军实领边饷 ${GUANNING_DONATION} 万两。`,
  }
}

// Only the current chain can issue these procedural orders. Keep them out of
// the cabinet's recommendations and never accept a model-generated ticket ID.
const review: MemorialChoice = {
  id: 'chain_return', label: '驳回原议，责成经办衙门复核', stampText: '退回复核',
  description: '本回不发兵、不拨银，下季仍由原衙门复奏。', tone: 'rational',
  actions: [],
  responseText: '通政司退回原折，命经办衙门核对原据，下季仍奏本回。',
  chronicleText: '帝驳回原议，命原衙门复核，未准另行查缉。', chainBranch: 'return_for_review',
}
const dismiss: MemorialChoice = {
  id: 'chain_dismiss', label: '驳回原请，到此为止', stampText: '撤案不再追究',
  description: '本案就此撤下，不再续奏，不作破案论。此前已行的处分不撤。',
  tone: 'compromise', actions: [],
  responseText: '通政司奉旨撤案。原请不行，未据此认定任何人有罪。',
  chronicleText: '帝驳回原请，撤案不再追究。', chainBranch: 'dismiss_case',
}

export function chainOrder(memorial: Memorial, text: string): MemorialChoice | string | undefined {
  if (!memorial.chainMeta) return
  const key = text.replace(/[\s，,。.!！；;「」“”]/gu, '').replace(/^(?:朕|着|著)/, '')
  if (/^(?:驳回|驳|驳奏|驳斥|不准|不允)(?:此议|原议|原请|此奏|原奏|本折)?$/.test(key)) {
    return '驳回后仍要复奏吗？请写「退回复核」或「撤案不再追究」。'
  }
  if (/^(?:(?:驳回|退回)(?:原议|原请|此议|原折|本折)?)?(?:责成经办衙门|命原衙门|着|退回|下季)?(?:重核|复核|复奏|另议)$/.test(key) ||
      key === '退回' || key === '原拟各款均难施行着驳回复核') return review
  if (/^(?:驳回(?:原议|原请|此议)?)?(?:到此为止|撤案(?:不再追究)?|不再追究|此案作罢|就此销案|销案)$/.test(key)) return dismiss
  if (key === '结案' || key === '就此结案') return '请明示按哪一案处置，若无须再追究，可写「撤案不再追究」。'
  // Keep a lone “密查” for the paid, non-final audit. Pursuing the merchants
  // under cover is the actual first-stage order, including its cost and risk.
  if (memorial.isAiGenerated) return
  const probe = key.replace(/(?:暂勿|切勿|暂不|不可|不要|勿|不得)(?:抓人|拿人|抓捕|拘捕|拿问|打草惊蛇)/g, '')
  if (/^(?:派人|命密探|派密探|着密探)?(?:暗查|跟查|暗访|密查|追查|查清|查缉)(?:私商|商队|幕后主使|幕后黑手|幕后主谋|商队幕后主使)$/.test(probe)) {
    return memorial.choices.find(c => c.id === 'ch_smug_1_probe')
  }
  if (/^(?:暗捐|令勋贵暗捐)(?:边饷|助饷)(?:十|10)万(?:两)?$/.test(key)) {
    return memorial.choices.find(c => c.id === 'ch_smug_2_deal')
  }
}
