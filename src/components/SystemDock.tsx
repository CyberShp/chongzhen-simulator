import {
  ArrowRight,
  Compass,
  Crown,
  Landmark,
  LayoutGrid,
  Map,
  MessageSquareQuote,
  Scale,
  ScrollText,
  Swords,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { soundEngine } from '../audio/soundEngine'
import { getActiveRivalConflicts } from '../engine/actions'
import { pendingPetitionCount } from '../engine/quarter'
import { countEnactedReforms } from '../engine/reforms'
import type { OfficeId } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { useWindowStore, type WindowId } from '../store/windowStore'

export function SystemDock() {
  const game = useGameStore((s) => s.game)
  const advanceQuarter = useGameStore((s) => s.advanceQuarter)
  const summonCustomAudience = useGameStore((s) => s.summonCustomAudience)
  const isRescriptPending = useGameStore((s) => s.isRescriptPending)
  const isPregeneratingMemorial = useGameStore((s) => s.isPregeneratingMemorial)
  const setShowChronicle = useGameStore((s) => s.setShowChronicle)
  const pushToast = useGameStore((s) => s.pushToast)
  const [confirmEndPending, setConfirmEndPending] = useState(false)

  const windows = useWindowStore((s) => s.windows)
  const toggleWindow = useWindowStore((s) => s.toggleWindow)
  const closeAllWindows = useWindowStore((s) => s.closeAllWindows)
  const closeTopWindow = useWindowStore((s) => s.closeTopWindow)
  const resetLayout = useWindowStore((s) => s.resetLayout)

  const handleToggleWindow = (id: WindowId) => {
    soundEngine.play('paper')
    toggleWindow(id)
  }

  const handleCloseAll = () => {
    soundEngine.play('paper')
    closeAllWindows()
  }

  const handleResetLayout = () => {
    soundEngine.play('paper')
    resetLayout()
    pushToast('info', '已重置乾清宫多窗口排布')
  }

  const unresolvedMemorials = pendingPetitionCount(game)
  const totalMemorials = game.memorials.length
  const resolvedMemorials = totalMemorials - unresolvedMemorials
  const allResolved = totalMemorials > 0 && unresolvedMemorials === 0
  const enactedReforms = countEnactedReforms(game)
  const rivalConflicts = getActiveRivalConflicts(game)
  const hasMilitaryAlert =
    Object.values(game.armies).some((a) => a.strength > 0 && (a.arrearsMonths >= 6 || a.supplyStatus === 'cut')) ||
    (game.grainCanalHealth ?? 80) < 45

  useEffect(() => {
    if (!confirmEndPending) return
    const timer = window.setTimeout(() => setConfirmEndPending(false), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmEndPending])

  const handleEndQuarterClick = () => {
    if (isRescriptPending) return
    if (unresolvedMemorials > 0 && !confirmEndPending) {
      setConfirmEndPending(true)
      pushToast('warn', `尚有 ${unresolvedMemorials} 本奏折未批！4 秒内再次点击「结束本季」确认强行休朝。`)
      return
    }
    setConfirmEndPending(false)
    advanceQuarter()
  }

  // Global Steam-game keyboard shortcuts (1-5 toggle windows, M hides all to view map, ESC closes top window)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const mapKeys: Record<string, WindowId> = {
        '1': 'memorial',
        '2': 'court',
        '3': 'reforms',
        '4': 'military',
        '5': 'emperor',
      }
      if (mapKeys[e.key]) {
        e.preventDefault()
        soundEngine.play('paper')
        toggleWindow(mapKeys[e.key])
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault()
        soundEngine.play('paper')
        closeAllWindows()
      } else if (e.key === 'Escape') {
        closeTopWindow()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleWindow, closeAllWindows, closeTopWindow])

  const handleQuickAudience = () => {
    const officeIds = Object.keys(game.offices) as OfficeId[]
    const activeIds = officeIds
      .map((o) => game.offices[o])
      .filter((id): id is string => Boolean(id))
      .slice(0, 4)
    if (activeIds.length === 0) return
    summonCustomAudience('乾清宫国是廷议：筹饷、变法与双线防务', activeIds)
  }

  const latestGazette = game.gazette[0]

  return (
    <>
      {/* Left Vertical Sculpted System Dock */}
      <nav className="system-dock" aria-label="大明政务系统导航栏">
        <button
          id="dock-memorial"
          type="button"
          className={`dock-btn ${windows.memorial.open ? 'active' : ''}`}
          onClick={() => handleToggleWindow('memorial')}
          title="御案奏折（快捷键 1）"
        >
          <span className="dock-hotkey">1</span>
          <ScrollText size={20} />
          <span className="dock-label">奏折</span>
          {unresolvedMemorials > 0 && <span className="dock-badge crimson">{unresolvedMemorials}</span>}
        </button>

        <button
          id="dock-court"
          type="button"
          className={`dock-btn ${windows.court.open ? 'active' : ''}`}
          onClick={() => handleToggleWindow('court')}
          title="六部朝堂与人事派系（快捷键 2）"
        >
          <span className="dock-hotkey">2</span>
          <Landmark size={20} />
          <span className="dock-label">朝堂</span>
          {rivalConflicts.length > 0 && <span className="dock-badge amber">⚔</span>}
        </button>

        <button
          id="dock-reforms"
          type="button"
          className={`dock-btn ${windows.reforms.open ? 'active' : ''}`}
          onClick={() => handleToggleWindow('reforms')}
          title="户部四柱与五项中兴变法（快捷键 3）"
        >
          <span className="dock-hotkey">3</span>
          <Scale size={20} />
          <span className="dock-label">变法</span>
          <span className="dock-badge jade">{enactedReforms}/5</span>
        </button>

        <button
          id="dock-military"
          type="button"
          className={`dock-btn ${windows.military.open ? 'active' : ''}`}
          onClick={() => handleToggleWindow('military')}
          title="兵部军机、战区调兵与漕运（快捷键 4）"
        >
          <span className="dock-hotkey">4</span>
          <Swords size={20} />
          <span className="dock-label">军机</span>
          {hasMilitaryAlert && <span className="dock-badge crimson">!</span>}
        </button>

        <button
          id="dock-emperor"
          type="button"
          className={`dock-btn ${windows.emperor.open ? 'active' : ''}`}
          onClick={() => handleToggleWindow('emperor')}
          title="帝王心境、京报与长期记忆（快捷键 5）"
        >
          <span className="dock-hotkey">5</span>
          <Crown size={20} />
          <span className="dock-label">圣躬</span>
          {game.emperor.suspicion >= 62 && <span className="dock-badge crimson">疑</span>}
        </button>

        <div className="dock-divider" />

        <button
          id="dock-audience"
          type="button"
          className="dock-btn"
          disabled={game.actionPoints < 1}
          onClick={handleQuickAudience}
          title="消耗 1 政令点，即刻召见在任重臣入乾清宫廷议"
        >
          <MessageSquareQuote size={19} />
          <span className="dock-label">廷议</span>
        </button>

        <button
          id="dock-map-view"
          type="button"
          className="dock-btn"
          onClick={handleCloseAll}
          title="收起全部窗口，俯瞰全屏大明战略舆图（快捷键 M）"
        >
          <Map size={19} />
          <span className="dock-label">全图</span>
        </button>

        <button
          id="btn-reset-layout"
          type="button"
          className="dock-btn"
          onClick={handleResetLayout}
          title="重置全部浮窗位置与默认排布"
        >
          <LayoutGrid size={18} />
          <span className="dock-label">归位</span>
        </button>
      </nav>

      {/* Bottom-Left Compact Live Gazette / Chronicle Ticker */}
      <div className="bottom-ticker">
        <button
          id="btn-ticker-chronicle"
          type="button"
          className="ticker-btn"
          onClick={() => setShowChronicle(true)}
          title="点击展开完整史官起居注与 AI 君臣旧账"
        >
          <Compass size={14} color="#d4a758" />
          <span className="ticker-source">【{latestGazette?.source ?? '京师邸报'}】</span>
          <span className="ticker-text">
            {latestGazette?.text ?? game.chronicle[0]?.text ?? '乾清宫灯火未熄，静观天下大势。'}
          </span>
          {isPregeneratingMemorial && <span className="ticker-ai-tag">AI 拟折中…</span>}
        </button>
      </div>

      {/* Bottom-Right Iconic Steam Strategy End-Turn Command Medallion */}
      <div className="end-turn-hud">
        <div className="end-turn-status">
          <span>本季奏折</span>
          <strong>
            {resolvedMemorials} / {totalMemorials}
          </strong>
        </div>
        <button
          id="btn-advance-quarter"
          type="button"
          className={`end-turn-btn ${allResolved ? 'ready' : ''}`}
          disabled={isRescriptPending}
          onClick={handleEndQuarterClick}
          title={
            isRescriptPending
              ? '司礼监正在誊录御批，请稍候'
              : allResolved
                ? '本季奏折已悉数批红，点击结算并步入下季'
                : '尚有未批奏折，强行休朝将微损勤政与威望'
          }
        >
          <span>{confirmEndPending ? '确认休朝' : '结束本季'}</span>
          <small>{confirmEndPending ? '再点强制结算' : '户部结算'}</small>
          <ArrowRight size={17} className="end-turn-arrow" />
        </button>
      </div>
    </>
  )
}
