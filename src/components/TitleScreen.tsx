import { BookOpen, Cpu, Play, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { isAIConfigured } from '../ai/client'
import type { Difficulty } from '../engine/types'
import { useGameStore } from '../store/gameStore'

export function TitleScreen() {
  const [difficulty, setDifficulty] = useState<Difficulty>('standard')
  const hasSavedGame = useGameStore((s) => s.hasSavedGame)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const startNewGame = useGameStore((s) => s.startNewGame)
  const continueSavedGame = useGameStore((s) => s.continueSavedGame)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)

  const aiReady = isAIConfigured(aiConfig)

  return (
    <main className="title-screen">
      <div className="title-backdrop" aria-hidden="true" />
      <div className="title-scrim" aria-hidden="true" />
      <div className="title-snow" aria-hidden="true" />

      <section className="title-content">
        <div className="title-era-line">
          <span>天启七年 · 丁卯仲秋</span>
          <span>·</span>
          <span>大明十七年危局政略</span>
        </div>

        <div className="title-heading-row">
          <h1 className="title-h1">崇祯模拟器</h1>
          <span className="title-vertical-seal" aria-hidden="true">
            乾清御览
          </span>
        </div>

        <p className="title-subtitle">
          天启七年八月，十七岁的信王朱由检步入乾清宫。殿外魏忠贤党羽环伺，关外八旗铁骑虎视，
          西北赤地千里、太仓银库见底。你将亲手批阅每一份真假难辨的奏折，在东林清议、厂卫密查、
          双账本财政与双线烽火之间，寻找那条几乎不存在的破局生路。
        </p>

        <div className="title-difficulty-row" role="radiogroup" aria-label="选择游戏难度">
          <button
            id="btn-diff-standard"
            type="button"
            className={`difficulty-card ${difficulty === 'standard' ? 'selected' : ''}`}
            onClick={() => setDifficulty('standard')}
          >
            <strong>
              历史压迫
              {difficulty === 'standard' && <span className="seal-stamp">已选</span>}
            </strong>
            <span>完整奏折迷雾与双线困局，善用厂卫密查与平衡术初见亦有翻盘希望。</span>
          </button>

          <button
            id="btn-diff-hell"
            type="button"
            className={`difficulty-card ${difficulty === 'hell' ? 'selected' : ''}`}
            onClick={() => setDifficulty('hell')}
          >
            <strong>
              历史炼狱
              {difficulty === 'hell' && <span className="seal-stamp seal-stamp-solid">已选</span>}
            </strong>
            <span>太仓骤减、灾荒与建奴压迫加剧，还原明末极窒息难度，一步踏错即上煤山。</span>
          </button>
        </div>

        <div className="title-actions">
          <button
            id="btn-start-new-game"
            type="button"
            className="btn btn-vermilion"
            onClick={() => startNewGame(difficulty)}
          >
            <Play size={16} />
            登基执政（新开一局）
          </button>

          {hasSavedGame && (
            <button
              id="btn-continue-game"
              type="button"
              className="btn btn-ebony"
              onClick={continueSavedGame}
            >
              <RotateCcw size={16} />
              续批旧档
            </button>
          )}

          <button
            id="btn-title-ai-settings"
            type="button"
            className="btn"
            onClick={() => setShowAISettings(true)}
          >
            <Cpu size={16} />
            司礼监 AI 译官（{aiReady ? '已联通' : '未配置·可单机'}）
          </button>
        </div>

        <div className="title-features">
          <div>
            <b>御笔亲批 · 防开挂裁判</b>：手写任意朱批，由 AI 转译为严谨朝局指令，荒诞圣旨将遭户部婉拒。
          </div>
          <div>
            <b>平台召对 · 多臣廷议</b>：直面袁崇焕、孙传庭、温体仁、王承恩实时辩论甩锅，套话逼问并当庭拍板。
          </div>
          <div>
            <b>奏折迷雾 · 春秋笔法</b>：地方瞒灾、边将冒功、党争诬陷暗藏破绽，遣东厂密查一键揭露朱红真相。
          </div>
          <div>
            <b>十重终局 · 明史本纪</b>：从煤山自缢、南明偏安到火器维新与崇祯中兴，局末生成专属《毅宗本纪》。
          </div>
        </div>

        <p
          style={{
            marginTop: '18px',
            fontSize: '0.76rem',
            color: 'var(--ink-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <BookOpen size={14} />
          支持 DeepSeek / Gemini / OpenAI / 本地 Ollama 自带 Key 接入；不填 Key 亦可 100% 完整单机游玩。
        </p>
      </section>
    </main>
  )
}
