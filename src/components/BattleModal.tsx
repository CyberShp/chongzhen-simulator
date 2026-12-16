import { Image as ImageIcon, Shield, ShieldAlert, Swords, Trophy, X } from 'lucide-react'
import { useState } from 'react'
import { TACTIC_METADATA } from '../engine/battles'
import { OFFICE_LABELS } from '../engine/dateUtils'
import type { BattleTactic } from '../engine/types'
import { REGION_LABELS } from '../engine/warfare'
import { useGameStore } from '../store/gameStore'
import { MinisterPortrait } from './MinisterPortrait'

const TACTICS: readonly BattleTactic[] = ['fortify', 'encircle', 'blitz'] as const

export function BattleModal() {
  const game = useGameStore((s) => s.game)
  const commitActiveBattle = useGameStore((s) => s.commitActiveBattle)
  const dismissActiveBattle = useGameStore((s) => s.dismissActiveBattle)
  const openScrollExport = useGameStore((s) => s.openScrollExport)

  const battle = game.activeBattle
  const [selectedCommanderId, setSelectedCommanderId] = useState<string | null>(null)
  const [tactic, setTactic] = useState<BattleTactic>('encircle')
  const [eunuchSupervised, setEunuchSupervised] = useState(false)

  if (!battle) return null

  const effectiveCommanderId =
    selectedCommanderId && battle.candidateCommanderIds.includes(selectedCommanderId)
      ? selectedCommanderId
      : battle.defaultCommanderId

  const handleLaunch = () => {
    commitActiveBattle({
      commanderId: effectiveCommanderId,
      tactic,
      eunuchSupervised,
    })
  }

  const outcome = battle.result

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`御前决战推演：${battle.title}`}>
      <div className="modal-window modal-window-wide battle-modal-window">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Swords size={18} color="#f06d5c" />
              兵部八百里急递 · {battle.title}
            </h2>
            <div style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', marginTop: '3px' }}>
              {battle.subtitle} · 战区：{REGION_LABELS[battle.theater]} · 来敌：{battle.enemyName}（估测战力{' '}
              {battle.enemyStrength}）
            </div>
          </div>
          {battle.resolved && (
            <button
              id="btn-close-battle-modal"
              type="button"
              className="btn btn-ghost-dark"
              onClick={dismissActiveBattle}
              aria-label="合上战报"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="battle-briefing-box">
            <p className="battle-briefing-text">{battle.briefing}</p>
            <div className="battle-stakes-line">
              <strong>【战局利害】</strong>
              {battle.stakes}
            </div>
          </div>

          {!battle.resolved ? (
            <div className="battle-planning-stack">
              {/* Step 1: Select Commander */}
              <section className="battle-step-block">
                <div className="section-subhead">
                  <span>一、钦点挂帅主将（能力与忠诚直抵前线战力）</span>
                  <span>备选名将 {battle.candidateCommanderIds.length} 人</span>
                </div>
                <div className="battle-commander-grid">
                  {battle.candidateCommanderIds.map((cid) => {
                    const m = game.ministers[cid]
                    if (!m) return null
                    const isSelected = effectiveCommanderId === cid
                    return (
                      <button
                        key={cid}
                        id={`btn-battle-cmd-${cid}`}
                        type="button"
                        className={`battle-commander-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedCommanderId(cid)}
                      >
                        <MinisterPortrait ministerId={m.id} name={m.name} size="md" status={m.status} />
                        <div className="battle-cmd-info">
                          <div className="battle-cmd-name">
                            <strong>{m.name}</strong>
                            <span className="seal-stamp seal-stamp-muted" style={{ fontSize: '0.64rem', padding: '0 4px' }}>
                              {m.office ? OFFICE_LABELS[m.office] : '候缺名将'}
                            </span>
                          </div>
                          <div className="battle-cmd-stats">
                            能 <b>{m.ability}</b> · 忠 <b>{m.loyalty}</b> · 廉 <b>{m.integrity}</b>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* Step 2: Eunuch Supervisor Dilemma */}
              <section className="battle-step-block">
                <div className="section-subhead">
                  <span>二、是否遣司礼监太监监军（崇祯朝经典权谋抉择）</span>
                  <span>{eunuchSupervised ? '已遣内臣监军' : '专任外将独断'}</span>
                </div>
                <div className="battle-supervisor-row">
                  <button
                    id="btn-battle-no-eunuch"
                    type="button"
                    className={`battle-option-pill ${!eunuchSupervised ? 'selected' : ''}`}
                    onClick={() => setEunuchSupervised(false)}
                  >
                    <Shield size={15} color="#63d1a4" />
                    <div>
                      <strong>赐尚方宝剑 · 专任主帅</strong>
                      <span>不掣肘前线战力、主帅忠诚 +5；唯圣心猜忌 +3</span>
                    </div>
                  </button>
                  <button
                    id="btn-battle-with-eunuch"
                    type="button"
                    className={`battle-option-pill ${eunuchSupervised ? 'selected danger' : ''}`}
                    onClick={() => setEunuchSupervised(true)}
                  >
                    <ShieldAlert size={15} color="#f06e63" />
                    <div>
                      <strong>遣内臣监军 · 节制兵马</strong>
                      <span>猜忌 -4、防边将尾大不掉；但前线战力 -11、实干派不满</span>
                    </div>
                  </button>
                </div>
              </section>

              {/* Step 3: Tactical Doctrine */}
              <section className="battle-step-block">
                <div className="section-subhead">
                  <span>三、钦定临阵战法（结合火器与漕运态势）</span>
                  <span>西学火器 {game.westernTech}% · 漕运 {game.grainCanalHealth}/100</span>
                </div>
                <div className="battle-tactic-grid">
                  {TACTICS.map((t) => {
                    const meta = TACTIC_METADATA[t]
                    const isSelected = tactic === t
                    return (
                      <button
                        key={t}
                        id={`btn-battle-tactic-${t}`}
                        type="button"
                        className={`battle-tactic-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => setTactic(t)}
                      >
                        <strong>{meta.label}</strong>
                        <span className="battle-tactic-sub">{meta.subtitle}</span>
                        <span className="battle-tactic-gain">▲ {meta.bonusDesc}</span>
                        <span className="battle-tactic-risk">▼ {meta.riskDesc}</span>
                      </button>
                    )
                  })}
                </div>
              </section>
            </div>
          ) : outcome ? (
            <div className={`battle-outcome-box tier-${outcome.victoryTier}`}>
              <div className="battle-outcome-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                  <Trophy size={16} color="#f0c869" />
                  {outcome.summary}
                </span>
                <span className="seal-stamp seal-stamp-gold">
                  明军 {outcome.mingPower} vs 敌军 {outcome.enemyPower}
                </span>
              </div>

              <div className="battle-phases-list">
                {outcome.phases.map((p, idx) => (
                  <p key={idx} className="battle-phase-line">
                    {p}
                  </p>
                ))}
              </div>

              <div className="effects-row">
                {outcome.effectSummaries.map((eff, i) => (
                  <span key={i} className="effect-tag">
                    {eff}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          {!battle.resolved ? (
            <>
              <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                决战结果将实时回写双线压力、城防掌控与军团战力
              </span>
              <button
                id="btn-battle-launch"
                type="button"
                className="btn btn-vermilion"
                onClick={handleLaunch}
              >
                <Swords size={15} />
                授印出师 · 开战推演
              </button>
            </>
          ) : (
            <>
              <span style={{ fontSize: '0.76rem', color: 'var(--gold-bright)' }}>
                战报已录《起居注》与朝堂长期记忆
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  id="btn-battle-export-poster"
                  type="button"
                  className="btn btn-sm btn-vermilion"
                  onClick={() => {
                    const latestId = game.battleReports?.[0]?.id ?? null
                    openScrollExport('battle', latestId)
                  }}
                >
                  <ImageIcon size={14} />
                  导出战报长图
                </button>
                <button
                  id="btn-battle-finish"
                  type="button"
                  className="btn btn-gold"
                  onClick={dismissActiveBattle}
                >
                  颁捷回朝
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
