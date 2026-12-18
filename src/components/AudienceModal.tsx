import {
  Crosshair,
  FastForward,
  Flame,
  Gavel,
  Loader2,
  MessageSquarePlus,
  Send,
  Swords,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isAIConfigured } from '../ai/client'
import {
  audienceEvidence, computeAudienceBreakthroughs, INTERJECTION_TONE_META, previewAudienceTicket,
} from '../ai/courtOrchestrator'
import { orderBlockReason } from '../engine/actions'
import { OFFICE_LABELS } from '../engine/dateUtils'
import type { AudienceBreakthroughDecree, InterjectionTone } from '../engine/types'
import { useGameStore, type AudienceDraft } from '../store/gameStore'
import { MinisterPortrait } from './MinisterPortrait'

const BREAKTHROUGH_KIND_LABELS: Record<AudienceBreakthroughDecree['kind'], string> = {
  confess_seize: '铁证抄没',
  yield_reform: '变法破阻',
  forced_donation: '勒令捐饷',
  sworn_loyalty: '直臣见诚',
}

const SELECTABLE_TONES: InterjectionTone[] = [
  'normal',
  'slam_table',
  'provoke',
  'soothe',
  'whisper_probe',
]

function buildQuickMoves(targetName?: string | null): string[] {
  if (targetName) {
    return [
      `${targetName}！此事朕直问于你，莫要左顾右盼、推诿塞责！`,
      `（冷笑逼视${targetName}）朕早听厂卫递过风声，你方才所奏可敢立状画押？`,
      `（温言赐座）${targetName}且放宽心，把难处与实情一五一十说给朕听。`,
      `诸卿都听见了，${targetName}所言是真是假？谁敢出班与他对质！`,
    ]
  }
  return [
    '朕问尔等，此事究竟是谁误国？莫要互相推诿！',
    '（拍案震怒）太仓无银，边军流血，尔等满朝朱紫就没有半条实策？',
    '（放缓语气）诸卿且说句掏心窝的实话，朕恕尔等无罪。',
    '若要推行此策，殿中何人敢领衔画押、替朕担起清议？',
  ]
}

export function AudienceModal() {
  const activeAudience = useGameStore((s) => s.activeAudience)
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const speakInAudience = useGameStore((s) => s.speakInAudience)
  const triggerAutonomousDebate = useGameStore((s) => s.triggerAutonomousDebate)
  const setAudienceTargetMinister = useGameStore((s) => s.setAudienceTargetMinister)
  const advanceAudienceQueue = useGameStore((s) => s.advanceAudienceQueue)
  const flushAudienceQueue = useGameStore((s) => s.flushAudienceQueue)
  const concludeAudiencePreset = useGameStore((s) => s.concludeAudiencePreset)
  const concludeAudienceBreakthrough = useGameStore((s) => s.concludeAudienceBreakthrough)
  const concludeAudienceFreeform = useGameStore((s) => s.concludeAudienceFreeform)
  const closeAudience = useGameStore((s) => s.closeAudience)

  const [speech, setSpeech] = useState('')
  const [tone, setTone] = useState<InterjectionTone>('normal')
  const [finalDecree, setFinalDecree] = useState('')
  const [prepared, setPrepared] = useState<AudienceDraft | null>(null)
  const prepare = useGameStore(s => s.prepareAudienceFreeform)
  const feedRef = useRef<HTMLDivElement>(null)
  const decreeRow = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (finalDecree.trim()) decreeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [finalDecree, prepared])

  useEffect(() => {
    if (!activeAudience) {
      setSpeech('')
      setFinalDecree('')
      setPrepared(null)
      setTone('normal')
    }
  }, [activeAudience])

  const pendingCount = activeAudience?.pendingQueue?.length ?? 0

  // Staggered live minister speech reveal so the player can read & interrupt mid-debate
  useEffect(() => {
    if (!activeAudience || activeAudience.concluded || pendingCount === 0) return
    const timer = window.setTimeout(() => {
      advanceAudienceQueue()
    }, 820)
    return () => window.clearTimeout(timer)
  }, [activeAudience, pendingCount, advanceAudienceQueue])

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight
    }
  }, [activeAudience?.messages.length, activeAudience?.isThinking])

  if (!activeAudience) return null

  const aiReady = isAIConfigured(aiConfig) && aiConfig.layers.audience
  const canSpeak = !activeAudience.concluded && activeAudience.round <= activeAudience.maxRounds
  const targetId = activeAudience.targetMinisterId ?? null
  const targetMinister = targetId ? game.ministers[targetId] : null
  const evidence = targetId && audienceEvidence(game, activeAudience, targetId)
  const draft = prepared && prepared.game === game && prepared.audience === activeAudience && prepared.text === finalDecree.trim()
    ? prepared : undefined
  const ticket = previewAudienceTicket(game, activeAudience, finalDecree)
  const review = ticket ?? draft
  const hand = typeof ticket === 'object' ? ticket : draft?.result.review
  const tension = activeAudience.courtTension ?? 42
  const stances = activeAudience.ministerStances ?? {}
  const breakthroughs = computeAudienceBreakthroughs(game, activeAudience).filter(b => !orderBlockReason(game, b.actions))
  const isMidDebate = pendingCount > 0
  const quickMoves = buildQuickMoves(targetMinister?.name)

  const handleSendSpeech = async () => {
    if (!speech.trim() || activeAudience.isThinking || !canSpeak) return
    const text = speech.trim()
    setSpeech('')
    await speakInAudience(text, { tone, interrupt: isMidDebate })
  }

  const handleQuickInterrupt = async () => {
    if (activeAudience.isThinking || !canSpeak) return
    const line =
      speech.trim() ||
      (targetMinister
        ? `住口！${targetMinister.name}休要巧言令色，直接回答朕的问题！`
        : '住口！休要在朕面前推诿空谈，给朕说句实话！')
    setSpeech('')
    await speakInAudience(line, { tone: 'slam_table', interrupt: true })
  }

  const handleFinalDecree = async () => {
    if (!finalDecree.trim() || typeof review === 'string' || activeAudience.isThinking || activeAudience.concluded) return
    const text = finalDecree.trim()
    if (!review) {
      setPrepared(await prepare(text))
      return
    }
    await concludeAudienceFreeform(text, draft)
    if (useGameStore.getState().activeAudience?.concluded) setFinalDecree('')
  }

  const tensionLabel =
    tension >= 75 ? '剑拔弩张' : tension >= 52 ? '暗流汹涌' : tension >= 30 ? '各怀机锋' : '尚算平和'

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="乾清宫御前廷议">
      <div className="modal-window modal-window-wide audience-modal-v32">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              乾清宫暖阁 · 御前自由辩论廷议
              {(activeAudience.interruptedCount ?? 0) > 0 && (
                <span className="seal-stamp seal-stamp-solid" style={{ fontSize: '0.67rem', padding: '1px 6px' }}>
                  已拍案插话 {activeAudience.interruptedCount} 次
                </span>
              )}
            </h2>
            <div style={{ fontSize: '0.75rem', color: 'var(--gold-bright)', marginTop: '3px' }}>
              议题：{activeAudience.topic} · 第 {Math.min(activeAudience.round, activeAudience.maxRounds)} /{' '}
              {activeAudience.maxRounds} 轮交锋 · {aiReady ? 'AI 多臣自由辩论中' : '单机动态辩论模式'}
            </div>
          </div>
          <button
            id="btn-close-audience"
            type="button"
            className="btn btn-ghost-dark"
            onClick={closeAudience}
            aria-label="关闭廷议"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Court Tension & Debate Insight Bar */}
          <div className="audience-tension-bar">
            <div className="audience-tension-left">
              <Flame size={14} color={tension >= 72 ? '#f06d5c' : '#e5bc69'} />
              <span>
                殿堂张力：
                <strong style={{ color: tension >= 72 ? '#f06d5c' : 'var(--gold-bright)' }}>
                  {tension}/100（{tensionLabel}）
                </strong>
              </span>
              <div className="audience-tension-track">
                <div
                  className={`stat-bar-fill ${tension >= 72 ? 'fill-vermilion' : tension >= 48 ? 'fill-gold' : 'fill-jade'}`}
                  style={{ width: `${Math.min(100, tension)}%` }}
                />
              </div>
            </div>
            <div className="audience-tension-note">
              {activeAudience.debateSummaryNote ??
                '点击左侧重臣即可「点名靶向质询」，亦可令「纵臣互辩」并随时拍案插话打断！'}
            </div>
          </div>

          <div className="audience-grid">
            {/* Left Roster of Summoned Ministers (Clickable Target Selector + Live Stance & Pressure) */}
            <div className="audience-roster">
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--ink-muted)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>殿前重臣（点击点名逼问）</span>
                {targetId && (
                  <button
                    type="button"
                    className="btn-link-ink"
                    onClick={() => setAudienceTargetMinister(null)}
                  >
                    取消点名
                  </button>
                )}
              </div>

              {activeAudience.participantIds.map((id) => {
                const m = game.ministers[id]
                if (!m) return null
                const isTargeted = targetId === id
                const st = stances[id] ?? { label: '观望圣意', pressure: 30, side: 'neutral' }
                const isBrokenThrough = breakthroughs.some(b => b.ministerId === id)
                const hasRivalHere = activeAudience.participantIds.some(
                  (other) =>
                    other !== id && (m.rivals?.includes(other) || game.ministers[other]?.rivals?.includes(id)),
                )
                return (
                  <button
                    key={id}
                    id={`btn-audience-target-${id}`}
                    type="button"
                    disabled={activeAudience.concluded}
                    onClick={() => setAudienceTargetMinister(isTargeted ? null : id)}
                    className={`roster-card roster-card-btn ${isTargeted ? 'targeted' : ''} ${isBrokenThrough ? 'broken-through' : ''}`}
                  >
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%' }}>
                      <MinisterPortrait ministerId={m.id} name={m.name} size="sm" status={m.status} />
                      <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                          <strong style={{ fontSize: '0.86rem', color: 'var(--ink-primary)' }}>{m.name}</strong>
                          <span className={`stance-pill side-${st.side}`}>{st.label}</span>
                        </div>
                        <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                          {m.office ? OFFICE_LABELS[m.office] : '入值重臣'} · 忠 {m.loyalty} · 廉 {m.integrity}
                        </div>
                      </div>
                    </div>

                    {/* Live Minister Debate Pressure Bar */}
                    <div className="roster-pressure-row">
                      <span>御前承压 {st.pressure}%</span>
                      {isTargeted ? (
                        <span className="roster-target-tag">
                          <Crosshair size={10} /> 点名逼问中
                        </span>
                      ) : hasRivalHere ? (
                        <span style={{ color: '#e88b7d' }}>⚔ 政敌在场</span>
                      ) : null}
                    </div>
                    <div className="stat-bar-track" style={{ height: '5px', width: '100%' }}>
                      <div
                        className={`stat-bar-fill ${st.pressure >= 72 ? 'fill-vermilion' : st.pressure >= 48 ? 'fill-gold' : 'fill-indigo'}`}
                        style={{ width: `${Math.min(100, st.pressure)}%` }}
                      />
                    </div>
                    {isBrokenThrough && (
                      <div className="roster-breakthrough-badge">
                        ⚡ 可下专旨
                      </div>
                    )}
                  </button>
                )
              })}
            </div>

            {/* Right Court Transcript & Interactive Interjection Controls */}
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div ref={feedRef} className="audience-feed">
                {activeAudience.messages.map((msg) => (
                  <div key={msg.id} className={`aud-msg ${msg.role} ${msg.interrupted ? 'interrupted' : ''}`}>
                    <div className="aud-msg-head">
                      <strong style={{ color: msg.role === 'emperor' ? 'var(--vermilion)' : 'var(--gold-pale)' }}>
                        {msg.speakerName}
                      </strong>
                      {msg.speakerTitle && (
                        <span style={{ color: 'var(--ink-muted)' }}>· {msg.speakerTitle}</span>
                      )}
                      {msg.tone && msg.role === 'emperor' && (
                        <span className="seal-stamp" style={{ fontSize: '0.64rem', padding: '0 4px' }}>
                          {INTERJECTION_TONE_META[msg.tone].shortLabel}
                        </span>
                      )}
                      {msg.targetMinisterName && (
                        <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.64rem', padding: '0 4px' }}>
                          点名 {msg.targetMinisterName}
                        </span>
                      )}
                      {msg.mood && (
                        <span style={{ color: 'var(--ochre)', fontStyle: 'italic' }}>（{msg.mood}）</span>
                      )}
                      {msg.interrupted && (
                        <span className="seal-stamp seal-stamp-solid" style={{ fontSize: '0.64rem', padding: '0 4px' }}>
                          遭拍案打断
                        </span>
                      )}
                    </div>
                    <div>{msg.content}</div>
                  </div>
                ))}

                {isMidDebate && !activeAudience.isThinking && (
                  <div className="aud-live-interrupt-strip">
                    <span>
                      <Swords size={13} /> 殿中激辩进行中（尚有 {pendingCount} 位重臣待出班接话）…
                    </span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        id="btn-audience-interrupt-now"
                        type="button"
                        className="btn btn-sm btn-vermilion"
                        onClick={handleQuickInterrupt}
                      >
                        <Zap size={12} />
                        拍案插话打断
                      </button>
                      <button
                        id="btn-audience-flush"
                        type="button"
                        className="btn btn-sm"
                        onClick={flushAudienceQueue}
                      >
                        <FastForward size={12} />
                        全部展开
                      </button>
                    </div>
                  </div>
                )}

                {activeAudience.isThinking && (
                  <div className="aud-msg narrator" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Loader2 size={14} className="spin" />
                    殿中诸臣交换眼色，正斟酌言辞准备出班交锋……
                  </div>
                )}

                {activeAudience.concluded && activeAudience.finalSummary && (
                  <div className="resolved-banner" style={{ marginTop: '6px' }}>
                    <div className="resolved-stamp-mark">廷议定案</div>
                    <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.88rem', lineHeight: 1.75, paddingRight: '86px' }}>
                      {activeAudience.finalSummary}
                    </div>
                  </div>
                )}
              </div>

              {!activeAudience.concluded && (
                <>
                  {/* Speak / Free-Interjection Bar */}
                  {canSpeak && (
                    <div className="audience-interject-panel">
                      {/* Tone Chips + Autonomous Debate Trigger */}
                      <div className="audience-tone-row">
                        <div className="audience-tone-chips" role="radiogroup" aria-label="陛下插话姿态">
                          {SELECTABLE_TONES.map((t) => {
                            const meta = INTERJECTION_TONE_META[t]
                            return (
                              <button
                                key={t}
                                id={`btn-tone-${t}`}
                                type="button"
                                role="radio"
                                aria-checked={tone === t}
                                className={`tone-chip ${tone === t ? 'active' : ''}`}
                                title={meta.hint}
                                disabled={activeAudience.isThinking}
                                onClick={() => setTone(t)}
                              >
                                {meta.label}
                              </button>
                            )
                          })}
                        </div>

                        <button
                          id="btn-audience-autonomous"
                          type="button"
                          className="btn btn-sm btn-gold"
                          disabled={activeAudience.isThinking}
                          title="天子暂不发话，令殿中诸臣自行互相攻讦辩论，期间随时可拍案插话打断"
                          onClick={() => void triggerAutonomousDebate()}
                        >
                          <MessageSquarePlus size={13} />
                          纵臣互辩
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '7px' }}>
                        {evidence && (
                          <button
                            id="btn-audience-confront"
                            type="button"
                            className="btn btn-sm btn-gold"
                            disabled={activeAudience.isThinking || isMidDebate}
                            onClick={() => void speakInAudience(`出示${evidence.exhibit}，当面质证`, { tone: 'slam_table' })}
                          >
                            出示{evidence.exhibit}，当面质证 · {evidence.charge}
                          </button>
                        )}
                        {quickMoves.map((q, i) => (
                          <button
                            key={i}
                            type="button"
                            className="rescript-hint-chip"
                            disabled={activeAudience.isThinking}
                            onClick={() => setSpeech(q)}
                          >
                            {q.slice(0, 17)}…
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          id="input-audience-speech"
                          type="text"
                          className="form-input"
                          style={{ flex: 1 }}
                          value={speech}
                          onChange={(e) => setSpeech(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSendSpeech()
                          }}
                          placeholder={
                            targetMinister
                              ? `以「${INTERJECTION_TONE_META[tone].label}」点名逼问 ${targetMinister.name}（回车发送）…`
                              : `以「${INTERJECTION_TONE_META[tone].label}」自由插话质询诸臣（回车发送）…`
                          }
                          disabled={activeAudience.isThinking}
                        />
                        <button
                          id="btn-audience-send"
                          type="button"
                          className={`btn ${isMidDebate ? 'btn-vermilion' : 'btn-ebony'}`}
                          disabled={!speech.trim() || activeAudience.isThinking}
                          onClick={handleSendSpeech}
                        >
                          {isMidDebate ? <Zap size={14} /> : <Send size={14} />}
                          {isMidDebate ? '插话打断' : '御前发问'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Final Ruling / Decree Box */}
                  <div
                    style={{
                      padding: '10px 13px',
                      background: 'rgba(159, 43, 34, 0.08)',
                      border: '1px solid var(--vermilion-border)',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: 'var(--vermilion)',
                        marginBottom: '7px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Gavel size={14} />
                      御前拍板 · 当庭圣裁定案
                    </div>

                    {breakthroughs.length > 0 ? (
                      <div className="audience-breakthrough-box">
                        <div className="audience-breakthrough-head">
                          <span>⚡ 御前破防红利 · 趁势圣裁</span>
                          <span className="audience-breakthrough-count">
                            已解锁 {breakthroughs.length} 项
                          </span>
                        </div>
                        <div className="audience-breakthrough-list">
                          {breakthroughs.map((b) => (
                            <button
                              key={b.id}
                              id={`btn-audience-breakthrough-${b.id}`}
                              type="button"
                              className={`choice-btn audience-breakthrough-btn kind-${b.kind}`}
                              disabled={activeAudience.isThinking}
                              onClick={() => concludeAudienceBreakthrough(b)}
                            >
                              <div className="choice-top-row">
                                <span className="choice-label" style={{ fontSize: '0.83rem' }}>
                                  {b.label}
                                </span>
                                <span className={`breakthrough-kind-tag kind-${b.kind}`}>
                                  {BREAKTHROUGH_KIND_LABELS[b.kind]}
                                </span>
                              </div>
                              <span className="choice-desc">
                                {b.description}
                                {b.kind !== 'confess_seize' && '每人每项本季限一次。'}
                                {activeAudience.sourceMemorialId && !b.resolvesPetition && '另下此旨，原折留待另议。'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {tension >= 45 && !breakthroughs.some(b => b.kind === 'confess_seize') && (
                      <div className="audience-breakthrough-hint">
                        <Zap size={12} />
                        <span>
                          抄没须有本人罪证。先密查取证，再点名涉案者当面质证，听完本人供词方可画押。
                        </span>
                      </div>
                    )}

                    {activeAudience.fallbackDecrees.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '8px' }}>
                        {activeAudience.fallbackDecrees.map((d, idx) => (
                          <button
                            key={idx}
                            id={`btn-audience-decree-${idx}`}
                            type="button"
                            className="choice-btn"
                            style={{ padding: '7px 10px' }}
                            disabled={activeAudience.isThinking}
                            onClick={() => concludeAudiencePreset(idx)}
                          >
                            <div className="choice-top-row">
                              <span className="choice-label" style={{ fontSize: '0.83rem' }}>
                                {d.label}
                              </span>
                            </div>
                            <span className="choice-desc">{d.description}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {review && (
                      <div className="rescript-review" role="status" aria-live="polite">
                        {typeof review === 'string' ? <p>{review}</p> : (
                          <>
                            <strong>司礼监复诵 · 尚未落印</strong>
                            <ul>{review.instructions.map((line, i) => <li key={i}>{line}</li>)}</ul>
                            <p>{hand?.auditOnly ? '本次只查不判，原折保留。' : hand
                              ? '手批另耗 1 政令点，刚愎 +3，寒心 +4，东林满意 -4。' : '确认前可改写，尚未执行。'}</p>
                          </>
                        )}
                      </div>
                    )}
                    <div ref={decreeRow} style={{ display: 'flex', gap: '8px' }}>
                      <input
                        id="input-audience-final-decree"
                        maxLength={180}
                        type="text"
                        className="form-input"
                        style={{ flex: 1, borderColor: 'var(--vermilion-border)' }}
                        value={finalDecree}
                        onChange={(e) => { setPrepared(null); setFinalDecree(e.target.value) }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void handleFinalDecree()
                        }}
                        placeholder={activeAudience.sourceMemorialId ? "直接下旨，或输入「先密查」支内帑 8 万两，阅报后再断" : "亲口下达圣裁，结束本场廷议…"}
                        disabled={activeAudience.isThinking}
                      />
                      <button
                        id="btn-audience-conclude"
                        type="button"
                        className="btn btn-vermilion"
                        disabled={!finalDecree.trim() || typeof review === 'string' || activeAudience.isThinking}
                        onClick={handleFinalDecree}
                      >
                        {review && typeof review !== 'string' ? '确认落印' : '拟旨核对'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={closeAudience}>
            {activeAudience.concluded ? '退朝回御案' : '暂离暖阁'}
          </button>
        </div>
      </div>
    </div>
  )
}
