import { Coins, Scale } from 'lucide-react'
import { countEnactedReforms, REFORM_IDS } from '../engine/reforms'
import { estimateQuarterlyFinance } from '../engine/turnResolver'
import type { ReformId, ReformState } from '../engine/types'
import { useGameStore } from '../store/gameStore'
import { GameWindow } from './GameWindow'

const REFORM_ENACTED_BENEFITS: Record<ReformId, string> = {
  maritime_trade: '永久生效：市舶关税每季稳入太仓，助推西学与漕运',
  commercial_tax: '永久生效：江南士绅商税每季巨额入库，缓解三饷压力',
  western_firearms: '永久生效：红夷炮局与甘薯农政常设，战力抗灾双升',
  clan_stipend_cut: '永久生效：宗室自食其力，每季为国库常省 12 万两',
  jingying_overhaul: '永久生效：京营战力大振、季饷降至 11 万两',
}

function getReformStatusBadge(status: ReformState['status']): { label: string; className: string } {
  switch (status) {
    case 'enacted':
      return { label: '已颁行', className: 'seal-stamp seal-stamp-jade' }
    case 'pushing':
      return { label: '推行中', className: 'seal-stamp seal-stamp-gold' }
    case 'stalled':
      return { label: '受阻停滞', className: 'seal-stamp seal-stamp-solid' }
    case 'aborted':
      return { label: '已暂缓', className: 'seal-stamp seal-stamp-muted' }
    case 'idle':
      return { label: '未启动', className: 'seal-stamp seal-stamp-muted' }
  }
}

export function ReformsWindow() {
  const game = useGameStore((s) => s.game)
  const executeImperialDecree = useGameStore((s) => s.executeImperialDecree)

  const forecast = estimateQuarterlyFinance(game)
  const enactedCount = countEnactedReforms(game)
  const canalHealth = game.grainCanalHealth ?? 70

  return (
    <GameWindow
      id="reforms"
      title="户部变法 · 四柱与新政"
      subtitle={`已颁行 ${enactedCount}/${REFORM_IDS.length} 项中兴变法 · 预估盈亏 ${forecast.net >= 0 ? `+${forecast.net}` : forecast.net} 万两`}
      icon={<Scale size={16} />}
      badge={
        <span className={`gw-pill ${game.fiscal.taicang <= 25 ? 'crimson' : 'gold'}`}>
          太仓 {Math.round(game.fiscal.taicang)} 万
        </span>
      }
    >
      <div className="reforms-window-grid">
        {/* Left Column: Ming Four-Column Accounting & Emergency Fiscal Levers */}
        <div className="reforms-left-col">
          <div className="finance-forecast-box">
            <div className="finance-box-title">
              <Coins size={14} color="#e0b868" />
              太仓银库 · 本季四柱预估
            </div>
            <div className="finance-line">
              <span>新收实入（扣漏银 {forecast.leak} 万）</span>
              <strong style={{ color: 'var(--jade)' }}>+{forecast.income} 万</strong>
            </div>
            <div className="finance-line">
              <span>开除军政总支出</span>
              <strong style={{ color: 'var(--vermilion)' }}>-{forecast.expense} 万</strong>
            </div>
            <div
              className="finance-line"
              style={{ paddingTop: '6px', borderTop: '1px dashed var(--border-paper)' }}
            >
              <span>实在盈亏预估</span>
              <strong style={{ color: forecast.net >= 0 ? 'var(--jade)' : 'var(--vermilion)' }}>
                {forecast.net >= 0 ? `+${forecast.net}` : forecast.net} 万
              </strong>
            </div>
            <div className="finance-line" style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
              <span>私库内帑现存</span>
              <strong>{Math.round(game.fiscal.neitang)} 万两</strong>
            </div>
            {game.fiscal.paperMoneyInflation > 0 && (
              <div className="finance-line" style={{ color: 'var(--ochre)' }}>
                <span>宝钞通胀反噬</span>
                <strong>{game.fiscal.paperMoneyInflation}%</strong>
              </div>
            )}
          </div>

          <div className="section-subhead">
            <span>度支与救急御旨</span>
            <span>余 {game.actionPoints} 点</span>
          </div>

          <div className="policy-btn-list">
            <div className="policy-item">
              <div className="policy-item-info">
                <strong>发内帑贴补太仓</strong>
                <span>私库拨 55 万两救公库并增威望</span>
              </div>
              <button
                id="btn-policy-neitang"
                type="button"
                className="btn btn-sm btn-vermilion"
                disabled={game.actionPoints < 1 || game.fiscal.neitang < 10}
                onClick={() =>
                  executeImperialDecree(
                    '发内帑贴补太仓',
                    1,
                    [{ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' }],
                    '帝发内帑私蓄贴补太仓，朝野动容。',
                    'fiscal',
                  )
                }
              >
                拨银 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>三饷加派（第 {game.fiscal.sanxiangLevel} / 3 级）</strong>
                <span>加饷救燃眉但逼反饥民</span>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  id="btn-sanxiang-down"
                  type="button"
                  className="btn btn-sm"
                  disabled={game.actionPoints < 1 || game.fiscal.sanxiangLevel <= 0}
                  onClick={() =>
                    executeImperialDecree(
                      '减免三饷',
                      1,
                      [{ type: 'ADJUST_SANXIANG', delta: -1 }],
                      '帝体恤苍生，敕减三饷加派一级。',
                      'fiscal',
                    )
                  }
                >
                  减
                </button>
                <button
                  id="btn-sanxiang-up"
                  type="button"
                  className="btn btn-sm"
                  disabled={game.actionPoints < 1 || game.fiscal.sanxiangLevel >= 3}
                  onClick={() =>
                    executeImperialDecree(
                      '加派三饷',
                      1,
                      [{ type: 'ADJUST_SANXIANG', delta: 1 }],
                      '边费急迫，帝忍痛再加三饷一级。',
                      'fiscal',
                    )
                  }
                >
                  加
                </button>
              </div>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>暗筹南京留都后路</strong>
                <span>筹备 {game.southernPrep}%（≥70 可南迁）</span>
              </div>
              <button
                id="btn-policy-southern"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.southernPrep >= 100}
                onClick={() =>
                  executeImperialDecree(
                    '暗筹南京留都',
                    1,
                    [{ type: 'POLICY_TOGGLE', policy: 'southern_prep', value: true }],
                    '帝密敕南京兵部暗蓄漕船粮秣以备不虞。',
                    'decree',
                  )
                }
              >
                整备 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>颁行大明宝钞应急</strong>
                <span>立得 60 万两折银，引发通胀</span>
              </div>
              <button
                id="btn-policy-papermoney"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.fiscal.paperMoneyInflation >= 80}
                onClick={() =>
                  executeImperialDecree(
                    '印行大明宝钞',
                    1,
                    [{ type: 'POLICY_TOGGLE', policy: 'issue_paper_money', value: true }],
                    '太仓无计，帝强颁大明宝钞应急，物价旋涨。',
                    'fiscal',
                  )
                }
              >
                印钞 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>疏浚大运河漕运</strong>
                <span>当前 {canalHealth}/100（12 万两，+14）</span>
              </div>
              <button
                id="btn-policy-canal"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1 || game.fiscal.taicang < 12 || canalHealth >= 100}
                onClick={() =>
                  executeImperialDecree(
                    '疏浚江南漕运',
                    1,
                    [
                      {
                        type: 'ALLOCATE_SILVER',
                        treasury: 'taicang',
                        direction: 'spend',
                        tier: 'tiny',
                        reason: '疏浚大运河漕道',
                      },
                      { type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' },
                    ],
                    '帝敕河道总督拨银十二万两急浚大运河淤道，以保北运漕粮。',
                    'fiscal',
                  )
                }
              >
                疏浚 (1点)
              </button>
            </div>

            <div className="policy-item">
              <div className="policy-item-info">
                <strong>宣太医调养龙体</strong>
                <span>龙体 +10，微降猜忌与过劳</span>
              </div>
              <button
                id="btn-policy-rest"
                type="button"
                className="btn btn-sm"
                disabled={game.actionPoints < 1}
                onClick={() =>
                  executeImperialDecree(
                    '宣太医调养龙体',
                    1,
                    [
                      { type: 'EMPEROR_TRAIT', trait: 'health', delta: 10 },
                      { type: 'EMPEROR_TRAIT', trait: 'suspicion', delta: -5 },
                      { type: 'EMPEROR_TRAIT', trait: 'diligence', delta: -4 },
                    ],
                    '帝稍节宵衣之劳，宣太医诊脉调息，圣心微舒。',
                    'decree',
                  )
                }
              >
                调养 (1点)
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Five Multi-Stage Imperial Reforms Tug-of-War */}
        <div className="reforms-right-col">
          <div className="section-subhead">
            <span>五项中兴变法拉锯（进度满 100% 永久生效）</span>
            <span>
              已颁行 {enactedCount}/{REFORM_IDS.length}
            </span>
          </div>

          <div className="reforms-list">
            {REFORM_IDS.map((reformId) => {
              const reform = game.reforms?.[reformId]
              if (!reform) return null
              const statusBadge = getReformStatusBadge(reform.status)
              const isEnacted = reform.status === 'enacted'
              const highResistance = !isEnacted && reform.resistance >= 65
              const opposingName = game.factions[reform.opposingFaction]?.shortName ?? '反对派'

              return (
                <div
                  key={reform.id}
                  id={`reform-card-${reform.id}`}
                  className={`reform-row ${isEnacted ? 'enacted' : highResistance ? 'high-risk' : ''}`}
                >
                  <div className="reform-row-head">
                    <div>
                      <strong className="reform-name">{reform.name}</strong>
                      <span className="reform-meta-sub">
                        掣肘：{opposingName} · 季耗 {reform.quarterlyCost} 万
                      </span>
                    </div>
                    <span className={statusBadge.className} style={{ fontSize: '0.67rem', padding: '1px 6px' }}>
                      {statusBadge.label}
                    </span>
                  </div>

                  <div className="reform-desc">{reform.description}</div>

                  {isEnacted ? (
                    <div className="reform-enacted-note">{REFORM_ENACTED_BENEFITS[reform.id]}</div>
                  ) : (
                    <>
                      <div className="reform-dual-bars">
                        <div className="reform-meters">
                          <div className="reform-meter-meta">
                            <span>变法进度</span>
                            <strong style={{ color: 'var(--jade)' }}>{reform.progress}%</strong>
                          </div>
                          <div className="stat-bar-track">
                            <div
                              className="stat-bar-fill fill-jade"
                              style={{ width: `${reform.progress}%` }}
                            />
                          </div>
                        </div>

                        <div className="reform-meters">
                          <div className="reform-meter-meta">
                            <span>派系阻力</span>
                            <strong style={{ color: highResistance ? 'var(--vermilion)' : 'var(--ochre)' }}>
                              {reform.resistance}
                              {highResistance ? ' · 高危' : ''}
                            </strong>
                          </div>
                          <div className="stat-bar-track">
                            <div
                              className={`stat-bar-fill ${highResistance ? 'fill-vermilion' : 'fill-ochre'}`}
                              style={{ width: `${reform.resistance}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="reform-actions">
                        <button
                          id={`btn-reform-push-${reform.id}`}
                          type="button"
                          className="btn btn-sm btn-vermilion"
                          disabled={game.actionPoints < 1}
                          title="强推硬闯：进度大增，耗太仓约 14 万两，但反对派阻力激增"
                          onClick={() =>
                            executeImperialDecree(
                              `强推「${reform.shortName}」`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'push',
                                  tier: 'medium',
                                },
                              ],
                              `帝力排众议，下旨强推「${reform.name}」变法。`,
                              'reform',
                            )
                          }
                        >
                          强推 (1点)
                        </button>

                        <button
                          id={`btn-reform-compromise-${reform.id}`}
                          type="button"
                          className="btn btn-sm"
                          disabled={game.actionPoints < 1}
                          title="缓进妥协：大幅化解朝野阻力并小幅推进进度"
                          onClick={() =>
                            executeImperialDecree(
                              `妥协疏通「${reform.shortName}」`,
                              1,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'compromise',
                                  tier: 'medium',
                                },
                              ],
                              `帝略作让步疏通${opposingName}，缓进「${reform.name}」以消弭阻力。`,
                              'reform',
                            )
                          }
                        >
                          缓进妥协 (1点)
                        </button>

                        <button
                          id={`btn-reform-suspend-${reform.id}`}
                          type="button"
                          className="btn-link-ink"
                          disabled={
                            (reform.status === 'idle' && reform.progress === 0) ||
                            reform.status === 'aborted'
                          }
                          title="暂缓变法：不耗政令点，立即大幅降阻并安抚反对派（进度略退）"
                          onClick={() =>
                            executeImperialDecree(
                              `暂缓「${reform.shortName}」`,
                              0,
                              [
                                {
                                  type: 'ADVANCE_REFORM',
                                  reform: reform.id,
                                  stance: 'suspend',
                                  tier: 'small',
                                },
                              ],
                              `恐激变生乱，帝敕令暂缓「${reform.name}」改制。`,
                              'reform',
                            )
                          }
                        >
                          暂缓
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </GameWindow>
  )
}
