import {
  AlertTriangle,
  CheckCircle2,
  Feather,
  Link2,
  Loader2,
  Lock,
  MessageSquareQuote,
  ScrollText,
  Search,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isAIConfigured } from '../ai/client'
import { soundEngine } from '../audio/soundEngine'
import { evaluateCabinetDraft } from '../engine/cabinetDraft'
import type { FactionId, MemorialChoice } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'
import { MinisterPortrait } from './MinisterPortrait'

const FACTION_BADGE: Record<FactionId, string> = {
  donglin: '东林士林',
  eunuch: '厂卫阉党',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

const RESCRIPT_INSPIRATIONS = [
  '减半核拨，另着锦衣卫暗查其中有无贪墨虚冒！',
  '发朕内帑贴补急需，切勿加派苦我百姓！',
]

export function MemorialDesk() {
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const selectedMemorialId = useGameStore((s) => s.selectedMemorialId)
  const selectMemorial = useGameStore((s) => s.selectMemorial)
  const auditMemorial = useGameStore((s) => s.auditMemorial)
  const resolveMemorialChoice = useGameStore((s) => s.resolveMemorialChoice)
  const submitCustomRescript = useGameStore((s) => s.submitCustomRescript)
  const openMemorialAudience = useGameStore((s) => s.openMemorialAudience)
  const isRescriptPending = useGameStore((s) => s.isRescriptPending)
  const isPregeneratingMemorial = useGameStore((s) => s.isPregeneratingMemorial)

  const [rescriptInput, setRescriptInput] = useState('')
  const [freshStampedId, setFreshStampedId] = useState<string | null>(null)
  const autoAdvanceTimerRef = useRef<number | null>(null)

  const clearAutoAdvance = () => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current)
      autoAdvanceTimerRef.current = null
    }
  }

  useEffect(() => {
    return () => clearAutoAdvance()
  }, [])

  const activeMemorial =
    game.memorials.find((m) => m.id === selectedMemorialId) ?? game.memorials[0] ?? null

  const resolvedCount = game.memorials.filter((m) => m.resolved).length
  const totalCount = game.memorials.length
  const unresolvedCount = totalCount - resolvedCount
  const allResolved = totalCount > 0 && resolvedCount === totalCount
  const aiRescriptOn = isAIConfigured(aiConfig) && aiConfig.layers.rescript

  const scheduleNextUnresolved = (resolvedId: string) => {
    clearAutoAdvance()
    setFreshStampedId(resolvedId)
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      const latestMemorials = useGameStore.getState().game.memorials
      const curSelected = useGameStore.getState().selectedMemorialId
      if (curSelected !== resolvedId) return
      const nextUnresolved = latestMemorials.find((m) => !m.resolved && m.id !== resolvedId)
      if (nextUnresolved) {
        soundEngine.play('paper')
        selectMemorial(nextUnresolved.id)
      }
    }, 950)
  }

  const handleSelectTab = (id: string) => {
    clearAutoAdvance()
    if (id !== activeMemorial?.id) {
      soundEngine.play('paper')
    }
    selectMemorial(id)
  }

  const handleResolveChoice = (memorialId: string, choice: MemorialChoice) => {
    resolveMemorialChoice(memorialId, choice)
    scheduleNextUnresolved(memorialId)
  }

  const handleCustomSubmit = async () => {
    if (!activeMemorial || !rescriptInput.trim() || isRescriptPending) return
    const text = rescriptInput.trim()
    const targetId = activeMemorial.id
    setRescriptInput('')
    await submitCustomRescript(targetId, text)
    const nowResolved = useGameStore
      .getState()
      .game.memorials.find((m) => m.id === targetId)?.resolved
    if (nowResolved) {
      scheduleNextUnresolved(targetId)
    }
  }

  return (
    <GameWindow
      id="memorial"
      title="乾清宫 · 御案奏折"
      subtitle={`本季已批 ${resolvedCount}/${totalCount} 卷 · ${
        isPregeneratingMemorial
          ? 'AI 正在后台拟定下季密奏…'
          : aiRescriptOn
            ? 'AI 司礼监直译已就绪'
            : '单机规则解析模式'
      }`}
      icon={<ScrollText size={16} />}
      badge={
        allResolved ? (
          <span className="gw-pill jade">悉数批红</span>
        ) : (
          <span className="gw-pill crimson">待批 {unresolvedCount} 卷</span>
        )
      }
    >
      <div className="memorial-window-content">
        {/* Folded Dossier Tabs */}
        <div className="memorial-tabs" role="tablist" aria-label="本季待批奏折">
          {game.memorials.map((m, idx) => {
            const isActive = activeMemorial?.id === m.id
            return (
              <button
                key={m.id}
                id={`tab-memorial-${idx}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`memorial-tab ${isActive ? 'active' : ''} ${m.resolved ? 'resolved' : ''}`}
                onClick={() => handleSelectTab(m.id)}
              >
                <div className="memorial-tab-top">
                  <span>
                    卷 {idx + 1} ·{' '}
                    {m.chainMeta
                      ? `事件链 ${m.chainMeta.stage}/${m.chainMeta.maxStages}`
                      : m.isHistorical
                        ? '史实要案'
                        : m.isAiGenerated
                          ? 'AI 密奏'
                          : '通政急递'}
                  </span>
                  {m.resolved ? (
                    <span className="seal-stamp seal-stamp-jade" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      已批红
                    </span>
                  ) : m.urgency === 'crisis' ? (
                    <span className="seal-stamp seal-stamp-solid" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      十万火急
                    </span>
                  ) : m.chainMeta ? (
                    <span className="seal-stamp seal-stamp-gold" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      连环案
                    </span>
                  ) : (
                    <span className="seal-stamp" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      待御览
                    </span>
                  )}
                </div>
                <div className="memorial-tab-title">{m.title}</div>
              </button>
            )
          })}
        </div>

        {/* Authentic Red-Ruled Ming Memorial Sheet (Warm Xuan-Paper inside Dark Lacquer Window) */}
        {activeMemorial ? (() => {
          const draftAdvice = evaluateCabinetDraft(game, activeMemorial)
          const senderMinister = game.ministers[activeMemorial.senderId]
          const linkedChain = activeMemorial.chainMeta
            ? (game.activeEventChains ?? []).find((c) => c.id === activeMemorial.chainMeta?.chainId)
            : undefined
          return (
          <article key={activeMemorial.id} className="memorial-sheet paper-surface">
            <div className="memorial-sheet-inner">
              <div className="memorial-head">
                <div className="memorial-head-with-portrait">
                  <MinisterPortrait
                    ministerId={activeMemorial.senderId}
                    name={activeMemorial.senderName}
                    size="md"
                    status={senderMinister?.status}
                  />
                  <div>
                    <div className="memorial-eyebrow">
                      {activeMemorial.chainMeta
                        ? `跨季连环事件链 · 《${activeMemorial.chainMeta.chainTitle}》 第 ${activeMemorial.chainMeta.stage}/${activeMemorial.chainMeta.maxStages} 回`
                        : activeMemorial.isHistorical
                          ? '内阁封进 · 崇祯朝史实要案'
                          : activeMemorial.isAiGenerated
                            ? '通政司急递 · AI 春秋笔法动态折'
                            : '通政司封进 · 地方章奏'}
                    </div>
                    <h1 className="memorial-title">{activeMemorial.title}</h1>
                    <div className="memorial-sender">
                      <span>
                        具奏人：<strong>{activeMemorial.senderName}</strong>（{activeMemorial.senderTitle}）
                      </span>
                      <span className="seal-stamp seal-stamp-muted">
                        {FACTION_BADGE[activeMemorial.senderFaction]}
                      </span>
                      {activeMemorial.isHistorical && (
                        <span className="seal-stamp seal-stamp-gold">正史节点</span>
                      )}
                      {activeMemorial.chainMeta && (
                        <span className="seal-stamp seal-stamp-solid">
                          连环案 {activeMemorial.chainMeta.stage}/{activeMemorial.chainMeta.maxStages}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* V3.2 Event Chain Continuity Recap Box */}
              {activeMemorial.chainMeta && (
                <div className="event-chain-recap" role="region" aria-label="连环事件链前情脉络">
                  <div className="event-chain-recap-head">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}>
                      <Link2 size={13} color="#9d2820" />
                      连环事件链 · 《{activeMemorial.chainMeta.chainTitle}》
                    </span>
                    <div className="event-chain-stage-dots">
                      {Array.from({ length: activeMemorial.chainMeta.maxStages }, (_, i) => {
                        const s = i + 1
                        const done = s < activeMemorial.chainMeta!.stage
                        const current = s === activeMemorial.chainMeta!.stage
                        return (
                          <span
                            key={s}
                            className={`chain-dot ${done ? 'done' : current ? 'current' : ''}`}
                          >
                            {s === activeMemorial.chainMeta!.maxStages ? '终' : `第${s}回`}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                  {linkedChain && linkedChain.history.length > 0 ? (
                    <div className="event-chain-history-list">
                      {linkedChain.history.map((step) => (
                        <div key={step.stage} className="event-chain-history-item">
                          <strong>
                            [{step.dateLabel} · 第 {step.stage} 回]
                          </strong>{' '}
                          圣裁「{step.playerDecision}」→ {step.outcomeSummary}
                        </div>
                      ))}
                    </div>
                  ) : activeMemorial.chainMeta.previousSummary ? (
                    <div className="event-chain-history-item">
                      {activeMemorial.chainMeta.previousSummary}
                    </div>
                  ) : (
                    <div className="event-chain-history-item">
                      本折系三季连环大案开篇，你今日之朱批或选项将直接决定次季分支走向。
                    </div>
                  )}
                </div>
              )}

              <p className="memorial-body-text">{activeMemorial.content}</p>

              {/* Secret Audit & Platform Audience Actions */}
              {!activeMemorial.resolved && (
                <div className="memorial-tools-row">
                  <button
                    id="btn-secret-audit"
                    type="button"
                    className="btn btn-sm btn-paper"
                    disabled={activeMemorial.audited || game.fiscal.neitang < 6}
                    onClick={() => auditMemorial(activeMemorial.id)}
                    title="遣东厂/锦衣卫暗访真相：耗内帑 8 万两，猜忌 +5，东林不满；可揭穿虚报并解锁雷霆诛心选项"
                  >
                    <Search size={14} color="#9d2820" />
                    {activeMemorial.audited ? '东厂密报已展阅' : '遣东厂密查虚实（内帑 8 万 · 猜忌+5）'}
                  </button>

                  {(activeMemorial.audienceSeed || activeMemorial.urgency === 'crisis') && (
                    <button
                      id="btn-open-audience"
                      type="button"
                      className="btn btn-sm btn-ebony"
                      onClick={() => openMemorialAudience(activeMemorial)}
                    >
                      <MessageSquareQuote size={14} />
                      召入乾清宫 · 平台廷议
                    </button>
                  )}
                </div>
              )}

              {/* East Depot Crimson Secret Audit Dossier */}
              {activeMemorial.audited && (
                <div className="audit-report-box" role="region" aria-label="东厂朱红密报">
                  <div className="audit-report-title">
                    <Search size={14} />
                    东厂锦衣卫 · 朱红暗访密折
                  </div>
                  <p className="audit-report-text">{activeMemorial.auditReport}</p>
                </div>
              )}

              {/* Resolved Stamp OR Cabinet Draft Slips + Custom Vermilion Rescript */}
              {activeMemorial.resolved ? (
                <div className={`resolved-banner ${freshStampedId === activeMemorial.id ? 'just-stamped' : ''}`}>
                  <div
                    className={`resolved-stamp-mark ${freshStampedId === activeMemorial.id ? 'stamp-slam' : ''}`}
                  >
                    御批已行
                  </div>
                  <p className="resolved-rescript-quote">
                    朱批：「{activeMemorial.customRescript ?? activeMemorial.chosenLabel}」
                  </p>
                  <p className="resolved-response-text">{activeMemorial.resolutionResponse}</p>
                  {activeMemorial.resolutionEffects && activeMemorial.resolutionEffects.length > 0 && (
                    <div className="effects-row">
                      {activeMemorial.resolutionEffects.map((eff, i) => (
                        <span key={i} className="effect-tag">
                          {eff}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* V3.0 Grand Secretary Cabinet Draft Ribbon */}
                  <div className="cabinet-draft-ribbon">
                    {draftAdvice.secretaryId && (
                      <MinisterPortrait
                        ministerId={draftAdvice.secretaryId}
                        name={draftAdvice.secretaryName}
                        size="sm"
                      />
                    )}
                    <div className="cabinet-draft-copy">
                      <div className="cabinet-draft-label">
                        内阁票拟 · {draftAdvice.secretaryName}
                        {draftAdvice.isStrongSecretary && (
                          <span className="cabinet-draft-tag strong">强势首辅</span>
                        )}
                      </div>
                      <div className="cabinet-draft-note">{draftAdvice.draftNote}</div>
                    </div>
                  </div>

                  <div className="choices-section-label">内阁票拟签条 · 伏乞圣裁</div>
                  <div className="choices-list">
                    {activeMemorial.choices
                      .filter((c) => {
                        if (c.requiresAudited && !activeMemorial.audited) return false
                        if (c.requiresHighSuspicion && game.emperor.suspicion < 62) return false
                        return true
                      })
                      .map((choice) => {
                        const lockedBySuspicion =
                          Boolean(choice.blockedByHighSuspicion) && game.emperor.suspicion >= 75
                        const isSecretaryPick = draftAdvice.recommendedChoiceId === choice.id
                        const risksRemonstrance =
                          draftAdvice.remonstranceChoiceIds.includes(choice.id) &&
                          !choice.requiresAudited
                        return (
                          <button
                            key={choice.id}
                            id={`choice-${choice.id}`}
                            type="button"
                            disabled={lockedBySuspicion || isRescriptPending}
                            className={`choice-btn tone-${choice.tone} ${isSecretaryPick ? 'cabinet-recommended' : ''}`}
                            onClick={() => handleResolveChoice(activeMemorial.id, choice)}
                          >
                            <div className="choice-top-row">
                              <span className="choice-label">
                                {lockedBySuspicion && <Lock size={13} style={{ marginRight: 5 }} />}
                                {choice.label}
                              </span>
                              <div className="choice-badges-right">
                                {isSecretaryPick && (
                                  <span className="cabinet-pick-pill">首辅票拟</span>
                                )}
                                {risksRemonstrance && (
                                  <span
                                    className="remonstrance-pill"
                                    title="东林清议势大，行此策恐遭六科言官封驳弹劾"
                                  >
                                    <AlertTriangle size={10} />
                                    六科封驳
                                  </span>
                                )}
                                <span className="choice-stamp">朱批「{choice.stampText}」</span>
                              </div>
                            </div>
                            <span className="choice-desc">
                              {lockedBySuspicion
                                ? '【圣心多疑锁定】当前猜忌值 ≥ 75，你已难以相信此般宽容之策。'
                                : choice.description}
                            </span>
                          </button>
                        )
                      })}
                  </div>

                  {/* Layer 1: Vermilion Inkwell Free-Form Rescript */}
                  <div className="custom-rescript-box">
                    <div className="custom-rescript-header">
                      <span className="custom-rescript-title">
                        <Feather size={15} />
                        御笔亲批 · 自由朱砂敕旨
                      </span>
                      <span className="seal-stamp seal-stamp-muted" style={{ fontSize: '0.69rem' }}>
                        {aiRescriptOn ? 'AI 司礼监实时转译' : '本地规则解析 · 配 AI 更自由'}
                      </span>
                    </div>

                    <textarea
                      id="input-custom-rescript"
                      className="rescript-textarea"
                      value={rescriptInput}
                      onChange={(e) => setRescriptInput(e.target.value)}
                      placeholder="提朱笔亲批任意圣旨……例如：「准减半拨饷，另着锦衣卫暗查辽饷去向；再谕户部催逼江南富绅捐输！」（严禁凭空生银或现代外挂）"
                      disabled={isRescriptPending}
                    />

                    <div className="rescript-footer">
                      <div className="rescript-hints">
                        {RESCRIPT_INSPIRATIONS.map((hint, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="rescript-hint-chip"
                            onClick={() => setRescriptInput(hint)}
                            disabled={isRescriptPending}
                          >
                            示例：{hint.slice(0, 14)}…
                          </button>
                        ))}
                      </div>

                      <button
                        id="btn-submit-rescript"
                        type="button"
                        className="btn btn-vermilion"
                        disabled={!rescriptInput.trim() || isRescriptPending}
                        onClick={handleCustomSubmit}
                      >
                        {isRescriptPending ? (
                          <>
                            <Loader2 size={15} className="spin" />
                            司礼监誊录中…
                          </>
                        ) : (
                          <>
                            <Sparkles size={15} />
                            御印落批
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </article>
          )
        })() : null}

        {allResolved && (
          <div className="memorial-all-done-strip">
            <CheckCircle2 size={15} color="#63d1a4" />
            <span>本季奏折已尽数批红。可趁机调度【兵部军机 / 户部变法】，或点击右下角「结束本季」结算户部。</span>
          </div>
        )}
      </div>
    </GameWindow>
  )
}
