import { useMemo } from 'react'
import { openingBattleForecast } from '../engine/siegeForecast'
import type { GameState } from '../engine/types'

const rows = [
  ['hold', '即刻休朝'],
  ['transfer', '贴补太仓'],
  ['fortify', '加固九门'],
] as const

const verdict = {
  defeat: '败退',
  stalemate: '相持',
  marginal_victory: '小胜',
  decisive_victory: '大捷',
}

export function SiegeBrief({ game }: { game: GameState }) {
  const paths = useMemo(() => rows.map(([key, label]) => ({
    key, label, result: openingBattleForecast(game, key),
  })), [game])
  if (!paths[0].result) return null
  const defended = paths[2].result
  const altLosses = new Set(paths.flatMap(({ result: r }) =>
    r?.collapse && (r.collapse.cause === 'central_rebel_collapse' || r.collapse.cause === 'liaodong_qing_collapse')
      ? [r.collapse.reason] : []))
  return (
    <section className="siege-brief" aria-label="京师守城推演">
      <div className="section-subhead">
        <span>广宁门告急 · 京畿掌控 {game.regions.jingji.control}</span>
        <span>攻城 {game.rebelCampaign.nodeProgress}%</span>
      </div>
      <p>
        {paths[1].result ? `太仓可补 ${paths[1].result.treasuryDelta} 万，城防不变。` : '拨银只补库，不直接加固城防。'}
        {defended && (defended.issuedProgress === null
          ? '加固九门可将贼锋逐出京畿。'
          : `花 ${-defended.treasuryDelta} 万加固后，掌控 ${defended.issuedControl}，攻城进度 ${defended.issuedProgress}%。`)}
      </p>
      <table aria-label="京畿掌控推演">
        <thead><tr><th>本季处置</th><th>季末</th><th>战后</th><th>局势</th></tr></thead>
        <tbody>
          {paths.map(({ key, label, result: r }) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {r ? <>
                <td>{r.settledControl}</td>
                <td>{r.tier ? r.finalControl : '—'}</td>
                <td className={r.collapse ? 'siege-loss' : ''}>
                  {r.battleId && r.battleId !== 'beijing_siege' && <small>{r.battleTitle}</small>}
                  {r.tier && verdict[r.tier] + ' · '}
                  {r.collapse ? '失守' : r.ending ? '终局' : r.tier ? '城在' : '未决战'}
                </td>
              </> : <td colSpan={3}>{!game.actionPoints ? '政令点不足' : key === 'transfer' ? '内帑不足' : '太仓不足'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p>掌控 ≤ 12 即失守。攻城达 95% 时，掌控须高于 35。</p>
      {[...altLosses].map(reason => <p key={reason}>{reason}。</p>)}
      <small>每道旨各用 1 点，分开推演。余折留中，按首选主将合围、不派监军估算。</small>
    </section>
  )
}
