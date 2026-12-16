import { CheckCircle2, Cpu, Download, Eye, EyeOff, Loader2, Upload, X, XCircle } from 'lucide-react'
import { useState } from 'react'
import { AI_PROVIDER_PRESETS, testAIConnection } from '../ai/client'
import type { AIProviderPresetId } from '../engine/types'
import { useGameStore } from '../store/gameStore'

export function AISettingsModal() {
  const showAISettings = useGameStore((s) => s.showAISettings)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const updateAIConfig = useGameStore((s) => s.updateAIConfig)
  const exportSaveJson = useGameStore((s) => s.exportSaveJson)
  const importSaveJson = useGameStore((s) => s.importSaveJson)
  const pushToast = useGameStore((s) => s.pushToast)

  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  if (!showAISettings) return null

  const presetList = Object.values(AI_PROVIDER_PRESETS)
  const activePreset = AI_PROVIDER_PRESETS[aiConfig.preset]

  const handleSelectPreset = (presetId: AIProviderPresetId) => {
    const p = AI_PROVIDER_PRESETS[presetId]
    updateAIConfig({
      preset: presetId,
      baseUrl: p.baseUrl || aiConfig.baseUrl,
      model: p.defaultModel || aiConfig.model,
      fastModel: p.defaultFastModel || aiConfig.fastModel,
    })
    setTestResult(null)
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    const res = await testAIConnection({ ...aiConfig, enabled: true })
    setTestResult(res)
    setTesting(false)
    if (res.ok && !aiConfig.enabled) {
      updateAIConfig({ enabled: true })
    }
  }

  const handleExportSave = () => {
    const json = exportSaveJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chongzhen-save-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    pushToast('success', '已导出当前存档 JSON 文件')
  }

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const ok = importSaveJson(String(reader.result ?? ''))
      if (ok) {
        setShowAISettings(false)
      } else {
        pushToast('warn', '存档格式无效，导入失败')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="司礼监 AI 译官与存档设置">
      <div className="modal-window">
        <div className="modal-header">
          <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Cpu size={18} />
            司礼监 AI 译官署 · BYOK 模型与存档管理
          </h2>
          <button
            id="btn-close-ai-settings"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowAISettings(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Master Toggle */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 14px',
              background: 'var(--bg-paper-soft)',
              border: '1px solid var(--border-paper)',
              borderRadius: '4px',
              marginBottom: '16px',
            }}
          >
            <div>
              <strong style={{ fontSize: '0.92rem' }}>启用四层 AI 朝政引擎</strong>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                关闭或未填写 Key 时，游戏将无缝运行在纯单机剧本 + 本地规则模式。
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, cursor: 'pointer' }}>
              <input
                id="chk-ai-enabled"
                type="checkbox"
                checked={aiConfig.enabled}
                onChange={(e) => updateAIConfig({ enabled: e.target.checked })}
              />
              {aiConfig.enabled ? '已开启' : '未开启'}
            </label>
          </div>

          {/* Provider Presets */}
          <div className="form-field full" style={{ marginBottom: '12px' }}>
            <span className="form-label">选择模型供应商一键预设（OpenAI 兼容协议）</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {presetList.map((p) => (
                <button
                  key={p.id}
                  id={`preset-${p.id}`}
                  type="button"
                  className={`btn btn-sm ${aiConfig.preset === p.id ? 'btn-vermilion' : ''}`}
                  onClick={() => handleSelectPreset(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '3px' }}>
              {activePreset.hint}
            </span>
          </div>

          {/* Connection Form */}
          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="input-ai-baseurl">
                API Base URL
              </label>
              <input
                id="input-ai-baseurl"
                type="text"
                className="form-input"
                value={aiConfig.baseUrl}
                onChange={(e) => updateAIConfig({ baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
              />
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="input-ai-apikey">
                API Key（仅保存在你的本地浏览器，绝不上传至任何第三方服务器）
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  id="input-ai-apikey"
                  type={showKey ? 'text' : 'password'}
                  className="form-input"
                  style={{ flex: 1 }}
                  value={aiConfig.apiKey}
                  onChange={(e) => updateAIConfig({ apiKey: e.target.value })}
                  placeholder={activePreset.requiresKey ? 'sk-...' : '本地 Ollama 可留空'}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label="切换密钥可见性"
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="input-ai-model">
                主模型（自由朱批 / 御前廷议 / 明史本纪）
              </label>
              <input
                id="input-ai-model"
                type="text"
                className="form-input"
                value={aiConfig.model}
                onChange={(e) => updateAIConfig({ model: e.target.value })}
                placeholder="deepseek-chat"
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="input-ai-fastmodel">
                快模型（可选：后台动态奏折 / 每季京报）
              </label>
              <input
                id="input-ai-fastmodel"
                type="text"
                className="form-input"
                value={aiConfig.fastModel}
                onChange={(e) => updateAIConfig({ fastModel: e.target.value })}
                placeholder="留空则与主模型一致"
              />
            </div>
          </div>

          {/* Privacy & Proxy checkboxes */}
          <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', fontSize: '0.8rem', marginBottom: '14px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={aiConfig.sessionOnlyKey}
                onChange={(e) => updateAIConfig({ sessionOnlyKey: e.target.checked })}
              />
              仅本会话内存保存 Key（关闭标签页即焚）
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={aiConfig.useDevProxy}
                onChange={(e) => updateAIConfig({ useDevProxy: e.target.checked })}
              />
              开启本地开发代理（仅 Vite dev 下解决自定义中转站跨域 CORS）
            </label>
          </div>

          {/* Independent 4-Layer Switches */}
          <div
            style={{
              padding: '12px 14px',
              background: 'var(--bg-paper-soft)',
              border: '1px solid var(--border-paper)',
              borderRadius: '4px',
              marginBottom: '14px',
            }}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '8px' }}>
              四层 AI 能力独立开关（按需控制 Token 成本）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.8rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={aiConfig.layers.rescript}
                  onChange={(e) =>
                    updateAIConfig({ layers: { ...aiConfig.layers, rescript: e.target.checked } })
                  }
                />
                Layer 1：御笔亲批（自由朱批防作弊裁判）
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={aiConfig.layers.audience}
                  onChange={(e) =>
                    updateAIConfig({ layers: { ...aiConfig.layers, audience: e.target.checked } })
                  }
                />
                Layer 2：平台召对 / 多臣御前廷议
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={aiConfig.layers.memorials}
                  onChange={(e) =>
                    updateAIConfig({ layers: { ...aiConfig.layers, memorials: e.target.checked } })
                  }
                />
                Layer 3：春秋笔法动态奏折（后台预生成）
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={aiConfig.layers.historian}
                  onChange={(e) =>
                    updateAIConfig({ layers: { ...aiConfig.layers, historian: e.target.checked } })
                  }
                />
                Layer 4：每季《京报》与终局《明史本纪》
              </label>
            </div>
          </div>

          {/* Connection Test Button & Result */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '18px' }}>
            <button
              id="btn-test-ai"
              type="button"
              className="btn btn-ebony"
              disabled={testing || !aiConfig.baseUrl.trim() || !aiConfig.model.trim()}
              onClick={handleTest}
            >
              {testing ? <Loader2 size={14} /> : <Cpu size={14} />}
              {testing ? '正在通联译官…' : '测试接口连通性'}
            </button>

            {testResult && (
              <span
                style={{
                  fontSize: '0.8rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  color: testResult.ok ? 'var(--jade)' : 'var(--vermilion)',
                }}
              >
                {testResult.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                {testResult.message}
              </span>
            )}
          </div>

          {/* Save Export / Import */}
          <div
            style={{
              paddingTop: '14px',
              borderTop: '1px dashed var(--border-strong)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              <strong>本地档册备份</strong>（游戏每一步已自动保存至浏览器本地）
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button id="btn-export-save" type="button" className="btn btn-sm" onClick={handleExportSave}>
                <Download size={14} />
                导出存档 JSON
              </button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} />
                导入存档
                <input
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-vermilion" onClick={() => setShowAISettings(false)}>
            保存并关闭
          </button>
        </div>
      </div>
    </div>
  )
}
