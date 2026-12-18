import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReportSectionKey } from '@shared/types'
import { newId } from '@shared/utils'
import { IconAlert, IconSparkles } from '../../components/Icons'
import { useApp } from '../../state'

const SECTION_LABEL: Record<string, string> = {
  overall: '总体表现',
  subjects: '学科表现',
  trend: '趋势变化',
  causes: '可能原因',
  teacher: '下一步建议'
}

export function AIModal({
  reportId,
  sectionKey,
  close,
  onDone
}: {
  reportId: string
  sectionKey?: ReportSectionKey
  close: () => void
  onDone: () => void | Promise<void>
}) {
  const { state, api, refresh, toast, setPage, setSettingsTab } = useApp()
  const models = state.models
  const defaultModel = useMemo(() => models.find((m) => m.isDefault) ?? models[0] ?? null, [models])
  const [modelId, setModelId] = useState(defaultModel?.id ?? '')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const cancelledRef = useRef(false)
  const requestIdRef = useRef<string | null>(null)

  const model = models.find((m) => m.id === modelId) ?? defaultModel
  const needsKey = model?.type === 'openai' && !model.hasApiKey

  useEffect(() => {
    if (!running) return
    setElapsed(0)
    const timer = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  useEffect(() => {
    return () => {
      if (requestIdRef.current) {
        cancelledRef.current = true
        void api.cancelAI(requestIdRef.current).catch(() => undefined)
        requestIdRef.current = null
      }
    }
  }, [api])

  const cancelRunning = () => {
    cancelledRef.current = true
    if (requestIdRef.current) {
      void api.cancelAI(requestIdRef.current).catch(() => undefined)
      requestIdRef.current = null
    }
    close()
  }

  const start = async () => {
    if (!model) return
    setError('')
    setRunning(true)
    cancelledRef.current = false
    const rid = newId('ai')
    requestIdRef.current = rid
    try {
      const anonymize = model.anonymize
      if (sectionKey) {
        await api.rewriteReportSection({
          reportId,
          sectionKey,
          modelId: model.id,
          anonymize,
          confirmedNoAnonymize: !anonymize,
          requestId: rid
        })
      } else {
        await api.generateAIReport({
          reportId,
          modelId: model.id,
          anonymize,
          confirmedNoAnonymize: !anonymize,
          requestId: rid
        })
      }
      requestIdRef.current = null
      if (cancelledRef.current) return
      await refresh()
      await onDone()
      toast(sectionKey ? `已重写“${SECTION_LABEL[sectionKey] ?? sectionKey}”` : 'AI 分析已补充', 'success')
      close()
    } catch (err) {
      requestIdRef.current = null
      if (cancelledRef.current) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  const goKeySettings = () => {
    close()
    setSettingsTab('models')
    setPage('settings')
  }

  return (
    <div className="ai-modal">
      <div className="ai-modal-top">
        <span className="icon-tile blue">
          <IconSparkles size={19} />
        </span>
        <div>
          <b>{sectionKey ? `重写：${SECTION_LABEL[sectionKey] ?? sectionKey}` : '补充成因分析与下一步建议'}</b>
          <span>{model ? `${model.name} · ${model.model}` : '智谱 GLM'}</span>
        </div>
      </div>

      {models.length > 1 && (
        <label className="field">
          <span>模型</span>
          <select value={model?.id ?? ''} onChange={(e) => setModelId(e.target.value)} disabled={running}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.model}
              </option>
            ))}
          </select>
        </label>
      )}

      {needsKey && (
        <div className="notice warn compact ai-key-notice">
          <IconAlert size={16} />
          <span>填写智谱 GLM API Key 后即可使用。</span>
          <button className="btn btn-sm btn-primary" type="button" onClick={goKeySettings}>
            去填写
          </button>
        </div>
      )}

      {error && (
        <div className="notice danger compact">
          <IconAlert size={16} />
          <span>{error}</span>
        </div>
      )}

      {running && (
        <div className="ai-progress">
          <span className="spinner" />
          <span>正在生成… {elapsed}s</span>
        </div>
      )}

      <div className="modal-actions">
        <button className="btn" type="button" onClick={running ? cancelRunning : close}>
          {running ? '取消' : '关闭'}
        </button>
        <button className="btn btn-primary" type="button" onClick={() => void start()} disabled={running || !model || needsKey}>
          <IconSparkles size={16} />
          <span>{running ? '生成中…' : '开始生成'}</span>
        </button>
      </div>
    </div>
  )
}
