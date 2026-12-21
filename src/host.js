import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
export const name = 'dsh-meddevice-workbench'
const dir = fileURLToPath(new URL('..', import.meta.url))
async function ready() {
  try {
    const res = await fetch('http://127.0.0.1:4386/api/health', {
      signal: AbortSignal.timeout(1800),
    })
    if ((await res.json()).app === 'meddevice-workbench') return true
    throw Error('端口 4386 已被其他应用使用')
  } catch (e) {
    if (e.cause?.code !== 'ECONNREFUSED') throw e
    return false
  }
}
export async function start() {
  if (await ready()) return
  const windows = process.platform === 'win32'
  const candidates = windows
    ? [join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'python.exe')]
    : ['/opt/homebrew/bin/python3', '/usr/local/bin/python3']
  const python = process.env.MEDDEVICE_PYTHON || candidates.find(existsSync) ||
    (windows ? 'python.exe' : 'python3')
  const child = spawn(python, [join(dir, 'src/server.py')], {
    cwd: dir,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  })
  let error
  child.on('error', () => {
    error = Error('找不到 Python 3，请先安装 Python 3.9 或更高版本。')
  })
  child.on('exit', () => {
    error = Error(
      '工作台服务启动失败，请检查用户目录写入权限和 Python 的 SQLite FTS5 支持。',
    )
  })
  child.unref()
  for (let i = 0; i < 120; i++) {
    await wait(120)
    if (await ready()) return
    if (error) throw error
  }
  throw Error('启动超时，请检查端口 4386')
}
async function providerModels(llm, provider) {
  // One slow provider should not delay discovery past the panel's 10 s timeout.
  let timer
  try {
    const rows = await Promise.race([
      llm.listModels(provider.id),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('读取模型超时')), 4000)
      }),
    ])
    return rows.map((m) => ({
      provider: provider.id,
      group: provider.name || provider.id,
      id: m.id,
      name: m.name || m.id,
    }))
  } finally {
    clearTimeout(timer)
  }
}

async function models(ctx, providerId) {
  const llm = ctx.get('llm')
  const providers = (await llm?.listProviders()) || []
  const current = ctx.get('agentDefaultModel')?.currentSelection()
  const routes = providerId ? providers.filter((p) => p.id === providerId) : providers
  const result = await Promise.allSettled(
    routes.map((provider) => providerModels(llm, provider)),
  )
  const available = result.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  const route = routes.find((p) => p.id === current?.provider)
  // DSH permits configured models that are absent from the advisory catalog.
  if (route && current.model && !available.some((m) => m.provider === route.id && m.id === current.model)) {
    available.unshift({ provider: route.id, group: route.name || route.id, id: current.model, name: current.model })
  }
  return {
    models: available,
    incomplete: result.some((r) => r.status === 'rejected') || !!(current?.provider && !route),
    default: current && { provider: current.provider, model: current.model },
  }
}
async function handle(ctx, req, res, peer) {
  const send = (status, value) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(value))
  }
  if (
    peer?.principal?.kind !== 'owner' ||
    ['same-site', 'cross-site'].includes(req.headers['sec-fetch-site'])
  )
    return send(403, { error: '仅供当前 DSH 会话使用' })
  const path = new URL(req.url, 'http://local').pathname
  if (path === '/meddevice-ai/models' && req.method === 'GET')
    return send(200, await models(ctx))
  if (
    path !== '/meddevice-ai/chat' ||
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json')
  )
    return send(400, { error: '请求格式错误' })
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 256000) return send(413, { error: '对话内容过长' })
    chunks.push(chunk)
  }
  const { provider, model, messages } = JSON.parse(
    Buffer.concat(chunks).toString(),
  )
  if (
    !(await models(ctx, provider)).models.some(
      (m) => m.provider === provider && m.id === model,
    )
  )
    return send(400, { error: '请在 DSH 中重新选择模型' })
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(180000)])
  const call = await ctx
    .get('llm')
    .prepareCall({ provider, model, maxTokens: 4096 }, signal)
  const [system, ...history] = messages
  let text = ''
  for await (const chunk of call.stream({
    ...call.config,
    system: system.content,
    messages: history.map((m) => ({
      role: m.role,
      content: [{ type: 'text', text: m.content }],
      source: { kind: 'dsh-meddevice-workbench' },
    })),
    sessionId: 'meddevice-workbench',
    signal,
  })) {
    if (chunk.type === 'text-delta') text += chunk.text
    if (
      chunk.type === 'finish' &&
      ['error', 'aborted'].includes(chunk.reason?.kind)
    )
      throw Error('模型调用失败')
  }
  return text.trim()
    ? send(200, { text })
    : send(502, { error: '模型未返回内容' })
}
export default {
  inject: ['webServer', 'connection', 'llm', 'agentDefaultModel'],
  async apply(ctx) {
    await start()
    ctx.effect(
      () =>
        ctx.webServer.register({
          kind: 'prefix',
          auth: 'required',
          path: '/meddevice-ai',
          handler: (req, res, peer) =>
            handle(ctx, req, res, peer).catch((err) => {
              console.warn(
                'meddevice model request',
                err.name,
                err.stack?.split('\n')[1],
              )
              if (!res.headersSent)
                res.writeHead(502, { 'Content-Type': 'application/json' })
              res.end(
                JSON.stringify({
                  error: 'DSH 模型调用失败，请检查提供方或登录状态。',
                }),
              )
            }),
        }),
      'meddevice AI',
    )
  },
}
