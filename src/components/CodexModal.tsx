import { Award, BookMarked, Lock, ScrollText, Trophy, Users, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  ACHIEVEMENT_RARITY_LABELS,
  ACHIEVEMENTS_CATALOG,
  ENDING_TIER_LABELS,
  ENDINGS_CATALOG,
  type AchievementRarity,
  type EndingTier,
} from '../data/codexCatalog'
import { createInitialMinisters } from '../data/ministers'
import { formatImperialDate, OFFICE_LABELS } from '../engine/dateUtils'
import type { FactionId } from '../engine/types'
import { useCodexStore } from '../store/codexStore'
import { useGameStore } from '../store/gameStore'
import { MinisterPortrait } from './MinisterPortrait'

type CodexTab = 'endings' | 'ministers' | 'achievements'
type FactionFilter = 'all' | FactionId

const FACTION_LABELS: Record<FactionId, string> = {
  donglin: '东林党',
  eunuch: '厂卫阉党',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

function getTierStampClass(tier: EndingTier): string {
  switch (tier) {
    case 'triumph':
      return 'seal-stamp seal-stamp-jade'
    case 'secret':
      return 'seal-stamp seal-stamp-gold'
    case 'bittersweet':
      return 'seal-stamp seal-stamp-muted'
    case 'satire':
      return 'seal-stamp seal-stamp-muted'
    case 'tragic':
      return 'seal-stamp'
  }
}

function getRarityStampClass(rarity: AchievementRarity): string {
  switch (rarity) {
    case 'legendary':
      return 'seal-stamp seal-stamp-gold'
    case 'rare':
      return 'seal-stamp seal-stamp-jade'
    case 'common':
      return 'seal-stamp seal-stamp-muted'
  }
}

export function CodexModal() {
  const showCodex = useGameStore((s) => s.showCodex)
  const setShowCodex = useGameStore((s) => s.setShowCodex)
  const codex = useCodexStore((s) => s.codex)

  const [tab, setTab] = useState<CodexTab>('endings')
  const [factionFilter, setFactionFilter] = useState<FactionFilter>('all')

  const ministersById = useMemo(() => createInitialMinisters(), [])
  const allMinisters = useMemo(() => Object.values(ministersById), [ministersById])

  const encounteredSet = useMemo(
    () => new Set(codex.encounteredMinisterIds),
    [codex.encounteredMinisterIds],
  )
  const unlockedAchSet = useMemo(
    () => new Set(codex.unlockedAchievements),
    [codex.unlockedAchievements],
  )

  if (!showCodex) return null

  const unlockedEndingsCount = Object.keys(codex.unlockedEndings).length
  const encounteredCount = allMinisters.filter((m) => encounteredSet.has(m.id)).length
  const filteredMinisters =
    factionFilter === 'all'
      ? allMinisters
      : allMinisters.filter((m) => m.faction === factionFilter)

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="大明档案馆 · 帝王图鉴">
      <div className="modal-window modal-window-wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
              <BookMarked size={18} color="#e5c171" />
              大明档案馆 · 帝王图鉴
            </h2>
            <div style={{ fontSize: '0.75rem', color: 'var(--gold-pale)', marginTop: '3px', opacity: 0.9 }}>
              历代御极 {codex.totalRuns} 局 · 最长撑至{' '}
              {codex.bestSurvivalTurn > 0
                ? `第 ${codex.bestSurvivalTurn} 季（${formatImperialDate(codex.bestSurvivalTurn)}）`
                : '尚未登基'}{' '}
              · 终局 {unlockedEndingsCount}/{ENDINGS_CATALOG.length} · 名臣 {encounteredCount}/
              {allMinisters.length} · 勋章 {codex.unlockedAchievements.length}/
              {ACHIEVEMENTS_CATALOG.length}
            </div>
          </div>
          <button
            id="btn-close-codex"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowCodex(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="codex-tabs" role="tablist" aria-label="图鉴分卷">
          <button
            id="tab-codex-endings"
            type="button"
            role="tab"
            aria-selected={tab === 'endings'}
            className={`codex-tab ${tab === 'endings' ? 'active' : ''}`}
            onClick={() => setTab('endings')}
          >
            <ScrollText size={14} />
            十重终局 ({unlockedEndingsCount}/{ENDINGS_CATALOG.length})
          </button>
          <button
            id="tab-codex-ministers"
            type="button"
            role="tab"
            aria-selected={tab === 'ministers'}
            className={`codex-tab ${tab === 'ministers' ? 'active' : ''}`}
            onClick={() => setTab('ministers')}
          >
            <Users size={14} />
            大明名臣录 ({encounteredCount}/{allMinisters.length})
          </button>
          <button
            id="tab-codex-achievements"
            type="button"
            role="tab"
            aria-selected={tab === 'achievements'}
            className={`codex-tab ${tab === 'achievements' ? 'active' : ''}`}
            onClick={() => setTab('achievements')}
          >
            <Trophy size={14} />
            帝王功过勋章 ({codex.unlockedAchievements.length}/{ACHIEVEMENTS_CATALOG.length})
          </button>
        </div>

        <div className="modal-body">
          {/* TAB 1: TEN ENDINGS */}
          {tab === 'endings' && (
            <div className="codex-grid-2">
              {ENDINGS_CATALOG.map((entry) => {
                const unlock = codex.unlockedEndings[entry.id]
                const isUnlocked = Boolean(unlock)
                return (
                  <article
                    key={entry.id}
                    className={`codex-card ${isUnlocked ? 'unlocked' : 'locked'}`}
                  >
                    <div className="codex-card-head">
                      <div>
                        <div className="codex-card-title">
                          {!isUnlocked && <Lock size={13} color="#78695c" />}
                          <span>{entry.title}</span>
                        </div>
                        <div className="codex-card-sub">{entry.subtitle}</div>
                      </div>
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <span className={getTierStampClass(entry.tier)}>
                          {ENDING_TIER_LABELS[entry.tier]}
                        </span>
                        {isUnlocked ? (
                          <span className="seal-stamp seal-stamp-solid">已收录</span>
                        ) : (
                          <span className="seal-stamp seal-stamp-muted">未达成</span>
                        )}
                      </div>
                    </div>

                    {unlock ? (
                      <>
                        <div className="codex-meta-ribbon">
                          <span>
                            庙号：<strong>{entry.templeName}</strong>
                          </span>
                          <span>
                            最佳：<strong>第 {unlock.bestTurn} 季</strong>
                          </span>
                          <span>
                            达成：<strong>{unlock.count} 次</strong>
                          </span>
                          <span>
                            档位：<strong>{unlock.difficulty === 'hell' ? '历史炼狱' : '历史压迫'}</strong>
                          </span>
                        </div>
                        <p className="codex-note-serif">
                          <strong style={{ color: 'var(--vermilion)' }}>【太史公评】</strong>
                          {entry.historicalNote}
                        </p>
                      </>
                    ) : (
                      <div className="codex-hint-box">
                        <strong>达成线索：</strong>
                        {entry.unlockHint}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}

          {/* TAB 2: 30 MING MINISTERS */}
          {tab === 'ministers' && (
            <div>
              <div className="codex-filter-bar">
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {(
                    [
                      ['all', `全部重臣 (${allMinisters.length})`],
                      ['donglin', '东林党'],
                      ['eunuch', '厂卫阉党'],
                      ['nobles', '勋贵宗室'],
                      ['pragmatists', '实干边军'],
                    ] as Array<[FactionFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`codex-filter-chip ${factionFilter === key ? 'active' : ''}`}
                      onClick={() => setFactionFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  历局已照面 {encounteredCount} / {allMinisters.length} 位
                </span>
              </div>

              <div className="codex-grid-2">
                {filteredMinisters.map((m) => {
                  const isEncountered = encounteredSet.has(m.id)
                  const rivalNames = (m.rivals ?? [])
                    .map((id) => ministersById[id]?.name)
                    .filter((name): name is string => Boolean(name))
                  const allyNames = (m.allies ?? [])
                    .map((id) => ministersById[id]?.name)
                    .filter((name): name is string => Boolean(name))

                  return (
                    <article
                      key={m.id}
                      className={`codex-card ${isEncountered ? 'unlocked' : 'locked'}`}
                    >
                      <div className="codex-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <MinisterPortrait ministerId={m.id} name={m.name} size="md" />
                          <div>
                            <div className="codex-card-title">
                              <span>{m.name}</span>
                              {m.courtesyName && m.courtesyName !== '无字' && (
                                <span className="codex-courtesy">字 {m.courtesyName}</span>
                              )}
                            </div>
                            <div className="codex-card-sub">
                              {FACTION_LABELS[m.faction]} · 适任：
                              {m.preferredOffices.map((o) => OFFICE_LABELS[o]).join(' / ')}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`seal-stamp ${isEncountered ? 'seal-stamp-jade' : 'seal-stamp-muted'}`}
                        >
                          {isEncountered ? '已照面' : '史册待逢'}
                        </span>
                      </div>

                      <div className="codex-minister-stats">
                        <span>
                          能力 <strong>{m.ability}</strong>
                        </span>
                        <span>
                          廉洁{' '}
                          <strong style={{ color: m.integrity < 35 ? 'var(--vermilion)' : undefined }}>
                            {m.integrity}
                          </strong>
                        </span>
                        <span>
                          忠诚 <strong>{m.loyalty}</strong>
                        </span>
                        <span style={{ color: 'var(--ink-muted)' }}>第 {m.availableFromTurn} 季可仕</span>
                      </div>

                      {(rivalNames.length > 0 || allyNames.length > 0) && (
                        <div className="codex-relations-row">
                          {rivalNames.length > 0 && (
                            <div className="codex-rel-group">
                              <span className="codex-rel-label rival">政敌</span>
                              {rivalNames.map((name) => (
                                <span key={name} className="codex-rel-tag rival">
                                  {name}
                                </span>
                              ))}
                            </div>
                          )}
                          {allyNames.length > 0 && (
                            <div className="codex-rel-group">
                              <span className="codex-rel-label ally">同党</span>
                              {allyNames.map((name) => (
                                <span key={name} className="codex-rel-tag ally">
                                  {name}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {m.historicalQuote && (
                        <blockquote className="codex-quote">「{m.historicalQuote}」</blockquote>
                      )}

                      <p className="codex-bio">{m.bio}</p>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

          {/* TAB 3: 12 ACHIEVEMENTS */}
          {tab === 'achievements' && (
            <div className="codex-grid-2">
              {ACHIEVEMENTS_CATALOG.map((ach) => {
                const isUnlocked = unlockedAchSet.has(ach.id)
                return (
                  <article
                    key={ach.id}
                    className={`codex-card ${isUnlocked ? 'unlocked achievement-unlocked' : 'locked'}`}
                  >
                    <div className="codex-card-head">
                      <div className="codex-card-title">
                        {isUnlocked ? (
                          <Award size={16} color="#a67c37" />
                        ) : (
                          <Lock size={14} color="#78695c" />
                        )}
                        <span>{ach.title}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span className={getRarityStampClass(ach.rarity)}>
                          {ACHIEVEMENT_RARITY_LABELS[ach.rarity]}
                        </span>
                        <span
                          className={`seal-stamp ${isUnlocked ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}
                        >
                          {isUnlocked ? '已解锁' : '未解锁'}
                        </span>
                      </div>
                    </div>
                    <p className="codex-bio" style={{ marginTop: '6px' }}>
                      {ach.description}
                    </p>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            id="btn-close-codex-footer"
            type="button"
            className="btn btn-ebony"
            onClick={() => setShowCodex(false)}
          >
            合卷归档
          </button>
        </div>
      </div>
    </div>
  )
}
