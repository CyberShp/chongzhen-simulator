import type {
  AIConfig,
  AIProfileSlot,
  AIProviderPresetId,
  AIProxyMode,
  AISessionTelemetry,
} from '../engine/types'

export interface ProviderPreset {
  id: AIProviderPresetId
  name: string
  shortName: string
  group: 'cn' | 'global' | 'local' | 'custom'
  baseUrl: string
  defaultModel: string
  defaultFastModel: string
  suggestedModels: string[]
  requiresKey: boolean
  supportsJsonMode: boolean
  corsFriendly: boolean
  hint: string
}

export const AI_PROVIDER_PRESETS: Record<AIProviderPresetId, ProviderPreset> = {
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek（推荐·古风极佳）',
    shortName: 'DeepSeek',
    group: 'cn',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    defaultFastModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '中文文言白话表现极佳、原生支持浏览器直连、单局成本约 ¥0.1–0.3。',
  },
  siliconflow: {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow（国内多模型）',
    shortName: '硅基流动',
    group: 'cn',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    defaultFastModel: 'Qwen/Qwen2.5-7B-Instruct',
    suggestedModels: [
      'deepseek-ai/DeepSeek-V3',
      'Qwen/Qwen2.5-72B-Instruct',
      'Qwen/Qwen2.5-7B-Instruct',
      'THUDM/glm-4-9b-chat',
    ],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '国内高速直连，聚合 DeepSeek / Qwen / GLM，含多款低价或免费快模型。',
  },
  qwen: {
    id: 'qwen',
    name: '通义千问 DashScope',
    shortName: '通义千问',
    group: 'cn',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    defaultFastModel: 'qwen-turbo',
    suggestedModels: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '阿里云百炼 OpenAI 兼容接口，文史知识扎实，qwen-turbo 适合快模型预热奏折。',
  },
  zhipu: {
    id: 'zhipu',
    name: '智谱清言 GLM（含免费 Flash）',
    shortName: '智谱 GLM',
    group: 'cn',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-plus',
    defaultFastModel: 'glm-4-flash',
    suggestedModels: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '国内低延迟直连，glm-4-flash 免费额度极适合用于后台动态奏折与每季京报。',
  },
  moonshot: {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    shortName: 'Kimi',
    group: 'cn',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    defaultFastModel: 'moonshot-v1-8k',
    suggestedModels: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-latest'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '长上下文叙事连贯性出色，多轮御前廷议与史传撰写流畅自然。',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini（OpenAI 兼容）',
    shortName: 'Gemini',
    group: 'global',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    defaultFastModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '响应极快、JSON 结构稳健、原生支持浏览器直连。',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    group: 'global',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    defaultFastModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1'],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '稳定通用，建议使用 gpt-4o-mini 或 gpt-4.1-mini 控制单局成本。',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter（多模型聚合）',
    shortName: 'OpenRouter',
    group: 'global',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat-v3-0324',
    defaultFastModel: 'google/gemini-2.5-flash',
    suggestedModels: [
      'deepseek/deepseek-chat-v3-0324',
      'google/gemini-2.5-flash',
      'anthropic/claude-3.7-sonnet',
      'openai/gpt-4.1-mini',
    ],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: true,
    hint: '一个 Key 自由切换 DeepSeek / Claude / Gemini / GPT，浏览器直连友好。',
  },
  ollama: {
    id: 'ollama',
    name: '本地 Ollama（零费用离线）',
    shortName: 'Ollama',
    group: 'local',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:14b',
    defaultFastModel: 'qwen2.5:7b',
    suggestedModels: ['qwen2.5:14b', 'qwen2.5:7b', 'deepseek-r1:14b'],
    requiresKey: false,
    supportsJsonMode: false,
    corsFriendly: false,
    hint: '连接本机 Ollama 服务，无需 Key；遇跨域请设 OLLAMA_ORIGINS="*" 或切本地代理。',
  },
  lmstudio: {
    id: 'lmstudio',
    name: '本地 LM Studio（桌面量化）',
    shortName: 'LM Studio',
    group: 'local',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    defaultFastModel: 'local-model',
    suggestedModels: ['local-model', 'qwen2.5-14b-instruct'],
    requiresKey: false,
    supportsJsonMode: false,
    corsFriendly: false,
    hint: '连接本机 LM Studio Local Server（默认 1234 端口），可点击「拉取模型列表」自动识别。',
  },
  custom: {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口',
    shortName: '自定义',
    group: 'custom',
    baseUrl: '',
    defaultModel: '',
    defaultFastModel: '',
    suggestedModels: [],
    requiresKey: true,
    supportsJsonMode: true,
    corsFriendly: false,
    hint: '兼容任何 OpenAI Chat Completions 格式中转站、OneAPI / NewAPI 或私有部署。',
  },
}

export const CLOUDFLARE_WORKER_PROXY_TEMPLATE = `// 部署到 Cloudflare Workers，即可为静态页面（如 GitHub Pages）提供专属 CORS 代理
export default {
  async fetch(request) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-target-url, HTTP-Referer, X-Title',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const targetUrl = request.headers.get('x-target-url');
    if (!targetUrl || !/^https?:\\/\\//i.test(targetUrl)) {
      return new Response(JSON.stringify({ error: 'Missing x-target-url' }), {
        status: 400,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    const forwardHeaders = new Headers();
    for (const key of ['content-type', 'authorization', 'http-referer', 'x-title']) {
      const val = request.headers.get(key);
      if (val) forwardHeaders.set(key, val);
    }

    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers: forwardHeaders,
      body: request.method === 'POST' ? request.body : undefined,
    });
    const respHeaders = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(cors)) respHeaders.set(k, v);
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  },
};`

export const DEFAULT_AI_CONFIG: AIConfig = {
  enabled: false,
  preset: 'deepseek',
  baseUrl: AI_PROVIDER_PRESETS.deepseek.baseUrl,
  apiKey: '',
  model: AI_PROVIDER_PRESETS.deepseek.defaultModel,
  fastModel: AI_PROVIDER_PRESETS.deepseek.defaultFastModel,
  useDevProxy: false,
  proxyMode: 'direct',
  customProxyUrl: '',
  timeoutMs: 35000,
  maxRetries: 1,
  compatNoJsonMode: false,
  sessionOnlyKey: false,
  layers: {
    rescript: true,
    audience: true,
    memorials: true,
    historian: true,
  },
}

const AI_PROFILES_STORAGE_KEY = 'chongzhen_sim_ai_profiles_v1'

export function loadAIProfiles(): AIProfileSlot[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(AI_PROFILES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (p): p is AIProfileSlot =>
        Boolean(p && typeof p === 'object' && typeof (p as AIProfileSlot).id === 'string'),
    )
  } catch {
    return []
  }
}

export function saveAIProfile(
  profile: Omit<AIProfileSlot, 'id'> & { id?: string },
  stripKey = false,
): AIProfileSlot[] {
  const existing = loadAIProfiles()
  const id = profile.id ?? `prof_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
  const entry: AIProfileSlot = {
    ...profile,
    id,
    apiKey: stripKey ? '' : profile.apiKey,
  }
  const idx = existing.findIndex((p) => p.id === id || p.name === entry.name)
  const next =
    idx >= 0
      ? existing.map((p, i) => (i === idx ? entry : p))
      : [entry, ...existing].slice(0, 6)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_PROFILES_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore quota errors
    }
  }
  return next
}

export function deleteAIProfile(id: string): AIProfileSlot[] {
  const next = loadAIProfiles().filter((p) => p.id !== id)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_PROFILES_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore quota errors
    }
  }
  return next
}

// =========================================================
// SESSION TELEMETRY (Token Usage, Latency & Retry Tracking)
// =========================================================

let sessionTelemetry: AISessionTelemetry = {
  totalCalls: 0,
  successCalls: 0,
  failedCalls: 0,
  retries: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalLatencyMs: 0,
  lastLatencyMs: null,
  lastError: null,
  lastModelUsed: null,
}

const telemetryListeners = new Set<(snap: AISessionTelemetry) => void>()

function emitTelemetry(): void {
  const snap = { ...sessionTelemetry }
  for (const listener of telemetryListeners) {
    listener(snap)
  }
}

export function getAITelemetry(): AISessionTelemetry {
  return { ...sessionTelemetry }
}

export function resetAITelemetry(): void {
  sessionTelemetry = {
    totalCalls: 0,
    successCalls: 0,
    failedCalls: 0,
    retries: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalLatencyMs: 0,
    lastLatencyMs: null,
    lastError: null,
    lastModelUsed: null,
  }
  emitTelemetry()
}

export function subscribeAITelemetry(listener: (snap: AISessionTelemetry) => void): () => void {
  telemetryListeners.add(listener)
  return () => {
    telemetryListeners.delete(listener)
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export function resolveEffectiveProxyMode(config: AIConfig): AIProxyMode {
  if (config.proxyMode === 'custom_proxy' && config.customProxyUrl?.trim()) {
    return 'custom_proxy'
  }
  if (config.proxyMode === 'dev_proxy' || (!config.proxyMode && config.useDevProxy)) {
    return 'dev_proxy'
  }
  return 'direct'
}

export function isAIConfigured(config: AIConfig): boolean {
  if (!config.enabled) return false
  if (!config.baseUrl.trim() || !config.model.trim()) return false
  const preset = AI_PROVIDER_PRESETS[config.preset]
  if (preset && !preset.requiresKey) return true
  return config.apiKey.trim().length > 0
}

export function buildEndpointUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/chat/completions')) return trimmed
  return `${trimmed}/chat/completions`
}

export function buildModelsEndpointUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/chat/completions')) {
    return `${trimmed.slice(0, -'/chat/completions'.length)}/models`
  }
  if (trimmed.endsWith('/models')) return trimmed
  return `${trimmed}/models`
}

export function buildRequestInit(
  config: AIConfig,
  body: Record<string, unknown>,
): { url: string; init: RequestInit } {
  const targetUrl = buildEndpointUrl(config.baseUrl)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (config.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${config.apiKey.trim()}`
  }
  if (config.preset === 'openrouter') {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    headers['X-Title'] = 'Chongzhen Simulator'
  }

  const proxyMode = resolveEffectiveProxyMode(config)
  if (proxyMode === 'dev_proxy') {
    headers['x-target-url'] = targetUrl
    return {
      url: '/api/llm-proxy',
      init: {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      },
    }
  }

  if (proxyMode === 'custom_proxy' && config.customProxyUrl?.trim()) {
    headers['x-target-url'] = targetUrl
    return {
      url: config.customProxyUrl.trim(),
      init: {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      },
    }
  }

  return {
    url: targetUrl,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    },
  }
}

export function buildModelsRequestInit(config: AIConfig): { url: string; init: RequestInit } {
  const targetUrl = buildModelsEndpointUrl(config.baseUrl)
  const headers: Record<string, string> = {}
  if (config.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${config.apiKey.trim()}`
  }
  if (config.preset === 'openrouter') {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    headers['X-Title'] = 'Chongzhen Simulator'
  }

  const proxyMode = resolveEffectiveProxyMode(config)
  if (proxyMode === 'dev_proxy') {
    headers['x-target-url'] = targetUrl
    return {
      url: '/api/llm-models',
      init: {
        method: 'GET',
        headers,
      },
    }
  }

  if (proxyMode === 'custom_proxy' && config.customProxyUrl?.trim()) {
    headers['x-target-url'] = targetUrl
    return {
      url: config.customProxyUrl.trim(),
      init: {
        method: 'GET',
        headers,
      },
    }
  }

  return {
    url: targetUrl,
    init: {
      method: 'GET',
      headers,
    },
  }
}

function shouldUseJsonMode(config: AIConfig, model: string, requested?: boolean): boolean {
  if (!requested) return false
  if (config.compatNoJsonMode) return false
  const preset = AI_PROVIDER_PRESETS[config.preset]
  if (preset && !preset.supportsJsonMode) return false
  if (/reasoner|deepseek-r1|o1|o3/i.test(model)) return false
  return true
}

function createTimedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort(new Error(`请求超时（>${Math.round(timeoutMs / 1000)}s）`))
  }, timeoutMs)

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason)
  }
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason)
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer)
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort)
      }
    },
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504
}

function isJsonModeRejection(status: number, errText: string): boolean {
  if (status !== 400 && status !== 422) return false
  return /(response_format|json_object|json mode|unsupported parameter)/i.test(errText)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Robustly extracts a JSON object from LLM text (strips <think> blocks and markdown code fences).
 */
export function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim()

  try {
    return JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1))
    }
    throw new Error('模型返回内容未能解析为有效 JSON')
  }
}

export async function callChatCompletion(
  config: AIConfig,
  messages: ChatMessage[],
  opts?: {
    useFastModel?: boolean
    jsonMode?: boolean
    temperature?: number
    maxTokens?: number
    signal?: AbortSignal
  },
): Promise<string> {
  const model =
    opts?.useFastModel && config.fastModel.trim() ? config.fastModel.trim() : config.model.trim()
  const timeoutMs = Math.max(5000, Math.min(120000, config.timeoutMs ?? 35000))
  const maxRetries = Math.max(0, Math.min(3, config.maxRetries ?? 1))
  let useJson = shouldUseJsonMode(config, model, opts?.jsonMode)
  let jsonFallbackUsed = false

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  sessionTelemetry.totalCalls += 1
  sessionTelemetry.lastModelUsed = model
  emitTelemetry()

  let lastError: Error = new Error('未知接口错误')

  for (let attempt = 0; attempt <= maxRetries + 1; attempt += 1) {
    const payload: Record<string, unknown> = {
      model,
      messages,
      temperature: opts?.temperature ?? 0.7,
      max_tokens: opts?.maxTokens ?? 1200,
      stream: false,
    }
    if (useJson) {
      payload.response_format = { type: 'json_object' }
    }

    const { url, init } = buildRequestInit(config, payload)
    const { signal, cleanup } = createTimedSignal(timeoutMs, opts?.signal)

    try {
      const response = await fetch(url, { ...init, signal })
      cleanup()

      if (!response.ok) {
        const errText = await response.text().catch(() => '')

        // Automatic compatibility fallback when a relay/reasoning model rejects response_format
        if (useJson && !jsonFallbackUsed && isJsonModeRejection(response.status, errText)) {
          useJson = false
          jsonFallbackUsed = true
          sessionTelemetry.retries += 1
          emitTelemetry()
          continue
        }

        const err = new Error(`API 请求失败 (${response.status}): ${errText.slice(0, 180)}`)
        if (isRetryableStatus(response.status) && attempt < maxRetries) {
          lastError = err
          sessionTelemetry.retries += 1
          emitTelemetry()
          await sleep(450 * (attempt + 1))
          continue
        }
        throw err
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>
        usage?: { prompt_tokens?: number; completion_tokens?: number }
      }
      const content = data.choices?.[0]?.message?.content
      if (!content) {
        throw new Error('模型返回内容为空')
      }

      const latencyMs = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
      )
      sessionTelemetry.successCalls += 1
      sessionTelemetry.totalLatencyMs += latencyMs
      sessionTelemetry.lastLatencyMs = latencyMs
      sessionTelemetry.lastError = null
      if (data.usage) {
        sessionTelemetry.promptTokens += Math.max(0, Number(data.usage.prompt_tokens ?? 0))
        sessionTelemetry.completionTokens += Math.max(0, Number(data.usage.completion_tokens ?? 0))
      }
      emitTelemetry()
      return content
    } catch (err) {
      cleanup()
      const errObj = err instanceof Error ? err : new Error(String(err))
      lastError = errObj
      const abortedByCaller = Boolean(opts?.signal?.aborted)
      if (!abortedByCaller && attempt < maxRetries && !/API 请求失败 \(40[0134]\)/.test(errObj.message)) {
        sessionTelemetry.retries += 1
        emitTelemetry()
        await sleep(450 * (attempt + 1))
        continue
      }
      break
    }
  }

  sessionTelemetry.failedCalls += 1
  sessionTelemetry.lastError = lastError.message
  emitTelemetry()
  throw lastError
}

export async function streamChatCompletion(
  config: AIConfig,
  messages: ChatMessage[],
  onDelta: (chunk: string) => void,
  opts?: {
    useFastModel?: boolean
    temperature?: number
    maxTokens?: number
    signal?: AbortSignal
  },
): Promise<string> {
  const model =
    opts?.useFastModel && config.fastModel.trim() ? config.fastModel.trim() : config.model.trim()
  const timeoutMs = Math.max(10000, Math.min(120000, (config.timeoutMs ?? 35000) * 1.5))
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.78,
    max_tokens: opts?.maxTokens ?? 1800,
    stream: true,
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  sessionTelemetry.totalCalls += 1
  sessionTelemetry.lastModelUsed = model
  emitTelemetry()

  const { url, init } = buildRequestInit(config, payload)
  const { signal, cleanup } = createTimedSignal(timeoutMs, opts?.signal)

  try {
    const response = await fetch(url, { ...init, signal })
    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      throw new Error(`流式 API 请求失败 (${response.status}): ${errText.slice(0, 180)}`)
    }

    if (!response.body) {
      throw new Error('响应不支持流式读取')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let fullText = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line.startsWith('data:')) continue
        const dataStr = line.slice(5).trim()
        if (!dataStr || dataStr === '[DONE]') continue
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>
          }
          const delta = parsed.choices?.[0]?.delta?.content
          if (delta) {
            fullText += delta
            onDelta(delta)
          }
        } catch {
          // Ignore partial SSE JSON chunks
        }
      }
    }

    cleanup()
    const latencyMs = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    )
    sessionTelemetry.successCalls += 1
    sessionTelemetry.totalLatencyMs += latencyMs
    sessionTelemetry.lastLatencyMs = latencyMs
    sessionTelemetry.lastError = null
    emitTelemetry()
    return fullText
  } catch (err) {
    cleanup()
    sessionTelemetry.failedCalls += 1
    sessionTelemetry.lastError = err instanceof Error ? err.message : String(err)
    emitTelemetry()
    throw err
  }
}

export async function fetchAvailableModels(
  config: AIConfig,
): Promise<{ ok: boolean; models: string[]; message: string }> {
  if (!config.baseUrl.trim()) {
    return { ok: false, models: [], message: '请先填写 API Base URL' }
  }
  const { url, init } = buildModelsRequestInit(config)
  const { signal, cleanup } = createTimedSignal(15000)

  try {
    const res = await fetch(url, { ...init, signal })
    cleanup()
    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      return {
        ok: false,
        models: [],
        message: `拉取模型列表失败 (${res.status}): ${txt.slice(0, 120)}`,
      }
    }
    const json = (await res.json()) as {
      data?: Array<{ id?: string }>
      models?: Array<{ id?: string; name?: string }>
    }
    const ids = new Set<string>()
    for (const item of json.data ?? []) {
      if (typeof item.id === 'string' && item.id.trim()) ids.add(item.id.trim())
    }
    for (const item of json.models ?? []) {
      const id = item.id ?? item.name
      if (typeof id === 'string' && id.trim()) ids.add(id.trim())
    }
    const list = Array.from(ids).sort((a, b) => a.localeCompare(b))
    if (list.length === 0) {
      return { ok: false, models: [], message: '接口返回成功但未包含任何模型 ID' }
    }
    return {
      ok: true,
      models: list,
      message: `已拉取 ${list.length} 个可用模型`,
    }
  } catch (err) {
    cleanup()
    const rawMsg = err instanceof Error ? err.message : String(err)
    const corsHint =
      rawMsg.includes('Failed to fetch') || rawMsg.includes('NetworkError')
        ? '（若遇跨域 CORS，请切换至 Vite 本地代理或自定义 CORS 代理 URL）'
        : ''
    return {
      ok: false,
      models: [],
      message: `拉取模型失败：${rawMsg}${corsHint}`,
    }
  }
}

export async function testAIConnection(
  config: AIConfig,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  try {
    const text = await callChatCompletion(
      config,
      [
        {
          role: 'system',
          content: '你是大明司礼监译官，请用不超过十五字简短回复请安。',
        },
        { role: 'user', content: '测试连通。' },
      ],
      { maxTokens: 60, temperature: 0.3 },
    )
    const latencyMs = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    )
    return {
      ok: true,
      latencyMs,
      message: `连通成功（${latencyMs}ms）：${text.replace(/\s+/g, ' ').slice(0, 40)}`,
    }
  } catch (err) {
    const latencyMs = Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    )
    const rawMsg = err instanceof Error ? err.message : String(err)
    const corsHint =
      rawMsg.includes('Failed to fetch') || rawMsg.includes('NetworkError')
        ? '（可能遇到浏览器跨域 CORS 拦截，可切换「Vite 本地代理」或配置「自定义 CORS 代理」）'
        : ''
    return {
      ok: false,
      latencyMs,
      message: `连通失败：${rawMsg}${corsHint}`,
    }
  }
}
