import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReportSectionKey } from '@shared/types'
import { newId } from '@shared/utils'
import { IconAlert, IconChevron, IconEye, IconInfo, IconLock, IconSparkles } from '../../components/Icons'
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
  const [anonymize, setAnonymize] = useState<boolean>(defaultModel?.anonymize ?? true)
  const [confirmingOff, setConfirmingOff] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewText, setPreviewText] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const cancelledRef = useRef(false)
  const requestIdRef = useRef<string | null>(null)

  const model = models.find((m) => m.id === modelId) ?? null
  const isCloud = model?.type === 'openai'
  const cloudLocked = isCloud && !!model?.anonymize

  useEffect(() => {
    if (!model) return
    setAnonymize(model.anonymize)
    setConfirmingOff(false)
  }, [model?.id])

  useEffect(() => {
    if (!running) return
    setElapsed(0)
    const timer = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  const loadPreview = async () => {
    setPreviewLoading(true)
    try {
      const text = await api.getAnonymizedPreview(reportId, anonymize)
      setPreviewText(text)
    } catch (err) {
      setPreviewText(`预览生成失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setPreviewLoading(false)
    }
  }

  useEffect(() => {
    if (previewOpen && !previewText && !previewLoading) void loadPreview()
  }, [previewOpen, anonymize])

  const toggleAnonymize = () => {
    if (anonymize) {
      if (cloudLocked && !confirmingOff) {
        setConfirmingOff(true)
        return
      }
      setAnonymize(false)
      setConfirmingOff(false)
      setPreviewText('')
    } else {
      setAnonymize(true)
      setPreviewText('')
    }
  }

  useEffect(() => {
    return () => {
      // 弹窗关闭时中止仍在进行的模型请求，避免后台继续写入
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
      toast(sectionKey ? `已重写“${SECTION_LABEL[sectionKey] ?? sectionKey}”` : 'AI 成因分析已补充，请教师核实后使用', 'success')
      close()
    } catch (err) {
      requestIdRef.current = null
      if (cancelledRef.current) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  if (models.length === 0) {
    return (
      <div className="ai-no-model">
        <span className="icon-tile peach">
          <IconSparkles size={20} />
        </span>
        <h4>尚未配置 AI 模型</h4>
        <p>数据版报告无需模型即可使用。若需要 AI 补充成因假设，请先在设置中配置本地 Ollama 或 OpenAI 兼容服务。</p>
        <div className="modal-actions">
          <button className="btn" type="button" onClick={close}>
            暂不配置
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              close()
              setSettingsTab('models')
              setPage('settings')
            }}
          >
            去设置模型
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="ai-modal">
      <div className="ai-target">
        <span className="soft-tag">
          <IconSparkles size={14} /> {sectionKey ? `重写本节：${SECTION_LABEL[sectionKey]}` : '补充成因分析与下一步建议'}
        </span>
        <p className="muted small">
          AI 只基于报告中的学业数据与教师备注提出可验证假设，不做诊断、不推测家庭背景；返回内容会带“AI 推测，需教师核实”标识。
        </p>
      </div>

      <div className="form-grid form-grid-2">
        <label className="field">
          <span>模型服务</span>
          <select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={running}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {m.type === 'ollama' ? '本地 Ollama' : 'OpenAI 兼容'} · {m.model}
                {m.isDefault ? '（默认）' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>匿名化</span>
          <div className={`anonymize-box ${anonymize ? 'on' : 'off'}`}>
            <div className="anonymize-status">
              {anonymize ? <IconLock size={15} /> : <IconAlert size={15} />}
              <span>{anonymize ? '已开启：姓名 / 学号 / 班级 / 学校名将替换为代号' : '已关闭：将发送真实姓名与班级名'}</span>
            </div>
            <button className="btn btn-xs" type="button" onClick={toggleAnonymize} disabled={running}>
              {anonymize ? '关闭匿名化' : '重新开启匿名化'}
            </button>
          </div>
        </div>
      </div>

      {confirmingOff && (
        <div className="notice danger">
          <IconAlert size={16} />
          <div>
            <b>确认关闭云端匿名化？</b>
            <p>关闭后，本次请求会发送学生真实姓名、学号、班级名与教师备注，可能包含敏感个人信息。建议优先使用本地 Ollama 或保持匿名化。</p>
            <div className="action-group" style={{ marginTop: 8 }}>
              <button className="btn btn-sm" type="button" onClick={() => setConfirmingOff(false)}>
                保持开启
              </button>
              <button
                className="btn btn-sm btn-danger"
                type="button"
                onClick={() => {
                  setAnonymize(false)
                  setConfirmingOff(false)
                  setPreviewText('')
                }}
              >
                我已了解风险，关闭匿名化
              </button>
            </div>
          </div>
        </div>
      )}

      {isCloud && !anonymize && (
        <div className="notice warn compact">
          <IconAlert size={15} />
          <span>当前为云端模型且已关闭匿名化：真实学生信息将发送到该服务商。本次关闭仅对当前请求生效，不会修改模型默认设置。</span>
        </div>
      )}

      <div className="preview-toggle-row">
        <button className="link-btn" type="button" onClick={() => setPreviewOpen((v) => !v)}>
          <IconEye size={15} /> {previewOpen ? '收起匿名化发送预览' : '展开匿名化发送预览'}
          <IconChevron size={14} style={{ transform: previewOpen ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
        </button>
        {previewOpen && (
          <button className="link-btn small" type="button" onClick={loadPreview} disabled={previewLoading}>
            刷新预览
          </button>
        )}
      </div>
      {previewOpen && (
        <pre className="preview-pre">{previewLoading ? '正在生成预览…' : previewText || '（暂无预览）'}</pre>
      )}

      {error && (
        <div className="notice danger compact">
          <IconAlert size={16} />
          <div>
            <b>生成失败（已保留原有内容与草稿）</b>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div className="notice info compact">
        <IconInfo size={15} />
        <span>
          {model?.type === 'ollama'
            ? '本地 Ollama 只访问你确认的本地地址；失败时不会自动改用云端，也不会自动拉取模型。'
            : '云端请求由本地构造并发送；匿名化开启时真实姓名不会离开本机。失败时不会自动切换到其他模型。'}
        </span>
      </div>

      <div className="modal-actions">
        <button className="btn" type="button" onClick={running ? cancelRunning : close}>
          {running ? '取消生成' : '取消'}
        </button>
        <button className="btn btn-primary" type="button" onClick={start} disabled={running || !model}>
          <IconSparkles size={16} />
          <span>{running ? `正在生成… ${elapsed}s` : sectionKey ? '开始重写本节' : '开始生成'}</span>
        </button>
      </div>
      {running && (
        <div className="ai-progress">
          <span className="spinner" />
          <span>正在请求模型（{model?.model}），完成后会保留在草稿中，需教师核实；点击“取消生成”或关闭弹窗会中止本次请求。</span>
        </div>
      )}
    </div>
  )
}
