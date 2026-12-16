import { Gavel, Loader2, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isAIConfigured } from '../ai/client'
import { OFFICE_LABELS } from '../engine/dateUtils'
import { useGameStore } from '../store/gameStore'
import { MinisterPortrait } from './MinisterPortrait'

const QUICK_MOVES = [
  '朕问尔等，此事究竟是谁误国？莫要互相推诿！',
  '（拍案震怒）太仓无银，边军流血，尔等满朝朱紫就没有半条实策？',
  '（放缓语气）诸卿且说句掏心窝的实话，朕恕尔等无罪。',
  '若要推行此策，殿中何人敢领衔画押、替朕担起清议？',
]

export function AudienceModal() {
  const activeAudience = useGameStore((s) => s.activeAudience)
  const game = useGameStore((s) => s.game)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const speakInAudience = useGameStore((s) => s.speakInAudience)
  const concludeAudiencePreset = useGameStore((s) => s.concludeAudiencePreset)
  const concludeAudienceFreeform = useGameStore((s) => s.concludeAudienceFreeform)
  const closeAudience = useGameStore((s) => s.closeAudience)

  const [speech, setSpeech] = useState('')
  const [finalDecree, setFinalDecree] = useState('')
  const feedRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight
    }
  }, [activeAudience?.messages.length, activeAudience?.isThinking])

  if (!activeAudience) return null

  const aiReady = isAIConfigured(aiConfig) && aiConfig.layers.audience
  const canSpeak = !activeAudience.concluded && activeAudience.round <= activeAudience.maxRounds

  const handleSendSpeech = async () => {
    if (!speech.trim() || activeAudience.isThinking || !canSpeak) return
    const text = speech.trim()
    setSpeech('')
    await speakInAudience(text)
  }

  const handleFinalDecree = async () => {
    if (!finalDecree.trim() || activeAudience.isThinking || activeAudience.concluded) return
    const text = finalDecree.trim()
    setFinalDecree('')
    await concludeAudienceFreeform(text)
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="乾清宫御前廷议">
      <div className="modal-window modal-window-wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">乾清宫暖阁 · 平台召对廷议</h2>
            <div style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', marginTop: '3px' }}>
              议题：{activeAudience.topic} · 第 {Math.min(activeAudience.round, activeAudience.maxRounds)} /{' '}
              {activeAudience.maxRounds} 轮交锋 · {aiReady ? 'AI 多臣实时扮演中' : '单机剧本/规则模式'}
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
          <div className="audience-grid">
            {/* Left Roster of Summoned Ministers */}
            <div className="audience-roster">
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                殿前侍立重臣（{activeAudience.participantIds.length} 人）
              </div>
              {activeAudience.participantIds.map((id) => {
                const m = game.ministers[id]
                if (!m) return null
                return (
                  <div key={id} className="roster-card">
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <MinisterPortrait ministerId={m.id} name={m.name} size="sm" status={m.status} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                          <strong style={{ fontSize: '0.88rem' }}>{m.name}</strong>
                          <span className="seal-stamp seal-stamp-muted" style={{ fontSize: '0.68rem', padding: '1px 5px' }}>
                            {m.office ? OFFICE_LABELS[m.office] : '入值重臣'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
                          能力 {m.ability} · 廉洁 {m.integrity} · 忠诚 {m.loyalty}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)', marginTop: '5px', lineHeight: 1.45 }}>
                      {m.personality}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Right Court Transcript & Controls */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div ref={feedRef} className="audience-feed">
                {activeAudience.messages.map((msg) => (
                  <div key={msg.id} className={`aud-msg ${msg.role}`}>
                    <div className="aud-msg-head">
                      <strong style={{ color: msg.role === 'emperor' ? 'var(--vermilion)' : 'var(--gold-pale)' }}>
                        {msg.speakerName}
                      </strong>
                      {msg.speakerTitle && (
                        <span style={{ color: 'var(--ink-muted)' }}>· {msg.speakerTitle}</span>
                      )}
                      {msg.mood && (
                        <span style={{ color: 'var(--ochre)', fontStyle: 'italic' }}>（{msg.mood}）</span>
                      )}
                    </div>
                    <div>{msg.content}</div>
                  </div>
                ))}

                {activeAudience.isThinking && (
                  <div className="aud-msg narrator" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Loader2 size={14} />
                    殿中诸臣面面相觑，正斟酌言辞准备出班奏对……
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
                  {/* Speak / Interrogate Bar */}
                  {canSpeak && (
                    <div style={{ marginBottom: '12px' }}>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '7px' }}>
                        {QUICK_MOVES.map((q, i) => (
                          <button
                            key={i}
                            type="button"
                            className="rescript-hint-chip"
                            disabled={activeAudience.isThinking}
                            onClick={() => setSpeech(q)}
                          >
                            {q.slice(0, 15)}…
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
                          placeholder="陛下开口质询、施压或点名逼问某臣（回车发送）…"
                          disabled={activeAudience.isThinking}
                        />
                        <button
                          id="btn-audience-send"
                          type="button"
                          className="btn btn-ebony"
                          disabled={!speech.trim() || activeAudience.isThinking}
                          onClick={handleSendSpeech}
                        >
                          <Send size={14} />
                          御前发问
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Final Ruling / Decree Box */}
                  <div
                    style={{
                      padding: '12px 14px',
                      background: 'rgba(159, 43, 34, 0.06)',
                      border: '1px solid var(--vermilion-border)',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: 'var(--vermilion)',
                        marginBottom: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Gavel size={14} />
                      御前拍板 · 当庭圣裁定案
                    </div>

                    {activeAudience.fallbackDecrees.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                        {activeAudience.fallbackDecrees.map((d, idx) => (
                          <button
                            key={idx}
                            id={`btn-audience-decree-${idx}`}
                            type="button"
                            className="choice-btn"
                            style={{ padding: '8px 11px' }}
                            disabled={activeAudience.isThinking}
                            onClick={() => concludeAudiencePreset(idx)}
                          >
                            <div className="choice-top-row">
                              <span className="choice-label" style={{ fontSize: '0.85rem' }}>
                                {d.label}
                              </span>
                            </div>
                            <span className="choice-desc">{d.description}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        id="input-audience-final-decree"
                        type="text"
                        className="form-input"
                        style={{ flex: 1, borderColor: 'var(--vermilion-border)' }}
                        value={finalDecree}
                        onChange={(e) => setFinalDecree(e.target.value)}
                        placeholder="或亲口下达任意最终圣裁，结束本场廷议并立即落盘生效…"
                        disabled={activeAudience.isThinking}
                      />
                      <button
                        id="btn-audience-conclude"
                        type="button"
                        className="btn btn-vermilion"
                        disabled={!finalDecree.trim() || activeAudience.isThinking}
                        onClick={handleFinalDecree}
                      >
                        拍板圣裁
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
