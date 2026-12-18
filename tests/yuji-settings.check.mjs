import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { renderClient } from '../scripts/sync-yuji-client.mjs'
import { DEFAULT_AI_CONFIG, INTERJECTION_TONE_META, extractJsonObject } from '../public/yuji/client.mjs'

const storageKey = 'chongzhen_sim_ai_config_v1'
const fake = 'example-only-not-a-real-key'
const configured = { ...DEFAULT_AI_CONFIG, enabled: true, apiKey: fake, maxRetries: 0 }
const fresh = () => import('../public/yuji/settings.mjs?case=' + (++serial))
const reply = content => Response.json({ choices: [{ message: { content } }] })
let serial = 0

// No test performs a real network request or touches browser storage.
async function page(t, config, handler = () => reply('{"ok":true}')) {
  const values = new Map()
  if (config) values.set(storageKey, JSON.stringify(config))
  const previous = globalThis.window
  const calls = []
  globalThis.window = {
    localStorage: {
      getItem: name => values.get(name) ?? null,
      setItem: (name, value) => values.set(name, value),
    },
    location: { origin: 'https://game.invalid' },
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const call = { url, headers: init.headers, payload: JSON.parse(init.body), signal: init.signal }
    calls.push(call)
    return handler(call, calls.length)
  })
  return { api: await fresh(), calls, values, stored: () => JSON.parse(values.get(storageKey)) }
}

// Match controls to their names in the actual HTML. Only the form's properties
// and handlers are needed to exercise save, test and clear without a DOM library.
function controls(api) {
  const html = api.settingsHTML()
  const names = Array.from(html.matchAll(/\bname="([^"]+)"/g), m => m[1])
  const elements = Object.fromEntries(names.map(name => [name, { value: '', checked: false }]))
  const parts = {}
  const form = { elements, querySelector: sel => (parts[sel] ??= {}) }
  let saved = false
  api.bindSettings({ querySelector: () => form }, () => { saved = true })
  return {
    f: elements, html, status: () => parts['[role=status]'].textContent,
    save() {
      saved = false
      form.onsubmit({ preventDefault() {} })
      return saved
    },
  }
}

test('独立页客户端与原版请求实现、六个廷议语气常量同步', () => {
  const js = readFileSync(new URL('../public/yuji/client.mjs', import.meta.url), 'utf8')
  assert.equal(js.replaceAll('\r\n', '\n'), renderClient())
  assert.deepEqual(Object.keys(INTERJECTION_TONE_META), ['normal', 'slam_table', 'provoke', 'soothe', 'whisper_probe', 'observe'])
  assert.equal(INTERJECTION_TONE_META.slam_table.tensionDelta, 18)
  assert.deepEqual(extractJsonObject('<think>略</think>{"ok":true}'), { ok: true })
})

test('默认不开 AI，未配置、错误层或已关闭的廷议均不触网', async t => {
  const { api, calls, values } = await page(t)
  assert.equal(api.aiReady('court'), false)
  await assert.rejects(api.ask('rescript', 's', 'u'), /设置/)
  values.set(storageKey, JSON.stringify({ ...configured, layers: { audience: false } }))
  const next = await fresh()
  assert.equal(next.aiReady('rescript'), true)
  assert.equal(next.aiReady('court'), false)
  assert.equal(next.aiReady('unknown'), false)
  await assert.rejects(next.ask('court', 's', 'u'), /设置/)
  assert.equal(calls.length, 0)
})

test('原版配置可直接复用，保留两层开关及模型参数，JSON 模式不兼容时按原客户端回退', async t => {
  const { api, calls } = await page(t, configured, (_, n) => n === 1
    ? new Response('unsupported parameter response_format', { status: 422 })
    : reply(' {"plan":"缓办"} '))
  assert.equal(await api.ask('rescript', '拟批', '先开仓'), ' {"plan":"缓办"} ')
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].payload.response_format, { type: 'json_object' })
  assert.equal(calls[1].payload.response_format, undefined)
  assert.equal(calls[0].url, configured.baseUrl + '/chat/completions')
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + fake)
  assert.equal(calls[0].payload.stream, false)
  assert.deepEqual(calls[0].payload.messages, [{ role: 'system', content: '拟批' }, { role: 'user', content: '先开仓' }])
  assert.equal(calls[0].payload.max_tokens, 950)
  await api.ask('court', '廷议', '听谁')
  assert.equal(calls[2].payload.max_tokens, 1200)
  assert.equal(calls[2].payload.temperature, 0.84)
})

test('本页密钥只在内存有效，刷新后须重填。保存不发请求', async t => {
  const { api, stored, values, calls } = await page(t)
  const view = controls(api)
  assert.equal(view.f.sessionOnlyKey.checked, true)
  view.f.enabled.checked = true
  view.f.apiKey.value = fake
  view.f.audience.checked = false
  assert.equal(view.save(), true)
  assert.equal(view.f.apiKey.value, '')
  assert.deepEqual([...values.keys()], [storageKey])
  assert.equal(stored().apiKey, '')
  assert.equal(api.aiReady('rescript'), true)
  assert.equal(api.aiReady('court'), false)
  assert.equal(calls.length, 0)
  assert.equal(controls(api).html.includes(fake), false)
  await api.ask('rescript', '拟批', '开仓')
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + fake)
  assert.equal(JSON.stringify(calls[0].payload).includes(fake), false)
  assert.equal((await fresh()).aiReady('rescript'), false)
})

test('持久配置沿用原版键名，切回本页模式即抹去持久密钥，独立保留其余开关', async t => {
  const cfg = { ...configured, layers: { ...configured.layers, memorials: false, historian: false }, fastModel: 'spare' }
  const { api, stored } = await page(t, cfg)
  const view = controls(api)
  assert.equal(view.f.apiKey.value, '')
  assert.equal(view.html.includes(fake), false)
  assert.equal(view.f.sessionOnlyKey.checked, false)
  view.f.model.value = 'new-model'
  view.f.maxRetries.value = '12'
  view.f.timeout.value = '200'
  assert.equal(view.save(), true)
  assert.equal(stored().apiKey, fake)
  assert.equal(stored().model, 'new-model')
  assert.equal(stored().fastModel, 'spare')
  assert.equal(stored().maxRetries, 3)
  assert.equal(stored().timeoutMs, 120000)
  assert.deepEqual(stored().layers, cfg.layers)
  const next = controls(api)
  next.f.sessionOnlyKey.checked = true
  assert.equal(next.save(), true)
  assert.equal(stored().apiKey, '')
  assert.equal(api.aiReady('court'), true)
  const clear = controls(api)
  clear.f.forget.onclick()
  assert.equal(clear.save(), true)
  assert.equal(api.aiReady('court'), false)
  assert.equal(stored().enabled, false)
})

test('更换接口不会沿用旧密钥，转本地 Ollama 可无密钥并保留直连', async t => {
  const { api, calls } = await page(t, configured)
  const view = controls(api)
  view.f.baseUrl.value = 'https://elsewhere.invalid/v1'
  assert.equal(view.save(), false)
  assert.match(view.status(), /密钥/)
  view.f.preset.value = 'ollama'
  view.f.preset.onchange()
  assert.equal(view.save(), true)
  await api.ask('court', 's', 'u')
  assert.equal(calls[0].url, 'http://localhost:11434/v1/chat/completions')
  assert.equal(calls[0].headers.Authorization, undefined)
  assert.equal(calls[0].payload.response_format, undefined)
})

test('原版开发代理及自定义代理按原协议工作。代理变化须重新填密钥', async t => {
  const legacy = { ...configured, proxyMode: undefined, useDevProxy: true }
  const { api, calls, stored } = await page(t, legacy)
  await api.ask('court', 's', 'u')
  assert.equal(calls[0].url, '/api/llm-proxy')
  assert.equal(calls[0].headers['x-target-url'], configured.baseUrl + '/chat/completions')
  const view = controls(api)
  view.f.proxyMode.value = 'custom_proxy'
  view.f.proxyMode.onchange()
  view.f.customProxyUrl.value = 'https://relay.invalid/'
  assert.equal(view.save(), false)
  view.f.apiKey.value = fake
  assert.equal(view.save(), true)
  assert.equal(stored().useDevProxy, false)
  await api.ask('rescript', 's', 'u')
  assert.equal(calls[1].url, 'https://relay.invalid/')
  assert.equal(calls[1].headers['x-target-url'], calls[0].headers['x-target-url'])
})

test('不显示上游错误正文、回显的密钥或连接测试回复', async t => {
  const { api } = await page(t, configured, (_, n) => n === 1
    ? new Response('rejected ' + fake, { status: 401 }) : reply('echo ' + fake))
  await assert.rejects(api.ask('court', 's', 'u'), e => /授权/.test(e.message) && !String(e).includes(fake))
  await assert.rejects(api.ask('court', 's', 'u'), e => !String(e).includes(fake))
  const view = controls(api)
  await view.f.probe.onclick()
  assert.match(view.status(), /连接成功/)
  assert.equal(view.status().includes(fake), false)
})

test('取消会传至原请求。提前取消不触发请求，也不回显取消原因', async t => {
  const { api, calls } = await page(t, configured, ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const controller = new AbortController()
  const pending = api.ask('rescript', 's', 'u', controller.signal)
  controller.abort(new Error(fake))
  await assert.rejects(pending, e => e.name === 'AbortError' && !e.message.includes(fake))
  await assert.rejects(api.ask('rescript', 's', 'u', controller.signal), { name: 'AbortError' })
  assert.ok(calls[0].signal.aborted)
  assert.equal(calls.length, 1)
})

test('本地存储被禁用时不误报持久化成功，可选择本页模式继续', async t => {
  const { api, calls } = await page(t)
  globalThis.window.localStorage = {
    getItem() { throw Error('blocked') },
    setItem() { throw Error('blocked') },
  }
  const view = controls(api)
  view.f.enabled.checked = true
  view.f.apiKey.value = fake
  view.f.sessionOnlyKey.checked = false
  assert.equal(view.save(), false)
  assert.match(view.status(), /未能写入/)
  view.f.sessionOnlyKey.checked = true
  assert.equal(view.save(), true)
  assert.equal(api.aiReady('court'), true)
  assert.equal(calls.length, 0)
})
