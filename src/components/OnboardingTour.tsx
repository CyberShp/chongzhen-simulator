import { ArrowLeft, ArrowRight, Compass, Map, Scale, ScrollText, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { soundEngine } from '../audio/soundEngine'
import { formatImperialDate } from '../engine/dateUtils'
import { getScenarioDef } from '../engine/scenarios'
import { useGameStore } from '../store/gameStore'
import { useWindowStore, type WindowId } from '../store/windowStore'

export const ONBOARDING_STORAGE_KEY = 'chongzhen_sim_onboarding_done_v1'

export function isOnboardingDismissed(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function markOnboardingDismissed(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1')
  } catch {
    // ignore storage errors
  }
}

interface TourStep {
  eyebrow: string
  title: string
  body: string
  bullets: string[]
  focusWindow: WindowId | 'map'
  focusActionLabel: string
}

const TOUR_STEPS: TourStep[] = [
  {
    eyebrow: '御政指引 · 卷一 / 三',
    title: '御案批红、奏折迷雾与东厂密查',
    body: '百官所奏往往掺杂党争私心或报喜不报忧。每季可先展阅本季奏折，按内阁票拟裁决，或提笔亲写朱批。',
    bullets: [
      '「遣东厂密查虚实」：耗 8 万两内帑揭破虚报真相，常可解锁扭转危局的隐藏破局选项（代价是猜忌上升）。',
      '「御笔亲批」：写下旨意后请司礼监拟旨，核对复诵再落印。中旨直发耗 1 政令点，只密查则留待后议。',
      '「平台廷议」：遇重大危局可召重臣入乾清宫当面对质甩锅，套话后再拍板定案。',
    ],
    focusWindow: 'memorial',
    focusActionLabel: '聚焦【御案奏折】窗',
  },
  {
    eyebrow: '御政指引 · 卷二 / 三',
    title: '悬停公式拆解与五项中兴变法',
    body: '明末死结在于「太仓漏银 + 三饷逼民为寇」。鼠标悬停顶部任意国势芯片，即可透视实时计算公式与短板。',
    bullets: [
      '悬停【太仓银】【漏银】【政令】【漕运】【清/寇】可查看逐项加减修正，策略推演完全透明。',
      '打开左侧【变法 (快捷键 3)】可推进开海、江南商税、西学火器、裁宗禄、整顿京营五项长线变法，破除财政恶性循环。',
      '打开【朝堂 (快捷键 2)】调开同朝政敌（⚔ 标记），避免政令通达率跌破 72% 触发地方官「阳奉阴违」。',
    ],
    focusWindow: 'reforms',
    focusActionLabel: '预览【户部变法】窗',
  },
  {
    eyebrow: '御政指引 · 卷三 / 三',
    title: '全屏舆图调度、档库回档与季度结算',
    body: '背景即为大明实时大战略舆图：点击城徽或军旗可直接调兵、补饷与疏浚大运河，运河一旦跌破 45 将重创秋赋与北军补给。',
    bullets: [
      '全局快捷键：数字键 1–5 开关五大浮窗，M 键一键清屏俯瞰全屏舆图，Esc 关闭最前浮窗。',
      '顶栏【档库】支持 5 座手动档位、自动「上季回档」与历史节点快照（开启铁人模式则锁定回档）。',
      '批完奏折并用好政令点后，点击右下角「结束本季」进入户部四柱结算，第 67 季为崇祯十七年春，若胜负未分可继续至第 80 季。',
    ],
    focusWindow: 'map',
    focusActionLabel: '清屏俯瞰【大明全图】',
  },
]

export function OnboardingTour() {
  const game = useGameStore((s) => s.game)
  const showOnboarding = useGameStore((s) => s.showOnboarding)
  const setShowOnboarding = useGameStore((s) => s.setShowOnboarding)
  const openWindow = useWindowStore((s) => s.openWindow)
  const closeAllWindows = useWindowStore((s) => s.closeAllWindows)

  const [stepIdx, setStepIdx] = useState(0)

  if (!showOnboarding) return null

  const scenario = getScenarioDef(game.scenarioId ?? 'tianqi_accession')
  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0]
  const isFirst = stepIdx === 0
  const isLast = stepIdx === TOUR_STEPS.length - 1

  const handleClose = () => {
    markOnboardingDismissed()
    setShowOnboarding(false)
    setStepIdx(0)
    soundEngine.play('paper')
    openWindow('memorial')
  }

  const handleFocusTarget = () => {
    soundEngine.play('paper')
    if (step.focusWindow === 'map') {
      closeAllWindows()
    } else {
      openWindow(step.focusWindow)
    }
  }

  const handleNext = () => {
    soundEngine.play('paper')
    if (isLast) {
      handleClose()
    } else {
      setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))
    }
  }

  const handlePrev = () => {
    soundEngine.play('paper')
    setStepIdx((i) => Math.max(0, i - 1))
  }

  const StepIcon = stepIdx === 0 ? ScrollText : stepIdx === 1 ? Scale : Map

  return (
    <div className="onboarding-overlay" role="dialog" aria-modal="false" aria-label="御政指引">
      <div className="onboarding-card">
        <div className="onboarding-head">
          <div className="onboarding-eyebrow">
            <Compass size={14} color="#e5bc69" />
            <span>{step.eyebrow}</span>
          </div>
          <button
            id="btn-close-onboarding"
            type="button"
            className="gw-close-btn"
            aria-label="跳过指引"
            onClick={handleClose}
          >
            <X size={14} />
          </button>
        </div>

        <div className="onboarding-title-row">
          <span className="onboarding-icon-badge">
            <StepIcon size={18} />
          </span>
          <h3 className="onboarding-title">{step.title}</h3>
        </div>

        {isFirst && (
          <p className="onboarding-body">
            【{scenario.title}】现为{formatImperialDate(game.turn)}，第 {game.turn} 季。
            太仓 {Math.round(game.fiscal.taicang)} 万两，内帑 {Math.round(game.fiscal.neitang)} 万两。
          </p>
        )}
        <p className="onboarding-body">{step.body}</p>

        <ul className="onboarding-bullets">
          {step.bullets.map((b, idx) => (
            <li key={idx}>{b}</li>
          ))}
        </ul>

        <div className="onboarding-preview-bar">
          <button
            type="button"
            className="btn btn-sm btn-gold"
            onClick={handleFocusTarget}
          >
            <Sparkles size={13} />
            {step.focusActionLabel}
          </button>
          <div className="onboarding-dots" aria-hidden="true">
            {TOUR_STEPS.map((_, idx) => (
              <span key={idx} className={`onboarding-dot ${idx === stepIdx ? 'active' : ''}`} />
            ))}
          </div>
        </div>

        <div className="onboarding-footer">
          <button
            id="btn-skip-onboarding"
            type="button"
            className="btn-link-ink"
            onClick={handleClose}
          >
            不再提示，径直理政
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            {!isFirst && (
              <button type="button" className="btn btn-sm" onClick={handlePrev}>
                <ArrowLeft size={13} />
                上一步
              </button>
            )}
            <button
              id="btn-next-onboarding"
              type="button"
              className="btn btn-sm btn-vermilion"
              onClick={handleNext}
            >
              {isLast ? '开始亲政' : '下一步'}
              {!isLast && <ArrowRight size={13} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
