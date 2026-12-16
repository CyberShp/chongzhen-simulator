import { Brain, Crown, Newspaper, ScrollText } from 'lucide-react'
import { useState } from 'react'
import type { FactionId, MemoryRecord } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'

type EmperorTab = 'gazette' | 'chronicle' | 'memories'

const MEMORY_KIND_LABELS: Record<MemoryRecord['kind'], string> = {
  execution: '诛杀重臣',
  scapegoat: '代罪顶缸',
  broken_promise: '圣言失信',
  factional_purge: '党争清洗',
  secret_peace: '关外秘议',
  reform_clash: '变法冲突',
  custom_rescript: '亲笔朱批',
  heroic_save: '起复殊恩',
}

export function EmperorWindow() {
  const [tab, setTab] = useState<EmperorTab>('gazette')
  const game = useGameStore((s) => s.game)

  const memories = game.courtMemories ?? []

  const resolveActorName = (id: string): string => {
    if (game.ministers[id]) return game.ministers[id].name
    const faction = game.factions[id as FactionId]
    if (faction) return faction.shortName
    return id
  }

  return (
    <GameWindow
      id="emperor"
      title="圣躬御览 · 心境与舆情"
      subtitle={`龙体 ${game.emperor.health} · 威望 ${game.emperor.prestige} · 朝野寒心 ${game.chillingEffect}`}
      icon={<Crown size={16} />}
      badge={
        game.emperor.suspicion >= 62 ? (
          <span className="gw-pill crimson">圣心多疑 {game.emperor.suspicion}</span>
        ) : (
          <span className="gw-pill gold">大明毅宗</span>
        )
      }
    >
      <div className="win-stack">
        {/* CK3-style Emperor Psychology & Hidden Strategic Route Sheet */}
        <section className="hud-card">
          <div className="emperor-sheet-header">
            <div className="emperor-crest" aria-hidden="true">
              崇祯
            </div>
            <div className="emperor-sheet-meta">
              <div className="emperor-sheet-name">
                大明思宗 · 朱由检
                <span className={`seal-stamp ${game.chillingEffect >= 55 ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}>
                  朝野寒心 {game.chillingEffect}
                </span>
              </div>
              <div className="hud-subcaption">
                已诛重臣 {game.executedMinisterNames.length} 人 · 御笔亲批 {game.customRescriptHistory.length} 则 · 龙体健康{' '}
                <strong style={{ color: game.emperor.health <= 35 ? 'var(--vermilion)' : 'var(--jade)' }}>
                  {game.emperor.health}/100
                </strong>
              </div>
            </div>
          </div>

          <div className="traits-grid-2">
            <div className="stat-bar-row" title="勤政决定每季政令点；持续超过 82 会损耗龙体健康">
              <div className="stat-bar-meta">
                <span>
                  勤政<span className="trait-caption">增行动点·过劳伤身</span>
                </span>
                <strong>{game.emperor.diligence}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-jade" style={{ width: `${game.emperor.diligence}%` }} />
              </div>
            </div>

            <div className="stat-bar-row" title="猜忌 ≥ 62 显现冲动杀招，≥ 75 锁定部分宽宥选项">
              <div className="stat-bar-meta">
                <span>
                  猜忌<span className="trait-caption">过盛生冲动杀心</span>
                </span>
                <strong style={{ color: game.emperor.suspicion >= 62 ? 'var(--vermilion)' : undefined }}>
                  {game.emperor.suspicion}
                </strong>
              </div>
              <div className="stat-bar-track">
                <div
                  className={`stat-bar-fill ${game.emperor.suspicion >= 62 ? 'fill-vermilion' : 'fill-ochre'}`}
                  style={{ width: `${game.emperor.suspicion}%` }}
                />
              </div>
            </div>

            <div className="stat-bar-row" title="刚愎越高，百官越倾向报喜不报忧、奏折掺水更重">
              <div className="stat-bar-meta">
                <span>
                  刚愎<span className="trait-caption">越高奏折越掺水</span>
                </span>
                <strong>{game.emperor.stubbornness}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-indigo" style={{ width: `${game.emperor.stubbornness}%` }} />
              </div>
            </div>

            <div className="stat-bar-row" title="威望是压制清议、推行商税与南迁议和的政治护城河">
              <div className="stat-bar-meta">
                <span>
                  威望<span className="trait-caption">变法与诏令根基</span>
                </span>
                <strong>{game.emperor.prestige}</strong>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-gold" style={{ width: `${game.emperor.prestige}%` }} />
              </div>
            </div>
          </div>

          {game.emperor.suspicion >= 62 && (
            <div className="suspicion-alert">
              圣心多疑警示：奏折已浮现冲动诛杀之念；若猜忌达 75，宽容选项将被圣心锁定。
            </div>
          )}

          {/* Hidden Strategic Routes Progress */}
          <div className="route-progress-strip">
            <div className="route-pill">
              <div className="route-pill-top">
                <span className="route-pill-label">西学维新</span>
                <span className="route-pill-val">{game.westernTech}%</span>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-jade" style={{ width: `${game.westernTech}%` }} />
              </div>
            </div>
            <div className="route-pill">
              <div className="route-pill-top">
                <span className="route-pill-label">南迁留都</span>
                <span className="route-pill-val">{game.southernPrep}%</span>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-gold" style={{ width: `${game.southernPrep}%` }} />
              </div>
            </div>
            <div className="route-pill">
              <div className="route-pill-top">
                <span className="route-pill-label">关外秘和</span>
                <span className="route-pill-val">{game.peaceProgress}%</span>
              </div>
              <div className="stat-bar-track">
                <div className="stat-bar-fill fill-ochre" style={{ width: `${game.peaceProgress}%` }} />
              </div>
            </div>
          </div>
        </section>

        {/* Sub-Tabs: Gazette / Chronicle / AI Long-Term Court Memory */}
        <section className="hud-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="drawer-tabs" role="tablist">
            <button
              id="tab-emperor-gazette"
              type="button"
              role="tab"
              aria-selected={tab === 'gazette'}
              className={`drawer-tab ${tab === 'gazette' ? 'active' : ''}`}
              onClick={() => setTab('gazette')}
            >
              <Newspaper size={13} />
              京报舆情
            </button>
            <button
              id="tab-emperor-chronicle"
              type="button"
              role="tab"
              aria-selected={tab === 'chronicle'}
              className={`drawer-tab ${tab === 'chronicle' ? 'active' : ''}`}
              onClick={() => setTab('chronicle')}
            >
              <ScrollText size={13} />
              起居注 ({game.chronicle.length})
            </button>
            <button
              id="tab-emperor-memories"
              type="button"
              role="tab"
              aria-selected={tab === 'memories'}
              className={`drawer-tab ${tab === 'memories' ? 'active' : ''}`}
              onClick={() => setTab('memories')}
            >
              <Brain size={13} />
              君臣旧账 ({memories.length})
            </button>
          </div>

          <div className="emperor-tab-pane">
            {tab === 'gazette' && (
              <div>
                {game.gazette.map((g, i) => (
                  <div key={i} className="gazette-card">
                    <div className="gazette-source">【{g.source}】</div>
                    <p className="gazette-text">{g.text}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'chronicle' && (
              <div className="chronicle-mini-list">
                {game.chronicle.slice(0, 20).map((c) => (
                  <div key={c.id} className="chronicle-mini-item">
                    <strong>[{c.dateLabel}]</strong> {c.text}
                  </div>
                ))}
              </div>
            )}

            {tab === 'memories' && (
              <div>
                {memories.length === 0 ? (
                  <div className="memory-empty-state">
                    尚无刻骨君臣旧账。若此后诛杀重臣、抄家清洗、强推变法或秘密议和，群臣皆会铭记并当庭翻旧账。
                  </div>
                ) : (
                  <div className="memory-list">
                    {memories.slice(0, 12).map((mem) => (
                      <div key={mem.id} className={`memory-card ${mem.weight >= 8 ? 'weight-high' : ''}`}>
                        <div className="memory-card-head">
                          <span className="seal-stamp seal-stamp-gold" style={{ fontSize: '0.67rem', padding: '1px 5px' }}>
                            {MEMORY_KIND_LABELS[mem.kind] ?? '朝堂旧闻'}
                          </span>
                          <span style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                            [{mem.dateLabel}] · 权重 {mem.weight}/10
                          </span>
                        </div>
                        <p className="memory-card-summary">{mem.summary}</p>
                        {mem.involvedIds.length > 0 && (
                          <div className="memory-actors-row">
                            {mem.involvedIds.map((aid, idx) => (
                              <span key={`${mem.id}-${idx}`} className="memory-actor-tag">
                                {resolveActorName(aid)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </GameWindow>
  )
}
