import {
  AlertTriangle,
  CheckCircle2,
  Feather,
  Flame,
  Link2,
  Loader2,
  Lock,
  MessageSquareQuote,
  RotateCcw,
  Scale,
  ScrollText,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isAIConfigured } from '../ai/client'
import type { RescriptReview } from '../ai/rescriptReview'
import { soundEngine } from '../audio/soundEngine'
import {
  choiceBlockReason, deskChoices, evaluateCabinetDraft, getAuditVerdict, staleMemorialReason, withdrawObsoletePetition,
} from '../engine/cabinetDraft'
import { fundingPreview } from '../engine/fundingPreview'
import { chainDuration } from '../engine/eventChains'
import { pendingPetitionCount } from '../engine/quarter'
import { summarizeChoiceDirectionTags } from '../engine/telemetry'
import type { FactionId, MemorialChoice, RemonstranceResolutionMode } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { JointReview } from './JointReview'
import { GameWindow } from './GameWindow'
import { MinisterPortrait } from './MinisterPortrait'

const FACTION_BADGE: Record<FactionId, string> = {
  donglin: '东林士林',
  eunuch: '厂卫阉党',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

const RESCRIPT_INSPIRATIONS = [
  '先密查',
  '发朕内帑贴补急需，切勿加派苦我百姓！',
]

export function MemorialDesk() {
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const selectedMemorialId = useGameStore((s) => s.selectedMemorialId)
  const selectMemorial = useGameStore((s) => s.selectMemorial)
  const auditMemorial = useGameStore((s) => s.auditMemorial)
  const pendingRemonstrance = useGameStore((s) => s.pendingRemonstrance)
  const requestResolveMemorialChoice = useGameStore((s) => s.requestResolveMemorialChoice)
  const resolveRemonstrance = useGameStore((s) => s.resolveRemonstrance)
  const cancelRemonstrance = useGameStore((s) => s.cancelRemonstrance)
  const prepareCustomRescript = useGameStore((s) => s.prepareCustomRescript)
  const submitCustomRescript = useGameStore((s) => s.submitCustomRescript)
  const openMemorialAudience = useGameStore((s) => s.openMemorialAudience)
  const isRescriptPending = useGameStore((s) => s.isRescriptPending)
  const isPregeneratingMemorial = useGameStore((s) => s.isPregeneratingMemorial)

  const [rescriptInput, setRescriptInput] = useState('')
  const reviewFooter = useRef<HTMLDivElement>(null)
  const [review, setReview] = useState<RescriptReview | null>(null)
  const runId = useGameStore((s) => s.runId)
  const [freshStampedId, setFreshStampedId] = useState<string | null>(null)
  const autoAdvanceTimerRef = useRef<number | null>(null)
  const remonstrancePanelRef = useRef<HTMLDivElement | null>(null)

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

  const draft = review && review.target === activeMemorial && review.runId === runId &&
    review.text === rescriptInput.trim() ? review : null

  useEffect(() => {
    setReview(null)
    setRescriptInput('')
  }, [activeMemorial?.id, runId])

  useEffect(() => {
    if (draft) reviewFooter.current?.scrollIntoView({ block: 'nearest' })
  }, [draft])

  const stale = activeMemorial && !activeMemorial.resolved && staleMemorialReason(game, activeMemorial)
  const activeRemonstrance =
    !stale && activeMemorial && pendingRemonstrance && pendingRemonstrance.memorialId === activeMemorial.id
      ? pendingRemonstrance
      : null

  useEffect(() => {
    if (activeRemonstrance) {
      remonstrancePanelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
    }
  }, [activeRemonstrance])

  const resolvedCount = game.memorials.filter((m) => m.resolved).length
  const totalCount = game.memorials.length
  const unresolvedCount = pendingPetitionCount(game)
  const staleCount = totalCount - resolvedCount - unresolvedCount
  const allResolved = totalCount > 0 && unresolvedCount === 0
  const aiRescriptOn = isAIConfigured(aiConfig) && aiConfig.layers.rescript

  const scheduleNextUnresolved = (resolvedId: string) => {
    clearAutoAdvance()
    setFreshStampedId(resolvedId)
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      const current = useGameStore.getState().game
      const curSelected = useGameStore.getState().selectedMemorialId
      if (curSelected !== resolvedId) return
      const nextUnresolved = current.memorials.find(m => !m.resolved && m.id !== resolvedId && !staleMemorialReason(current, m))
      if (nextUnresolved) {
        soundEngine.play('paper')
        selectMemorial(nextUnresolved.id)
      }
    }, 950)
  }

  const handleSelectTab = (id: string) => {
    clearAutoAdvance()
    if (id !== activeMemorial?.id) {
      if (pendingRemonstrance) {
        cancelRemonstrance()
      }
      soundEngine.play('paper')
    } else if (pendingRemonstrance && pendingRemonstrance.memorialId !== id) {
      cancelRemonstrance()
    }
    selectMemorial(id)
  }

  const handleResolveChoice = (memorialId: string, choice: MemorialChoice) => {
    const resolvedNow = requestResolveMemorialChoice(memorialId, choice)
    if (resolvedNow) {
      scheduleNextUnresolved(memorialId)
    }
  }

  const handleRemonstranceAction = (mode: RemonstranceResolutionMode) => {
    if (!activeMemorial) return
    const resolvedNow = resolveRemonstrance(mode)
    if (resolvedNow) {
      scheduleNextUnresolved(activeMemorial.id)
    }
  }

  const handleCustomSubmit = async () => {
    if (!activeMemorial || !rescriptInput.trim() || isRescriptPending) return
    const text = rescriptInput.trim()
    const targetId = activeMemorial.id
    if (!draft) {
      const prepared = await prepareCustomRescript(targetId, text)
      if (prepared && useGameStore.getState().selectedMemorialId === targetId) setReview(prepared)
      return
    }
    await submitCustomRescript(targetId, text, draft)
    setReview(null)
    const latest = useGameStore.getState()
    if (latest.runId !== runId || latest.selectedMemorialId !== targetId) return
    const updated = latest.game.memorials.find((m) => m.id === targetId)
    if (updated?.resolved) {
      setRescriptInput('')
      scheduleNextUnresolved(targetId)
    } else if (draft.keepOpen && updated !== activeMemorial) {
      setRescriptInput('')
    } else if (draft.auditOnly && updated?.audited) {
      setRescriptInput('')
      requestAnimationFrame(() => document.querySelector('.audit-report-box')?.scrollIntoView({ block: 'center' }))
    }
  }

  return (
    <GameWindow
      id="memorial"
      title="乾清宫 · 御案奏折"
      subtitle={`本季已办 ${resolvedCount}/${totalCount} 卷${staleCount ? ' · 失效 ' + staleCount + ' 卷' : ''} · ${
        isPregeneratingMemorial
          ? 'AI 正在后台拟定下季密奏…'
          : aiRescriptOn
            ? 'AI 司礼监直译已就绪'
            : '单机规则解析模式'
      }`}
      icon={<ScrollText size={16} />}
      badge={
        allResolved ? (
          <span className="gw-pill jade">无待批奏折</span>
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
                      {m.chosenLabel === withdrawObsoletePetition.stampText ? '已撤回' : '已批红'}
                    </span>
                  ) : staleMemorialReason(game, m) ? (
                    <span className="seal-stamp seal-stamp-muted" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      已失效
                    </span>
                  ) : pendingRemonstrance?.memorialId === m.id ? (
                    <span className="seal-stamp seal-stamp-solid" style={{ padding: '0px 5px', fontSize: '0.67rem' }}>
                      六科封驳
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
          const suggested = activeMemorial.choices.find(c => c.id === draftAdvice.recommendedChoiceId)
          const auditVerdict = activeMemorial.audited ? getAuditVerdict(activeMemorial) : null
          const visibleChoices = deskChoices(game, activeMemorial).filter((c) => {
            if (c.id.endsWith('_liaodong_empty') && choiceBlockReason(game, activeMemorial, c)) return false
            if (c.requiresAudited && !activeMemorial.audited) return false
            if (c.requiresHighSuspicion && game.emperor.suspicion < 62) return false
            return true
          })
          const hasUnlockedAuditChoice =
            activeMemorial.audited && visibleChoices.some((c) => Boolean(c.requiresAudited))
          const senderMinister = game.ministers[activeMemorial.senderId]
          const linkedChain = activeMemorial.chainMeta
            ? (game.activeEventChains ?? []).find((c) => c.id === activeMemorial.chainMeta?.chainId)
            : undefined
          return (
          <article key={activeMemorial.id} className="memorial-sheet paper-surface">
            <div className="memorial-sheet-inner">
              <div className="memorial-head">
                <div className="memorial-head-with-portrait">
                  {senderMinister && activeMemorial.senderName.includes(senderMinister.name) && (
                    <MinisterPortrait
                      ministerId={activeMemorial.senderId}
                      name={activeMemorial.senderName}
                      size="md"
                      status={senderMinister.status}
                    />
                  )}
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
                  {linkedChain?.reviews?.length ? (
                    <details className="event-chain-history-item">
                      <summary>
                        历时 {chainDuration(linkedChain, activeMemorial.turn)} 季 · 退回复核 {linkedChain.reviews.filter(r => r.kind === 'return').length} 次 · 展阅候裁记录
                      </summary>
                      {linkedChain.reviews.map(r => (
                        <div key={r.turn}>第 {r.stage} 回 · {r.note}</div>
                      ))}
                    </details>
                  ) : null}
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
                      此为首回。退回复核仍奏本回，撤案则不再续奏。
                    </div>
                  )}
                </div>
              )}

              <p className="memorial-body-text">{activeMemorial.content}</p>
              {activeMemorial.choices.some(c => c.id === 'hon_fis_donate') && (
                <p className="choice-desc funding-line">
                  户部现账 · 太仓现有 {game.fiscal.taicang} 万两，内帑现有 {game.fiscal.neitang} 万两。
                </p>
              )}

              {/* Secret Audit & Platform Audience Actions */}
              {!activeMemorial.resolved && !stale && (
                <div className="memorial-tools-row">
                  <button
                    id="btn-secret-audit"
                    type="button"
                    className="btn btn-sm btn-paper"
                    disabled={activeMemorial.audited || game.fiscal.neitang < 8}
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

              {(!stale || activeMemorial.counterReports) && <JointReview key={activeMemorial.id} memorial={activeMemorial} />}

              {/* East Depot Crimson Secret Audit Dossier */}
              {activeMemorial.audited && auditVerdict && (
                <div className="audit-report-box" role="region" aria-label="东厂朱红密报">
                  <div className="audit-report-header">
                    <div className="audit-report-title">
                      <Search size={14} />
                      东厂锦衣卫 · 朱红暗访密折
                    </div>
                    <span className={`audit-verdict-badge tone-${auditVerdict.tone}`}>
                      {auditVerdict.label}
                    </span>
                  </div>
                  <div className={`audit-verdict-detail tone-${auditVerdict.tone}`}>
                    {auditVerdict.detail}
                  </div>
                  <p className="audit-report-text">{activeMemorial.auditReport}</p>
                  {hasUnlockedAuditChoice && !activeMemorial.resolved && (
                    <div className="audit-unlock-banner">
                      <ShieldAlert size={13} />
                      <span>已解锁雷霆诛心签条 · 可凭东厂铁证直击要害，且不受六科封驳阻挠</span>
                    </div>
                  )}
                </div>
              )}

              {/* Resolved Stamp OR Cabinet Draft Slips + Custom Vermilion Rescript */}
              {activeMemorial.resolved ? (
                <div className={`resolved-banner ${freshStampedId === activeMemorial.id ? 'just-stamped' : ''}`}>
                  <div
                    className={`resolved-stamp-mark ${freshStampedId === activeMemorial.id ? 'stamp-slam' : ''}`}
                  >
                    {activeMemorial.chosenLabel === withdrawObsoletePetition.stampText ? '旧折已撤' : '御批已行'}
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
                  <div className={`cabinet-draft-ribbon ${draftAdvice.personalBiasNote ? 'has-bias' : ''}`}>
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
                      {suggested && !stale && !activeMemorial.resolved && (
                        <button type="button" className="rescript-hint-chip" disabled={isRescriptPending}
                          onClick={() => {
                            setReview(null)
                            setRescriptInput(suggested.stampText)
                            document.getElementById('input-custom-rescript')?.focus()
                          }}>将原签带入御笔</button>
                      )}
                      {draftAdvice.personalBiasNote && (
                        <div className="cabinet-bias-note" role="note" aria-label="首辅门户私心提示">
                          <span className="cabinet-bias-tag">
                            <Scale size={11} />
                            门户私心
                          </span>
                          <span className="cabinet-bias-text">{draftAdvice.personalBiasNote}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Phase 4A Interactive Six-Office Scrutiny Remonstrance Confrontation Panel */}
                  {activeRemonstrance && (
                    <div
                      ref={remonstrancePanelRef}
                      className="remonstrance-panel"
                      role="alertdialog"
                      aria-label="六科给事中封还诏书"
                    >
                      <div className="remonstrance-panel-header">
                        <div className="remonstrance-panel-title">
                          <ShieldAlert size={15} />
                          <span>六科给事中 · 封还诏书</span>
                          <span className="remonstrance-censor-tag">
                            {activeRemonstrance.censorTitle}
                          </span>
                        </div>
                        <span className="remonstrance-influence-badge">
                          东林势力 {activeRemonstrance.donglinInfluence}
                        </span>
                      </div>

                      <div className="remonstrance-target-row">
                        遭封驳待发原旨：
                        <strong>{activeRemonstrance.choice.label}</strong>
                        <span className="choice-stamp">
                          朱批「{activeRemonstrance.choice.stampText}」
                        </span>
                      </div>

                      <blockquote className="remonstrance-speech">
                        「{activeRemonstrance.censorSpeech}」
                      </blockquote>

                      <div
                        className={`remonstrance-secretary-stance ${
                          activeRemonstrance.secretarySupportsChoice ? 'support' : 'neutral'
                        }`}
                      >
                        <Scale size={13} />
                        <span>
                          首辅{activeRemonstrance.secretaryName}：
                          {activeRemonstrance.secretarySupportsChoice
                            ? '首辅亦赞此策，强压阻力减半（中旨强压仅损威望 -2）'
                            : '首辅未附此策，强压恐损威望（中旨强压将损威望 -4）'}
                        </span>
                      </div>

                      <div className="remonstrance-actions-grid">
                        <button
                          id="btn-remonstrance-revise"
                          type="button"
                          className="remonstrance-action-btn tone-revise"
                          onClick={() => handleRemonstranceAction('revise')}
                        >
                          <span className="remonstrance-action-head">
                            <RotateCcw size={13} />
                            发还内阁改票
                          </span>
                          <span className="remonstrance-action-meta">
                            东林满意+5 · 寒心-3 · 威望-2 · 保留奏折重选
                          </span>
                        </button>

                        <button
                          id="btn-remonstrance-audience"
                          type="button"
                          className="remonstrance-action-btn tone-audience"
                          onClick={() => handleRemonstranceAction('audience')}
                        >
                          <span className="remonstrance-action-head">
                            <MessageSquareQuote size={13} />
                            召入乾清宫廷议
                          </span>
                          <span className="remonstrance-action-meta">
                            免费开启平台廷议，召首辅与言官公决是非
                          </span>
                        </button>

                        <button
                          id="btn-remonstrance-force"
                          type="button"
                          className="remonstrance-action-btn tone-force"
                          onClick={() => handleRemonstranceAction('force')}
                        >
                          <span className="remonstrance-action-head">
                            <AlertTriangle size={13} />
                            中旨强压照行
                          </span>
                          <span className="remonstrance-action-meta">
                            强行原旨 · 威望-{activeRemonstrance.secretarySupportsChoice ? 2 : 4} · 刚愎+5 · 东林满意-6 · 寒心+4
                          </span>
                        </button>

                        <button
                          id="btn-remonstrance-cane"
                          type="button"
                          className="remonstrance-action-btn tone-cane"
                          onClick={() => handleRemonstranceAction('cane')}
                        >
                          <span className="remonstrance-action-head">
                            <Flame size={13} />
                            午门廷杖言官
                          </span>
                          <span className="remonstrance-action-meta">
                            强行原旨且威慑言路 · 东林势力-6 · 威望+3 · 寒心+12
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="choices-section-label">
                    {stale ? '原议失效 · 请撤回旧折' : activeRemonstrance ? '内阁票拟签条 · 请先决断上方六科封驳' : '内阁票拟签条 · 伏乞圣裁'}
                  </div>
                  <div className="choices-list">
                    {visibleChoices.map((choice) => {
                      const blocked = choiceBlockReason(game, activeMemorial, choice)
                      const isSecretaryPick = draftAdvice.recommendedChoiceId === choice.id
                      const isPendingChoice = activeRemonstrance?.choice.id === choice.id
                      const risksRemonstrance =
                        draftAdvice.remonstranceChoiceIds.includes(choice.id) &&
                        !choice.requiresAudited
                      return (
                        <button
                          key={choice.id}
                          id={`choice-${choice.id}`}
                          type="button"
                          disabled={Boolean(blocked) || isRescriptPending || Boolean(activeRemonstrance)}
                          className={`choice-btn tone-${choice.tone} ${isSecretaryPick ? 'cabinet-recommended' : ''} ${
                            choice.requiresAudited ? 'audit-unlocked' : ''
                          } ${isPendingChoice ? 'remonstrance-pending' : ''}`}
                          onClick={() => handleResolveChoice(activeMemorial.id, choice)}
                        >
                          <div className="choice-top-row">
                            <span className="choice-label">
                              {blocked && <Lock size={13} style={{ marginRight: 5 }} />}
                              {choice.label}
                            </span>
                            <div className="choice-badges-right">
                              {choice.requiresAudited && (
                                <span
                                  className="audit-unlock-pill"
                                  title="凭东厂暗访铁证解锁的雷霆诛心签条，直击要害且免遭六科封驳"
                                >
                                  <ShieldAlert size={10} />
                                  东厂铁证解锁
                                </span>
                              )}
                              {isSecretaryPick && (
                                <span className="cabinet-pick-pill">首辅票拟</span>
                              )}
                              {risksRemonstrance && (
                                <span
                                  className="remonstrance-pill"
                                  title="东林清议势大，行此策将遭六科言官封还诏书，需御前决断"
                                >
                                  <AlertTriangle size={10} />
                                  六科封驳
                                </span>
                              )}
                              <span className="choice-stamp">朱批「{choice.stampText}」</span>
                            </div>
                          </div>
                          <span className="choice-desc">
                            {blocked || choice.description}
                          </span>
                          {(!blocked || blocked.startsWith('太仓无银')) && fundingPreview(game, choice.actions).map((line, i) =>
                            <span className="choice-desc funding-line" key={i}>{line}</span>
                          )}
                          {!blocked && (() => {
                            const dirTags = summarizeChoiceDirectionTags(choice.actions)
                            if (dirTags.length === 0) return null
                            return (
                              <div className="choice-direction-row" aria-label="预估影响方向">
                                {dirTags.map((tag) => (
                                  <span key={tag.key} className={`dir-tag tone-${tag.tone}`}>
                                    {tag.label} {tag.symbol}
                                  </span>
                                ))}
                              </div>
                            )
                          })()}
                        </button>
                      )
                    })}
                  </div>

                  {/* Layer 1: Vermilion Inkwell Free-Form Rescript (1B: Direct Imperial Decree privilege) */}
                  {!stale && <div className="custom-rescript-box">
                    <div className="custom-rescript-header">
                      <span className="custom-rescript-title">
                        <Feather size={15} />
                        御笔亲批 · 司礼监拟旨
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          className="seal-stamp"
                          style={{ fontSize: '0.69rem' }}
                          title={draft?.auditOnly ? "只查不结，原折留待裁决" : "手批另耗 1 政令点，刚愎 +3、寒心 +4、东林满意 -4"}
                        >
                          {draft?.auditOnly ? '密查 · 内帑 8 万两' : '手批另耗 1 政令点'}
                        </span>
                        <span className="seal-stamp seal-stamp-muted" style={{ fontSize: '0.69rem' }}>
                          {(draft ? draft.result.usedAI : aiRescriptOn) ? 'AI 转译' : '本地拟办'}
                        </span>
                      </div>
                    </div>

                    <textarea
                      id="input-custom-rescript"
                      className="rescript-textarea"
                      maxLength={180}
                      value={rescriptInput}
                      onChange={(e) => { setReview(null); setRescriptInput(e.target.value) }}
                      placeholder="写下旨意，先看司礼监如何拟办。可写「先密查」，或照录本折签条上的朱批。"
                      disabled={isRescriptPending}
                    />

                    {draft && (
                      <div className="rescript-review" role="status" aria-live="polite">
                        <strong>司礼监复诵 · 尚未落印</strong>
                        {draft.result.errorNote && <p>未能接通司礼监，以下按本地规则拟办。</p>}
                        <ul>{draft.instructions.map((line, i) => <li key={i}>{line}</li>)}</ul>
                        <p>{draft.auditOnly
                          ? '只呈密报，原折留待裁决。不耗政令点，猜忌 +5，东林满意 -6。'
                          : '手批另耗 1 政令点，刚愎 +3，寒心 +4，东林满意 -4。'}</p>
                      </div>
                    )}
                    <div className="rescript-footer" ref={reviewFooter}>
                      {draft ? (
                        <button type="button" className="rescript-hint-chip" onClick={() => {
                          setReview(null)
                          document.getElementById('input-custom-rescript')?.focus()
                        }}>改拟</button>
                      ) : <div className="rescript-hints">
                        {(activeMemorial.chainMeta ? ['退回复核', '撤案不再追究'] : RESCRIPT_INSPIRATIONS).map((hint, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="rescript-hint-chip"
                            onClick={() => setRescriptInput(hint)}
                            disabled={isRescriptPending}
                          >
                            示例：{hint}
                          </button>
                        ))}
                      </div>}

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
                            {!draft ? '请司礼监拟旨' : draft.auditOnly ? '遣东厂密查'
                              : draft.keepOpen ? '另旨办理，保留原折' : '确认落印'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>}
                </>
              )}
            </div>
          </article>
          )
        })() : null}

        {allResolved && (
          <div className="memorial-all-done-strip">
            <CheckCircle2 size={15} color="#63d1a4" />
            <span>本季已无待批奏折。{staleCount > 0 && '失效旧折不计积压。'}可调度兵部军机、户部变法，或点击右下角「结束本季」。</span>
          </div>
        )}
      </div>
    </GameWindow>
  )
}
