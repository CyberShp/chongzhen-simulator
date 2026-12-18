import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { activeProtest, collationBlocked, commissionMembers, relationship, sitting } from '../engine/courtPolitics'
import { formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import type { Memorial } from '../engine/types'
import { useGameStore } from '../store/gameStore'

function Opinions({ memorial }: { memorial: Memorial }) {
  const reports = memorial.counterReports!
  const opinions = new Set(reports.map(r => r.opinion))
  const split = opinions.has('采信') && opinions.has('存疑')
  const verdict = memorial.groundTruth.distortion === 'honest' ? '采信' : '存疑'
  return (
    <section className="inquest-paper" aria-label="两署会核回执">
      <strong>{split ? '两署异议' : opinions.has('回避') ? '一署回避' : '两署同议'}</strong>
      <span>　{memorial.audited ? '已与密报对读' : '仅供参酌，未取东厂密报'}</span>
      {reports.map(r => (
        <div key={r.signer} className="inquest-record">
          <b>{r.signer}</b>　{r.interest}　<em>{r.opinion}</em>
          {memorial.audited && r.opinion !== '回避' &&
            <small>　{r.opinion === verdict ? '与密报相合' : '与密报相左'}</small>}
          <p>{r.statement}</p>
        </div>
      ))}
    </section>
  )
}

export function JointReview({ memorial }: { memorial?: Memorial }) {
  const state = useGameStore(s => s.game)
  const issue = useGameStore(s => s.issueCourtOrder)
  const busy = useGameStore(s => Boolean(s.isRescriptPending || s.pendingRemonstrance || s.activeAudience))
  const [first, setFirst] = useState('bi_ziyan')
  const [second, setSecond] = useState('cui_chengxiu')
  const pair = commissionMembers(state)
  const protest = activeProtest(state)
  if (memorial?.counterReports?.length) return <Opinions memorial={memorial} />
  if (memorial && (memorial.resolved || memorial.audited)) return null
  const members = Object.values(state.ministers).filter(m => sitting(state, m.id))
  const a = pair?.[0] ?? members.find(m => m.id === first) ?? members[0]
  const b = pair?.[1] ?? members.find(m => m.id === second && m !== a) ?? members.find(m => m !== a)
  const used = state.lastCollationTurn === state.turn
  const reason = !a || !b ? '在任官员不足两人' : memorial ? collationBlocked(state, memorial, [a,b]) : ''
  const exhausted = !pair && state.actionPoints < 1
  const showReview = !memorial || !used
  const content = showReview && a && b && (
    <>
      {!pair && (
        <div className="inquest-selects">
          {[a, b].map((m, i) => (
            <select className="mini-select" aria-label={i ? '会核副署' : '会核主署'} key={i}
              value={m.id} onChange={e => i ? setSecond(e.target.value) : setFirst(e.target.value)}>
              {members.map(other => (
                <option key={other.id} value={other.id} disabled={other === (i ? a : b)}>
                  {OFFICE_LABELS[other.office!]} · {other.name}
                </option>
              ))}
            </select>
          ))}
        </div>
      )}
      {pair ? (
        <p>{a.name}与{b.name}会办至{formatImperialDate(state.commission!.start + 1)}。{used ? '本季已核。' : '本季可核一折。'}离任即止。</p>
      ) : (
        <p>
          两人原为{relationship(a, b)}。会办两季，暂按同党协作，每季可核一折，离任即止。
          {a.faction === b.faction && `同派联署，${state.factions[a.faction].shortName}势力 +${Math.min(4, 100 - state.factions[a.faction].influence)}。`}
          {memorial && '当事人须回避。'}
        </p>
      )}
      {(!pair || memorial) && (
        <button type="button" disabled={busy || !!reason || exhausted}
          className={`btn btn-sm ${memorial ? 'btn-ebony' : 'btn-gold'}`}
          onClick={() => {
            if (pair && memorial) issue({ type: 'collate', memorialId: memorial.id })
            else issue({ type: 'commission', first: a.id, second: b.id, memorialId: memorial?.id })
          }}>
          {reason || (exhausted ? '政令点不足' : pair ? '会核本折 · 不另扣点'
            : memorial ? '署名并核本折 · 1 政令点' : '命两署会办 · 1 政令点')}
        </button>
      )}
    </>
  )
  if (memorial) return (
    <details className="inquest-paper">
      <summary>两署会核　{used ? '本季已经核过一折' : pair ? '调取两份回执' : '点名查证 · 1 政令点'}</summary>
      {showReview && (content || <p>{reason}</p>)}
    </details>
  )
  return (
    <section className="hud-card court-inquest">
      <div className="section-subhead"><span><ScrollText size={13} /> 两署会办</span><span>御案核折</span></div>
      {protest && (
        <div className="court-petition">
          <b>{protest.name}为{state.ministers[state.protest!.subjectId].name}抗疏</b>
          <p>本季暂缓签署，通达率减 6 个百分点。留中至季末，忠诚 −6，{state.factions[protest.faction].shortName}满意 −4。</p>
          <button type="button" className="btn btn-sm btn-gold" disabled={busy || state.actionPoints < 1}
            onClick={() => issue({ type: 'hear' })}>召见释疑 · 1 政令点</button>
        </div>
      )}
      {content || <p>{reason}</p>}
    </section>
  )
}
