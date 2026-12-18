import { APP_VERSION, MODEL_ERROR_MESSAGES } from './constants'
import type {
  AIRequestPayload,
  ModelConfig,
  ModelTestResult,
  ModelType,
  UpdateCheckResult
} from './types'

export class ModelRequestError extends Error {
  code: string
  constructor(code: string, message?: string) {
    super(message || MODEL_ERROR_MESSAGES[code] || MODEL_ERROR_MESSAGES.unknown)
    this.name = 'ModelRequestError'
    this.code = code
  }
}

export function normalizeBaseUrl(url: string): string {
  return String(url ?? '').trim().replace(/\/+$/, '')
}

function classifyStatus(status: number): string {
  if (status === 401 || status === 403) return 'unauthorized'
  if (status === 404) return 'not_found'
  if (status === 429) return 'rate_limit'
  if (status === 400 || status === 422) return 'bad_request'
  if (status >= 500) return 'server'
  return 'unknown'
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || /aborted|timeout/i.test(err.message))
}

function browserCorsHint(): string {
  if (typeof window !== 'undefined') {
    return '（在线体验版受浏览器跨域策略限制；桌面版由主进程直接请求，不受此限制）'
  }
  return ''
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    if (externalSignal) externalSignal.removeEventListener('abort', onAbort)
  }
}

export interface ModelRuntimeConfig {
  type: ModelType
  baseUrl: string
  model: string
  contextLimit?: number
}

export async function callChatCompletion(
  config: ModelRuntimeConfig,
  apiKey: string | undefined,
  payload: AIRequestPayload,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<string> {
  const baseUrl = normalizeBaseUrl(config.baseUrl)
  const timeoutMs = options?.timeoutMs ?? 120_000
  if (config.type === 'openai') {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    const body: Record<string, unknown> = {
      model: config.model,
      messages: payload.messages,
      temperature: payload.temperature,
      max_tokens: payload.maxTokens,
      stream: false
    }
    // 智谱 GLM-4.5/4.6/4.7 系列默认开启思考模式；关闭以获得更快的结构化 JSON 输出
    if (/bigmodel\.cn/i.test(baseUrl) && /^glm-4\.[5-7]/i.test(config.model)) {
      body.thinking = { type: 'disabled' }
    }
    let res: Response
    try {
      res = await fetchWithTimeout(
        `${baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(body)
        },
        timeoutMs,
        options?.signal
      )
    } catch (err) {
      if (isAbortError(err)) throw new ModelRequestError('timeout')
      throw new ModelRequestError('network', MODEL_ERROR_MESSAGES.network + browserCorsHint())
    }
    if (!res.ok) {
      const code = classifyStatus(res.status)
      let detail = ''
      try {
        const txt = await res.text()
        const parsed = JSON.parse(txt)
        detail = parsed?.error?.message || parsed?.message || ''
      } catch {
        /* ignore */
      }
      if (res.status === 404 && /model/i.test(detail)) {
        throw new ModelRequestError('not_found', `模型或接口不存在（404）：${detail || config.model}`)
      }
      throw new ModelRequestError(code)
    }
    const data: any = await res.json().catch(() => null)
    const content = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ?? ''
    if (typeof content !== 'string' || !content.trim()) {
      throw new ModelRequestError('unknown', '模型返回内容为空，请重试或更换模型')
    }
    return content
  }

  // Ollama
  let res: Response
  try {
    res = await fetchWithTimeout(
      `${baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.model,
          messages: payload.messages,
          stream: false,
          options: { temperature: payload.temperature, num_predict: payload.maxTokens }
        })
      },
      timeoutMs,
      options?.signal
    )
  } catch (err) {
    if (isAbortError(err)) throw new ModelRequestError('timeout')
    throw new ModelRequestError('ollama_not_running', MODEL_ERROR_MESSAGES.ollama_not_running + browserCorsHint())
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    if (res.status === 404 || /model.*not found|try pulling/i.test(text)) {
      throw new ModelRequestError(
        'ollama_no_model',
        `未找到模型“${config.model}”。请先在终端执行 \`ollama pull ${config.model}\`，再重试；应用不会自动拉取或安装模型。`
      )
    }
    const code = classifyStatus(res.status)
    throw new ModelRequestError(code)
  }
  const data: any = await res.json().catch(() => null)
  const content = data?.message?.content ?? data?.response ?? ''
  if (typeof content !== 'string' || !content.trim()) {
    throw new ModelRequestError('unknown', 'Ollama 返回内容为空，请确认模型已正确加载')
  }
  return content
}

export async function listOllamaModels(baseUrl: string): Promise<{ ok: boolean; models: string[]; error?: string }> {
  const url = `${normalizeBaseUrl(baseUrl || 'http://127.0.0.1:11434')}/api/tags`
  try {
    const res = await fetchWithTimeout(url, { method: 'GET' }, 8000)
    if (!res.ok) {
      return { ok: false, models: [], error: `Ollama 返回 ${res.status}` }
    }
    const data: any = await res.json()
    const models: string[] = Array.isArray(data?.models)
      ? data.models.map((m: any) => String(m?.name ?? m?.model ?? '')).filter(Boolean)
      : []
    return { ok: true, models }
  } catch (err) {
    if (isAbortError(err)) return { ok: false, models: [], error: MODEL_ERROR_MESSAGES.timeout }
    return {
      ok: false,
      models: [],
      error: MODEL_ERROR_MESSAGES.ollama_not_running + browserCorsHint()
    }
  }
}

export async function testModelConnection(
  config: ModelRuntimeConfig,
  apiKey: string | undefined
): Promise<ModelTestResult> {
  const baseUrl = normalizeBaseUrl(config.baseUrl)
  if (!/^https?:\/\//i.test(baseUrl)) {
    return { ok: false, message: 'Base URL 需以 http:// 或 https:// 开头', errorCode: 'bad_request' }
  }
  if (config.type === 'ollama') {
    const listed = await listOllamaModels(baseUrl)
    if (!listed.ok) {
      return {
        ok: false,
        message: listed.error || MODEL_ERROR_MESSAGES.ollama_not_running,
        errorCode: 'ollama_not_running'
      }
    }
    const found = listed.models.some((m) => m === config.model || m.split(':')[0] === config.model.split(':')[0])
    if (config.model && !found) {
      return {
        ok: false,
        message: `Ollama 已启动，但未找到模型“${config.model}”。请执行 \`ollama pull ${config.model}\` 后重试（应用不会自动拉取）。`,
        models: listed.models,
        errorCode: 'ollama_no_model'
      }
    }
    return {
      ok: true,
      message: `Ollama 连接成功，检测到 ${listed.models.length} 个本地模型${listed.models.length ? `：${listed.models.slice(0, 5).join('、')}` : ''}`,
      models: listed.models
    }
  }

  try {
    const result = await callChatCompletion(
      { ...config, baseUrl },
      apiKey,
      {
        messages: [{ role: 'user', content: '请只回复 OK' }],
        temperature: 0,
        maxTokens: 32
      },
      { timeoutMs: 30_000 }
    )
    return {
      ok: true,
      message: `连接成功，模型已返回响应（${result.slice(0, 24)}${result.length > 24 ? '…' : ''}）`
    }
  } catch (err) {
    if (err instanceof ModelRequestError) {
      return { ok: false, message: err.message, errorCode: err.code }
    }
    return { ok: false, message: MODEL_ERROR_MESSAGES.unknown, errorCode: 'unknown' }
  }
}

function parseSemver(v: string): number[] {
  return String(v)
    .replace(/^v/i, '')
    .split(/[.-]/)
    .map((x) => parseInt(x, 10))
    .map((n) => (Number.isFinite(n) ? n : 0))
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

export async function checkGitHubLatestRelease(
  repo: string,
  currentVersion = APP_VERSION,
  fetchImpl: typeof fetch = fetch
): Promise<UpdateCheckResult> {
  const cleanRepo = String(repo ?? '').trim()
  const fallbackUrl = cleanRepo ? `https://github.com/${cleanRepo}/releases` : 'https://github.com'
  if (!cleanRepo || /tbd|example/i.test(cleanRepo) || !/^[\w.-]+\/[\w.-]+$/.test(cleanRepo)) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: fallbackUrl,
      error: '发布仓库地址尚未配置（TBD）。请在设置中填写或等待正式发布地址确认。'
    }
  }
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ClassWorkbench' }
    })
    if (res.status === 404) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: fallbackUrl,
        error: '尚未发布正式 Release（或仓库暂不可公开访问）。可打开 Releases 页面查看。'
      }
    }
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: fallbackUrl,
        error: `检查更新失败（HTTP ${res.status}），请稍后重试或直接打开 Releases 页面。`
      }
    }
    const data: any = await res.json()
    const latestVersion = String(data?.tag_name ?? '').replace(/^v/i, '')
    if (!latestVersion) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: fallbackUrl,
        error: '未找到有效的版本号。'
      }
    }
    return {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      releaseUrl: data?.html_url || fallbackUrl,
      notes: typeof data?.body === 'string' ? data.body.slice(0, 4000) : undefined
    }
  } catch {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: fallbackUrl,
      error: '网络请求失败，未能检查更新；不影响继续使用。'
    }
  }
}

export function getModelConfigForCall(model: ModelConfig): ModelRuntimeConfig {
  return { type: model.type, baseUrl: model.baseUrl, model: model.model, contextLimit: model.contextLimit }
}
