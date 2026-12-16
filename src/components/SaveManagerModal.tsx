import {
  Archive,
  Clock,
  Download,
  FolderOpen,
  History,
  Lock,
  Save,
  ShieldAlert,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { soundEngine } from '../audio/soundEngine'
import { getImperialMandate } from '../engine/mandates'
import { useGameStore } from '../store/gameStore'
import {
  MANUAL_SLOT_IDS,
  type ManualSlotId,
  type SaveSlotMeta,
} from '../store/saveSlots'
import { useWindowStore } from '../store/windowStore'

function formatSavedTime(iso: string): string {
  try {
    const d = new Date(iso)
    return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch {
    return ''
  }
}

export function SaveManagerModal() {
  const showSaveManager = useGameStore((s) => s.showSaveManager)
  const setShowSaveManager = useGameStore((s) => s.setShowSaveManager)
  const screen = useGameStore((s) => s.screen)
  const game = useGameStore((s) => s.game)
  const manualSlots = useGameStore((s) => s.manualSlots)
  const previousQuarterMeta = useGameStore((s) => s.previousQuarterMeta)
  const milestoneMetas = useGameStore((s) => s.milestoneMetas)

  const saveGameToSlot = useGameStore((s) => s.saveGameToSlot)
  const loadGameFromSlot = useGameStore((s) => s.loadGameFromSlot)
  const removeManualSlot = useGameStore((s) => s.removeManualSlot)
  const rollbackPreviousQuarter = useGameStore((s) => s.rollbackPreviousQuarter)
  const loadMilestoneSave = useGameStore((s) => s.loadMilestoneSave)
  const exportSaveJson = useGameStore((s) => s.exportSaveJson)
  const importSaveJson = useGameStore((s) => s.importSaveJson)
  const pushToast = useGameStore((s) => s.pushToast)

  const [slotLabels, setSlotLabels] = useState<Partial<Record<ManualSlotId, string>>>({})

  if (!showSaveManager) return null

  const isPlaying = screen === 'playing'
  const isIronmanLocked = isPlaying && Boolean(game.ironman)

  const handleSaveSlot = (slotId: ManualSlotId) => {
    soundEngine.play('stamp')
    saveGameToSlot(slotId, slotLabels[slotId])
  }

  const handleLoadSlot = (slotId: ManualSlotId) => {
    if (isIronmanLocked) {
      pushToast('warn', '铁人鉴证模式运行中，禁止中途读档 S/L；如需切换请先返回封面。')
      return
    }
    soundEngine.play('paper')
    const ok = loadGameFromSlot(slotId)
    if (ok) {
      useWindowStore.getState().clampAllToViewport()
      setShowSaveManager(false)
    }
  }

  const handleRollback = () => {
    if (isIronmanLocked) {
      pushToast('warn', '铁人鉴证模式已锁定上季回档！')
      return
    }
    soundEngine.play('paper')
    const ok = rollbackPreviousQuarter()
    if (ok) {
      setShowSaveManager(false)
    }
  }

  const handleLoadMilestone = (id: string) => {
    if (isIronmanLocked) {
      pushToast('warn', '铁人鉴证模式禁止读档重演历史节点！')
      return
    }
    soundEngine.play('paper')
    const ok = loadMilestoneSave(id)
    if (ok) {
      useWindowStore.getState().clampAllToViewport()
      setShowSaveManager(false)
    }
  }

  const handleExport = () => {
    const json = exportSaveJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chongzhen-save-t${game.turn}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    soundEngine.play('paper')
    pushToast('success', '已导出当前档库 JSON 文件')
  }

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (isIronmanLocked) {
      pushToast('warn', '铁人鉴证模式中禁止导入覆盖当前进度，请先返回封面。')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const ok = importSaveJson(String(reader.result ?? ''))
      if (ok) {
        soundEngine.play('paper')
        useWindowStore.getState().resetLayout()
        setShowSaveManager(false)
      } else {
        pushToast('warn', '存档格式无效，导入失败')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const renderMetaBadges = (meta: SaveSlotMeta) => {
    const mandateTitle = getImperialMandate(meta.mandate).title.split(' · ')[0]
    return (
      <div className="save-meta-badges">
        <span className={`seal-stamp ${meta.difficulty === 'hell' ? 'seal-stamp-solid' : 'seal-stamp-muted'}`}>
          {meta.difficulty === 'hell' ? '炼狱' : '标准'}
        </span>
        <span className="seal-stamp seal-stamp-gold">{mandateTitle}</span>
        {meta.ironman && (
          <span className="seal-stamp seal-stamp-solid">
            <ShieldAlert size={10} style={{ marginRight: 2 }} />
            铁人
          </span>
        )}
        {meta.endingTitle && <span className="seal-stamp seal-stamp-jade">已终局</span>}
      </div>
    )
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="皇史宬御档库与多槽存档管理">
      <div className="modal-window modal-window-wide">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Archive size={18} />
              皇史宬 · 御档库与历史节点快照
            </h2>
            <div style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', marginTop: '2px' }}>
              支持 5 座手动档位、自动上季回档、历史大案自动快照与 JSON 导入导出
            </div>
          </div>
          <button
            id="btn-close-save-manager"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowSaveManager(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {isIronmanLocked && (
            <div className="ironman-lock-banner">
              <Lock size={15} />
              <span>
                <strong>铁人鉴证模式已开启：</strong>本局已锁定「上季回档」与「中途读档 / 导入覆盖」，仅保留自动续档与备份导出，确保青史真迹。
              </span>
            </div>
          )}

          {/* Section 1: Undo Previous Quarter */}
          <section className="save-section">
            <div className="section-subhead">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Undo2 size={14} color="#e5bc69" />
                自动上季回档（换季前即时留存）
              </span>
              <span>{previousQuarterMeta ? '可回退一季' : '尚无上季快照'}</span>
            </div>

            {previousQuarterMeta ? (
              <div className="save-slot-card rollback-card">
                <div className="save-slot-main">
                  <div className="save-slot-title-row">
                    <strong>{previousQuarterMeta.label}</strong>
                    <span className="save-slot-time">
                      <Clock size={11} /> {formatSavedTime(previousQuarterMeta.savedAt)}
                    </span>
                  </div>
                  {renderMetaBadges(previousQuarterMeta)}
                  <div className="save-slot-stats">
                    第 {previousQuarterMeta.turn} 季 · 太仓 {previousQuarterMeta.taicang} 万 · 清压{' '}
                    {previousQuarterMeta.qingPressure} / 寇势 {previousQuarterMeta.rebelStrength} · 变法{' '}
                    {previousQuarterMeta.enactedReforms}/5
                  </div>
                </div>
                <button
                  id="btn-rollback-quarter"
                  type="button"
                  className="btn btn-sm btn-gold"
                  disabled={isIronmanLocked}
                  onClick={handleRollback}
                >
                  {isIronmanLocked ? <Lock size={13} /> : <Undo2 size={13} />}
                  回退至上季
                </button>
              </div>
            ) : (
              <div className="save-empty-note">
                每次点击「结束本季」前将自动封存上季档（铁人模式除外），以备失策悔棋。
              </div>
            )}
          </section>

          {/* Section 2: 5 Manual Save Slots */}
          <section className="save-section">
            <div className="section-subhead">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Save size={14} color="#e5bc69" />
                五座御档槽位（手动封存 / 读取）
              </span>
              <span>本地浏览器持久保存</span>
            </div>

            <div className="save-slots-grid">
              {MANUAL_SLOT_IDS.map((slotId, idx) => {
                const meta = manualSlots[slotId]
                const slotNum = idx + 1
                return (
                  <div key={slotId} id={`save-slot-${slotId}`} className={`save-slot-card ${meta ? 'filled' : 'empty'}`}>
                    <div className="save-slot-main">
                      <div className="save-slot-title-row">
                        <strong>
                          档位 {slotNum}
                          {meta ? ` · ${meta.label}` : ' · 【空档】'}
                        </strong>
                        {meta && (
                          <span className="save-slot-time">
                            <Clock size={11} /> {formatSavedTime(meta.savedAt)}
                          </span>
                        )}
                      </div>

                      {meta ? (
                        <>
                          {renderMetaBadges(meta)}
                          <div className="save-slot-stats">
                            {meta.dateLabel}（第 {meta.turn} 季）· 太仓 {meta.taicang} 万 · 清 {meta.qingPressure} / 寇{' '}
                            {meta.rebelStrength} · 变法 {meta.enactedReforms}/5
                          </div>
                        </>
                      ) : (
                        <div className="save-slot-stats">可用于留存不同变法路线或史实分岔点。</div>
                      )}

                      {isPlaying && !isIronmanLocked && (
                        <input
                          type="text"
                          className="form-input save-label-input"
                          value={slotLabels[slotId] ?? ''}
                          onChange={(e) =>
                            setSlotLabels((prev) => ({ ...prev, [slotId]: e.target.value }))
                          }
                          placeholder="可选备注名（留空则自动以当前纪年命名）…"
                          maxLength={28}
                        />
                      )}
                    </div>

                    <div className="save-slot-actions">
                      {isPlaying && (
                        <button
                          id={`btn-save-${slotId}`}
                          type="button"
                          className="btn btn-sm btn-vermilion"
                          disabled={isIronmanLocked}
                          onClick={() => handleSaveSlot(slotId)}
                        >
                          <Save size={12} />
                          存入
                        </button>
                      )}
                      {meta && (
                        <>
                          <button
                            id={`btn-load-${slotId}`}
                            type="button"
                            className="btn btn-sm btn-gold"
                            disabled={isIronmanLocked}
                            onClick={() => handleLoadSlot(slotId)}
                          >
                            <FolderOpen size={12} />
                            读取
                          </button>
                          <button
                            id={`btn-del-${slotId}`}
                            type="button"
                            className="btn btn-sm"
                            title="清空该档位"
                            onClick={() => {
                              soundEngine.play('paper')
                              removeManualSlot(slotId)
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Section 3: Historical Milestone Auto-Snapshots */}
          <section className="save-section">
            <div className="section-subhead">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <History size={14} color="#e5bc69" />
                史实节点自动快照（最多留存 4 处大案前夜）
              </span>
              <span>己巳之变 / 中原危局 / 双线合围 / 洛阳西安</span>
            </div>

            {milestoneMetas.length > 0 ? (
              <div className="save-slots-grid">
                {milestoneMetas.map((meta) => (
                  <div key={meta.id} className="save-slot-card filled">
                    <div className="save-slot-main">
                      <div className="save-slot-title-row">
                        <strong>{meta.label}</strong>
                        <span className="save-slot-time">{formatSavedTime(meta.savedAt)}</span>
                      </div>
                      {renderMetaBadges(meta)}
                      <div className="save-slot-stats">
                        {meta.dateLabel}（第 {meta.turn} 季）· 太仓 {meta.taicang} 万 · 清 {meta.qingPressure} / 寇{' '}
                        {meta.rebelStrength}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-gold"
                      disabled={isIronmanLocked}
                      onClick={() => handleLoadMilestone(meta.id)}
                    >
                      <FolderOpen size={12} />
                      重演节点
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="save-empty-note">
                推进至崇祯二年己巳之变（第 10 季）、崇祯七年（第 28 季）、崇祯九年（第 36 季）或洛阳/西安危局前夜时，系统将自动在此留存史实快照。
              </div>
            )}
          </section>

          {/* Section 4: Portable JSON Import / Export */}
          <section className="save-section" style={{ marginBottom: 0 }}>
            <div className="section-subhead">
              <span>跨设备 JSON 存档备份</span>
              <span>支持 V1 / V2.5 / V2.7 自动迁移</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                id="btn-save-manager-export"
                type="button"
                className="btn btn-sm"
                onClick={handleExport}
              >
                <Download size={14} />
                导出当前进度 JSON
              </button>
              <label
                className={`btn btn-sm ${isIronmanLocked ? 'disabled-label' : ''}`}
                style={{ cursor: isIronmanLocked ? 'not-allowed' : 'pointer' }}
              >
                <Upload size={14} />
                导入 JSON 存档
                <input
                  type="file"
                  accept="application/json"
                  disabled={isIronmanLocked}
                  onChange={handleImportFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </section>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={() => setShowSaveManager(false)}>
            合上御档库
          </button>
        </div>
      </div>
    </div>
  )
}
