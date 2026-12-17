import {
  Activity,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  RefreshCw,
  Server,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  AI_PROVIDER_PRESETS,
  CLOUDFLARE_WORKER_PROXY_TEMPLATE,
  deleteAIProfile,
  fetchAvailableModels,
  getAITelemetry,
  loadAIProfiles,
  resetAITelemetry,
  resolveEffectiveProxyMode,
  saveAIProfile,
  subscribeAITelemetry,
  testAIConnection,
} from '../ai/client'
import type {
  AIProfileSlot,
  AIProviderPresetId,
  AIProxyMode,
  AISessionTelemetry,
} from '../engine/types'
import { useGameStore } from '../store/gameStore'

const PRESET_GROUPS: Array<{ key: 'cn' | 'global' | 'local' | 'custom'; label: string }> = [
  { key: 'cn', label: '国内直连推荐' },
  { key: 'global', label: '国际主流' },
  { key: 'local', label: '本地零费 / 自定义' },
]

export function AISettingsModal() {
  const showAISettings = useGameStore((s) => s.showAISettings)
  const setShowAISettings = useGameStore((s) => s.setShowAISettings)
  const aiConfig = useGameStore((s) => s.aiConfig)
  const updateAIConfig = useGameStore((s) => s.updateAIConfig)
  const exportSaveJson = useGameStore((s) => s.exportSaveJson)
  const importSaveJson = useGameStore((s) => s.importSaveJson)
  const pushToast = useGameStore((s) => s.pushToast)

  const [activeTab, setActiveTab] = useState<'provider' | 'proxy' | 'profiles'>('provider')
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([])
  const [modelFetchMsg, setModelFetchMsg] = useState<string | null>(null)
  const [showWorkerScript, setShowWorkerScript] = useState(false)
  const [profiles, setProfiles] = useState<AIProfileSlot[]>(() => loadAIProfiles())
  const [newProfileName, setNewProfileName] = useState('')
  const [telemetry, setTelemetry] = useState<AISessionTelemetry>(() => getAITelemetry())

  useEffect(() => {
    if (!showAISettings) return
    setTelemetry(getAITelemetry())
    setProfiles(loadAIProfiles())
    return subscribeAITelemetry(setTelemetry)
  }, [showAISettings])

  if (!showAISettings) return null

  const presetList = Object.values(AI_PROVIDER_PRESETS)
  const activePreset = AI_PROVIDER_PRESETS[aiConfig.preset] ?? AI_PROVIDER_PRESETS.custom
  const effectiveProxyMode = resolveEffectiveProxyMode(aiConfig)

  const handleSelectPreset = (presetId: AIProviderPresetId) => {
    const p = AI_PROVIDER_PRESETS[presetId]
    updateAIConfig({
      preset: presetId,
      baseUrl: p.baseUrl || aiConfig.baseUrl,
      model: p.defaultModel || aiConfig.model,
      fastModel: p.defaultFastModel || aiConfig.fastModel,
      compatNoJsonMode: !p.supportsJsonMode,
    })
    setTestResult(null)
    setDiscoveredModels([])
    setModelFetchMsg(null)
  }

  const handleSetProxyMode = (mode: AIProxyMode) => {
    updateAIConfig({
      proxyMode: mode,
      useDevProxy: mode === 'dev_proxy',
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

  const handleFetchModels = async () => {
    setFetchingModels(true)
    setModelFetchMsg(null)
    const res = await fetchAvailableModels(aiConfig)
    setFetchingModels(false)
    setModelFetchMsg(res.message)
    if (res.ok) {
      setDiscoveredModels(res.models.slice(0, 24))
    }
  }

  const handleCopyWorker = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_PROXY_TEMPLATE)
      pushToast('success', '已复制 Cloudflare Worker 跨域代理脚本')
    } catch {
      pushToast('warn', '剪贴板复制受限，请展开脚本手动复制')
      setShowWorkerScript(true)
    }
  }

  const handleSaveProfile = () => {
    const label =
      newProfileName.trim() || `${activePreset.shortName} · ${aiConfig.model.slice(0, 18) || '默认'}`
    const next = saveAIProfile(
      {
        name: label,
        preset: aiConfig.preset,
        baseUrl: aiConfig.baseUrl,
        apiKey: aiConfig.apiKey,
        model: aiConfig.model,
        fastModel: aiConfig.fastModel,
        proxyMode: effectiveProxyMode,
        customProxyUrl: aiConfig.customProxyUrl,
        compatNoJsonMode: aiConfig.compatNoJsonMode,
      },
      aiConfig.sessionOnlyKey,
    )
    setProfiles(next)
    setNewProfileName('')
    pushToast('success', `已存入译官方案：「${label}」`)
  }

  const handleApplyProfile = (prof: AIProfileSlot) => {
    updateAIConfig({
      preset: prof.preset,
      baseUrl: prof.baseUrl,
      apiKey: prof.apiKey || aiConfig.apiKey,
      model: prof.model,
      fastModel: prof.fastModel,
      proxyMode: prof.proxyMode,
      useDevProxy: prof.proxyMode === 'dev_proxy',
      customProxyUrl: prof.customProxyUrl ?? '',
      compatNoJsonMode: Boolean(prof.compatNoJsonMode),
    })
    setTestResult(null)
    pushToast('info', `已切换译官方案：「${prof.name}」`)
  }

  const handleDeleteProfile = (id: string) => {
    setProfiles(deleteAIProfile(id))
    pushToast('info', '已删除该译官方案')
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

  const avgLatency =
    telemetry.successCalls > 0 ? Math.round(telemetry.totalLatencyMs / telemetry.successCalls) : 0

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="司礼监 AI 译官与存档设置">
      <div className="modal-window modal-window-wide" style={{ maxWidth: '820px' }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Cpu size={18} />
              司礼监 AI 译官署 · BYOK 模型预设与代理增强
            </h2>
            <div style={{ fontSize: '0.74rem', color: 'var(--gold-bright)', marginTop: '2px' }}>
              当前预设：{activePreset.shortName} · 通道：
              {effectiveProxyMode === 'direct'
                ? '浏览器直连'
                : effectiveProxyMode === 'dev_proxy'
                  ? 'Vite 本地代理'
                  : '自定义 CORS 代理'}
              {telemetry.totalCalls > 0 && ` · 本局调用 ${telemetry.totalCalls} 次`}
            </div>
          </div>
          <button
            id="btn-close-ai-settings"
            type="button"
            className="btn btn-ghost-dark"
            onClick={() => setShowAISettings(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="codex-tabs codex-tabs-3" role="tablist" aria-label="AI 配置分页">
          <button
            id="tab-ai-provider"
            type="button"
            role="tab"
            aria-selected={activeTab === 'provider'}
            className={`codex-tab ${activeTab === 'provider' ? 'active' : ''}`}
            onClick={() => setActiveTab('provider')}
          >
            <Cpu size={14} />
            模型预设与四层开关
          </button>
          <button
            id="tab-ai-proxy"
            type="button"
            role="tab"
            aria-selected={activeTab === 'proxy'}
            className={`codex-tab ${activeTab === 'proxy' ? 'active' : ''}`}
            onClick={() => setActiveTab('proxy')}
          >
            <Globe size={14} />
            跨域代理与容错兼容
          </button>
          <button
            id="tab-ai-profiles"
            type="button"
            role="tab"
            aria-selected={activeTab === 'profiles'}
            className={`codex-tab ${activeTab === 'profiles' ? 'active' : ''}`}
            onClick={() => setActiveTab('profiles')}
          >
            <Activity size={14} />
            方案库 · 监控 · 档册（{profiles.length}）
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'provider' && (
            <>
              {/* Master Toggle */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  background: 'var(--bg-paper-soft)',
                  border: '1px solid var(--border-paper)',
                  borderRadius: '4px',
                  marginBottom: '14px',
                }}
              >
                <div>
                  <strong style={{ fontSize: '0.9rem' }}>启用四层 AI 朝政引擎（含事件链续写与廷议扮演）</strong>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                    关闭或未填 Key 时，游戏仍 100% 完整运行于单机剧本与分支事件链模式。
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

              {/* Grouped Provider Presets */}
              <div className="form-field full" style={{ marginBottom: '12px' }}>
                <span className="form-label">选择模型供应商一键预设（11 款 OpenAI 兼容端点）</span>
                <div className="ai-preset-groups">
                  {PRESET_GROUPS.map((grp) => {
                    const items = presetList.filter((p) =>
                      grp.key === 'local' ? p.group === 'local' || p.group === 'custom' : p.group === grp.key,
                    )
                    return (
                      <div key={grp.key} className="ai-preset-group-row">
                        <span className="ai-preset-group-label">{grp.label}</span>
                        <div className="ai-preset-chips">
                          {items.map((p) => (
                            <button
                              key={p.id}
                              id={`preset-${p.id}`}
                              type="button"
                              className={`btn btn-sm ${aiConfig.preset === p.id ? 'btn-vermilion' : ''}`}
                              onClick={() => handleSelectPreset(p.id)}
                            >
                              {p.shortName}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                  <strong>{activePreset.name}：</strong>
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
                    API Key（仅保存在本地浏览器，绝不上传至游戏方服务器）
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      id="input-ai-apikey"
                      type={showKey ? 'text' : 'password'}
                      className="form-input"
                      style={{ flex: 1 }}
                      value={aiConfig.apiKey}
                      onChange={(e) => updateAIConfig({ apiKey: e.target.value })}
                      placeholder={activePreset.requiresKey ? 'sk-...' : '本地 Ollama / LM Studio 可留空'}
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
                    主模型（朱批裁判 / 廷议辩论 / 毅宗本纪）
                  </label>
                  <input
                    id="input-ai-model"
                    type="text"
                    className="form-input"
                    value={aiConfig.model}
                    onChange={(e) => updateAIConfig({ model: e.target.value })}
                    placeholder="deepseek-chat"
                  />
                  {activePreset.suggestedModels.length > 0 && (
                    <div className="ai-model-chips">
                      {activePreset.suggestedModels.map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`rescript-hint-chip ${aiConfig.model === m ? 'active' : ''}`}
                          onClick={() => updateAIConfig({ model: m })}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="input-ai-fastmodel">
                    快模型（后台奏折事件链 / 每季京报）
                  </label>
                  <input
                    id="input-ai-fastmodel"
                    type="text"
                    className="form-input"
                    value={aiConfig.fastModel}
                    onChange={(e) => updateAIConfig({ fastModel: e.target.value })}
                    placeholder="留空则与主模型一致"
                  />
                  {activePreset.suggestedModels.length > 0 && (
                    <div className="ai-model-chips">
                      {activePreset.suggestedModels.map((m) => (
                        <button
                          key={`fast-${m}`}
                          type="button"
                          className={`rescript-hint-chip ${aiConfig.fastModel === m ? 'active' : ''}`}
                          onClick={() => updateAIConfig({ fastModel: m })}
                        >
                          快:{m.split('/').pop()}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Live Model Discovery & Connection Test */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <button
                  id="btn-test-ai"
                  type="button"
                  className="btn btn-ebony btn-sm"
                  disabled={testing || !aiConfig.baseUrl.trim() || !aiConfig.model.trim()}
                  onClick={handleTest}
                >
                  {testing ? <Loader2 size={14} className="spin" /> : <Cpu size={14} />}
                  {testing ? '正在通联译官…' : '测试接口连通性'}
                </button>

                <button
                  id="btn-fetch-models"
                  type="button"
                  className="btn btn-sm"
                  disabled={fetchingModels || !aiConfig.baseUrl.trim()}
                  onClick={handleFetchModels}
                >
                  {fetchingModels ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                  拉取可用模型列表
                </button>

                {testResult && (
                  <span
                    style={{
                      fontSize: '0.78rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      color: testResult.ok ? 'var(--jade)' : 'var(--vermilion)',
                    }}
                  >
                    {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                    {testResult.message}
                  </span>
                )}
              </div>

              {modelFetchMsg && (
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', marginBottom: '8px' }}>
                  {modelFetchMsg}
                  {discoveredModels.length > 0 && (
                    <div className="ai-model-chips" style={{ marginTop: '5px' }}>
                      {discoveredModels.map((m) => (
                        <button
                          key={`disc-${m}`}
                          type="button"
                          className="rescript-hint-chip"
                          onClick={() => updateAIConfig({ model: m })}
                          title="点击设为主模型"
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Independent 4-Layer Switches */}
              <div
                style={{
                  padding: '10px 12px',
                  background: 'var(--bg-paper-soft)',
                  border: '1px solid var(--border-paper)',
                  borderRadius: '4px',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '7px' }}>
                  四层 AI 能力独立开关（按需控制 Token 成本）
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px', fontSize: '0.78rem' }}>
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
                    Layer 2：御前廷议（自由插话 / 多臣辩论）
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={aiConfig.layers.memorials}
                      onChange={(e) =>
                        updateAIConfig({ layers: { ...aiConfig.layers, memorials: e.target.checked } })
                      }
                    />
                    Layer 3：动态奏折事件链（多季分支续写）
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
            </>
          )}

          {activeTab === 'proxy' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <div className="form-label" style={{ marginBottom: '7px' }}>
                  请求转发与跨域（CORS）代理通道
                </div>
                <div className="ai-proxy-grid" role="radiogroup" aria-label="选择 AI 代理模式">
                  <button
                    id="btn-proxy-direct"
                    type="button"
                    role="radio"
                    aria-checked={effectiveProxyMode === 'direct'}
                    className={`ai-proxy-card ${effectiveProxyMode === 'direct' ? 'selected' : ''}`}
                    onClick={() => handleSetProxyMode('direct')}
                  >
                    <strong>浏览器直连（默认）</strong>
                    <span>适用于 DeepSeek / 硅基流动 / 智谱 / 通义 / Gemini / OpenRouter 等支持 CORS 的官方接口。</span>
                  </button>
                  <button
                    id="btn-proxy-dev"
                    type="button"
                    role="radio"
                    aria-checked={effectiveProxyMode === 'dev_proxy'}
                    className={`ai-proxy-card ${effectiveProxyMode === 'dev_proxy' ? 'selected' : ''}`}
                    onClick={() => handleSetProxyMode('dev_proxy')}
                  >
                    <strong>Vite 本地开发代理</strong>
                    <span>经由 <code>/api/llm-proxy</code> 与 <code>/api/llm-models</code> 转发，仅限本地 <code>npm run dev</code>。</span>
                  </button>
                  <button
                    id="btn-proxy-custom"
                    type="button"
                    role="radio"
                    aria-checked={effectiveProxyMode === 'custom_proxy'}
                    className={`ai-proxy-card ${effectiveProxyMode === 'custom_proxy' ? 'selected' : ''}`}
                    onClick={() => handleSetProxyMode('custom_proxy')}
                  >
                    <strong>自定义 CORS 代理 URL</strong>
                    <span>适用于 GitHub Pages 静态部署，通过自建 Cloudflare Worker / 反向代理解决中转站跨域。</span>
                  </button>
                </div>
              </div>

              {effectiveProxyMode === 'custom_proxy' && (
                <div className="form-field full">
                  <label className="form-label" htmlFor="input-custom-proxy-url">
                    自定义代理地址（转发时自动附加 <code>x-target-url</code> 请求头）
                  </label>
                  <input
                    id="input-custom-proxy-url"
                    type="text"
                    className="form-input"
                    value={aiConfig.customProxyUrl ?? ''}
                    onChange={(e) => updateAIConfig({ customProxyUrl: e.target.value })}
                    placeholder="https://your-llm-proxy.yourname.workers.dev"
                  />
                </div>
              )}

              {/* Cloudflare Worker 1-click template */}
              <div className="ai-worker-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 700 }}>
                    <Server size={14} color="#e5bc69" />
                    静态站（GitHub Pages）专属 Cloudflare Worker 跨域代理脚本
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn btn-sm" onClick={() => setShowWorkerScript((v) => !v)}>
                      {showWorkerScript ? '收起代码' : '展开脚本'}
                    </button>
                    <button id="btn-copy-worker" type="button" className="btn btn-sm btn-gold" onClick={handleCopyWorker}>
                      <ClipboardCopy size={13} />
                      复制 Worker 代码
                    </button>
                  </div>
                </div>
                {showWorkerScript && (
                  <pre className="ai-worker-code">{CLOUDFLARE_WORKER_PROXY_TEMPLATE}</pre>
                )}
              </div>

              {/* Reliability & Compatibility */}
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="input-ai-timeout">
                    单次请求超时（秒，默认 35s）
                  </label>
                  <input
                    id="input-ai-timeout"
                    type="number"
                    min={8}
                    max={120}
                    className="form-input"
                    value={Math.round((aiConfig.timeoutMs ?? 35000) / 1000)}
                    onChange={(e) =>
                      updateAIConfig({
                        timeoutMs: Math.max(8, Math.min(120, Number(e.target.value) || 35)) * 1000,
                      })
                    }
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="input-ai-retries">
                    限流 / 5xx 自动退避重试次数（0–3）
                  </label>
                  <input
                    id="input-ai-retries"
                    type="number"
                    min={0}
                    max={3}
                    className="form-input"
                    value={aiConfig.maxRetries ?? 1}
                    onChange={(e) =>
                      updateAIConfig({
                        maxRetries: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                      })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', cursor: 'pointer' }}>
                  <input
                    id="chk-compat-no-json"
                    type="checkbox"
                    checked={Boolean(aiConfig.compatNoJsonMode)}
                    onChange={(e) => updateAIConfig({ compatNoJsonMode: e.target.checked })}
                  />
                  强制关闭 <code>response_format: json_object</code>（适配推理模型与不支持 JSON Mode 的第三方中转；默认遇 400 也会自动回退）
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={aiConfig.sessionOnlyKey}
                    onChange={(e) => updateAIConfig({ sessionOnlyKey: e.target.checked })}
                  />
                  仅本会话内存保存 Key（刷新或关闭标签页自动焚毁，不写入 localStorage）
                </label>
              </div>
            </div>
          )}

          {activeTab === 'profiles' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Named Profile Slots */}
              <div className="hud-card">
                <div className="section-subhead">
                  <span>多套译官方案快速切换（最多 6 套）</span>
                  <span>{aiConfig.sessionOnlyKey ? '焚毁模式下不保存 Key' : '本地持久化'}</span>
                </div>
                <div style={{ display: 'flex', gap: '7px', marginBottom: '10px' }}>
                  <input
                    id="input-profile-name"
                    type="text"
                    className="form-input"
                    style={{ flex: 1 }}
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder={`为当前方案命名，如「${activePreset.shortName} 主力」…`}
                  />
                  <button
                    id="btn-save-profile"
                    type="button"
                    className="btn btn-sm btn-gold"
                    onClick={handleSaveProfile}
                  >
                    <BookmarkPlus size={14} />
                    存为方案
                  </button>
                </div>

                {profiles.length === 0 ? (
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    尚未保存方案。可将常用的 DeepSeek、智谱免费 Flash 或本机 Ollama 配置各存一套，随时一键切换。
                  </div>
                ) : (
                  <div className="ai-profile-list">
                    {profiles.map((prof) => (
                      <div key={prof.id} className="ai-profile-row">
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: '0.84rem' }}>{prof.name}</strong>
                          <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            {AI_PROVIDER_PRESETS[prof.preset]?.shortName ?? prof.preset} · {prof.model || '未填模型'} ·{' '}
                            {prof.proxyMode === 'direct'
                              ? '直连'
                              : prof.proxyMode === 'dev_proxy'
                                ? 'Vite代理'
                                : '自定义代理'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-ebony"
                            onClick={() => handleApplyProfile(prof)}
                          >
                            启用
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleDeleteProfile(prof.id)}
                            aria-label={`删除方案 ${prof.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Live Session Telemetry */}
              <div className="hud-card">
                <div className="section-subhead">
                  <span>本会话译官调用遥测（Token 与延迟）</span>
                  <button
                    type="button"
                    className="btn-link-ink"
                    onClick={() => {
                      resetAITelemetry()
                      pushToast('info', '已重置本会话 AI 遥测统计')
                    }}
                  >
                    清零计数
                  </button>
                </div>
                <div className="ai-telemetry-grid">
                  <div>
                    <span>总调用 / 成功</span>
                    <strong>
                      {telemetry.totalCalls} / {telemetry.successCalls}
                    </strong>
                  </div>
                  <div>
                    <span>失败 / 自动重试</span>
                    <strong>
                      {telemetry.failedCalls} / {telemetry.retries}
                    </strong>
                  </div>
                  <div>
                    <span>平均 / 最近耗时</span>
                    <strong>
                      {avgLatency ? `${avgLatency}ms` : '—'} /{' '}
                      {telemetry.lastLatencyMs ? `${telemetry.lastLatencyMs}ms` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span>累计 Token（入 / 出）</span>
                    <strong>
                      {telemetry.promptTokens} / {telemetry.completionTokens}
                    </strong>
                  </div>
                </div>
                {telemetry.lastError && (
                  <div style={{ fontSize: '0.73rem', color: 'var(--vermilion)', marginTop: '6px' }}>
                    最近报错：{telemetry.lastError}
                  </div>
                )}
              </div>

              {/* Save Export / Import */}
              <div
                style={{
                  paddingTop: '12px',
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
          )}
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
