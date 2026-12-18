import { AI_PROVIDER_PRESETS, DEFAULT_AI_CONFIG, isAIConfigured, resolveEffectiveProxyMode, callChatCompletion, testAIConnection } from './client.mjs'

// Same local key and layer names as src/store/gameStore.ts. A session key
// is deliberately restricted to this page's memory, outside play() and replay().
const storageKey = 'chongzhen_sim_ai_config_v1'
let active
let memoryOnly = false

function bounded(value, fallback, min, max) {
  if (value === '' || !Number.isFinite(Number(value))) return fallback
  return Math.max(min, Math.min(max, Math.round(Number(value))))
}

function current() {
  if (active) return active
  const defaults = DEFAULT_AI_CONFIG
  active = { ...defaults, sessionOnlyKey: true, layers: { ...defaults.layers } }
  try {
    const raw = JSON.parse(window.localStorage.getItem(storageKey) || 'null')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return active
    for (const key of Object.keys(defaults)) {
      if (typeof raw[key] === typeof defaults[key] && key !== 'layers') active[key] = raw[key]
    }
    for (const key of Object.keys(active.layers)) {
      if (typeof raw.layers?.[key] === 'boolean') active.layers[key] = raw.layers[key]
    }
    active.sessionOnlyKey = raw.sessionOnlyKey === true
    if (active.sessionOnlyKey) active.apiKey = ''
    if (!Object.hasOwn(AI_PROVIDER_PRESETS, active.preset)) active.preset = 'custom'
    active.timeoutMs = bounded(active.timeoutMs, 35000, 5000, 120000)
    active.maxRetries = bounded(active.maxRetries, 1, 0, 3)
    const mode = raw.proxyMode ?? (raw.useDevProxy ? 'dev_proxy' : 'direct')
    active.proxyMode = resolveEffectiveProxyMode({ ...active, proxyMode: mode })
    if (mode === 'custom_proxy') active.proxyMode = mode
    active.useDevProxy = active.proxyMode === 'dev_proxy'
    if (typeof raw.baseUrl !== 'string' || typeof raw.model !== 'string') active.enabled = false
  } catch {
    memoryOnly = true
  }
  return active
}

function storeSettings(next) {
  try {
    const stored = next.sessionOnlyKey ? { ...next, apiKey: '' } : next
    window.localStorage.setItem(storageKey, JSON.stringify(stored))
    memoryOnly = false
  } catch {
    if (!next.sessionOnlyKey || (!active.sessionOnlyKey && active.apiKey)) {
      return '浏览器未能写入配置，原有设置仍保留。请检查本地存储权限或空间。'
    }
    memoryOnly = true
  }
  active = next
  return ''
}

function endpoint(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.hash
  } catch {
    return false
  }
}

function problem(cfg) {
  if (!endpoint(cfg.baseUrl)) return '请填写完整的 HTTP 或 HTTPS 接口地址。'
  if (!cfg.model.trim()) return '请填写模型名称。'
  if (cfg.proxyMode === 'custom_proxy' && !endpoint(cfg.customProxyUrl)) return '请填写有效的代理地址。'
  if (cfg.proxyMode === 'dev_proxy' && globalThis.location?.protocol === 'file:') return '文件打开的单页无法访问开发代理。请改用直连或自定义代理。'
  if (!isAIConfigured(cfg)) return '请填写该服务的 API 密钥。'
  return ''
}

export function aiReady(layer) {
  const cfg = current()
  const allowed = layer === 'court' ? cfg.layers.audience : layer === 'rescript' && cfg.layers.rescript
  return Boolean(cfg.enabled && allowed && !problem(cfg))
}

// A service or proxy may echo arbitrary input in an error. Only display local
// descriptions and a numeric HTTP status. Do not pass the original error to the UI.
function safeFailure(error, signal) {
  if (signal?.aborted) return Object.assign(new Error('已取消请求。'), { name: 'AbortError' })
  const text = error instanceof Error ? error.message : ''
  const status = text.match(/^API 请求失败 \((\d{3})\)/)?.[1]
  if (status === '401' || status === '403') return Error('授权未通过，请检查密钥及模型权限。')
  if (status === '429') return Error('服务限流，请稍后再试或检查可用额度。')
  if (status) return Error(`接口返回 HTTP ${status}，请核对模型与服务地址。`)
  if (text.startsWith('请求超时')) return Error('请求超时，可在高级设置中延长期限。')
  if (text === '模型返回内容为空') return Error('模型没有返回文字，请换个模型再试。')
  return Error('未取得可用回复，请检查服务地址、网络或跨域代理。')
}

export async function ask(layer, system, user, signal) {
  if (signal?.aborted) throw safeFailure(null, signal)
  if (!aiReady(layer)) throw Error('请先在 AI 设置中启用这一项并补全配置。')
  const cfg = current()
  const court = layer === 'court'
  try {
    const answer = await callChatCompletion(cfg, [
      { role: 'system', content: system }, { role: 'user', content: user },
    ], { jsonMode: true, temperature: court ? 0.84 : 0.65, maxTokens: court ? 1200 : 950, signal })
    if (signal?.aborted || typeof answer !== 'string' || !answer.trim()) throw Error('模型返回内容为空')
    if (cfg.apiKey.trim().length >= 6 && answer.includes(cfg.apiKey.trim())) throw Error()
    return answer
  } catch (error) {
    throw safeFailure(error, signal)
  }
}

export function settingsHTML() {
  // User-entered fields are set through DOM properties in bindSettings. Never
  // interpolate saved keys, arbitrary service text or custom URLs into HTML.
  const options = Object.values(AI_PROVIDER_PRESETS)
    .map(p => `<option value="${p.id}">${p.shortName}</option>`).join('')
  return `<form class="yuji-ai" autocomplete="off" novalidate method="dialog">
    <div class="yai-switches">
      <label><input name="enabled" type="checkbox">启用 AI</label>
      <label><input name="rescript" type="checkbox">自由朱批</label>
      <label><input name="audience" type="checkbox">御前廷议</label>
    </div>
    <p class="yai-note">使用时会把奏疏、局势、近期批答和你的文字发给所选服务，可能计费。关闭后仍可离线游玩。</p>
    <div class="yai-pair">
      <label>服务商<select name="preset">${options}</select></label>
      <label>模型<input name="model" type="text" list="yai-models" placeholder="填写模型 ID" spellcheck="false"></label>
      <datalist id="yai-models"></datalist>
    </div>
    <label>接口地址 · OpenAI 兼容<input name="baseUrl" type="text" inputmode="url" placeholder="https://…/v1" spellcheck="false"></label>
    <div class="yai-secret">
      <label>API 密钥<input name="apiKey" type="password" autocomplete="new-password" spellcheck="false"></label>
      <button name="forget" type="button" class="line">清除密钥</button>
    </div>
    <label class="yai-check"><input name="sessionOnlyKey" type="checkbox">密钥仅存本页内存，刷新或关页即清除</label>
    <p class="yai-note" data-memory></p>
    <details>
      <summary>高级设置 · 代理、超时与兼容模式</summary>
      <label>连接方式<select name="proxyMode">
        <option value="direct">浏览器直连</option>
        <option value="dev_proxy">Vite 本地开发代理</option>
        <option value="custom_proxy">自定义代理</option>
      </select></label>
      <label data-proxy>代理地址<input name="customProxyUrl" type="text" inputmode="url" spellcheck="false"></label>
      <p class="yai-note" data-proxy-note>代理会收到密钥和请求内容，请只使用可信服务。</p>
      <div class="yai-pair">
        <label>超时秒数<input name="timeout" type="number" min="5" max="120" step="1"></label>
        <label>失败重试次数<input name="maxRetries" type="number" min="0" max="3" step="1"></label>
      </div>
      <label class="yai-check"><input name="compatNoJsonMode" type="checkbox">不强制 JSON 模式，兼容部分中转或推理模型</label>
    </details>
    <p class="yai-message" role="status" aria-live="polite"></p>
    <div class="yai-actions">
      <button type="submit" class="primary">保存设置</button>
      <button type="button" name="probe" class="line">测试连接</button>
      <small>测试会发送简短问候，可能计费。</small>
    </div>
  </form>`
}

export function bindSettings(el, onSaved) {
  const form = el.querySelector('.yuji-ai')
  const f = form.elements
  form.closest?.('dialog')?.addEventListener('close', () => { f.apiKey.value = '' }, { once: true })
  const cfg = current()
  const status = form.querySelector('[role=status]')
  let keep = Boolean(cfg.apiKey)
  let revision = 0
  for (const key of ['preset', 'baseUrl', 'model', 'proxyMode', 'customProxyUrl', 'maxRetries']) f[key].value = cfg[key]
  for (const key of ['enabled', 'sessionOnlyKey', 'compatNoJsonMode']) f[key].checked = cfg[key]
  f.rescript.checked = cfg.layers.rescript
  f.audience.checked = cfg.layers.audience
  f.timeout.value = cfg.timeoutMs / 1000

  function refresh() {
    const preset = AI_PROVIDER_PRESETS[f.preset.value]
    f.apiKey.placeholder = keep ? '已设置，留空保留原密钥' : preset.requiresKey ? '请输入密钥' : '本地模型可留空'
    f.forget.disabled = !keep && !f.apiKey.value
    form.querySelector('[data-proxy]').hidden = f.proxyMode.value !== 'custom_proxy'
    form.querySelector('[data-proxy-note]').hidden = f.proxyMode.value === 'direct'
    form.querySelector('[data-memory]').textContent = memoryOnly
      ? '本地存储不可用，设置仅在本页生效。'
      : f.sessionOnlyKey.checked ? '密钥不会写入御档。换服务或代理需重新输入。'
        : '同源原版共享配置。密钥以明文保存在此浏览器，请勿在公用设备上使用。'
    form.querySelector('datalist').innerHTML = preset.suggestedModels.map(id => `<option value="${id}"></option>`).join('')
  }

  function clearKey() {
    keep = false
    f.apiKey.value = ''
    revision++
    status.textContent = ''
    refresh()
  }

  function draft() {
    const preset = f.preset.value
    const proxyMode = f.proxyMode.value
    const baseUrl = f.baseUrl.value.trim()
    const customProxyUrl = f.customProxyUrl.value.trim()
    const sameTarget = preset === cfg.preset && baseUrl === cfg.baseUrl.trim() &&
      proxyMode === cfg.proxyMode && (proxyMode !== 'custom_proxy' || customProxyUrl === cfg.customProxyUrl.trim())
    return {
      ...cfg, enabled: f.enabled.checked, preset, baseUrl, model: f.model.value.trim(),
      fastModel: preset === cfg.preset ? cfg.fastModel : AI_PROVIDER_PRESETS[preset].defaultFastModel,
      apiKey: f.apiKey.value.trim() || (keep && sameTarget ? cfg.apiKey : ''),
      sessionOnlyKey: f.sessionOnlyKey.checked, proxyMode, useDevProxy: proxyMode === 'dev_proxy', customProxyUrl,
      timeoutMs: bounded(f.timeout.value * 1000, 35000, 5000, 120000),
      maxRetries: bounded(f.maxRetries.value, 1, 0, 3), compatNoJsonMode: f.compatNoJsonMode.checked,
      layers: { ...cfg.layers, rescript: f.rescript.checked, audience: f.audience.checked },
    }
  }

  form.oninput = () => {
    revision++
    status.textContent = ''
    f.forget.disabled = !keep && !f.apiKey.value
  }
  f.preset.onchange = () => {
    const p = AI_PROVIDER_PRESETS[f.preset.value]
    f.baseUrl.value = p.baseUrl
    f.model.value = p.defaultModel
    f.compatNoJsonMode.checked = !p.supportsJsonMode
    clearKey()
  }
  f.baseUrl.oninput = f.customProxyUrl.oninput = f.proxyMode.onchange = clearKey
  f.sessionOnlyKey.onchange = refresh
  f.forget.onclick = () => {
    clearKey()
    f.enabled.checked = false
    status.textContent = '保存后将清除本页配置的密钥并关闭 AI。'
  }
  f.probe.onclick = async () => {
    const next = { ...draft(), enabled: true }
    const error = problem(next)
    if (error) { status.textContent = error; return }
    const started = revision
    f.probe.disabled = true
    status.textContent = '正在测试连接…'
    try {
      const result = await testAIConnection(next)
      if (started === revision) status.textContent = result.ok
        ? `连接成功，用时 ${result.latencyMs} 毫秒。保存后按勾选项目启用。`
        : '未能连通，请核对密钥、接口地址、模型和代理。'
    } finally {
      f.probe.disabled = false
    }
  }
  form.onsubmit = event => {
    event.preventDefault()
    const next = draft()
    const error = (next.enabled && problem(next)) || storeSettings(next)
    if (error) { status.textContent = error; return }
    f.apiKey.value = ''
    onSaved()
  }
  refresh()
}
