import type { AIConfig, AIProviderPresetId } from '../engine/types'

export interface ProviderPreset {
  id: AIProviderPresetId
  name: string
  baseUrl: string
  defaultModel: string
  defaultFastModel: string
  requiresKey: boolean
  hint: string
}

export const AI_PROVIDER_PRESETS: Record<AIProviderPresetId, ProviderPreset> = {
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek（推荐·古风极佳）',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    defaultFastModel: 'deepseek-chat',
    requiresKey: true,
    hint: '中文文言白话表现极佳、原生支持浏览器直连、单局成本约 ¥0.1–0.3。',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini（OpenAI 兼容）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    defaultFastModel: 'gemini-2.5-flash',
    requiresKey: true,
    hint: '响应极快、JSON 结构稳健、原生支持浏览器直连。',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    defaultFastModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '稳定通用，建议使用 gpt-4o-mini 或 gpt-4.1-mini 控制单局成本。',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter（多模型聚合）',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat-v3-0324',
    defaultFastModel: 'google/gemini-2.5-flash',
    requiresKey: true,
    hint: '一个 Key 自由切换 DeepSeek / Claude / Gemini / GPT。',
  },
  ollama: {
    id: 'ollama',
    name: '本地 Ollama（零费用离线）',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:14b',
    defaultFastModel: 'qwen2.5:7b',
    requiresKey: false,
    hint: '连接本机 Ollama 服务，无需 API Key；若遇跨域请设置 OLLAMA_ORIGINS="*" 或开启本地代理。',
  },
  custom: {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    defaultModel: '',
    defaultFastModel: '',
    requiresKey: true,
    hint: '兼容任何 OpenAI Chat Completions 格式中转站或私有部署。',
  },
}

export const DEFAULT_AI_CONFIG: AIConfig = {
  enabled: false,
  preset: 'deepseek',
  baseUrl: AI_PROVIDER_PRESETS.deepseek.baseUrl,
  apiKey: '',
  model: AI_PROVIDER_PRESETS.deepseek.defaultModel,
  fastModel: AI_PROVIDER_PRESETS.deepseek.defaultFastModel,
  useDevProxy: false,
  sessionOnlyKey: false,
  layers: {
    rescript: true,
    audience: true,
    memorials: true,
    historian: true,
  },
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export function isAIConfigured(config: AIConfig): boolean {
  if (!config.enabled) return false
  if (!config.baseUrl.trim() || !config.model.trim()) return false
  const preset = AI_PROVIDER_PRESETS[config.preset]
  if (preset && !preset.requiresKey) return true
  return config.apiKey.trim().length > 0
}

function buildEndpointUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/chat/completions')) return trimmed
  return `${trimmed}/chat/completions`
}

function buildRequestInit(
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
    headers['HTTP-Referer'] = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    headers['X-Title'] = 'Chongzhen Simulator'
  }

  if (config.useDevProxy) {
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

  return {
    url: targetUrl,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    },
  }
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
  const model = opts?.useFastModel && config.fastModel.trim() ? config.fastModel.trim() : config.model.trim()
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.7,
    max_tokens: opts?.maxTokens ?? 1200,
    stream: false,
  }
  if (opts?.jsonMode && config.preset !== 'ollama') {
    payload.response_format = { type: 'json_object' }
  }

  const { url, init } = buildRequestInit(config, payload)
  const response = await fetch(url, { ...init, signal: opts?.signal })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`API 请求失败 (${response.status}): ${errText.slice(0, 180)}`)
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = data.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('模型返回内容为空')
  }
  return content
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
  const model = opts?.useFastModel && config.fastModel.trim() ? config.fastModel.trim() : config.model.trim()
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.78,
    max_tokens: opts?.maxTokens ?? 1800,
    stream: true,
  }

  const { url, init } = buildRequestInit(config, payload)
  const response = await fetch(url, { ...init, signal: opts?.signal })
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

  return fullText
}

export async function testAIConnection(
  config: AIConfig,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = performance.now()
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
    const latencyMs = Math.round(performance.now() - t0)
    return {
      ok: true,
      latencyMs,
      message: `连通成功（${latencyMs}ms）：${text.replace(/\s+/g, ' ').slice(0, 40)}`,
    }
  } catch (err) {
    const latencyMs = Math.round(performance.now() - t0)
    const rawMsg = err instanceof Error ? err.message : String(err)
    const corsHint =
      rawMsg.includes('Failed to fetch') || rawMsg.includes('NetworkError')
        ? '（可能遇到浏览器跨域 CORS 拦截，可尝试勾选「开启本地开发代理」）'
        : ''
    return {
      ok: false,
      latencyMs,
      message: `连通失败：${rawMsg}${corsHint}`,
    }
  }
}
