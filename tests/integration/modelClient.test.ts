import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import {
  ModelRequestError,
  callChatCompletion,
  checkGitHubLatestRelease,
  listOllamaModels,
  testModelConnection
} from '../../src/shared/modelClient'

let server: Server
let port = 0
let lastOpenAIRequest: any = null

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8')
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        const auth = req.headers.authorization
        if (auth !== 'Bearer test-key') return json(401, { error: { message: 'invalid api key' } })
        let body: any = {}
        try {
          body = JSON.parse(bodyText)
        } catch {
          /* ignore */
        }
        lastOpenAIRequest = body
        if (body.model === 'rate-model') return json(429, { error: { message: 'rate limited' } })
        if (body.model === 'server-model') return json(500, { error: { message: 'server error' } })
        if (body.model === 'missing-model') return json(404, { error: { message: 'model not found' } })
        return json(200, { choices: [{ message: { content: 'pong from mock' } }] })
      }
      if (req.url === '/api/tags' && req.method === 'GET') {
        return json(200, { models: [{ name: 'qwen2.5:7b' }, { name: 'llama3:8b' }] })
      }
      if (req.url === '/api/chat' && req.method === 'POST') {
        let body: any = {}
        try {
          body = JSON.parse(bodyText)
        } catch {
          /* ignore */
        }
        if (body.model === 'unknown:1b') {
          return json(404, { error: 'model "unknown:1b" not found, try pulling it first' })
        }
        return json(200, { message: { content: 'ollama pong' } })
      }
      json(404, { error: 'not found' })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address()
  if (addr && typeof addr === 'object') port = addr.port
})

afterAll(() => {
  server.close()
})

const payload = {
  messages: [{ role: 'user' as const, content: 'ping' }],
  temperature: 0,
  maxTokens: 16
}

describe('模型接入与错误分类（AC-17）', () => {
  it('OpenAI 兼容接口：成功返回内容，并携带正确请求体', async () => {
    const text = await callChatCompletion(
      { type: 'openai', baseUrl: `http://127.0.0.1:${port}/v1/`, model: 'mock-model' },
      'test-key',
      payload
    )
    expect(text).toBe('pong from mock')
    expect(lastOpenAIRequest.model).toBe('mock-model')
    expect(lastOpenAIRequest.stream).toBe(false)
  })

  it('OpenAI 错误分类：401 / 404 / 429 / 5xx / 网络失败', async () => {
    const base = { type: 'openai' as const, baseUrl: `http://127.0.0.1:${port}/v1`, model: 'mock-model' }
    await expect(callChatCompletion(base, 'wrong-key', payload)).rejects.toMatchObject({ code: 'unauthorized' })
    await expect(callChatCompletion({ ...base, model: 'missing-model' }, 'test-key', payload)).rejects.toMatchObject({
      code: 'not_found'
    })
    await expect(callChatCompletion({ ...base, model: 'rate-model' }, 'test-key', payload)).rejects.toMatchObject({
      code: 'rate_limit'
    })
    await expect(callChatCompletion({ ...base, model: 'server-model' }, 'test-key', payload)).rejects.toMatchObject({
      code: 'server'
    })
    await expect(
      callChatCompletion({ type: 'openai', baseUrl: 'http://127.0.0.1:1/v1', model: 'x' }, 'test-key', payload)
    ).rejects.toMatchObject({ code: 'network' })
  })

  it('Ollama：成功、未找到模型、未启动给出中文指引', async () => {
    const base = { type: 'ollama' as const, baseUrl: `http://127.0.0.1:${port}`, model: 'qwen2.5:7b' }
    const text = await callChatCompletion(base, undefined, payload)
    expect(text).toBe('ollama pong')
    await expect(callChatCompletion({ ...base, model: 'unknown:1b' }, undefined, payload)).rejects.toMatchObject({
      code: 'ollama_no_model'
    })
    await expect(
      callChatCompletion({ type: 'ollama', baseUrl: 'http://127.0.0.1:1', model: 'qwen2.5:7b' }, undefined, payload)
    ).rejects.toMatchObject({ code: 'ollama_not_running' })
  })

  it('测试连接与 Ollama 模型列表', async () => {
    const openai = await testModelConnection(
      { type: 'openai', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'mock-model' },
      'test-key'
    )
    expect(openai.ok).toBe(true)
    const unauthorized = await testModelConnection(
      { type: 'openai', baseUrl: `http://127.0.0.1:${port}/v1`, model: 'mock-model' },
      'bad'
    )
    expect(unauthorized.ok).toBe(false)
    expect(unauthorized.errorCode).toBe('unauthorized')

    const listed = await listOllamaModels(`http://127.0.0.1:${port}`)
    expect(listed.ok).toBe(true)
    expect(listed.models).toEqual(['qwen2.5:7b', 'llama3:8b'])

    const ollamaOk = await testModelConnection(
      { type: 'ollama', baseUrl: `http://127.0.0.1:${port}`, model: 'qwen2.5:7b' },
      undefined
    )
    expect(ollamaOk.ok).toBe(true)
    const ollamaMissing = await testModelConnection(
      { type: 'ollama', baseUrl: `http://127.0.0.1:${port}`, model: 'not-installed' },
      undefined
    )
    expect(ollamaMissing.ok).toBe(false)
    expect(ollamaMissing.errorCode).toBe('ollama_no_model')
    expect(ollamaMissing.message).toContain('ollama pull')
  })

  it('手动检查更新：有新版本 / 已是最新 / 未配置仓库', async () => {
    const mockFetch = (async (url: string) => {
      if (String(url).includes('/releases/latest')) {
        return new Response(
          JSON.stringify({ tag_name: 'v0.5.0', html_url: 'https://github.com/example/repo/releases/tag/v0.5.0', body: '更新说明' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response('{}', { status: 404 })
    }) as unknown as typeof fetch
    const res = await checkGitHubLatestRelease('rjokka/classworkbench', '0.4.0', mockFetch)
    expect(res.hasUpdate).toBe(true)
    expect(res.latestVersion).toBe('0.5.0')
    expect(res.releaseUrl).toContain('releases/tag/v0.5.0')

    const same = await checkGitHubLatestRelease('rjokka/classworkbench', '0.5.0', mockFetch)
    expect(same.hasUpdate).toBe(false)

    const tbd = await checkGitHubLatestRelease('TBD', '0.4.0', mockFetch)
    expect(tbd.error).toContain('TBD')
  })

  it('ModelRequestError 携带中文错误说明', () => {
    const err = new ModelRequestError('ollama_not_running')
    expect(err.message).toContain('Ollama')
    expect(err.code).toBe('ollama_not_running')
  })
})
